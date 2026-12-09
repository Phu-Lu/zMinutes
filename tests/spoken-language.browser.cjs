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
// Spoken language: chosen in Settings → AI or the Live draft bar (one shared
// value), sent to Gemini as a no-translate prompt with the language named, and
// to OpenAI as its language parameter.
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    const sent = [];
    await context.route("https://generativelanguage.googleapis.com/**", async (route) => {
      sent.push({ to: "gemini", body: JSON.parse(route.request().postData()) });
      await route.fulfill({ contentType: "application/json", body: JSON.stringify({ candidates: [{ content: { parts: [{ text: "你好" }] } }] }) });
    });
    await context.route("https://api.openai.com/**", async (route) => {
      sent.push({ to: "openai", body: route.request().postData() || "" });
      await route.fulfill({ contentType: "application/json", body: JSON.stringify({ text: "你好" }) });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => window.ZM?.ready);
    const call = (cfg) => page.evaluate(async (cfg) => ZM.ai.transcribePart(new Blob([new Uint8Array(44)], { type: "audio/wav" }), cfg, new AbortController().signal), cfg);

    // Auto-detect: still told never to translate.
    assert.equal(await call({ p: "gemini", key: "k", model: "gemini-2.5-flash" }), "你好");
    let prompt = sent.at(-1).body.contents[0].parts[0].text;
    assert.match(prompt, /Do not translate/);
    assert.doesNotMatch(prompt, /mainly speak/);
    assert.equal(sent.at(-1).body.generationConfig.temperature, 0);

    // Chosen in the Live draft bar → Settings shows it, it is saved, Gemini is told.
    await page.evaluate(() => { const s = document.getElementById("liveSpokenLanguage"); s.value = "zh"; s.dispatchEvent(new Event("change", { bubbles: true })); });
    assert.equal(await page.locator("#transcriptionLanguage").inputValue(), "zh");
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("zminutes-ai-settings-v1") || "{}").transcriptionLanguage), "zh");
    await call({ p: "gemini", key: "k", model: "gemini-2.5-flash" });
    prompt = sent.at(-1).body.contents[0].parts[0].text;
    assert.match(prompt, /mainly speak Mandarin Chinese \(write it in Simplified Chinese characters\)/);

    await call({ p: "openai", key: "k", model: "gpt-4o-mini-transcribe" });
    assert.match(sent.at(-1).body, /name="language"\r?\n\r?\nzh/);

    // Survives a reload.
    await page.reload();
    await page.waitForFunction(() => window.ZM?.ready);
    assert.equal(await page.locator("#liveSpokenLanguage").inputValue(), "zh");
    assert.deepEqual(errors, []);
    console.log("PASS spoken language: shared setting, no-translate Gemini prompt naming the language, OpenAI language, persists");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
