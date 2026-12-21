// Two devices (separate browser storage) syncing through one fake Google Drive.
const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  const file = path.resolve(root, "." + (pathname === "/" ? "/index.html" : pathname));
  if (!file.startsWith(root + path.sep)) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(file, (error, data) => {
    res.statusCode = error ? 404 : 200;
    res.setHeader("Content-Type", file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : "text/html");
    res.end(error ? "Missing" : data);
  });
});

// ---- Fake Drive shared by both devices ----
const drive = { files: [], sessions: new Map(), seq: 0 };
const now = () => new Date(Date.now() + drive.seq).toISOString();
function matches(file, q) {
  for (const [, key, value] of q.matchAll(/appProperties has \{ key='([^']+)' and value='([^']+)' \}/g))
    if (file.appProperties?.[key] !== value) return false;
  if (q.includes("mimeType='application/vnd.google-apps.folder'")) return file.mimeType === "application/vnd.google-apps.folder";
  if (q.includes("name='zminutes-sync.json'")) return file.name === "zminutes-sync.json";
  if (!q.includes("appProperties")) return false;
  return true;
}
async function handleDrive(route) {
  const request = route.request(), url = new URL(request.url());
  const json = (body, extra = {}) => route.fulfill({ contentType: "application/json", body: JSON.stringify(body), ...extra });
  if (url.pathname.startsWith("/upload/") && url.searchParams.get("uploadType") === "multipart") {
    const boundary = request.headers()["content-type"].split("boundary=")[1];
    const pieces = request.postData().split("--" + boundary);
    const parse = (piece) => JSON.parse(piece.split("\r\n\r\n").slice(1).join("\r\n\r\n").trim());
    const meta = parse(pieces[1]);
    const id = "file-" + ++drive.seq;
    drive.files.push({ ...meta, id, modifiedTime: now(), body: Buffer.from(JSON.stringify(parse(pieces[2]))) });
    return json({ id });
  }
  if (url.pathname.startsWith("/upload/") && url.searchParams.get("uploadType") === "resumable" && request.method() === "POST") {
    const session = "s" + ++drive.seq;
    drive.sessions.set(session, { meta: JSON.parse(request.postData()), chunks: [] });
    return route.fulfill({ status: 200, headers: { Location: "https://www.googleapis.com/upload/session/" + session, "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "Location" }, body: "" });
  }
  if (url.pathname.startsWith("/upload/session/")) {
    const s = drive.sessions.get(url.pathname.split("/").pop());
    s.chunks.push(request.postDataBuffer() || Buffer.alloc(0));
    const id = "file-" + ++drive.seq;
    drive.files.push({ ...s.meta, id, modifiedTime: now(), body: Buffer.concat(s.chunks) });
    return json({ id, mimeType: s.meta.mimeType, size: String(Buffer.concat(s.chunks).length) });
  }
  if (request.method() === "POST") {
    const meta = JSON.parse(request.postData());
    const id = "folder-" + ++drive.seq;
    drive.files.push({ ...meta, id, modifiedTime: now() });
    return json({ id });
  }
  if (url.pathname.includes("/about")) return json({ user: { emailAddress: "tester@example.com" } });
  if (url.searchParams.get("alt") === "media") {
    const file = drive.files.find((f) => url.pathname.endsWith("/" + f.id));
    if (!file) return route.fulfill({ status: 404, body: "{}" });
    return route.fulfill({ status: 200, contentType: file.mimeType || "application/json", body: file.body });
  }
  const q = url.searchParams.get("q") || "";
  return json({ files: drive.files.filter((f) => matches(f, q)).map(({ body, ...f }) => f) });
}

async function device(browser, base, name) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await context.addInitScript(() => localStorage.setItem("zminutes-drive-client-id", "test.apps.googleusercontent.com"));
  await context.route("https://accounts.google.com/gsi/client", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "window.google={accounts:{oauth2:{initTokenClient:(o)=>({requestAccessToken:()=>o.callback({access_token:'t',expires_in:3600})})}}};",
    }),
  );
  await context.route("https://www.googleapis.com/**", handleDrive);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(name + ": " + e.message));
  await page.goto(base);
  await page.waitForFunction(() => window.ZM?.ready);
  return { page, context, errors };
}
const sync = (page, initialize = false) =>
  page.evaluate(async (init) => {
    await ZM.sync.sync(true, init);
    return document.getElementById("driveStatus").textContent;
  }, initialize);
const meeting = (page) => page.evaluate(() => ZM.data.meetings.find((m) => m.id === "weekly"));

(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({
    headless: true,
    ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}),
  });
  try {
    const A = await device(browser, base, "PC"), B = await device(browser, base, "Phone");

    // 1. PC creates a meeting with a photo and many typed saves.
    await A.page.evaluate(async () => {
      const blob = await (await fetch("zminutes-icon-192.png")).blob();
      const mediaId = await ZMinutesStore.addMedia(blob, "site.png");
      const doc = (text) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
      await ZM.save("meetings", { id: "weekly", title: "Weekly", photos: [{ id: "p1", mediaId, note: "" }], agenda: [{ id: "a1", text: "Budget" }] });
      let text = "";
      for (const ch of "Notes typed live") {
        text += ch;
        await ZM.save("meetings", { ...ZM.data.meetings.find((m) => m.id === "weekly"), noteDoc: doc(text) });
      }
    });
    const pendingWeekly = await A.page.evaluate(async () => (await ZMinutesStore.pending()).filter((o) => o.entityId === "weekly").length);
    assert.equal(pendingWeekly, 1, "typing must amend one unsent change instead of creating one per save");
    assert.match(await sync(A.page, true), /Synced/);
    const changeFiles = drive.files.filter((f) => f.appProperties?.zminutes === "changes-v3");
    assert.ok(!changeFiles.some((f) => f.body.toString().includes("data:image")), "photos must not be embedded in change files");
    assert.equal(drive.files.filter((f) => f.appProperties?.zminutes === "media-v1").length, 1, "photo uploaded once as its own file");

    // 2. Phone receives the meeting and, in the background, the photo.
    assert.match(await sync(B.page), /Synced/);
    assert.equal((await meeting(B.page)).note, "Notes typed live");
    await B.page.waitForFunction(async () => {
      const m = ZM.data.meetings.find((x) => x.id === "weekly");
      return !!(await ZMinutesStore.get("media", m.photos[0].mediaId));
    }, null, { timeout: 15000 });

    // 3. Both devices edit the same meeting offline; sync merges field by field.
    await A.page.evaluate(() => ZM.save("meetings", { ...ZM.data.meetings.find((m) => m.id === "weekly"), title: "Weekly — PC title" }));
    await B.page.evaluate(() => {
      const m = ZM.data.meetings.find((x) => x.id === "weekly");
      return ZM.save("meetings", { ...m, location: "Site B", agenda: [...m.agenda, { id: "a2", text: "Safety" }] });
    });
    await sync(A.page);
    await sync(B.page);
    await sync(A.page);
    for (const [label, d] of [["PC", A], ["Phone", B]]) {
      const m = await meeting(d.page);
      assert.equal(m.title, "Weekly — PC title", label + " keeps PC's title");
      assert.equal(m.location, "Site B", label + " keeps Phone's location");
      assert.deepEqual(m.agenda.map((a) => a.id).sort(), ["a1", "a2"], label + " keeps both agenda items");
      const info = await d.page.evaluate(async () => { const j = await ZMinutesStore.all("journal"); return ZM.conflicts.map((c) => ({ key: c.key, v: c.versions.map((v) => { const op = j.find((o) => o.id === v.id); return [op.protocol, op.parents.length, op.uploaded, !!op.localOnly, v.value?.title]; }) })); });
      assert.equal(info.length, 0, label + " has no unresolved conflict " + JSON.stringify(info));
    }

    // 4. Typing while a sync merges remote changes: no freeze, focus stays.
    await B.page.evaluate(() => ZM.open("weekly"));
    await B.page.locator("#noteEditor .ProseMirror").click();
    await A.page.evaluate(() => ZM.save("tasks", { id: "t1", title: "Remote task", projectId: "inbox" }));
    await sync(A.page);
    const syncing = B.page.evaluate(() => ZM.sync.sync(false));
    await B.page.keyboard.type(" and more", { delay: 15 });
    await syncing;
    assert.equal(await B.page.evaluate(() => document.querySelector(".zp-app").inert), false, "app must not be frozen by sync");
    assert.ok(await B.page.evaluate(() => !!document.activeElement?.closest(".ProseMirror")), "editor keeps focus during sync");
    await B.page.evaluate(() => ZM.flush());
    assert.match((await meeting(B.page)).note, /and more$/);
    assert.ok(await B.page.evaluate(() => ZM.data.tasks.some((t) => t.id === "t1")), "remote task arrived");

    // 5. A corrupt change file is skipped, not a permanent sync failure.
    drive.files.push({ id: "file-bad", name: "bad.json", appProperties: { zminutes: "changes-v3" }, modifiedTime: now(), body: Buffer.from('{"app":"nope"}') });
    drive.files.push({ id: "file-notjson", name: "torn.json", appProperties: { zminutes: "changes-v3" }, modifiedTime: now(), body: Buffer.from('{"app":"zMin') });
    assert.match(await sync(B.page), /Synced/);
    assert.match(await sync(B.page), /Synced/);

    const errors = [...A.errors, ...B.errors];
    assert.deepEqual(errors, [], "no page errors");
    await B.page.screenshot({ path: path.join(root, "test-results", "sync-merge-phone.png") });
    console.log("PASS: amend outbox, photos as files, field merge across devices, typing during sync, corrupt file skipped");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
  server.close();
});
