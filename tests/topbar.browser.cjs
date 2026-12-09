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
// Laptop/desktop top bar: Sync, its status, Search, New meeting and More
// never overlap or get squeezed, and the bar never overflows the window;
// the breadcrumb shortens instead.
const measure = () => {
  const ids = ["menuBtn", "backBtn", "crumbs", "syncBtn", "syncTopStatus", "searchBtn", "newMeetingBtn"];
  const els = [...ids.map((id) => document.getElementById(id)), document.querySelector(".top-more > summary")]
    .filter((e) => e && e.getBoundingClientRect().width > 0 && getComputedStyle(e).display !== "none");
  const bad = [];
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
    const a = els[i].getBoundingClientRect(), b = els[j].getBoundingClientRect();
    if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push(`${els[i].id || "more"} overlaps ${els[j].id || "more"}`);
  }
  for (const e of els) if (e.id !== "crumbs" && e.scrollWidth > e.clientWidth + 1) bad.push(`${e.id || "more"} squeezed`);
  const W = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > W + 1) bad.push("page wider than window");
  if (document.getElementById("crumbs").getBoundingClientRect().width < 120) bad.push("breadcrumb too narrow");
  return bad;
};
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  const failures = [];
  try {
    for (const theme of ["default", "retro95", "terminal"]) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" });
      await context.addInitScript((t) => localStorage.setItem("zminutes-theme", t), theme);
      const page = await context.newPage();
      await page.goto(base);
      await page.waitForFunction(() => window.ZM?.ready);
      await page.evaluate(async () => {
        await ZM.save("projects", { id: "p1", name: "IQ Foresight Zebra RFID" });
        await ZM.save("meetings", { id: "m1", projectId: "p1", title: "Tính toán link budget UHF RFID cho cổng xuất nhập kho" });
        await ZM.open("m1", "note");
      });
      for (const width of [800, 900, 1024, 1100, 1180, 1280, 1366, 1440, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        for (const status of ["Synced 10:42", "Changes to sync", "Offline · saved locally", "Loading Google sign-in…", "Review sync conflicts"]) {
          await page.evaluate((text) => { const s = document.getElementById("syncTopStatus"); s.hidden = false; s.textContent = text; s.dataset.state = "success"; }, status);
          await page.waitForTimeout(50);
          for (const problem of await page.evaluate(measure)) failures.push(`${theme} ${width}px "${status}": ${problem}`);
        }
      }
      await context.close();
    }
    if (failures.length) console.log(failures.join(String.fromCharCode(10)));
    assert.deepEqual(failures, []);
    console.log("PASS top bar: no overlap or squeezing at 800–1920 px in all themes");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
