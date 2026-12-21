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
// Google Calendar on Home: Sync button pulls events and Home redraws at once
// (today's meetings + Coming up), the last-sync time shows, reminders toggle,
// and a valid sign-in from this session syncs quietly on start (no popup).
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });
    const pad = (n) => String(n).padStart(2, "0");
    const at = (days, h) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, 0, 0, 0); return d.toISOString(); };
    let calls = 0;
    await context.route("https://www.googleapis.com/calendar/**", async (route) => {
      calls++;
      await route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [
        { id: "e1", summary: "Dock door pilot", start: { dateTime: at(0, 23) }, end: { dateTime: at(0, 23) } },
        { id: "e2", summary: "Zebra quarterly review", start: { dateTime: at(2, 10) }, hangoutLink: "https://meet.google.com/abc-defg-hij" },
      ] }) });
    });
    await context.route("https://accounts.google.com/**", (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
    // A Google sign-in from earlier in this session (token still valid).
    await context.addInitScript(() => {
      sessionStorage.setItem("zminutes-gcal-token-v1", "test-token");
      sessionStorage.setItem("zminutes-gcal-token-exp-v1", String(Date.now() + 3600000));
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => window.ZM?.ready);

    // Quiet sync on start: no click, Home shows the events.
    await page.waitForFunction(() => /Dock door pilot/.test(document.querySelector(".home-grid")?.textContent || ""), null, { timeout: 10000 });
    assert.equal(calls, 1);
    const home = await page.locator(".home-grid").textContent();
    assert.match(home, /Coming up/);
    assert.match(home, /Zebra quarterly review/);
    assert.match(home, /Synced just now/);

    // The Sync button syncs again and says so.
    await page.click('.home-grid [data-action="gcal-sync"]');
    await page.waitForFunction(() => /Synced 2 upcoming event/.test(document.body.textContent));
    assert.equal(calls, 2);

    // Reminders toggle.
    const before = await page.locator('[data-action="cal-alerts"]').getAttribute("aria-pressed");
    await page.click('[data-action="cal-alerts"]');
    await page.waitForFunction((b) => document.querySelector('[data-action="cal-alerts"]')?.getAttribute("aria-pressed") !== b, before);

    // Calendar page has the same controls.
    await page.evaluate(() => ZM.navigate("calendar"));
    assert.equal(await page.locator('.cal-tools [data-action="gcal-sync"]').count(), 1);
    assert.deepEqual(errors, []);
    console.log("PASS calendar sync: quiet sync on start, Home redraws with today + Coming up, Sync button, last-sync time, reminders toggle");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
