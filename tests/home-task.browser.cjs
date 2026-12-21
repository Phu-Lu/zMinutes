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
// Home → Today's focus: a row opens the task's details, where it can be
// edited or its meeting opened; the checkbox finishes it.
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => window.ZM?.ready);
    await page.evaluate(async () => {
      const t = ZM.today();
      await ZM.save("meetings", { id: "m1", title: "SE Bi-Weekly Meeting", date: "2026-12-01T09:00" });
      await ZM.save("tasks", { id: "t1", title: "Ask Kenny about RFD90", projectId: "inbox", meetingId: "m1", due: t, status: "in-progress" });
      await ZM.save("tasks", { id: "t2", title: "Performance review", projectId: "inbox", due: "", priority: "high", status: "in-progress" });
      await ZM.navigate("home");
    });
    const row = (title) => page.locator(".focus-line", { hasText: title });
    const dlg = page.locator("#modal");
    await row("Performance review").getByText("Performance review").click();
    await dlg.waitFor({ state: "visible" });
    assert.equal(await dlg.locator("[name=title]").inputValue(), "Performance review");
    await dlg.locator("[name=due]").fill("2026-12-20");
    await dlg.getByRole("button", { name: "Save" }).click();
    await dlg.waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => ZM.data.tasks.find((t) => t.id === "t2").due), "2026-12-20");

    // Ticking it on Home finishes it and drops it from the focus list.
    await row("Performance review").getByRole("checkbox").click();
    await page.waitForFunction(() => ZM.data.tasks.find((t) => t.id === "t2").status === "done");
    await page.waitForFunction(() => ![...document.querySelectorAll(".focus-line")].some((r) => r.textContent.includes("Performance review")));

    // A task from a meeting opens that meeting from its dialog.
    await row("Ask Kenny about RFD90").getByText("Ask Kenny about RFD90").click();
    await dlg.getByRole("button", { name: /Open meeting/ }).click();
    await page.waitForFunction(() => ZM.meetingId === "m1");
    assert.deepEqual(errors, []);
    console.log("PASS home tasks: focus row opens details, save, tick done, open meeting");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
