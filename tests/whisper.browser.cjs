const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const root = path.resolve(__dirname, "..");
const types = { ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  const file = path.resolve(root, "." + (name === "/" ? "/index.html" : name));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.setHeader("Content-Type", types[path.extname(file)] || "text/html");
    res.end(data);
  });
});
// Offline transcription (Whisper) with a mocked worker: download, transcribe
// without cloud permission, Auto falls back when OpenAI fails, delete.
const fakeWorker = `
let loaded = "";
onmessage = async ({ data }) => {
  const { id, type } = data;
  if (loaded !== data.model + data.device) {
    for (const p of [0.3, 0.7, 1]) { postMessage({ id, progress: p, text: "Downloading " + Math.round(p * 100) + " / 100 MB" }); await new Promise((r) => setTimeout(r, 20)); }
    loaded = data.model + data.device;
  }
  if (type === "transcribe") {
    postMessage({ id, stage: "transcribing" });
    return postMessage({ id, ok: true, result: { text: "Whisper heard " + data.audio.length + " samples with " + data.model } });
  }
  postMessage({ id, ok: true, result: true });
};`;
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    await context.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "gpu", { configurable: true, get: () => ({ requestAdapter: async () => ({ features: new Set(["shader-f16"]) }) }) });
      navigator.storage.estimate = async () => ({ quota: 50 * 1024 ** 3, usage: 0 });
    });
    await context.route("**/zminutes-whisper-worker.bundle.js*", (route) => route.fulfill({ contentType: "text/javascript", body: fakeWorker }));
    let openai = 0;
    await context.route("https://api.openai.com/**", (route) => { openai++; return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { message: "Server exploded" } }) }); });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => window.ZM?.ready);
    await page.evaluate(() => ZM.save("meetings", { id: "m1", projectId: "inbox", title: "Standup", cloudAudioAllowed: false }));

    // Settings: choosing the offline provider shows the Whisper block.
    await page.evaluate(() => { ZM.navigate("settings"); ZM.settingsTab("ai"); });
    assert.equal(await page.locator("#whisperBlock").isHidden(), true, "hidden for online providers in Online mode");
    await page.selectOption("#transcriptionProvider", "local");
    await page.locator("#whisperBlock").waitFor();
    assert.equal(await page.locator("#transcriptionApiKey").isVisible(), false);
    assert.equal(await page.locator("#whisperModel").inputValue(), "whisper-small");
    await page.click("#downloadWhisperBtn");
    await page.waitForFunction(() => /is ready/.test(document.querySelector("#whisperStatus").textContent));
    assert.equal(await page.locator("#deleteWhisperBtn").isVisible(), true);
    await page.click("#saveAiSettingsBtn");

    // Transcribe 2 s of audio on the device: no cloud permission needed.
    const transcribe = () => page.evaluate(async () => {
      const pcm = new Uint8Array(32000 * 2);
      await ZM.ai.transcribe("m1", ZMinutesCapture.wav([pcm]));
      return ZM.data.meetings.find((m) => m.id === "m1").transcript;
    });
    assert.equal(await transcribe(), "Whisper heard 32000 samples with onnx-community/whisper-small");

    // Auto: OpenAI transcription fails → continues with Whisper.
    await page.evaluate(async () => {
      await ZM.updateMeeting("m1", { transcript: "", cloudAudioAllowed: true });
      ZM.navigate("settings"); ZM.settingsTab("ai");
    });
    await page.selectOption("#transcriptionProvider", "openai");
    await page.fill("#transcriptionApiKey", "sk-test");
    await page.check('input[name="aiMode"][value="auto"]');
    assert.equal(await page.locator("#whisperBlock").isVisible(), true, "Auto shows the Whisper fallback");
    await page.click("#saveAiSettingsBtn");
    assert.match(await transcribe(), /Whisper heard 32000 samples/);
    assert.equal(openai, 1, "tried OpenAI first");
    assert.match(await page.locator("#appNotice").textContent(), /Server exploded/);

    // Delete.
    await page.evaluate(() => { ZM.navigate("settings"); ZM.settingsTab("ai"); });
    await page.click("#deleteWhisperBtn");
    await page.locator("#modal").getByRole("button", { name: "Delete model" }).click();
    await page.waitForFunction(() => document.querySelector("#whisperStatus").textContent === "Deleted from this device.");
    assert.equal(await page.evaluate(() => ZMLocalASR.ready("whisper-small")), false);
    assert.deepEqual(errors, []);
    console.log("PASS offline transcription: download, on-device transcript without cloud permission, Auto fallback, delete");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
