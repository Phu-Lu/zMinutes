// Offline AI on this device (WebLLM in a worker). The pure helpers at the top
// (model catalog, <think> stripping, long-input condensing) are shared with
// the Node unit tests; the browser part manages the worker, downloads and
// deletion. zminutes-intelligence.js decides when to use it (Online /
// Offline / Auto).
((root, factory) => {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ZMLocalAI = api;
})(typeof self !== "undefined" ? self : globalThis, () => {
  // GPU memory figures come from WebLLM's prebuilt model list (f16 builds);
  // the download is a little smaller, so they double as the storage check.
  const MODELS = [
    { key: "gemma-2-2b", base: "gemma-2-2b-it", label: "Gemma 2 · 2B", gb: 1.9,
      note: "Recommended. Good balance of quality and size; handles Vietnamese well." },
    { key: "qwen3.5-2b", base: "Qwen3.5-2B", label: "Qwen 3.5 · 2B", gb: 2.2,
      note: "Newer, strong at Vietnamese and structured output." },
    { key: "gemma-4-e2b", base: "gemma-4-E2B-it", label: "Gemma 4 · E2B", gb: 3.4,
      note: "Best quality of the small models. Needs a PC or recent phone with a strong GPU." },
    { key: "qwen3.5-0.8b", base: "Qwen3.5-0.8B", label: "Qwen 3.5 · 0.8B", gb: 1.6,
      note: "For weaker phones only. Fastest, but often makes things up: check its recaps." },
    { key: "deepseek-r1-7b", base: "DeepSeek-R1-Distill-Qwen-7B", label: "DeepSeek R1 Distill · 7B", gb: 5.1,
      note: "Reasoning model. PC only, about 6 GB of GPU memory; slow." },
  ];
  const DEFAULT = "gemma-2-2b";
  // A 4k-token context holds roughly this many characters of input while
  // leaving room for the answer.
  const BUDGET = 6000,
    CHUNK = 4500;

  function model(key) {
    return MODELS.find((m) => m.key === key) || MODELS.find((m) => m.key === DEFAULT);
  }
  function modelId(key, f16 = true) {
    return model(key).base + (f16 ? "-q4f16_1-MLC" : "-q4f32_1-MLC");
  }
  // Reasoning models (DeepSeek R1, Qwen) think out loud first; only the answer
  // belongs in a recap. An unclosed <think> means the answer was cut off.
  function stripThink(text) {
    let out = String(text || "").replace(/<think>[\s\S]*?<\/think>/gi, "");
    const open = out.search(/<think>/i);
    if (open >= 0) out = out.slice(0, open);
    return out.replace(/^\s*```(?:html)?\s*\n?|\n?```\s*$/gi, "").trim();
  }
  function chunkText(text, size = CHUNK) {
    const out = [];
    let rest = String(text || "");
    while (rest.length > size) {
      let cut = Math.max(rest.lastIndexOf("\n", size), rest.lastIndexOf(". ", size - 1) + 1, rest.lastIndexOf(" ", size));
      if (cut < size / 2) cut = size;
      out.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trimStart();
    }
    if (rest.trim()) out.push(rest.trim());
    return out;
  }
  // Splits an app prompt into its instruction and the data it is about.
  function splitPrompt(prompt) {
    for (const marker of ["Meeting data:\n", "Internal project context:\n", "\n\n"]) {
      const at = prompt.indexOf(marker);
      if (at > 0) return [prompt.slice(0, at + marker.length), prompt.slice(at + marker.length)];
    }
    return [prompt, ""];
  }
  const MAP_PROMPT =
    "You are condensing one part of a long meeting record so it fits a small model. " +
    "List every concrete fact, number, decision, action item (with owner and due date when stated), risk and open question in this part. " +
    "Keep the original language and names. Plain bullet list, no introduction, no invented facts.\n\n";
  // Map → reduce for summary-style prompts that are too long for the model:
  // condense the data part by part, then run the original instruction on the
  // condensed notes. Translation must not be condensed; callers chunk it.
  async function condense(prompt, generate, { budget = BUDGET, chunk = CHUNK, onStep, depth = 0 } = {}) {
    if (prompt.length <= budget) return generate(prompt);
    const [head, data] = splitPrompt(prompt);
    if (!data || head.length > budget / 2 || depth > 2)
      throw new Error("This text is too long for the offline model. Shorten it or use an online provider.");
    const parts = chunkText(data, chunk),
      notes = [];
    for (let i = 0; i < parts.length; i++) {
      onStep?.(i + 1, parts.length);
      notes.push(stripThink(await generate(MAP_PROMPT + `Part ${i + 1} of ${parts.length}:\n` + parts[i], { maxTokens: 600 })));
    }
    return condense(head + "(Condensed notes from a long meeting, in order.)\n" + notes.join("\n"), generate, {
      budget, chunk, onStep, depth: depth + 1,
    });
  }
  const api = { MODELS, DEFAULT, BUDGET, CHUNK, model, modelId, stripThink, chunkText, splitPrompt, condense };
  if (typeof document === "undefined") return api;

  // ---------------------------------------------------------------- browser
  const STATE_KEY = "zminutes-local-ai-v1",
    WORKER_CACHE = "zminutes-llm",
    IDLE_MS = 5 * 60 * 1000;
  let worker = null,
    seq = 0,
    idleTimer = 0,
    gpu = null;
  const pending = new Map();
  function readState() {
    try {
      const s = JSON.parse(localStorage.getItem(STATE_KEY) || "{}");
      return { downloaded: {}, ...s };
    } catch {
      return { downloaded: {} };
    }
  }
  function writeState(s) {
    localStorage.setItem(STATE_KEY, JSON.stringify(s));
    document.dispatchEvent(new CustomEvent("zminutes:localai"));
  }
  function workerUrl() {
    return document.querySelector('meta[name="zm-llm-worker"]')?.content || "zminutes-llm-worker.bundle.js";
  }
  function stopWorker() {
    clearTimeout(idleTimer);
    worker?.terminate();
    worker = null;
    for (const [, p] of pending) p.reject(new DOMException("Canceled", "AbortError"));
    pending.clear();
  }
  function touch() {
    clearTimeout(idleTimer);
    // Free GPU memory when the model has not been used for a while.
    idleTimer = setTimeout(() => { if (!pending.size) stopWorker(); }, IDLE_MS);
  }
  function getWorker() {
    if (worker) return worker;
    worker = new Worker(workerUrl());
    worker.onmessage = ({ data }) => {
      const p = pending.get(data.id);
      if (!p) return;
      if ("ok" in data) {
        pending.delete(data.id);
        touch();
        data.ok ? p.resolve(data.result) : p.reject(new Error(data.error));
      } else p.onProgress?.(data);
    };
    worker.onerror = (e) => {
      const error = new Error("The offline AI engine stopped: " + (e.message || "worker error"));
      for (const [, p] of pending) p.reject(error);
      pending.clear();
      worker = null;
    };
    return worker;
  }
  function call(type, payload = {}, { onProgress, signal } = {}) {
    if (signal?.aborted) return Promise.reject(new DOMException("Canceled", "AbortError"));
    const id = ++seq,
      w = getWorker();
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject, onProgress });
      signal?.addEventListener("abort", () => {
        if (!pending.has(id)) return;
        if (type === "generate") w.postMessage({ type: "interrupt" });
        else stopWorker(); // a download/load cannot be paused; restart the engine
        pending.delete(id);
        reject(new DOMException("Canceled", "AbortError"));
      }, { once: true });
      w.postMessage({ id, type, ...payload });
    });
  }
  // WebGPU is required. shader-f16 decides between the f16 and f32 builds.
  async function probe() {
    if (gpu) return gpu;
    if (!navigator.gpu) return (gpu = { ok: false, reason: "This browser has no WebGPU. Use a recent Chrome or Edge on PC or Android." });
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) return (gpu = { ok: false, reason: "WebGPU is turned off or this GPU is not supported." });
      return (gpu = { ok: true, f16: adapter.features.has("shader-f16") });
    } catch (error) {
      return (gpu = { ok: false, reason: "WebGPU could not start: " + error.message });
    }
  }
  function downloaded(key) {
    return readState().downloaded[key] || null;
  }
  function ready(key) {
    return !!downloaded(key);
  }
  async function storageCheck(key) {
    const need = model(key).gb * 1024 ** 3;
    try { await navigator.storage?.persist?.(); } catch { /* best effort */ }
    const est = await navigator.storage?.estimate?.();
    if (est?.quota && est.quota - (est.usage || 0) < need)
      throw new Error(`Not enough browser storage: ${model(key).label} needs about ${model(key).gb} GB, ` +
        `${((est.quota - (est.usage || 0)) / 1024 ** 3).toFixed(1)} GB is free.`);
  }
  async function download(key, { onProgress, signal } = {}) {
    const g = await probe();
    if (!g.ok) throw new Error(g.reason);
    if (!navigator.onLine) throw new Error("Connect to the internet to download the model (one time).");
    await storageCheck(key);
    const id = modelId(key, g.f16);
    await call("load", { model: id }, { onProgress, signal });
    const s = readState();
    s.downloaded[key] = { id, at: Date.now() };
    writeState(s);
    return id;
  }
  async function remove(key) {
    const info = downloaded(key);
    const s = readState();
    delete s.downloaded[key];
    writeState(s);
    if (info) await call("delete", { model: info.id });
    if (!Object.keys(s.downloaded).length) {
      stopWorker();
      try { await caches.delete(WORKER_CACHE); } catch { /* not cached */ }
    }
  }
  // generate(prompt, {model, signal, onStatus, task}) → plain text answer.
  async function generate(prompt, { model: key, signal, onStatus, task = "summary", maxTokens } = {}) {
    const info = downloaded(key);
    if (!info) throw new Error(`Download the offline model (${model(key).label}) in Settings → AI first.`);
    const g = await probe();
    if (!g.ok) throw new Error(g.reason);
    const extra = /^qwen/i.test(info.id) ? { enable_thinking: false } : null;
    let loadedOnce = false;
    const one = (text, opts = {}) =>
      call("generate", {
        model: info.id,
        extra,
        maxTokens: opts.maxTokens || maxTokens || 1200,
        messages: [
          { role: "system", content: "You are a careful meeting assistant. Follow the instructions exactly and output only what was asked." },
          { role: "user", content: text },
        ],
      }, {
        signal,
        onProgress: (p) => {
          if (p.progress != null && p.progress < 1 && !loadedOnce)
            onStatus?.(`Loading offline model… ${Math.round(p.progress * 100)}%`, p.progress);
          else if (p.tokens) { loadedOnce = true; onStatus?.(`Offline model writing… ${p.tokens} tokens`); }
        },
      }).then((r) => {
        if (r.finish === "length" && !stripThink(r.text))
          throw new Error("The offline model ran out of room before answering. Try a shorter input or another model.");
        return stripThink(r.text);
      });
    if (task === "translate") {
      if (prompt.length > BUDGET) throw new Error("This part is too long for the offline model.");
      return one(prompt);
    }
    return condense(prompt, one, { onStep: (i, n) => onStatus?.(`Offline model condensing part ${i} of ${n}…`) });
  }
  function label(key) {
    return model(key).label;
  }
  return Object.assign(api, { probe, ready, downloaded, download, remove, generate, label, stopWorker, readState });
});
