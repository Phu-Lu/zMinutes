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
const drive = { files: [], sessions: new Map(), seq: 0, downloads: [] };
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
    if (file) drive.downloads.push(file);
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

// Drive snapshots: after enough change files, a synced device saves the
// latest state; a new device loads it and downloads only the changes that
// came after it, instead of the whole history.
const changeFiles = () => drive.files.filter((f) => f.appProperties?.zminutes === "changes-v3");
const snapshots = () => drive.files.filter((f) => f.appProperties?.zminutes === "snapshot-v3");
(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({
    headless: true,
    ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}),
  });
  try {
    const A = await device(browser, base, "PC");
    await A.page.evaluate(async () => {
      await ZM.save("projects", { id: "site", name: "Site survey" });
      const blob = await (await fetch("zminutes-icon-192.png")).blob();
      const mediaId = await ZMinutesStore.addMedia(blob, "crack.png");
      await ZM.save("meetings", { id: "m0", projectId: "site", title: "With photo", photos: [{ id: "p1", mediaId, note: "" }] });
      await ZM.sync.sync(true, true);
      for (let i = 1; i <= 41; i++) {
        await ZM.save("meetings", { id: "m" + i, projectId: "site", title: "Meeting " + i });
        await ZM.sync.sync(true);
      }
      await ZM.flush();
      await ZMinutesStore.remove("meetings", "m2");
      await ZM.reload();
      await ZM.sync.sync(true);
    });
    assert.equal(snapshots().length, 1, "PC saved one snapshot after 40+ change files");
    const covered = JSON.parse(snapshots()[0].body).covers.length;
    // Changes after the snapshot: an edit and a new meeting.
    await A.page.evaluate(async () => {
      await ZM.save("meetings", { ...ZM.data.meetings.find((m) => m.id === "m1"), title: "Meeting 1 renamed" });
      await ZM.save("meetings", { id: "late", projectId: "site", title: "After snapshot" });
      await ZM.sync.sync(true);
    });
    const totalChanges = changeFiles().length;

    // New phone: snapshot plus the few later changes only.
    drive.downloads.length = 0;
    const before = new Set(changeFiles().map((f) => f.id));
    const B = await device(browser, base, "Phone");
    const status = await sync(B.page);
    assert.match(status, /^Synced/, status);
    const fetched = drive.downloads.filter((f) => before.has(f.id)).length;
    assert.equal(drive.downloads.filter((f) => f.appProperties?.zminutes === "snapshot-v3").length, 1, "phone read the snapshot");
    assert.equal(fetched, totalChanges - covered, `phone downloads only the changes the snapshot does not cover (${covered} covered of ${totalChanges})`);
    const view = await B.page.evaluate(() => ({
      meetings: ZM.data.meetings.map((m) => m.id).sort(),
      m1: ZM.data.meetings.find((m) => m.id === "m1")?.title,
      project: ZM.data.projects.find((p) => p.id === "site")?.name,
    }));
    assert.equal(view.meetings.length, 42, "41 + photo meeting + late - deleted m2");
    assert.ok(!view.meetings.includes("m2"), "deleted meeting stays deleted");
    assert.ok(view.meetings.includes("late"));
    assert.equal(view.m1, "Meeting 1 renamed");
    assert.equal(view.project, "Site survey");
    // The photo arrives as its own Drive file.
    await B.page.waitForFunction(async () => !!(await ZMinutesStore.get("media", ZM.data.meetings.find((m) => m.id === "m0").photos[0].mediaId)), null, { timeout: 15000 });

    // Both devices keep editing the same meeting: edits merge both ways.
    await B.page.evaluate(async () => { await ZM.save("meetings", { ...ZM.data.meetings.find((m) => m.id === "m5"), title: "Phone title" }); });
    await A.page.evaluate(async () => { await ZM.save("meetings", { ...ZM.data.meetings.find((m) => m.id === "m5"), location: "Gate 3" }); });
    await sync(B.page);
    await sync(A.page);
    await sync(B.page);
    const m5 = await Promise.all([A, B].map((d) => d.page.evaluate(() => { const m = ZM.data.meetings.find((x) => x.id === "m5"); return m.title + " @ " + m.location; })));
    assert.deepEqual(m5, ["Phone title @ Gate 3", "Phone title @ Gate 3"]);

    // A damaged snapshot is skipped: the device downloads everything instead.
    for (const s of snapshots()) s.body = Buffer.from("{not json");
    const C = await device(browser, base, "Tablet");
    assert.match(await sync(C.page), /^Synced/);
    assert.equal(await C.page.evaluate(() => ZM.data.meetings.length), 42);
    assert.deepEqual([...A.errors, ...B.errors, ...C.errors], []);
    console.log(`PASS snapshot: new device read 1 snapshot + ${fetched}/${totalChanges} change files, deletions/photos/edits intact, merges both ways, damaged snapshot falls back`);
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
