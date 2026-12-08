// Offline transcription worker: Whisper (Transformers.js / ONNX Runtime Web)
// on this device, WebGPU when available, otherwise CPU (WebAssembly). Built
// into zminutes-whisper-worker.bundle.js by `npm run build:whisper`. Model
// files and the ONNX Runtime engine are cached by Transformers.js in Cache
// Storage after the first download, so later runs work offline.
import { pipeline, env } from "@huggingface/transformers";

env.allowLocalModels = false;
let asr = null,
  loaded = "";

function post(id, data) {
  self.postMessage({ id, ...data });
}

// WebGPU: full-precision encoder (accuracy), 4-bit decoder (speed).
// CPU: 8-bit everywhere so it stays usable.
function options(device) {
  return device === "webgpu"
    ? { device: "webgpu", dtype: { encoder_model: "fp32", decoder_model_merged: "q4" } }
    : { device: "wasm", dtype: "q8" };
}

async function load(model, device, id) {
  const key = model + "|" + device;
  if (asr && loaded === key) return;
  if (asr) await asr.dispose?.();
  asr = null;
  const files = new Map();
  asr = await pipeline("automatic-speech-recognition", model, {
    ...options(device),
    progress_callback: (p) => {
      if (p.status === "progress" && p.total) {
        files.set(p.file, [p.loaded, p.total]);
        let done = 0, total = 0;
        for (const [a, b] of files.values()) { done += a; total += b; }
        post(id, { progress: total ? done / total : 0, text: `Downloading ${(done / 1048576).toFixed(0)} / ${(total / 1048576).toFixed(0)} MB` });
      } else if (p.status === "ready") post(id, { progress: 1, text: "Preparing model…" });
    },
  });
  loaded = key;
}

self.onmessage = async ({ data }) => {
  const { id, type } = data;
  try {
    let result = true;
    if (type === "load") await load(data.model, data.device, id);
    else if (type === "transcribe") {
      await load(data.model, data.device, id);
      post(id, { stage: "transcribing" });
      const out = await asr(data.audio, {
        task: "transcribe",
        chunk_length_s: 30,
        stride_length_s: 5,
        ...(data.language ? { language: data.language } : {}),
      });
      result = { text: (Array.isArray(out) ? out.map((x) => x.text).join(" ") : out.text || "").trim() };
    } else throw new Error("Unknown request " + type);
    post(id, { ok: true, result });
  } catch (error) {
    post(id, { ok: false, error: String(error?.message || error) });
  }
};
