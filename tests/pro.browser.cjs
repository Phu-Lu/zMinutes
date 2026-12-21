const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const root = path.resolve(__dirname, "..", "pro");
const types = { ".js": "text/javascript", ".css": "text/css" };
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  const file = path.resolve(root, "." + (name === "/" ? "/index.html" : name));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.setHeader("Content-Type", types[path.extname(file)] || "text/html; charset=utf-8");
    res.end(data);
  });
});
// zMinutes Pro preview: six screens, Quick Capture, one store driving every
// screen, extract → review → push, time-blocking, demo AI summary.
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port + "/";
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.goto(base + "#/home");
    await page.waitForSelector(".hero");

    // Every screen renders without errors or sideways scroll, desktop and phone.
    for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(vp);
      for (const r of ["home", "categories", "category/zebra", "project/p-poc", "tasks", "calendar", "notes", "settings"]) {
        await page.goto(base + "#/" + r);
        await page.waitForTimeout(50);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${r} overflows at ${vp.width}px`);
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // Quick Capture: @Category, #urgent, tomorrow.
    await page.goto(base + "#/home");
    await page.fill("#captureInput", "Send RFID quote v2 @Zebra #urgent tomorrow");
    await page.waitForSelector("#capturePop .tag.red");
    await page.press("#captureInput", "Enter");
    const added = await page.evaluate(() => ZMStore.all("tasks").find((t) => t.title === "Send RFID quote v2"));
    assert.equal(added.categoryId, "zebra");
    assert.equal(added.priority, "high");
    assert.equal(added.dueDate, await page.evaluate(() => ZMStore.addDays(ZMStore.today(), 1)));
    assert.equal(await page.evaluate(() => ZMStore.parseQuick("Check stock @NguyenWash").categoryId), "wash");

    // Ticking a task on Home updates Tasks (Done column) and the project.
    const urgentId = await page.locator("#view .focus-line [data-check]").first().getAttribute("data-check");
    await page.locator(`#view .focus-line [data-check="${urgentId}"]`).click();
    await page.goto(base + "#/tasks");
    await page.locator(`.kcol.done [data-drag="${urgentId}"]`).waitFor();

    // Project: extract from notes → review → drafts stay out of All Tasks → push.
    await page.goto(base + "#/project/p-poc");
    assert.match(await page.locator(".note-top select").inputValue(), /m-poc-test/);
    await page.click("text=Extract from notes");
    await page.waitForSelector(".review label");
    const n = await page.locator(".review label").count();
    assert.ok(n >= 2, "extraction found action lines");
    await page.click(".review [data-action='review-add']");
    const drafts = await page.evaluate(() => ZMStore.all("tasks").filter((t) => t.draft).length);
    assert.equal(drafts, n);
    assert.equal(await page.evaluate(() => ZMStore.tasks().filter((t) => t.draft).length), 0);
    await page.click("[data-action='push']");
    assert.equal(await page.evaluate(() => ZMStore.all("tasks").filter((t) => t.draft).length), 0);

    // Calendar: → puts an unscheduled task in a free weekday slot outside lunch.
    await page.goto(base + "#/calendar");
    const uid = await page.locator(".ucard [data-action='schedule']").first().getAttribute("data-id");
    await page.locator(".ucard [data-action='schedule']").first().click();
    const sched = await page.evaluate((id) => ZMStore.find("tasks", id), uid);
    assert.match(sched.scheduledTime, /^\d\d:\d\d-\d\d:\d\d$/);
    const [s] = sched.scheduledTime.split("-");
    assert.ok(s >= "08:00" && s < "18:00" && !(s >= "12:00" && s < "13:00"), "slot inside working hours, not lunch");
    assert.ok([1, 2, 3, 4, 5].includes(new Date(sched.scheduledDate + "T12:00").getDay()), "weekday");
    await page.locator(`.week [data-action='open-event'][data-id='${uid}']`).waitFor();

    // Notes hub: AI Summary fills the summary box from raw notes.
    await page.goto(base + "#/notes");
    await page.click(".filters [data-filter='pending']");
    await page.locator(".note-card").first().click();
    await page.click(".note-view [data-action='ai-summary']");
    await page.waitForSelector(".note-view .ai-line");

    // Kanban drag: To do → Waiting.
    await page.goto(base + "#/tasks");
    const card = page.locator(".kcol.todo .kcard").first();
    const dragId = await card.getAttribute("data-drag");
    await page.evaluate((id) => {
      const dt = new DataTransfer(), src = document.querySelector(`.kcard[data-drag="${id}"]`), dst = document.querySelector(".kcol.waiting");
      src.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt }));
      dst.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
      dst.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
    }, dragId);
    assert.equal(await page.evaluate((id) => ZMStore.find("tasks", id).status, dragId), "waiting");

    assert.deepEqual(errors, []);
    console.log("PASS zMinutes Pro preview: 6 screens × desktop/phone, quick capture, shared store, extract→push, time-blocking, AI summary, kanban drag");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
