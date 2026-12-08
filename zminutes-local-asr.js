// Offline transcription (Whisper) on this device. Pure helpers (model
// catalog, WAV → Float32 decoding) are shared with the Node tests; the browser
// part manages the Whisper worker, downloads and deletion.
// zminutes-intelligence.js uses it as transcription provider "local".
((root, factory) => {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ZMLocalASR = api;
})(typeof self !== "undefined" ? self : globalThis, () => {
  // Sizes are approximate downloads for the WebGPU build (CPU build is smaller).
  const MODELS = [
    { key: "whisper-small", repo: "onnx-community/whisper-small", label: "Whisper Small", gb: 0.6,
      note: "Recommended. Usable Vietnamese; slower than Base." },
    { key: "whisper-base", repo: "onnx-community/whisper-base", label: "Whisper Base", gb: 0.2,
      note: "Small and fast, good for phones; weak on Vietnamese." },
    { key: "whisper-large-v3-turbo", repo: "onnx-community/whisper-large-v3-turbo", label: "Whisper Large v3 Turbo", gb: 1.2,
      note: "Best accuracy. PC with a graphics chip; slow on CPU." },
  ];
  const DEFAULT = "whisper-small";
  const model = (key) => MODELS.find((m) => m.key === key) || MODELS.find((m) => m.key === DEFAULT);
  // 16-bit PCM WAV (as written by ZMinutesCapture.wav) → mono Float32 samples.
  function wavToFloat32(buffer) {
    const view = new DataView(buffer);
    const tag = (at) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
    if (buffer.byteLength < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("Not a WAV file");
    let at = 12, channels = 1, bits = 16, rate = 16000;
    while (at + 8 <= buffer.byteLength) {
      const id = tag(at), size = view.getUint32(at + 4, true), body = at + 8;
      if (id === "fmt ") {
        channels = view.getUint16(body + 2, true);
        rate = view.getUint32(body + 4, true);
        bits = view.getUint16(body + 14, true);
      } else if (id === "data") {
        if (bits !== 16) throw new Error("Only 16-bit WAV is supported");
        const end = Math.min(buffer.byteLength, body + size), frames = Math.floor((end - body) / (2 * channels));
        const out = new Float32Array(frames);
        for (let i = 0; i < frames; i++) {
          let sum = 0;
          for (let c = 0; c < channels; c++) sum += view.getInt16(body + (i * channels + c) * 2, true);
          out[i] = sum / channels / 32768;
        }
        return { samples: out, rate };
      }
      at = body + size + (size & 1);
    }
    throw new Error("WAV has no audio data");
  }
  const api = { MODELS, DEFAULT, model, wavToFloat32 };
  if (typeof document === "undefined") return api;

  // ---------------------------------------------------------------- browser
  const STATE_KEY = "zminutes-local-asr-v1",
    MODEL_CACHE = "transformers-cache",
    IDLE_MS = 5 * 60 * 1000;
  let worker = null, seq = 0, idleTimer = 0;
  const pending = new Map();
  const readState = () => {
    try { return { downloaded: {}, ...JSON.parse(localStorage.getItem(STATE_KEY) || "{}") }; }
    catch { return { downloaded: {} }; }
  };
  function writeState(s) {
    localStorage.setItem(STATE_KEY, JSON.stringify(s));
    document.dispatchEvent(new CustomEvent("zminutes:localasr"));
  }
  const workerUrl = () => document.querySelector('meta[name="zm-whisper-worker"]')?.content || "zminutes-whisper-worker.bundle.js";
  function stopWorker() {
    clearTimeout(idleTimer);
    worker?.terminate();
    worker = null;
    for (const [, p] of pending) p.reject(new DOMException("Canceled", "AbortError"));
    pending.clear();
  }
  function getWorker() {
    if (worker) return worker;
    worker = new Worker(workerUrl());
    worker.onmessage = ({ data }) => {
      const p = pending.get(data.id);
      if (!p) return;
      if ("ok" in data) {
        pending.delete(data.id);
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => { if (!pending.size) stopWorker(); }, IDLE_MS);
        data.ok ? p.resolve(data.result) : p.reject(new Error(data.error));
      } else p.onProgress?.(data);
    };
    worker.onerror = (e) => {
      const error = new Error("The offline transcription engine stopped: " + (e.message || "worker error"));
      for (const [, p] of pending) p.reject(error);
      pending.clear();
      worker = null;
    };
    return worker;
  }
  function call(type, payload, { onProgress, signal, transfer = [] } = {}) {
    if (signal?.aborted) return Promise.reject(new DOMException("Canceled", "AbortError"));
    const id = ++seq, w = getWorker();
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject, onProgress });
      signal?.addEventListener("abort", () => {
        if (!pending.has(id)) return;
        pending.delete(id);
        stopWorker(); // Whisper cannot be interrupted mid-chunk; restart the engine
        reject(new DOMException("Canceled", "AbortError"));
      }, { once: true });
      w.postMessage({ id, type, ...payload }, transfer);
    });
  }
  async function device() {
    const g = await window.ZMLocalAI?.probe?.();
    return g?.ok ? "webgpu" : "wasm";
  }
  const downloaded = (key) => readState().downloaded[key] || null;
  const ready = (key) => !!downloaded(key);
  async function download(key, { onProgress, signal } = {}) {
    if (!navigator.onLine) throw new Error("Connect to the internet to download the Whisper model (one time).");
    try { await navigator.storage?.persist?.(); } catch { /* best effort */ }
    const est = await navigator.storage?.estimate?.();
    const need = model(key).gb * 1024 ** 3;
    if (est?.quota && est.quota - (est.usage || 0) < need)
      throw new Error(`Not enough browser storage for ${model(key).label} (about ${model(key).gb} GB).`);
    const dev = await device();
    await call("load", { model: model(key).repo, device: dev }, { onProgress, signal });
    const s = readState();
    s.downloaded[key] = { repo: model(key).repo, device: dev, at: Date.now() };
    writeState(s);
  }
  async function remove(key) {
    const s = readState();
    delete s.downloaded[key];
    writeState(s);
    stopWorker();
    try {
      const cache = await caches.open(MODEL_CACHE);
      for (const req of await cache.keys()) if (req.url.includes("/" + model(key).repo + "/")) await cache.delete(req);
    } catch { /* cache unavailable */ }
  }
  // Float32 16 kHz mono samples → text.
  async function transcribe(samples, { model: key, signal, onStatus, language } = {}) {
    const info = downloaded(key);
    if (!info) throw new Error(`Download the offline transcription model (${model(key).label}) in Settings → AI first.`);
    const copy = new Float32Array(samples);
    const r = await call("transcribe", { model: info.repo, device: info.device, audio: copy, language }, {
      signal,
      transfer: [copy.buffer],
      onProgress: (p) => {
        if (p.progress != null && p.progress < 1) onStatus?.(`Loading Whisper… ${Math.round(p.progress * 100)}%`);
        else if (p.stage === "transcribing") onStatus?.("Whisper is listening…");
      },
    });
    return r.text;
  }
  async function transcribeWav(blob, options) {
    const { samples, rate } = wavToFloat32(await blob.arrayBuffer());
    if (rate !== 16000) throw new Error("Offline transcription needs 16 kHz audio.");
    return transcribe(samples, options);
  }
  return Object.assign(api, { ready, downloaded, download, remove, transcribe, transcribeWav, readState, stopWorker,
    label: (key) => model(key).label });
});
