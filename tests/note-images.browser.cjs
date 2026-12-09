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
// Pictures in Meeting notes and Notes: the Insert picture button is on
// screen at every width (it used to sit behind an invisible horizontal
// scroll), and pasting or dropping a picture stores it as a photo.
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
const inView = (sel) => {
  const b = document.querySelector(sel), bar = b?.closest(".zm-fmt");
  if (!b || !bar) return "missing";
  const r = b.getBoundingClientRect(), o = bar.getBoundingClientRect();
  return r.width > 0 && r.left >= o.left - 1 && r.right <= o.right + 1 && r.right <= innerWidth ? "ok" : `off-screen at ${Math.round(r.left)} (bar ${Math.round(o.left)}-${Math.round(o.right)})`;
};
// Fire a paste or drop carrying one PNG file at the editor.
const send = (args) => {
  const [sel, type, png] = args;
  const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
  const data = new DataTransfer();
  data.items.add(new File([bytes], "shot.png", { type: "image/png" }));
  const el = document.querySelector(sel);
  el.focus();
  const event = type === "paste" ? new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })
    : new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true });
  el.dispatchEvent(event);
};
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  const failures = [];
  try {
    for (const theme of ["default", "retro95", "terminal"])
      for (const [w, h] of [[1920, 1000], [1280, 800], [1024, 768], [800, 900], [390, 844]]) {
        const context = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: "block" });
        await context.addInitScript((t) => localStorage.setItem("zminutes-theme", t), theme);
        const page = await context.newPage();
        await page.goto(base);
        await page.waitForFunction(() => window.ZM?.ready);
        await page.evaluate(async () => { await ZM.save("meetings", { id: "m1", title: "Site walk" }); await ZM.open("m1", "note"); });
        await page.locator("#noteEditor .ProseMirror").waitFor();
        const where = await page.evaluate(inView, '#noteToolbar [data-fmt="image"]');
        if (where !== "ok") failures.push(`${theme} ${w}px Meeting notes picture button ${where}`);
        await context.close();
      }

    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => window.ZM?.ready);
    await page.evaluate(async () => { await ZM.save("meetings", { id: "m1", title: "Site walk" }); await ZM.open("m1", "note"); });
    const editor = page.locator("#noteEditor .ProseMirror");
    await editor.click();
    await page.keyboard.type("Crack near door");
    // Paste, then drop: two photos, both shown inline and stored as media.
    await page.evaluate(send, ["#noteEditor .ProseMirror", "paste", PNG]);
    await page.waitForFunction(() => ZM.current().photos.length === 1);
    await page.evaluate(send, ["#noteEditor .ProseMirror", "drop", PNG]);
    await page.waitForFunction(() => ZM.current().photos.length === 2);
    await page.evaluate(() => ZM.flush());
    await page.waitForFunction(() => [...document.querySelectorAll("#noteEditor img.note-inline-photo")].filter((i) => i.src.startsWith("blob:")).length === 2);
    const saved = await page.evaluate(() => {
      const m = ZM.current(), json = JSON.stringify(m.noteDoc);
      return { images: (json.match(/"meetingImage"/g) || []).length, dataUrl: json.includes("data:image"), text: json.includes("Crack near door"), media: m.photos.every((p) => p.mediaId) };
    });
    assert.deepEqual(saved, { images: 2, dataUrl: false, text: true, media: true });
    // The same picture is listed in Field notes.
    assert.equal(await page.evaluate(() => ZM.current().photos.length), 2);

    // Personal Notes: paste works there too.
    await page.locator("#personalNotesNav").click();
    await page.locator("#pnNew").click();
    await page.locator("#pnEditor .ProseMirror").click();
    await page.evaluate(send, ["#pnEditor .ProseMirror", "paste", PNG]);
    await page.waitForFunction(async () => (await ZMinutesPersonalStore.all())[0]?.value.photos.length === 1);
    await page.waitForFunction(() => document.querySelector("#pnEditor img.note-inline-photo")?.src.startsWith("blob:"));
    assert.deepEqual(errors, []);
    await context.close();

    if (failures.length) console.log(failures.join(String.fromCharCode(10)));
    assert.deepEqual(failures, []);
    console.log("PASS note images: picture button on screen at 390-1920 px in all themes; paste and drop store photos in Meeting notes and Notes");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
