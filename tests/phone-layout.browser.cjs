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
// Phone layout: no screen in any theme may be wider than the phone, so the
// page cannot be dragged sideways. Inner scrollers (format toolbar, tabs)
// are fine; the page itself must not scroll horizontally.
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  const failures = [];
  try {
    for (const theme of ["default", "retro95", "terminal"]) {
      for (const width of [360, 390]) {
        const context = await browser.newContext({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
        await context.addInitScript((t) => localStorage.setItem("zminutes-theme", t), theme);
        const page = await context.newPage();
        await page.goto(base);
        await page.waitForFunction(() => window.ZM?.ready);
        await page.evaluate(async () => {
          await ZM.save("projects", { id: "p1", name: "RFID với tên nhóm rất dài cho kho Bình Dương" });
          await ZM.save("meetings", { id: "m1", projectId: "p1", title: "Tính toán link budget UHF RFID cho cổng xuất nhập kho Bình Dương", location: "Kho Bình Dương", note: "Zebra FXR90 TX = 24,0 dBm, cáp LMR 12 m, anten AN440.", summary: "<h3>Overview</h3><p>OK</p>", stakeholders: [{ id: "s1", name: "Nguyễn Văn Một Tên Rất Dài <mot@example.com>", role: "Kỹ sư" }] });
          await ZMActions.offer("m1", [{ title: "Kiểm tra suy hao cáp LMR và đầu nối", owner: "Anh Đặng", due: "2026-12-12" }]);
        });
        const screens = {
          home: () => ZM.navigate("home"),
          calendar: () => ZM.navigate("calendar"),
          tasks: () => ZM.navigate("tasks"),
          "notes list": () => ZM.navigate("personal"),
          "meeting notes": () => ZM.open("m1", "note"),
          "meeting recap": () => ZM.open("m1", "summary"),
          "settings general": () => { ZM.navigate("settings"); ZM.settingsTab("general"); },
          "settings ai": () => { ZM.navigate("settings"); ZM.settingsTab("ai"); },
          "settings sync": () => { ZM.navigate("settings"); ZM.settingsTab("sync"); },
          "settings data": () => { ZM.navigate("settings"); ZM.settingsTab("data"); },
        };
        const check = async (name) => {
          await page.waitForTimeout(250);
          const r = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, w: document.documentElement.clientWidth }));
          if (r.doc > r.w + 1) failures.push(`${theme} ${width}px ${name}: page is ${r.doc}px wide`);
        };
        for (const [name, go] of Object.entries(screens)) {
          await page.evaluate(`(${go})()`);
          await check(name);
        }
        // A personal note opened in the editor (the reported case).
        await page.evaluate(() => ZM.navigate("personal"));
        await page.click("#pnNew");
        await page.locator("#pnGroupSelect").waitFor();
        await check("note editor");
        await context.close();
      }
    }
    assert.deepEqual(failures, []);
    console.log("PASS phone layout: no horizontal page scroll on 11 screens × 3 themes × 2 widths");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
