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
// Claude as the online provider: the browser calls the Messages API with the
// user's key and the direct-browser-access header, the recap is saved,
// errors and refusals are shown, and suggested solutions use web search.
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    const sent = [];
    let reply = null;
    await context.route("https://api.anthropic.com/**", async (route) => {
      const req = route.request();
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST" } });
      sent.push({ url: req.url(), headers: req.headers(), body: JSON.parse(req.postData()) });
      await route.fulfill({ status: reply.status || 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(reply.body) });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => window.ZM?.ready);

    // Settings → AI: pick Claude; the model and key label follow.
    await page.evaluate(() => { ZM.navigate("settings"); ZM.settingsTab("ai"); });
    await page.selectOption("#aiProvider", "claude");
    assert.equal(await page.locator("#aiModel").inputValue(), "claude-opus-5-5");
    assert.match(await page.locator("#apiKeyLabel").textContent(), /Claude API key/);
    await page.locator("#aiApiKey").fill("sk-ant-test");
    await page.click("#saveAiSettingsBtn");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("zminutes-ai-settings-v1") || "{}").provider === "claude");

    await page.evaluate(() => ZM.save("meetings", { id: "m1", title: "RFID kickoff", note: "Pilot at dock door 3. Kenny sends the quote." }));
    // Recap.
    reply = { body: { id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", stop_reason: "end_turn",
      content: [{ type: "thinking", thinking: "" }, { type: "text", text: "<h3>Overview</h3><p>Pilot at dock door 3.</p>" }] } };
    await page.evaluate(() => ZM.ai.recap("m1"));
    await page.waitForFunction(() => /dock door 3/.test(ZM.data.meetings.find((m) => m.id === "m1").summary));
    const first = sent.at(-1);
    assert.equal(first.url, "https://api.anthropic.com/v1/messages");
    assert.equal(first.headers["x-api-key"], "sk-ant-test");
    assert.equal(first.headers["anthropic-version"], "2026-10-21");
    assert.equal(first.headers["anthropic-dangerous-direct-browser-access"], "true");
    assert.equal(first.headers["anthropic-beta"], "server-side-fallback-2026-07-01");
    assert.equal(first.body.model, "claude-opus-5-5");
    assert.equal(first.body.fallbacks, "default");
    assert.equal(first.body.max_tokens, 16000);
    assert.equal(first.body.temperature, undefined);
    assert.match(first.body.messages[0].content, /Pilot at dock door 3/);

    // A bad key: the provider's message is shown, the recap is kept.
    reply = { status: 401, body: { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } } };
    const failed = await page.evaluate(() => ZM.ai.recap("m1").then(() => "", (e) => e.message));
    const shown = failed || (await page.locator("#aiStatus").textContent());
    assert.match(shown, /invalid x-api-key/);
    assert.match(await page.evaluate(() => ZM.data.meetings.find((m) => m.id === "m1").summary), /dock door 3/);

    // A refusal is reported, not saved as an empty recap.
    reply = { body: { type: "message", role: "assistant", stop_reason: "refusal", stop_details: { type: "refusal", category: null, explanation: "Policy" }, content: [] } };
    const refused = await page.evaluate(() => ZM.ai.recap("m1").then(() => "", (e) => e.message));
    assert.match(refused || (await page.locator("#aiStatus").textContent()), /Claude declined/);

    // Suggested solutions with web search: tool sent, sources kept.
    reply = { body: { type: "message", role: "assistant", stop_reason: "end_turn", content: [
      { type: "server_tool_use", id: "srv_1", name: "web_search", input: { query: "FX9600 dock door" } },
      { type: "web_search_tool_result", tool_use_id: "srv_1", content: [{ type: "web_search_result", url: "https://example.com/fx9600", title: "FX9600 guide" }] },
      { type: "text", text: "<h3>Options</h3><p>Use two antennas.</p>", citations: [{ type: "web_search_result_location", url: "https://example.com/fx9600", title: "FX9600 guide", cited_text: "two antennas" }] },
    ] } };
    await page.evaluate(() => ZM.updateMeeting("m1", { solutionGrounding: true }));
    await page.evaluate(() => ZM.ai.solutions("m1"));
    await page.waitForFunction(() => /two antennas/.test(ZM.data.meetings.find((m) => m.id === "m1").solutions || ""));
    assert.deepEqual(sent.at(-1).body.tools, [{ type: "web_search_20260318", name: "web_search", max_uses: 5 }]);
    assert.deepEqual(await page.evaluate(() => ZM.data.meetings.find((m) => m.id === "m1").solutionSources), [{ title: "FX9600 guide", url: "https://example.com/fx9600" }]);
    assert.deepEqual(errors, []);
    console.log("PASS claude: Messages API from the browser, recap saved, key error and refusal shown, web-search solutions with sources");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
