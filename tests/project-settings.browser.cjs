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
// Every button in a project's header works from the project page itself and
// with a meeting open: Project settings renames, the others do their own job.
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  try {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const context = await browser.newContext({ viewport, serviceWorkers: "block" });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(base);
      await page.waitForFunction(() => window.ZM?.ready);
      await page.evaluate(async () => {
        await ZM.save("projects", { id: "p1", name: "Old name", color: "#0078d4" });
        await ZM.save("meetings", { id: "m1", projectId: "p1", title: "Kickoff" });
      });
      const button = (action, extra = "") => page.locator(`.ws-title [data-action="${action}"][data-project]${extra}`).locator("visible=true");
      const rename = async (id, name) => {
        await button("edit-project").click();
        await page.locator("#modal[open] [name=name]").fill(name);
        await page.locator("#modal .btn.primary").click();
        await page.waitForFunction(([id, name]) => ZM.data.projects.find((p) => p.id === id).name === name && !document.getElementById("modal").open, [id, name]);
        assert.match(await page.locator(".ws-title").locator("visible=true").textContent(), new RegExp(name));
      };
      await page.evaluate(() => ZM.navigate("project", "p1"));
      await rename("p1", "Renamed from page");
      await page.evaluate(() => ZM.open("m1"));
      await rename("p1", "Renamed in meeting");
      await page.evaluate(() => ZM.navigate("project", "inbox"));
      await rename("inbox", "My workspace");

      // The neighbours carry data-project too.
      for (const section of ["field", "files"]) {
        await page.evaluate(() => ZM.navigate("project", "p1"));
        await button("go-legacy", `[data-section="${section}"]`).click();
        await page.waitForFunction((s) => ZM.section === s && ZM.project === "p1", section);
      }
      await page.evaluate(() => ZM.navigate("project", "p1"));
      await page.locator('#proView [data-action="new-meeting"]').first().click();
      await page.waitForFunction(() => document.querySelector("dialog[open]") || ZM.meetingId);
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log("PASS project settings: rename from the project page, in a meeting and for Personal Workspace; Field notes, Files and New meeting buttons");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
