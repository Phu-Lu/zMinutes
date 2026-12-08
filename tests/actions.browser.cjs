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
// Phase 6: recap → action items review → tasks (no duplicates), Copy recap.
const recap = '<h3>Overview</h3><p>Pour on Friday.</p><h3>Action items</h3><ul><li>Check rebar — Anh Đặng</li></ul>\n' +
  'ACTION_ITEMS_JSON: [{"title":"Check rebar","owner":"Anh Đặng","due":"2026-12-10"},{"title":"Book the crane","owner":"","due":""},{"title":"Order snacks","owner":"Lan","due":""}]';
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", permissions: ["clipboard-read", "clipboard-write"] });
    await context.route("https://generativelanguage.googleapis.com/**", (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ candidates: [{ content: { parts: [{ text: recap }] } }] }) }));
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => window.ZM?.ready);
    await page.evaluate(async () => {
      localStorage.setItem("zminutes-ai-settings-v1", JSON.stringify({ provider: "gemini", model: "gemini-2.5-flash", keys: { gemini: "k" } }));
      await ZM.save("projects", { id: "p1", name: "Kho" });
      await ZM.save("meetings", { id: "m1", projectId: "p1", title: "Site review", note: "Pour Friday", stakeholders: [{ id: "s1", name: "Lan <lan@abc.vn>", role: "PM" }] });
    });
    await page.reload();
    await page.waitForFunction(() => window.ZM?.ready);
    await page.evaluate(() => ZM.open("m1", "summary"));
    await page.click("#generateSummaryBtn");
    await page.locator("#actionReview:not([hidden])").waitFor();
    assert.ok(!(await page.locator("#summaryOutput").textContent()).includes("ACTION_ITEMS_JSON"), "JSON is not shown in the recap");
    assert.match(await page.locator("#recapStatus").textContent(), /3 action items to review/);
    assert.equal(await page.locator(".action-review-row").count(), 3);
    assert.equal(await page.locator("#createActionTasksBtn").textContent(), "Create 3 tasks");
    // Untick one, assign an owner and date to another.
    await page.locator('.action-review-row:nth-child(3) input[type="checkbox"]').uncheck();
    await page.locator(".action-review-row:nth-child(2) .ar-owner").fill("Minh");
    await page.locator(".action-review-row:nth-child(2) .ar-due").fill("2026-12-12");
    assert.equal(await page.locator("#createActionTasksBtn").textContent(), "Create 2 tasks");
    await page.click("#createActionTasksBtn");
    await page.locator("#actionReview").waitFor({ state: "hidden" });
    const tasks = await page.evaluate(() => ZM.data.tasks.filter((t) => t.meetingId === "m1").map((t) => [t.title, t.due, t.projectId]).sort());
    assert.deepEqual(tasks, [["Book the crane — Minh", "2026-12-12", "p1"], ["Check rebar — Anh Đặng", "2026-12-10", "p1"]]);
    const states = await page.evaluate(() => ZM.data.meetings.find((m) => m.id === "m1").actionItems.map((x) => x.state).sort());
    assert.deepEqual(states, ["created", "created", "dismissed"]);

    // Regenerating offers nothing that is already a task or was dismissed.
    await page.click("#generateSummaryBtn");
    await page.waitForFunction(() => /Recap saved\.$/.test(document.querySelector("#recapStatus").textContent));
    assert.equal(await page.locator("#actionReview").isHidden(), true);
    assert.equal(await page.evaluate(() => ZM.data.tasks.filter((t) => t.meetingId === "m1").length), 2);

    // Copy recap: plain text with headings, bullets and open tasks.
    await page.click("#copyRecapBtn");
    await page.waitForFunction(() => /Recap copied/.test(document.querySelector("#appNotice").textContent));
    const clip = (await page.evaluate(() => navigator.clipboard.readText())).split(String.fromCharCode(13)).join(""); // Windows clipboard uses CRLF
    assert.match(clip, /^Site review\n/);
    assert.match(clip, /\nOVERVIEW\nPour on Friday\./);
    assert.match(clip, /\nTASKS\n☐ /);
    assert.ok(clip.includes("☐ Book the crane — Minh (2026-12-12)") && clip.includes("☐ Check rebar — Anh Đặng (2026-12-10)"));
    assert.equal(await page.evaluate(() => ZMActions.emails(ZM.current().stakeholders).join()), "lan@abc.vn");

    // Phone: the review rows fit without horizontal overflow.
    await page.evaluate(() => ZMActions.offer("m1", [{ title: "Phone item", owner: "", due: "" }]));
    await page.setViewportSize({ width: 375, height: 800 });
    await page.locator("#actionReview:not([hidden])").waitFor();
    assert.ok(await page.locator("#actionReview").evaluate((el) => el.scrollWidth <= el.clientWidth + 1), "no overflow on phone");
    await page.click("#dismissActionsBtn");
    await page.locator("#actionReview").waitFor({ state: "hidden" });
    assert.deepEqual(errors, []);
    console.log("PASS action items: review sheet, create tasks, no duplicates, dismiss, copy recap, phone layout");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
