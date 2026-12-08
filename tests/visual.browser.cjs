// Visual regression for the CSS refactor and themes.
//   node tests/visual.browser.cjs baseline   -> saves reference screenshots
//   node tests/visual.browser.cjs compare    -> compares against them
//   ZMINUTES_THEME=retro95 node tests/visual.browser.cjs shots  -> screenshots only
const { chromium } = require("@playwright/test");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const mode = process.argv[2] || "compare";
const theme = process.env.ZMINUTES_THEME || "";
const root = path.resolve(__dirname, "..");
const dir = path.join(root, "test-results", "visual");
const refDir = path.join(dir, "baseline");
const outDir = path.join(dir, mode === "baseline" ? "baseline" : theme || "current");
fs.mkdirSync(outDir, { recursive: true });

const types = { ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  const file = path.resolve(root, "." + (pathname === "/" ? "/index.html" : pathname));
  if (!file.startsWith(root + path.sep)) return res.writeHead(403), res.end();
  fs.readFile(file, (error, data) => {
    res.statusCode = error ? 404 : 200;
    res.setHeader("Content-Type", types[path.extname(file)] || "text/html");
    res.end(error ? "Missing" : data);
  });
});

const screens = [
  ["home", async (p) => p.evaluate(() => ZM.navigate("home"))],
  ["meeting", async (p) => p.evaluate(() => ZM.open("vis-meeting", "note"))],
  ["notes", async (p) => p.evaluate(() => ZM.navigate("personal"))],
  ["calendar", async (p) => p.evaluate(() => { ZM.day = "2026-12-09"; return ZM.navigate("calendar"); })],
  ["tasks", async (p) => p.evaluate(() => ZM.navigate("tasks"))],
  ["settings", async (p) => p.evaluate(() => ZM.navigate("settings"))],
];

async function seed(page) {
  await page.evaluate(async () => {
    const doc = { type: "doc", content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Decisions" }] },
      { type: "paragraph", content: [{ type: "text", text: "Ship the " }, { type: "text", marks: [{ type: "bold" }], text: "pilot" }, { type: "text", text: " next week." }] },
      { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Battery program" }] }] }] },
    ] };
    await ZM.save("projects", { id: "vis-proj", name: "SE Bi-Weekly Meeting", color: "#7360f2" });
    await ZM.save("meetings", { id: "vis-meeting", projectId: "vis-proj", title: "Chervon follow-up", date: "2026-12-09T10:00", location: "Room 3",
      noteDoc: doc, agenda: [{ id: "a1", text: "Device list", note: "", done: false }], stakeholders: [{ id: "s1", name: "Kenny", role: "Sales", status: "invited" }] });
    await ZM.save("tasks", { id: "vis-task", projectId: "vis-proj", title: "Send device list", due: "2026-12-10", status: "in-progress" });
    localStorage.setItem("zminutes-calendar-events-v1", JSON.stringify([{ id: "vis-ev", source: "gcal", title: "Coursera learning time", date: "2099-01-01", datetimeLocal: "2099-01-01T20:30", time: "08:30 PM", attendees: [], agenda: [] }]));
  });
}

async function diff(page, a, b) {
  return page.evaluate(async ([a, b]) => {
    const load = (src) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = src; });
    const [x, y] = await Promise.all([load(a), load(b)]);
    if (x.width !== y.width || x.height !== y.height) return { size: [x.width, x.height, y.width, y.height], ratio: 1 };
    const c = new OffscreenCanvas(x.width, x.height), g = c.getContext("2d");
    g.drawImage(x, 0, 0); const da = g.getImageData(0, 0, x.width, x.height).data;
    g.drawImage(y, 0, 0); const db = g.getImageData(0, 0, x.width, x.height).data;
    let bad = 0;
    for (let i = 0; i < da.length; i += 4)
      if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 24) bad++;
    return { ratio: bad / (x.width * x.height) };
  }, [a, b]);
}

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({
    headless: true,
    ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}),
  });
  const failures = [];
  try {
    for (const [label, viewport] of [["desktop", { width: 1366, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
      const context = await browser.newContext({ viewport, timezoneId: "Asia/Ho_Chi_Minh", locale: "en-US" });
      await context.addInitScript((t) => { if (t) localStorage.setItem("zminutes-theme", t); }, theme);
      await context.route(/googleapis\.com|accounts\.google\.com/, (r) => r.abort());
      const page = await context.newPage();
      await page.clock.install({ time: new Date("2026-12-08T09:00:00+07:00") });
      await page.goto(base);
      await page.waitForFunction(() => window.ZM?.ready);
      await seed(page);
      await page.reload();
      await page.waitForFunction(() => window.ZM?.ready);
      await page.addStyleTag({ content: "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}" });
      for (const [name, go] of screens) {
        await go(page);
        await page.evaluate(() => ZM.nav?.(false));
        await page.waitForTimeout(400);
        const file = path.join(outDir, `${name}-${label}.png`);
        await page.screenshot({ path: file, fullPage: true });
        if (mode === "compare") {
          const ref = path.join(refDir, `${name}-${label}.png`);
          if (!fs.existsSync(ref)) { failures.push(`${name}-${label}: no baseline`); continue; }
          const toUrl = (f) => "data:image/png;base64," + fs.readFileSync(f).toString("base64");
          const r = await diff(page, toUrl(ref), toUrl(file));
          const pct = (r.ratio * 100).toFixed(2);
          console.log(`${name}-${label}: ${pct}% pixels differ${r.size ? " (size " + r.size.join("x") + ")" : ""}`);
          if (r.ratio > 0.005) failures.push(`${name}-${label} ${pct}%`);
        }
      }
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  if (mode === "compare" && failures.length) {
    console.error("VISUAL DIFF:", failures.join(", "));
    process.exitCode = 1;
  } else console.log(mode === "compare" ? "PASS: visual match" : "Saved screenshots to " + outDir);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
