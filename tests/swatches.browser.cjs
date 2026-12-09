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
// The Text color and Highlight popovers show each swatch in its own colour in
// every theme (Retro 95 used to paint them all button-grey).
const hexToRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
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
        await ZM.save("meetings", { id: "m1", title: "Swatches" });
        await ZM.open("m1", "note");
      });
      for (const menu of ["colorMenu", "highlightMenu"]) {
        await page.locator(`#noteToolbar [data-fmt="${menu}"]`).click();
        await page.locator(".zm-fmt-pop .zm-fmt-sw").first().waitFor();
        const swatches = await page.$$eval(".zm-fmt-pop .zm-fmt-sw", (els) => els.map((e) => ({ hex: e.title, bg: getComputedStyle(e).backgroundColor })));
        assert.ok(swatches.length >= 5, `${theme} ${menu}: swatches missing`);
        for (const { hex, bg } of swatches) if (bg !== hexToRgb(hex)) failures.push(`${theme} ${menu}: ${hex} shows ${bg}`);
        await page.keyboard.press("Escape");
        await page.locator("body").click({ position: { x: 5, y: 790 } });
      }
      await context.close();
    }
    if (failures.length) console.log(failures.join(String.fromCharCode(10)));
    assert.deepEqual(failures, []);
    console.log("PASS swatches: Text color and Highlight show their colours in all themes");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
