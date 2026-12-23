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
// The Timeline: bars, health, dependencies, dragging, and its two-way link with the
// Calendar page and a simulated Google Calendar.
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  const pad = (n) => String(n).padStart(2, "0");
  const T = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const me = { email: "me@example.com", self: true };
  const store = new Map(), log = [];
  store.set("trip", { id: "trip", status: "confirmed", summary: "Business trip", organizer: me, start: { date: T(3) }, end: { date: T(6) } });
  store.set("call", { id: "call", status: "confirmed", summary: "Kenny call", organizer: me, start: { dateTime: new Date(T(2) + "T09:00:00").toISOString() }, end: { dateTime: new Date(T(2) + "T10:00:00").toISOString() } });
  const handle = async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    const id = decodeURIComponent(url.pathname.split("/events")[1] || "").slice(1), body = req.postDataJSON?.() || {};
    const reply = (status, json) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: status === 204 ? "" : JSON.stringify(json || {}) });
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (method !== "GET") log.push({ method, id });
    if (method === "GET" && !id) return reply(200, { items: [...store.values()].filter((e) => e.status !== "cancelled" && (e.start.date || e.start.dateTime) < T(59)) });
    if (method === "POST") {
      if (store.has(body.id)) return reply(409);
      store.set(body.id, { organizer: me, ...body });
      return reply(200, store.get(body.id));
    }
    if (!store.has(id)) return reply(404);
    if (method === "PATCH") store.set(id, { ...store.get(id), ...body });
    if (method === "DELETE") { store.get(id).status = "cancelled"; return reply(204); }
    return reply(200, store.get(id));
  };
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: "block" });
    await context.route("https://www.googleapis.com/calendar/**", handle);
    await context.route("https://accounts.google.com/**", (route) => route.fulfill({ contentType: "text/javascript", body: `
      window.google = { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: () => o.callback({ access_token: "write-token", expires_in: 3600, scope: o.scope }) }) } } };` }));
    await context.addInitScript(() => localStorage.setItem("test-client", "1234-abc.apps.googleusercontent.com"));
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => { errors.push("native dialog: " + d.message()); d.dismiss(); });
    await page.goto(base);
    await page.waitForFunction(() => window.ZM?.ready && window.google);
    await page.evaluate(async (d) => {
      const s = ZM.save;
      await s("projects", { id: "work", type: "category", name: "Work", icon: "🏢", color: "#38bdf8" });
      await s("projects", { id: "home", type: "category", name: "Personal", icon: "🏠", color: "#a78bfa" });
      await s("projects", { id: "rfid", name: "RFID rollout", categoryId: "work", icon: "📡", startDate: d[0], dueDate: d[6] });
      await s("projects", { id: "late", name: "Old quote", categoryId: "work", startDate: d[7], dueDate: d[8] });
      await s("projects", { id: "ielts", name: "IELTS", categoryId: "home" });
      await s("projects", { id: "bare", name: "Nothing yet", categoryId: "work" });
      await s("tasks", { id: "survey", title: "Site survey", projectId: "rfid", startDate: d[1], due: d[2] });
      await s("tasks", { id: "install", title: "Install readers", projectId: "rfid", startDate: d[3], due: d[4], afterId: "survey" });
      await s("tasks", { id: "train", title: "Train staff", projectId: "rfid", startDate: d[9], due: d[5], afterId: "install" });
      await s("tasks", { id: "mock", title: "Mock test", projectId: "ielts" });
      await s("tasks", { id: "book", title: "Book exam", projectId: "ielts", due: d[2] });
    }, [T(0), T(1), T(4), T(5), T(8), T(12), T(20), T(-30), T(-2), T(9)]);
    const until = async (fn, what) => { for (let i = 0; i < 100; i++) { if (await fn()) return; await page.waitForTimeout(50); } throw new Error("Timed out: " + what); };
    const rec = (kind, id) => page.evaluate(([kind, id]) => ZM.data[kind].find((r) => r.id === id), [kind, id]);
    const span = async (id) => { const t = await rec("tasks", id); return `${t.startDate}/${t.due}`; };
    const bar = (key) => page.locator(`.tl [data-tl="${key}"]`);
    const settled = () => page.waitForFunction(() => !document.querySelector("#modal[open]"));
    const drag = async (key, dayCount, edge = "", drop = true) => {
      await page.waitForFunction(() => !ZM.saving); await page.waitForTimeout(120); // the last change is drawn
      await bar(key).evaluate((el) => el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }));
      const b = await bar(key).boundingBox(), px = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".tl")).getPropertyValue("--px")));
      const x = edge === "l" ? b.x + 2 : edge === "r" ? b.x + b.width - 2 : b.x + b.width / 2, y = b.y + b.height / 2;
      await page.mouse.move(x, y); await page.mouse.down();
      await page.mouse.move(x + (dayCount * px) / 2, y, { steps: 3 }); await page.mouse.move(x + dayCount * px, y, { steps: 3 });
      if (drop) await page.mouse.up();
    };

    // The page: from the sidebar, all rows, health, links, today's line.
    await page.click('.sidebar [data-section="timeline"]');
    await page.click('[data-action="tl-zoom"][data-zoom="week"]');
    assert.equal(await page.locator(".tl-row.project").count(), 3);
    assert.equal(await page.locator(".tl-row.task").count(), 5);
    assert.match(await page.locator(".tl-row.project", { hasText: "Old quote" }).textContent(), /Late 2 days/);
    assert.match(await page.locator(".tl-row.project", { hasText: "RFID" }).textContent(), /On track/);
    assert.equal(await page.locator(".tl-links > path").count(), 2);
    assert.equal(await page.locator(".tl-links > path.bad").count(), 0);
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + "/tl-week.png" });

    // Resize one end; Escape gives up; a click opens the task.
    await drag("task:survey", -1, "r");
    await until(async () => (await span("survey")) === `${T(1)}/${T(3)}`, "resize");
    await drag("task:survey", 3, "", false);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await page.waitForTimeout(100);
    assert.equal(await span("survey"), `${T(1)}/${T(3)}`);
    await bar("task:book").click();
    assert.equal(await page.inputValue("#modal [name=title]"), "Book exam");
    await page.click("#modal [value=cancel]");
    await settled();

    // Moving a task past the next one offers to push the followers too.
    await drag("task:survey", 4);
    await page.locator("#modal", { hasText: "Move 2 following tasks too?" }).waitFor();
    await page.click("#modal [value=ok]");
    await until(async () => (await span("train")) !== `${T(9)}/${T(12)}`, "followers");
    assert.deepEqual([await span("survey"), await span("install"), await span("train")], [`${T(5)}/${T(7)}`, `${T(8)}/${T(11)}`, `${T(12)}/${T(15)}`]);
    // A task with only a due date still has only a due date after a move.
    await drag("task:book", 1);
    await until(async () => (await rec("tasks", "book")).due === T(5), "move due");
    assert.equal((await rec("tasks", "book")).startDate, "");
    // No dates yet: draw them.
    const free = page.locator('[data-draw="task:mock"]');
    await page.waitForTimeout(200);
    await free.evaluate((el) => el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }));
    await page.click('[data-action="tl-zoom"][data-zoom="week"]'); // back to today
    const today = await page.locator(".tl-today").boundingBox(), fb = await free.boundingBox();
    await page.mouse.move(today.x + 1 + 34, fb.y + 15); await page.mouse.down();
    await page.mouse.move(today.x + 1 + 80, fb.y + 15, { steps: 3 }); await page.mouse.move(today.x + 1 + 34 * 3, fb.y + 15, { steps: 3 }); await page.mouse.up();
    await until(async () => (await span("mock")) === `${T(1)}/${T(3)}`, "draw");
    // The whole project moves with its open tasks.
    await drag("project:rfid", 2);
    await page.locator("#modal", { hasText: "Move the whole project?" }).waitFor();
    await page.click("#modal [value=ok]");
    await until(async () => (await rec("projects", "rfid")).dueDate === T(22), "project");
    assert.equal(await span("survey"), `${T(7)}/${T(9)}`);

    // The Calendar shows the plan's start and due dates; a click opens the task or project.
    const calendar = async (d) => page.evaluate(async (d) => { ZMPro.ui.calView = "day"; ZMPro.ui.calAnchor = d; await ZM.navigate("calendar"); }, d);
    await calendar(T(9));
    assert.match(await page.locator(".week .ad .ev", { hasText: "Site survey" }).textContent(), /Due/);
    await calendar(T(22));
    await page.locator(".week .ad .ev", { hasText: "RFID rollout" }).click();
    assert.equal(await page.inputValue("#modal [name=name]"), "RFID rollout");
    await page.click("#modal [value=cancel]");
    await settled();

    // Google events appear on the Timeline and lead back to the Calendar.
    assert.equal(log.length, 0, "nothing goes to Google before it is turned on");
    await page.evaluate(() => ZMCalendar.sync());
    await page.evaluate(() => ZM.navigate("timeline"));
    assert.match(await page.locator(".tl-busy").textContent(), /Business trip/);
    await page.locator('.tl-dot[title*="Kenny call"]').click();
    await page.locator(".week .ev", { hasText: "Kenny call" }).waitFor();
    await calendar(T(5));
    assert.equal(await page.locator(".week .ad .ev", { hasText: "Business trip" }).count(), 1, "a trip shows on each of its days");

    // Timeline → Google: turned on once, then every change follows.
    const hex = (s) => Buffer.from(s).toString("hex"), g = (key) => store.get(({ task: "s", project: "p" })[key.split(":")[0]] + hex(key.split(":")[1]));
    await page.evaluate(() => ZM.navigate("timeline"));
    await page.click('[data-action="plan-google"]');
    await page.click("#modal [value=ok]");
    await page.waitForFunction(() => document.querySelector('[data-action="plan-google"]').getAttribute("aria-pressed") === "true");
    assert.deepEqual([g("task:survey").start.date, g("task:survey").end.date], [T(7), T(10)], "Google's end is the day after");
    assert.equal(g("task:survey").transparency, "transparent");
    assert.equal(g("project:rfid").end.date, T(23));
    assert.equal(g("project:late"), undefined, "nothing from the past is added");
    await drag("task:mock", 1);
    await until(() => g("task:mock").end.date === T(5), "task pushed");
    // The event stands for the task: the Calendar lists it once.
    await calendar(T(9));
    assert.equal(await page.locator(".week .ev", { hasText: "Site survey" }).count(), 1);

    // Google → Timeline; Google deleting an event keeps the deadline; no event is written twice.
    const sync = () => page.evaluate(() => ZMCalendar.sync());
    Object.assign(g("task:survey"), { start: { date: T(6) }, end: { date: T(9) } });
    Object.assign(g("project:rfid"), { end: { date: T(26) } });
    await sync();
    assert.equal(await span("survey"), `${T(6)}/${T(8)}`);
    assert.equal((await rec("projects", "rfid")).dueDate, T(25));
    g("task:book").status = "cancelled";
    await sync();
    const writes = log.length;
    await sync();
    assert.equal(log.length, writes, "a sync with nothing new writes nothing");
    assert.equal((await rec("tasks", "book")).due, T(5));
    assert.equal(g("task:book").status, "cancelled");
    // Done in the app: ticked in Google at the next sync.
    await page.evaluate(() => ZM.setTaskStatus(ZM.data.tasks.find((t) => t.id === "mock"), "done"));
    await sync();
    assert.equal(g("task:mock").summary, "✓ Mock test");
    // A target date beyond the synced 60 days is not written again and again.
    await page.evaluate(async (d) => ZM.save("projects", { ...ZM.data.projects.find((p) => p.id === "ielts"), startDate: d[0], dueDate: d[1] }), [T(80), T(120)]);
    await sync();
    assert.equal(g("project:ielts").end.date, T(121));
    const far = log.length;
    await sync();
    assert.equal(log.length, far);

    // Turned off: its events go, dates and other events stay.
    await page.evaluate(() => ZM.navigate("timeline"));
    if (process.env.SHOT) { await page.click('[data-action="tl-zoom"][data-zoom="month"]'); await page.screenshot({ path: process.env.SHOT + "/tl-month.png", fullPage: true }); }
    await page.click('[data-action="plan-google"]');
    await page.click("#modal [value=ok]");
    await until(() => ["task:survey", "project:rfid", "project:ielts"].every((k) => g(k).status === "cancelled"), "removed");
    assert.equal(store.get("trip").status, "confirmed");
    assert.equal(await span("survey"), `${T(6)}/${T(8)}`);

    // Filters, folding, reload, and a phone without sideways page scroll.
    const filter = async (sel) => { await page.click('.tl-top [data-action="menu"]'); if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + "/tl-filter.png" }); await page.click(".tl-filter " + sel); };
    assert.equal(await page.locator(".tl-row.project", { hasText: "Nothing yet" }).count(), 0, "a project without tasks or dates is left out");
    await filter('[data-action="tl-empty"]');
    assert.equal(await page.locator(".tl-row.project", { hasText: "Nothing yet" }).count(), 1);
    await filter('[data-action="tl-empty"]');
    await filter('[data-action="tl-cat"][data-id="home"]');
    assert.equal(await page.locator(".tl-row.project").count(), 1);
    assert.match(await page.locator('.tl-top [data-action="menu"]').textContent(), /Personal/);
    await filter('[data-action="tl-cat"][data-id="all"]');
    await page.locator(".tl-row.project", { hasText: "RFID" }).locator(".tl-fold").click();
    assert.equal(await page.locator(".tl-row.task", { hasText: "Site survey" }).count(), 0);
    await page.reload();
    await page.waitForFunction(() => window.ZM?.ready);
    assert.equal(await span("survey"), `${T(6)}/${T(8)}`);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => ZM.navigate("timeline"));
    await page.locator(".tl-row.project").first().waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll on a phone");
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + "/tl-phone.png" });
    assert.deepEqual(errors, []);
    console.log("PASS Timeline: bars, health, links, dragging; shown on the Calendar; two-way with Google Calendar");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
