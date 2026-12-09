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

// A new device joins an account with a long Drive history over a flaky
// connection: one download fails half-way. What already arrived must stay
// (it used to be thrown away, so every retry started from zero and a phone
// on slow 4G never got its meetings), and the next sync finishes the rest.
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
      await ZM.sync.sync(true, true);
      for (let i = 1; i <= 24; i++) {
        await ZM.save("meetings", { id: "m" + i, projectId: "site", title: "Meeting " + i });
        await ZM.sync.sync(true);
      }
    });
    const changeFiles = drive.files.filter((f) => f.appProperties?.zminutes === "changes-v3");
    assert.ok(changeFiles.length >= 25, "PC should leave one change file per sync, got " + changeFiles.length);

    // The phone's 15th download fails once.
    const flaky = changeFiles[14].id;
    let failed = false;
    const B = await device(browser, base, "Phone");
    await B.context.route("https://www.googleapis.com/**", (route) => {
      if (!failed && route.request().url().includes("/" + flaky + "?alt=media")) {
        failed = true;
        return route.fulfill({ status: 503, contentType: "application/json", body: "{}" });
      }
      return handleDrive(route);
    });
    const first = await sync(B.page);
    assert.ok(failed, "the flaky download should have been requested");
    assert.match(first, /needs attention/i, "first sync reports the failed download");
    const kept = await B.page.evaluate(() => ZM.data.meetings.length);
    assert.ok(kept >= 9, "meetings from the batches before the failure are kept, got " + kept);
    assert.ok(await B.page.evaluate(() => ZM.data.projects.some((p) => p.name === "Site survey")), "project arrived in the first batch");

    const second = await sync(B.page);
    assert.match(second, /^Synced/, "second sync finishes: " + second);
    assert.equal(await B.page.evaluate(() => ZM.data.meetings.length), 24);
    assert.equal(await B.page.evaluate(async () => (await ZMinutesStore.get("meta", "conflict-copies"))?.length || 0), 0, "no spurious conflicts");
    assert.deepEqual([...A.errors, ...B.errors], []);
    console.log("PASS fresh device: interrupted first sync keeps " + kept + "/24 meetings, the next sync finishes");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
