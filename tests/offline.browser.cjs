// The installed app must open and work with no network (service worker cache).
// Served on a non-localhost name so the production caching path is exercised.
const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const types = { ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  const file = path.resolve(root, "." + (pathname === "/" ? "/index.html" : pathname));
  if (!file.startsWith(root + path.sep)) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(file, (error, data) => {
    res.statusCode = error ? 404 : 200;
    res.setHeader("Content-Type", types[path.extname(file)] || "text/html");
    res.end(error ? "Missing" : data);
  });
});

(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port, base = `http://zminutes.test:${port}`;
  const browser = await chromium.launch({
    headless: true,
    args: [`--host-resolver-rules=MAP zminutes.test 127.0.0.1`, `--unsafely-treat-insecure-origin-as-secure=${base}`],
    ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}),
  });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.route(/googleapis\.com|accounts\.google\.com/, (route) => route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto(base + "/");
    await page.waitForFunction(() => window.ZM?.ready);
    await page.evaluate(() => (window.__sameDocument = true));
    // First install: the worker takes control without reloading the page.
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 });
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => window.__sameDocument), true, "first install must not reload the page");

    await page.evaluate(() =>
      ZM.save("meetings", { id: "offline-1", projectId: "inbox", title: "Offline check", date: "2026-12-09T09:00" }),
    );

    // Airplane mode: the app still opens, shows the meeting, and saves edits.
    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => window.ZM?.ready, null, { timeout: 30000 });
    assert.ok(await page.evaluate(() => ZM.data.meetings.some((m) => m.id === "offline-1")), "meeting available offline");
    await page.evaluate(async () => {
      const m = ZM.data.meetings.find((x) => x.id === "offline-1");
      await ZM.save("meetings", { ...m, title: "Offline check (edited)" });
    });
    await page.reload();
    await page.waitForFunction(() => window.ZM?.ready, null, { timeout: 30000 });
    assert.equal(await page.evaluate(() => ZM.data.meetings.find((m) => m.id === "offline-1")?.title), "Offline check (edited)");
    assert.ok(await page.evaluate(() => !!window.ZMinutesTiptap && !!window.ZMinutesToolbar), "editor bundle loaded from cache");

    await context.setOffline(false);
    assert.deepEqual(errors, [], "no page errors");
    console.log("PASS: first install without reload, app opens offline, offline edits persist");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
