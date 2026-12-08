// Theme switch: Settings → Appearance applies instantly, swaps the icon set,
// survives a reload (applied before first paint) and returns to Default cleanly.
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
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => window.ZM?.ready);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme ?? "default"), "default");
    await page.evaluate(() => ZM.navigate("settings"));
    assert.equal(await page.locator("#themePicker [data-theme-choice]").count(), 3);
    assert.equal(await page.locator('[data-theme-choice="default"]').getAttribute("aria-pressed"), "true");

    for (const theme of ["retro95", "terminal"]) {
      await page.locator(`[data-theme-choice="${theme}"]`).click();
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme);
      assert.equal(await page.evaluate(() => localStorage.getItem("zminutes-theme")), theme);
      assert.equal(await page.locator(`[data-theme-choice="${theme}"]`).getAttribute("aria-pressed"), "true");
      const pixel = await page.locator("#sidebar .pixel-icon").count();
      if (theme === "retro95") assert.ok(pixel >= 5, "Retro 95 must use its pixel icon set");
      else assert.equal(pixel, 0, "Terminal must use the stroke icon set");
      // Readable body text: compare text and page colours.
      const contrast = await page.evaluate(() => {
        const rgb = (c) => c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
        const lum = (c) => { const [r, g, b] = rgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const text = document.querySelector(".settings-card > p"), card = text.parentElement;
        const fg = lum(getComputedStyle(text).color), bg = lum(getComputedStyle(card).backgroundColor);
        return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
      });
      assert.ok(contrast >= 4.5, `${theme}: card text contrast ${contrast.toFixed(2)} below 4.5`);
      await page.reload();
      await page.waitForFunction(() => window.ZM?.ready);
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme, `${theme} must survive reload`);
      await page.evaluate(() => ZM.navigate("settings"));
    }
    await page.locator('[data-theme-choice="default"]').click();
    assert.equal(await page.evaluate(() => document.documentElement.hasAttribute("data-theme")), false);
    assert.equal(await page.evaluate(() => localStorage.getItem("zminutes-theme")), null);
    assert.equal(await page.locator("#sidebar .pixel-icon").count(), 0);
    assert.deepEqual(errors, []);
    console.log("PASS: theme picker switches Default / Retro 95 / Terminal, swaps icons, keeps contrast and survives reload");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
