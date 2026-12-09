// Offline AI worker: runs a WebLLM model on this device's GPU (WebGPU) so the
// page never freezes. Built into zminutes-llm-worker.bundle.js by
// `npm run build:llm`. Model weights are cached by WebLLM in Cache Storage
// ("webllm/*"); nothing is sent anywhere after the one-time download.
import { CreateMLCEngine, deleteModelAllInfoInCache, hasModelInCache } from "@mlc-ai/web-llm";

let engine = null,
  stop = false,
  queue = Promise.resolve();

function post(id, data) {
  self.postMessage({ id, ...data });
}

// WebLLM unloads the model by itself when the GPU device is lost (usually out
// of GPU memory during a long run), so ask the engine what is really loaded
// instead of remembering it here.
const isLoaded = (model) => !!engine?.loadedModelIdToPipeline?.has(model);
const notLoaded = (error) => /not loaded|device (was )?lost|disposed/i.test(String(error?.message || error));

async function load(model, id) {
  if (isLoaded(model)) return;
  const progress = (report) => post(id, { progress: report.progress, text: report.text });
  if (!engine) {
    engine = await CreateMLCEngine(model, { initProgressCallback: progress });
  } else {
    engine.setInitProgressCallback(progress);
    await engine.reload(model);
  }
}

async function run({ id, model, messages, maxTokens, extra }) {
  await load(model, id);
  stop = false;
  const stream = await engine.chat.completions.create({
    messages,
    stream: true,
    max_tokens: maxTokens || 1024,
    temperature: 0.3,
    ...(extra ? { extra_body: extra } : {}),
  });
  let text = "",
    tokens = 0,
    finish = "";
  for await (const chunk of stream) {
    const choice = chunk.choices?.[0];
    if (choice?.delta?.content) {
      text += choice.delta.content;
      tokens++;
      if (tokens % 16 === 0) post(id, { tokens });
    }
    if (choice?.finish_reason) finish = choice.finish_reason;
    if (stop) break;
  }
  return { text, finish };
}

async function generate(data) {
  try {
    return await run(data);
  } catch (error) {
    if (!notLoaded(error) || stop) throw error;
    // The model was dropped (GPU memory ran out): start a fresh engine and try once more.
    try { await engine?.unload(); } catch {}
    engine = null;
    try {
      return await run(data);
    } catch (again) {
      if (!notLoaded(again)) throw again;
      throw new Error("The device ran out of GPU memory for this model. Close other apps or tabs, or pick a smaller model in Settings → AI, then try again.");
    }
  }
}

async function handle(data) {
  const { id, type } = data;
  try {
    let result = true;
    if (type === "cached") result = await hasModelInCache(data.model);
    else if (type === "load") await load(data.model, id);
    else if (type === "generate") result = await generate(data);
    else if (type === "delete") {
      if (isLoaded(data.model)) await engine.unload();
      await deleteModelAllInfoInCache(data.model);
    } else throw new Error("Unknown request " + type);
    post(id, { ok: true, result });
  } catch (error) {
    post(id, { ok: false, error: String(error?.message || error) });
  }
}

self.onmessage = ({ data }) => {
  if (data.type === "interrupt") {
    stop = true;
    engine?.interruptGenerate();
    return;
  }
  // One request at a time: a second load or reload while a recap is running
  // would unload the model under it ("Model not loaded").
  queue = queue.then(() => handle(data));
};
