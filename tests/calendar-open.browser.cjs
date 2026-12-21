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
// An upcoming Google Calendar event: Start Note creates the meeting once;
// afterwards the same row says "Open Note" and reopens that meeting (with
// what was saved in it) instead of creating a new one each time.
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    const d = new Date(Date.now() + 86400000), day = d.toISOString().slice(0, 10), day2 = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    const events = [
      { id: "gcal-1", source: "gcal", title: "Weekly site review", date: day, datetimeLocal: day + "T10:00", time: "10:00", attendees: [{ name: "Lan", role: "PM" }], agenda: ["Budget"] },
      { id: "gcal-2", source: "gcal", title: "Old style meeting", date: day, datetimeLocal: day + "T14:00", time: "14:00", attendees: [], agenda: [] },
      // A repeating .ics event: every occurrence has the same UID.
      { id: "ics-weekly", source: "ics", title: "Coursera", date: day, datetimeLocal: day + "T20:30", time: "20:30", attendees: [], agenda: [] },
      { id: "ics-weekly", source: "ics", title: "Coursera", date: day2, datetimeLocal: day2 + "T20:30", time: "20:30", attendees: [], agenda: [] },
    ];
    await context.addInitScript((list) => localStorage.setItem("zminutes-calendar-events-v1", JSON.stringify(list)), events);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => window.ZM?.ready);
    // A meeting started from gcal-2 by an older build (no link saved).
    // Older builds made a new blank copy on every click; the prepared one wins.
    await page.evaluate(async (day) => {
      await ZM.save("meetings", { id: "blank1", title: "Old style meeting", date: day + "T14:00" });
      await ZM.save("meetings", { id: "old", title: "Old style meeting", date: day + "T14:00", location: "Room 2", agenda: [{ id: "a1", text: "Prepared question" }] });
      await ZM.save("meetings", { id: "blank2", title: "Old style meeting", date: day + "T14:00" });
    }, day);
    // The Calendar's day view lists each event once; Notes opens or starts it.
    const showDay = (d) => page.evaluate(async (d) => { ZMPro.ui.calView = "day"; ZMPro.ui.calAnchor = d; await ZM.navigate("calendar"); }, d);
    const ev = (title) => page.locator(".agenda .ev", { hasText: title });
    await showDay(day);
    await ev("Weekly site review").waitFor({ state: "attached" });
    assert.equal(await ev("Weekly site review").getAttribute("data-kind"), "event");

    await ev("Weekly site review").dispatchEvent("click");
    await page.waitForFunction(() => ZM.meetingId && ZM.current()?.title === "Weekly site review");
    const first = await page.evaluate(() => ZM.meetingId);
    // Prepare it, save, leave.
    await page.evaluate(async () => { await ZM.updateMeeting(ZM.meetingId, { location: "Gate 3" }); await ZM.flush(); });
    await showDay(day);
    assert.equal(await ev("Weekly site review").getAttribute("data-kind"), "meeting");
    await ev("Weekly site review").dispatchEvent("click");
    await page.waitForFunction((id) => ZM.meetingId === id, first);
    assert.equal(await page.evaluate(() => ZM.current().location), "Gate 3");

    // The older, unlinked meeting is found and linked too.
    await showDay(day);
    assert.equal(await ev("Old style meeting").count(), 1, "blank copies from older builds are not listed beside the event");
    assert.equal(await ev("Old style meeting").getAttribute("data-id"), "old");
    await ev("Old style meeting").dispatchEvent("click");
    await page.waitForFunction(() => ZM.meetingId === "old");
    await page.evaluate(() => window.ZMCalendar.start("gcal-2"));
    await page.waitForFunction(() => ZM.meetingId === "old");
    assert.equal(await page.evaluate(() => ZM.current().calendarEventId), "gcal-2");
    const counts = await page.evaluate(() => ({
      review: ZM.data.meetings.filter((m) => m.title === "Weekly site review").length,
      old: ZM.data.meetings.filter((m) => m.title === "Old style meeting").length - 2, // the two blank copies stay
    }));
    assert.deepEqual(counts, { review: 1, old: 1 });
    // Repeating event: starting the first occurrence must not claim the next one.
    await showDay(day);
    await ev("Coursera").dispatchEvent("click");
    await page.waitForFunction(() => ZM.current()?.title === "Coursera");
    await showDay(day);
    assert.equal(await ev("Coursera").getAttribute("data-kind"), "meeting");
    await showDay(day2);
    assert.equal(await ev("Coursera").getAttribute("data-kind"), "event");

    // An own meeting that is not in the schedule is listed too.
    await page.evaluate(async (day) => { await ZM.save("meetings", { id: "own", title: "My own meeting", date: day + "T16:00" }); }, day);
    await showDay(day);
    assert.equal(await ev("My own meeting").getAttribute("data-id"), "own");
    assert.deepEqual(errors, []);
    console.log("PASS calendar: Notes on an event creates the meeting once, then reopens it (also meetings from older builds)");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
