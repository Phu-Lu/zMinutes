// Offline AI worker: runs a WebLLM model on this device's GPU (WebGPU) so the
// page never freezes. Built into zminutes-llm-worker.bundle.js by
// `npm run build:llm`. Model weights are cached by WebLLM in Cache Storage
// ("webllm/*"); nothing is sent anywhere after the one-time download.
import { CreateMLCEngine, deleteModelAllInfoInCache, hasModelInCache } from "@mlc-ai/web-llm";

let engine = null,
  loaded = "",
  stop = false;

function post(id, data) {
  self.postMessage({ id, ...data });
}

async function load(model, id) {
  if (engine && loaded === model) return;
  const progress = (report) => post(id, { progress: report.progress, text: report.text });
  if (!engine) {
    engine = await CreateMLCEngine(model, { initProgressCallback: progress });
  } else {
    engine.setInitProgressCallback(progress);
    await engine.reload(model);
  }
  loaded = model;
}

async function generate({ id, model, messages, maxTokens, extra }) {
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

self.onmessage = async ({ data }) => {
  const { id, type } = data;
  if (type === "interrupt") {
    stop = true;
    await engine?.interruptGenerate();
    return;
  }
  try {
    let result = true;
    if (type === "cached") result = await hasModelInCache(data.model);
    else if (type === "load") await load(data.model, id);
    else if (type === "generate") result = await generate(data);
    else if (type === "delete") {
      if (engine && loaded === data.model) {
        await engine.unload();
        loaded = "";
      }
      await deleteModelAllInfoInCache(data.model);
    } else throw new Error("Unknown request " + type);
    post(id, { ok: true, result });
  } catch (error) {
    post(id, { ok: false, error: String(error?.message || error) });
  }
};
