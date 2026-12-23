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
// Google Calendar on Home: Sync button pulls events and Home redraws at once
// (today's meetings + Coming up), the last-sync time shows, reminders toggle,
// Two-way Google Calendar on the Calendar page, against a small in-memory Google Calendar:
// drag to add, move and resize; guests and permissions; tasks as busy blocks; changes made in Google.
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  const pad = (n) => String(n).padStart(2, "0");
  const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const day = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
  // Next week, so every day is in the future whatever today is.
  const monday = day(7 - ((new Date().getDay() + 6) % 7)), D = (i) => { const d = new Date(monday); d.setDate(d.getDate() + i); return key(d); };
  const iso = (date, hm) => new Date(`${date}T${hm}:00`).toISOString();
  const local = (s) => { const d = new Date(s); return `${key(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const span = (e) => `${local(e.start.dateTime)}-${local(e.end.dateTime).slice(11)}`;
  const me = { email: "me@example.com", self: true };
  const store = new Map(), log = [];
  const put = (id, summary, date, a, b, extra = {}) => store.set(id, { id, status: "confirmed", summary, organizer: me, start: { dateTime: iso(date, a) }, end: { dateTime: iso(date, b) }, ...extra });
  put("solo", "Site survey", D(0), "09:00", "10:30");
  put("guests", "Zebra review", D(1), "09:00", "10:00", { attendees: [{ ...me }, { email: "lan@example.com" }] });
  put("theirs", "Company townhall", D(2), "09:00", "10:00", { organizer: { email: "boss@example.com" } });
  put("late", "Evening call", D(3), "20:00", "21:00");
  store.set("holiday", { id: "holiday", status: "confirmed", summary: "Public holiday", organizer: me, start: { date: D(4) }, end: { date: D(4) } });
  let failNext = 0;
  const handle = async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    const id = decodeURIComponent(url.pathname.split("/events")[1] || "").slice(1), body = req.postDataJSON?.() || {};
    const reply = (status, json) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: status === 204 ? "" : JSON.stringify(json || {}) });
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (method !== "GET") {
      log.push({ method, id, notify: url.searchParams.get("sendUpdates"), body });
      if (failNext) { const s = failNext; failNext = 0; return reply(s); }
    }
    if (method === "GET" && !id) return reply(200, { items: [...store.values()].filter((e) => e.status !== "cancelled") });
    if (method === "POST") {
      const newId = body.id || "g" + store.size;
      if (store.has(newId)) return reply(409);
      store.set(newId, { status: "confirmed", organizer: me, ...body, id: newId });
      return reply(200, store.get(newId));
    }
    if (!store.has(id)) return reply(404);
    if (method === "PATCH") store.set(id, { ...store.get(id), ...body });
    if (method === "DELETE") { store.get(id).status = "cancelled"; return reply(204); }
    return reply(200, store.get(id));
  };
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, serviceWorkers: "block" });
    await context.route("https://www.googleapis.com/calendar/**", handle);
    // Google sign-in: grants what is asked, and remembers it was asked.
    await context.route("https://accounts.google.com/**", (route) => route.fulfill({ contentType: "text/javascript", body: `
      window.signIns = [];
      window.google = { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: () => { signIns.push(o.scope); o.callback({ access_token: "write-token", expires_in: 3600, scope: o.scope }); } }) } } };` }));
    // A sign-in left by the older, read-only build.
    await context.addInitScript(() => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      sessionStorage.setItem("zminutes-gcal-token-v1", "read-token");
      sessionStorage.setItem("zminutes-gcal-token-exp-v1", String(Date.now() + 3600000));
      localStorage.setItem("test-client", "1234-abc.apps.googleusercontent.com");
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => { errors.push("native dialog: " + d.message()); d.dismiss(); });
    await page.goto(base);
    await page.waitForFunction(() => window.ZM?.ready && window.google && JSON.parse(localStorage.getItem("zminutes-calendar-events-v1") || "[]").length === 5);
    const show = async (d = D(0)) => { await page.evaluate(async (d) => { ZMPro.ui.calView = "week"; ZMPro.ui.calAnchor = d; await ZM.navigate("calendar"); }, d); await page.evaluate(() => document.querySelector(".week").scrollIntoView({ block: "center", behavior: "instant" })); };
    const evt = (title) => page.locator(".week .ev", { hasText: title });
    const at = (date, hm) => page.evaluate(([date, hm]) => {
      const c = document.querySelector(`.week .col[data-day="${date}"]`), r = c.getBoundingClientRect();
      const [h, m] = hm.split(":").map(Number), first = parseInt(document.querySelector(".week .hour").textContent, 10);
      return [r.left + r.width / 2, r.top + (h - first + m / 60) * 64];
    }, [date, hm]);
    const drag = async (from, to, { hold = false } = {}) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 }); await page.mouse.move(...to, { steps: 4 }); if (!hold) await page.mouse.up(); };
    const until = async (fn, what) => { for (let i = 0; i < 100; i++) { if (await fn()) return; await page.waitForTimeout(50); } throw new Error("Timed out: " + what); };
    const toastHas = (t) => page.waitForFunction((t) => document.getElementById("toast").textContent.includes(t), t);

    // Real lengths, evening events on the grid, all-day events in their own row.
    await show();
    assert.match(await evt("Site survey").textContent(), /09:00–10:30/);
    assert.match(await evt("Evening call").textContent(), /20:00–21:00/);
    assert.equal(await page.locator(".week .ad .ev", { hasText: "Public holiday" }).count(), 1);
    assert.equal(await page.locator(".week .col .ev", { hasText: "Public holiday" }).count(), 0);

    // Move a Google event to another day: asks for the write permission once, keeps its length.
    await drag(await at(D(0), "09:30"), await at(D(1), "14:30"));
    await until(() => span(store.get("solo")) === `${D(1)}T14:00-15:30`, "move");
    assert.deepEqual(await page.evaluate(() => signIns), ["https://www.googleapis.com/auth/calendar.events"]);
    assert.equal(log.at(-1).notify, "none");
    await toastHas("Google updated");
    assert.equal(await page.evaluate(() => ZM.meetingId), null, "dropping an event must not open it");

    // Resize by the bottom edge.
    const end = await at(D(1), "15:30");
    await drag([end[0], end[1] - 7], await at(D(1), "16:15"));
    await until(() => span(store.get("solo")) === `${D(1)}T14:00-16:15`, "resize");
    await page.waitForFunction(() => !document.querySelector(".ev-ghost"));

    // Escape gives up a drag; someone else's event stays put and says why.
    let writes = log.length;
    await drag(await at(D(1), "14:30"), await at(D(3), "11:00"), { hold: true });
    assert.equal(await page.locator(".ev-ghost").count(), 1);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await drag(await at(D(2), "09:30"), await at(D(3), "11:00"));
    await toastHas("Only the organizer");
    assert.equal(log.length, writes);
    assert.equal(await page.evaluate(() => ZM.meetingId), null);

    // Guests: asked first. Cancel changes nothing, then "email guests" tells Google to send it.
    await drag(await at(D(1), "09:30"), await at(D(1), "11:30"));
    await page.click("#modal [value='cancel']");
    await page.waitForFunction(() => !document.querySelector(".ev-ghost"));
    assert.equal(log.length, writes);
    await drag(await at(D(1), "09:30"), await at(D(1), "11:30"));
    await page.click("#modal [value='all']");
    await until(() => span(store.get("guests")) === `${D(1)}T11:00-12:00`, "guest move");
    assert.equal(log.at(-1).notify, "all");
    await toastHas("Google updated");

    // Google refuses: nothing moves here.
    failNext = 403;
    await drag(await at(D(1), "14:30"), await at(D(4), "14:30"));
    await page.waitForFunction(() => /did not allow this change/.test(document.body.textContent));
    assert.equal(span(store.get("solo")), `${D(1)}T14:00-16:15`);
    await page.waitForFunction(() => !document.querySelector(".ev-ghost"));

    // Drag on an empty slot: a meeting here and in Google, linked, shown once.
    await drag(await at(D(2), "13:00"), await at(D(2), "14:45"));
    await page.fill("#modal [name='title']", "Kickoff ACME");
    await page.click("#modal [value='save']");
    assert.equal(await page.evaluate(() => document.getElementById("modal").open), true, "meeting or task must be chosen");
    await page.check("#modal [name='kind'][value='meeting']");
    await page.check("#modal [name='google']");
    await page.click("#modal [value='save']");
    await page.waitForFunction(() => ZM.data.meetings.some((m) => m.title === "Kickoff ACME"));
    const made = await page.evaluate(() => ZM.data.meetings.find((m) => m.title === "Kickoff ACME"));
    assert.equal(made.date, `${D(2)}T13:00`);
    assert.equal(made.durationMin, 105);
    assert.equal(span(store.get(made.calendarEventId)), `${D(2)}T13:00-14:45`);
    assert.equal(await evt("Kickoff ACME").count(), 1);

    // Move it to another day: notes and Google move together, still one entry.
    await drag(await at(D(2), "13:30"), await at(D(3), "10:30"));
    await until(() => span(store.get(made.calendarEventId)) === `${D(3)}T10:00-11:45`, "linked move");
    await page.waitForFunction(([id, d]) => ZM.data.meetings.find((m) => m.id === id).date === d, [made.id, `${D(3)}T10:00`]);
    assert.equal(await evt("Kickoff ACME").count(), 1);

    // A meeting only in zMinutes stays out of Google, and its length is kept.
    await page.mouse.click(...(await at(D(4), "09:10")));
    await page.fill("#modal [name='title']", "Private prep");
    await page.check("#modal [name='kind'][value='meeting']");
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + "/kind.png" });
    await page.uncheck("#modal [name='google']");
    writes = log.length;
    await page.press("#modal [name='title']", "Enter"); // Enter saves the form, it does not cancel it
    await evt("Private prep").waitFor();
    await drag(await at(D(4), "09:30"), await at(D(4), "13:30"));
    await page.waitForFunction((d) => ZM.data.meetings.find((m) => m.title === "Private prep").date === d, `${D(4)}T13:00`);
    assert.equal(log.length, writes);

    // Work added as a meeting becomes a task in the same slot; its own Google event goes.
    await page.mouse.click(...(await at(D(4), "15:10")));
    await page.fill("#modal [name='title']", "Write post");
    await page.check("#modal [name='kind'][value='meeting']");
    await page.check("#modal [name='google']");
    await page.click("#modal [value='save']");
    await page.waitForFunction(() => ZM.data.meetings.some((m) => m.title === "Write post"));
    const post = await page.evaluate(() => ZM.data.meetings.find((m) => m.title === "Write post"));
    await evt("Write post").hover();
    await evt("Write post").locator(".ev-edit").click();
    failNext = 500;
    await page.click('#modal [data-modal-action="task"]');
    await page.click("#modal [value='ok']");
    await until(() => !failNext, "Google refused");
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => ZM.data.tasks.some((t) => t.title === "Write post") || !ZM.data.meetings.some((m) => m.title === "Write post")), false, "a failure in Google changes nothing");
    await page.evaluate((id) => ZM.navigate("project", ZM.data.meetings.find((m) => m.id === id).projectId), post.id);
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + "/sessions.png" });
    await page.locator(".session", { hasText: "Write post" }).locator(".to-task").click();
    await page.click("#modal [value='ok']");
    await page.waitForFunction(() => ZM.data.tasks.some((t) => t.title === "Write post") && !ZM.data.meetings.some((m) => m.title === "Write post"));
    const made2 = await page.evaluate(() => ZM.data.tasks.find((t) => t.title === "Write post"));
    assert.deepEqual([made2.projectId, made2.due, made2.scheduledDate, made2.scheduledTime, made2.meetingId], [post.projectId, D(4), D(4), "15:00-16:00", ""]);
    assert.equal(store.get(post.calendarEventId).status, "cancelled");
    // One with notes stays, and the task links to it.
    await page.evaluate(() => ZM.save("meetings", { id: "noted", title: "Has notes", note: "Keep me", projectId: "inbox" }));
    // A project without tasks: its card and page lead to the first one; empty meetings convert together.
    await page.evaluate(async (d) => {
      await ZM.save("projects", { id: "posts", name: "Notion Post" });
      await ZM.save("meetings", { id: "a", projectId: "posts", title: "Post A", date: d + "T10:20" });
      await ZM.save("meetings", { id: "b", projectId: "posts", title: "Post B", date: d + "T13:00", durationMin: 30 });
      await ZM.save("meetings", { id: "c", projectId: "posts", title: "Real call", date: d + "T15:00", location: "https://meet.google.com/abc-defg-hij" });
      ZMPro.ui.catTab = "all"; ZM.proCategory = "none";
      await ZM.navigate("category");
    }, D(4));
    await page.locator(".proj-card", { hasText: "Notion Post" }).locator(".card-add").click();
    assert.equal(await page.inputValue("#modal [name=projectId]"), "posts");
    assert.equal(await page.evaluate(() => ZM.section), "category", "the card itself does not open");
    await page.click("#modal [value=cancel]");
    await page.evaluate(() => ZM.navigate("project", "posts"));
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + "/empty.png" });
    await page.click('[data-action="meetings-to-tasks"]');
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + "/bulk.png" });
    await page.click("#modal .btn.primary");
    await page.waitForFunction(() => ZM.data.tasks.filter((t) => t.projectId === "posts").length === 2 && ZM.data.meetings.filter((m) => m.projectId === "posts").length === 1);
    assert.deepEqual(await page.evaluate(() => ZM.data.tasks.filter((t) => t.projectId === "posts").map((t) => t.title + " " + t.scheduledTime).sort()), ["Post A 10:20-11:20", "Post B 13:00-13:30"]);
    assert.equal(await page.evaluate(() => ZM.data.meetings.some((m) => m.id === "c")), true, "a meeting with a link is not ticked");
    await page.evaluate(async () => { for (const t of ZM.data.tasks.filter((t) => t.projectId === "posts")) await ZM.save("tasks", { ...t, scheduledDate: "", scheduledTime: "", due: "" }); await ZM.save("meetings", { ...ZM.data.meetings.find((m) => m.id === "c"), date: "" }); });
    await page.evaluate(() => ZM.navigate("project", "inbox"));
    await page.locator(".session", { hasText: "Has notes" }).locator(".to-task").click();
    await page.click("#modal [value='ok']");
    await page.waitForFunction(() => ZM.data.tasks.some((t) => t.title === "Has notes" && t.meetingId === "noted"));
    assert.equal(await page.evaluate(() => ZM.data.meetings.find((m) => m.id === "noted").note), "Keep me");
    await show();

    // Edit: wrong times are refused; title and time go to Google.
    await evt("Kickoff ACME").hover();
    await evt("Kickoff ACME").locator(".ev-edit").click();
    await page.fill("#modal [name='to']", "09:00");
    await page.click("#modal [value='save']");
    await page.waitForFunction(() => /end time must be after/.test(document.querySelector("#modal .modal-error")?.textContent));
    await page.fill("#modal [name='title']", "Kickoff ACME v2");
    await page.fill("#modal [name='to']", "12:00");
    await page.click("#modal [value='save']");
    await until(() => store.get(made.calendarEventId).summary === "Kickoff ACME v2", "edit");
    assert.equal(span(store.get(made.calendarEventId)), `${D(3)}T10:00-12:00`);

    // Moved in Google: the linked meeting follows at the next sync.
    Object.assign(store.get(made.calendarEventId), { start: { dateTime: iso(D(0), "16:00") }, end: { dateTime: iso(D(0), "17:00") } });
    await show();
    await page.click('.cal-tools [data-action="gcal-sync"]');
    await page.waitForFunction(([id, d]) => { const m = ZM.data.meetings.find((m) => m.id === id); return m.date === d && m.durationMin === 60; }, [made.id, `${D(0)}T16:00`]);

    // Tasks as busy blocks: off = nothing sent; on = existing and new ones are there.
    const slot = (id) => page.evaluate((id) => { const t = ZM.data.tasks.find((t) => t.id === id); return t.scheduledDate ? `${t.scheduledDate}T${t.scheduledTime}` : ""; }, id);
    const block = (id) => store.get("t" + Buffer.from(id).toString("hex"));
    writes = log.length;
    await page.evaluate(async (d) => { await ZM.save("tasks", { id: "task-a", title: "Write quote", scheduledDate: d, scheduledTime: "10:00-11:00" }); ZM.render(); }, D(0));
    assert.equal(log.length, writes);
    await page.click('[data-action="task-blocks"]');
    await page.click("#modal [value='ok']");
    await until(() => block("task-a"), "block created");
    assert.equal(span(block("task-a")), `${D(0)}T10:00-11:00`);
    assert.equal(block("task-a").visibility, "private");
    await page.waitForFunction(() => document.querySelector('[data-action="task-blocks"]').getAttribute("aria-pressed") === "true");
    assert.equal(await evt("Write quote").count(), 1, "the block is not listed beside its task");

    // Moved here → Google. Moved in Google → here. Changed on both sides → Google wins.
    await show();
    await drag(await at(D(0), "10:30"), await at(D(0), "13:30"));
    await until(() => span(block("task-a")) === `${D(0)}T13:00-14:00`, "task move");
    const inGoogle = (id, d, a, b) => Object.assign(block(id), { start: { dateTime: iso(d, a) }, end: { dateTime: iso(d, b) } });
    const sync = async () => { await page.evaluate(() => ZMCalendar.sync()); };
    inGoogle("task-a", D(2), "15:00", "15:30");
    await sync();
    assert.equal(await slot("task-a"), `${D(2)}T15:00-15:30`);
    // A change that could not be sent goes out with the next sync.
    await page.evaluate(async (d) => { const t = ZM.data.tasks.find((t) => t.id === "task-a"); await ZM.save("tasks", { ...t, scheduledDate: d, scheduledTime: "08:00-09:00" }); }, D(4));
    await sync();
    assert.equal(span(block("task-a")), `${D(4)}T08:00-09:00`);
    await page.evaluate(async (d) => { const t = ZM.data.tasks.find((t) => t.id === "task-a"); await ZM.save("tasks", { ...t, scheduledDate: d, scheduledTime: "09:00-10:00" }); }, D(4));
    inGoogle("task-a", D(1), "17:00", "18:00");
    await sync();
    assert.equal(await slot("task-a"), `${D(1)}T17:00-18:00`);

    // Deleted in Google: unscheduled here, the task stays. Scheduled again: the block is back.
    block("task-a").status = "cancelled";
    await sync();
    assert.equal(await slot("task-a"), "");
    await show();
    await page.locator('.unsched .ucard', { hasText: "Write quote" }).locator('[data-action="schedule"]').click();
    await until(() => block("task-a").status === "confirmed", "block back");
    // Another Google account (no such block): the schedule is left alone.
    const kept = await slot("task-a"), saved = block("task-a"), blockKey = saved.id;
    store.delete(blockKey);
    await sync();
    assert.equal(await slot("task-a"), kept);
    store.set(blockKey, saved);
    await sync();

    // Deleting a task (from its own dialog) removes its block; turning it off removes the rest.
    await page.evaluate(async (d) => { await ZM.save("tasks", { id: "task-b", title: "Call Kenny", scheduledDate: d, scheduledTime: "11:00-12:00" }); }, D(4));
    await sync();
    assert.equal(block("task-b").status, "confirmed");
    await show();
    await evt("Call Kenny").click();
    await page.click('#modal [data-modal-action="delete"]');
    await page.waitForTimeout(150);
    await page.click("#modal [value='ok']");
    await until(() => block("task-b").status === "cancelled", "block deleted with task");
    await page.click('[data-action="task-blocks"]');
    await page.click("#modal [value='ok']");
    await until(() => block("task-a").status === "cancelled", "blocks removed");
    assert.equal(await slot("task-a"), kept);

    // Delete from Google: the notes stay.
    await show();
    await evt("Kickoff ACME v2").hover();
    await evt("Kickoff ACME v2").locator(".ev-edit").click();
    await page.click('#modal [data-modal-action="remove"]');
    await page.waitForTimeout(150);
    await page.click("#modal [value='ok']");
    await until(() => store.get(made.calendarEventId).status === "cancelled", "delete");
    await page.waitForFunction((id) => ZM.data.meetings.find((m) => m.id === id)?.calendarEventId === "", made.id);

    // Keyboard and click still open the notes; phones get Edit in the list and no overflow.
    await show(D(0));
    await evt("Kickoff ACME v2").focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction((id) => ZM.meetingId === id, made.id);
    if (process.env.SHOT) { await show(D(0)); await page.screenshot({ path: process.env.SHOT + "/cal-desktop.png" }); }
    await page.setViewportSize({ width: 390, height: 844 });
    await show(D(0)).catch(() => {});
    await page.locator(".agenda .ev", { hasText: "Site survey" }).locator(".ev-edit").click();
    assert.equal(await page.inputValue("#modal [name='from']"), "14:00");
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + "/cal-phone-edit.png" });
    await page.click("#modal [value='cancel']");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll on a phone");
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + "/cal-phone.png" });
    assert.deepEqual(errors, []);
    console.log("PASS Google Calendar two-way: add, move, resize, edit, delete; guests, permissions and failures; task blocks both ways");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
