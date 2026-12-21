// Offline AI (Phase 5) with a mocked WebGPU and a mocked WebLLM worker:
// download → Offline recap → Auto falls back when Gemini fails → Redo online
// → Auto goes straight to the local model with no connection → delete model,
// and the option is disabled without WebGPU.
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
const fakeWorker = `
let loaded = "";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
onmessage = async ({ data }) => {
  const { id, type } = data;
  if (type === "interrupt") return;
  if ((type === "load" || type === "generate") && loaded !== data.model) {
    for (const p of [0.25, 0.5, 1]) { postMessage({ id, progress: p, text: "[1/3] Fetching param cache " + p }); await wait(20); }
    loaded = data.model;
  }
  if (type === "generate") {
    const u = data.messages[1].content;
    postMessage({ id, tokens: 16 });
    const title = (u.slice(u.indexOf("Meeting data:")).match(/"title":"([^"]+)"/) || [])[1] || "?";
    const text = /^Translate/.test(u) ? "SOURCE_LANGUAGES: English\\nBản dịch offline"
      : "<think>planning</think><h3>Overview</h3><p>Offline recap of " + title + " by " + data.model + "</p><h3>Decisions</h3><ul><li>None</li></ul>";
    return postMessage({ id, ok: true, result: { text, finish: "stop" } });
  }
  if (type === "delete") loaded = "";
  postMessage({ id, ok: true, result: true });
};`;
const gpuMock = () => {
  Object.defineProperty(Navigator.prototype, "gpu", { configurable: true, get: () => ({ requestAdapter: async () => ({ features: new Set(["shader-f16"]) }) }) });
  navigator.storage.estimate = async () => ({ quota: 50 * 1024 ** 3, usage: 0 });
};
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    await context.addInitScript(gpuMock);
    await context.route("**/zminutes-llm-worker.bundle.js*", (route) => route.fulfill({ contentType: "text/javascript", body: fakeWorker }));
    let gemini = 0, geminiOk = false;
    await context.route("https://generativelanguage.googleapis.com/**", (route) => {
      gemini++;
      return geminiOk
        ? route.fulfill({ contentType: "application/json", body: JSON.stringify({ candidates: [{ content: { parts: [{ text: "<h3>Overview</h3><p>Online recap</p><h3>Decisions</h3><ul><li>Online</li></ul>" }] } }] }) })
        : route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: { message: "Model overloaded" } }) });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => window.ZM?.ready);
    await page.evaluate(async () => {
      await ZM.save("meetings", { id: "m-ai", projectId: "inbox", title: "Weekly site review", note: "Pour concrete on Friday. Anh Đặng checks rebar." });
    });

    // 1. Settings → AI: Online is the default; download the default model.
    await page.evaluate(() => { ZM.navigate("settings"); ZM.settingsTab("ai"); });
    await page.locator("#aiModeCard").waitFor();
    assert.equal(await page.locator('input[name="aiMode"]:checked').inputValue(), "online");
    assert.equal(await page.locator("#localModel").inputValue(), "gemma-2-2b");
    await page.waitForFunction(() => document.querySelector("#localAiStatus").textContent === "Not downloaded");
    await page.click("#downloadModelBtn");
    await page.waitForFunction(() => document.querySelector("#localAiStatus").textContent === "Ready offline");
    assert.match(await page.locator("#localModelStatus").textContent(), /ready/i);
    assert.equal(await page.locator("#deleteModelBtn").isVisible(), true);
    assert.equal(await page.evaluate(() => ZMLocalAI.downloaded("gemma-2-2b").id), "gemma-2-2b-it-q4f16_1-MLC");

    // 2. Offline mode writes the recap with the local model.
    await page.check('input[name="aiMode"][value="offline"]');
    await page.click("#saveAiSettingsBtn");
    await page.evaluate(() => ZM.open("m-ai", "summary"));
    await page.click("#generateSummaryBtn");
    await page.waitForFunction(() => document.querySelector("#summaryOutput").textContent.includes("Offline recap of Weekly site review"));
    let summary = await page.locator("#summaryOutput").innerHTML();
    assert.ok(!summary.includes("planning"), "reasoning is stripped");
    assert.equal(await page.locator("#recapKind").textContent(), "Offline AI · Gemma 2 · 2B");
    assert.equal(await page.locator("#redoOnlineBtn").isVisible(), false, "no Redo online in Offline mode");
    assert.equal(gemini, 0);

    // 3. Auto + Gemini failing → falls back to the local model, offers Redo online.
    await page.evaluate(() => { ZM.navigate("settings"); ZM.settingsTab("ai"); });
    await page.check('input[name="aiMode"][value="auto"]');
    await page.selectOption("#aiProvider", "gemini");
    await page.fill("#aiApiKey", "test-key");
    await page.click("#saveAiSettingsBtn");
    await page.evaluate(() => ZM.updateMeeting("m-ai", { summary: "", summaryType: "", summaryEngine: "" }));
    await page.evaluate(() => ZM.open("m-ai", "summary"));
    await page.click("#generateSummaryBtn");
    await page.waitForFunction(() => document.querySelector("#summaryOutput").textContent.includes("Offline recap"));
    assert.ok(gemini >= 1, "tried Gemini first");
    await page.waitForFunction(() => /Model overloaded/.test(document.querySelector("#appNotice").textContent));
    await page.locator("#redoOnlineBtn").waitFor({ state: "visible" });

    // 4. Redo online once Gemini works again.
    geminiOk = true;
    await page.click("#redoOnlineBtn");
    await page.waitForFunction(() => document.querySelector("#summaryOutput").textContent.includes("Online recap"));
    assert.equal(await page.locator("#recapKind").textContent(), "AI recap");
    assert.equal(await page.locator("#redoOnlineBtn").isVisible(), false);
    assert.equal(await page.evaluate(() => ZM.data.meetings.find((m) => m.id === "m-ai").summaryEngine), "gemini");

    // 5. Auto with no connection goes straight to the local model.
    const before = gemini;
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await page.evaluate(() => ZM.ai.recap("m-ai"));
    await page.waitForFunction(() => document.querySelector("#summaryOutput").textContent.includes("Offline recap"));
    assert.equal(gemini, before, "no online call while offline");
    await context.setOffline(false);

    // 6. Delete the model.
    await page.evaluate(() => { ZM.navigate("settings"); ZM.settingsTab("ai"); });
    await page.click("#deleteModelBtn");
    await page.locator("#modal").getByRole("button", { name: "Delete model" }).click();
    await page.waitForFunction(() => document.querySelector("#localAiStatus").textContent === "Not downloaded");
    assert.equal(await page.evaluate(() => ZMLocalAI.ready("gemma-2-2b")), false);
    assert.deepEqual(errors, []);

    // 7. Without WebGPU the offline options are disabled with an explanation.
    const plain = await browser.newContext({ serviceWorkers: "block" });
    await plain.addInitScript(() => Object.defineProperty(Navigator.prototype, "gpu", { configurable: true, get: () => undefined }));
    const p2 = await plain.newPage();
    await p2.goto(base);
    await p2.waitForFunction(() => window.ZM?.ready);
    await p2.evaluate(() => { ZM.navigate("settings"); ZM.settingsTab("ai"); });
    await p2.waitForFunction(() => document.querySelector("#localAiStatus").textContent === "Not supported");
    assert.equal(await p2.locator('input[name="aiMode"][value="offline"]').isDisabled(), true);
    assert.equal(await p2.locator("#downloadModelBtn").isDisabled(), true);
    assert.match(await p2.locator("#localModelStatus").textContent(), /WebGPU/);
    await plain.close();
    console.log("PASS offline AI: download, Offline recap, Auto fallback, Redo online, no-connection, delete, no-WebGPU");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
