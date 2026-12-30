// The meeting workspace stays compact: one header row, rare actions in menus,
// recording and transcript beside the notes, a short transcript window.
const assert = require("node:assert/strict"), http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("@playwright/test");
const root = path.resolve(__dirname, "..");
const types = { ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((q, r) => {
  const n = decodeURIComponent(new URL(q.url, "http://l").pathname);
  fs.readFile(path.join(root, n === "/" ? "index.html" : n), (e, d) => {
    if (e) { r.writeHead(404); return r.end(); }
    r.setHeader("Content-Type", types[path.extname(n)] || "text/html");
    r.end(d);
  });
});
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[1440, 900], [1290, 660], [1024, 768], [684, 717], [390, 844]]) {
      const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block" });
      const page = await context.newPage(), errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.ZM?.ready);
      await page.evaluate(async () => {
        await ZM.save("projects", { id: "p", name: "Customer visits" });
        const n = [1, 2, 3, 4, 5, 6];
        await ZM.save("meetings", { id: "m", projectId: "p", title: "Site survey", date: "2026-12-29T09:00",
          note: Array.from({ length: 60 }, (_, i) => "Line " + i).join("\n\n"),
          recordings: n.map((i) => ({ id: "r" + i, audioId: "a" + i, label: "Recording " + i, createdAt: i })),
          transcriptSegments: n.map((i) => ({ id: "s" + i, recordingId: "r" + i, createdAt: i, text: "First\n\nSecond\n\nThird " + i })) });
        await ZM.save("meetings", { id: "m2", projectId: "p", title: "Empty" });
        await ZM.open("m");
      });
      const at = `${width}px`, box = (s) => page.locator(s).boundingBox();
      await page.locator("#zmFollowUpMenu").waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${at}: page overflows`);
      assert.ok((await box("#wsHead")).height < 100, `${at}: header is compact`);
      assert.ok((await box("#transcriptCombined")).height <= 201, `${at}: transcript window is short`);
      assert.ok((await box("#recordPanel")).height < 520, `${at}: recording and transcript are compact`);
      assert.equal(await page.locator("#recordingList").isVisible(), false, `${at}: many recordings start folded`);
      const main = await box("#editorView"), side = await box("#recordPanel");
      if (width > 1180) {
        assert.ok(side.x >= main.x + main.width, `${at}: transcript beside the notes`);

      } else assert.ok(side.y >= main.y + main.height, `${at}: transcript below the notes`);

      await page.click("#recordLabel");
      assert.ok(await page.locator(".live-option-row").isVisible(), `${at}: a click beside Record does not fold the card`);

      if (width > 560) assert.ok((await box("#noteToolbar")).height < 50, `${at}: toolbar on one row`);
      // The window drops blank lines; the saved text keeps them.
      const [shown, saved] = await page.evaluate(() => [document.getElementById("transcriptCombined").textContent, ZMinutesModel.fullTranscript(ZM.current())]);
      assert.match(shown, /^Recording 1:\nFirst\nSecond\nThird 1\n\nRecording 2:/);
      assert.match(saved, /First\n\nSecond/);
      await page.click("#transcriptExpandBtn");
      assert.ok((await box("#transcriptCombined")).height > 300, `${at}: Show all`);
      await page.click("#transcriptExpandBtn");
      assert.ok((await box("#transcriptCombined")).height <= 201, `${at}: Show less`);
      await page.click("#recordingsLabel");
      assert.ok(await page.locator("#recordingList").isVisible());

      // The formatting bar stays under the app bar in a long note.
      await page.evaluate(() => scrollTo({ top: 900, behavior: "instant" }));
      const bar = await box("#noteToolbar"), top = await box(".topbar");
      assert.ok(Math.abs(bar.y - (top.y + top.height)) < 3, `${at}: toolbar at ${bar.y}, app bar ends at ${top.y + top.height}`);
      // Past the end of the note it slides under the app bar, not over it.
      const covered = await page.evaluate(() => {
        const end = document.querySelector(".notes-compose").getBoundingClientRect().bottom + scrollY;
        scrollTo({ top: end - 30, behavior: "instant" });
        const hit = document.elementFromPoint(innerWidth / 2, 20);
        return !!hit?.closest("#noteToolbar");
      });
      assert.equal(covered, false, `${at}: toolbar covers the app bar`);
      await page.evaluate(() => scrollTo({ top: 900, behavior: "instant" }));
      assert.equal(await page.locator('#noteToolbar [data-fmt="strike"]').isVisible(), false);
      await page.click("#noteToolbar [data-more]");
      assert.ok(await page.locator('#noteToolbar [data-fmt="strike"]').isVisible());
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));

      await page.click('#wsHead [data-action="menu"]');
      assert.equal(await page.locator("#wsHead .menu-item").count(), 6);
      const pop = await box("#wsHead .menu-pop");
      assert.ok(pop.x >= 0 && pop.x + pop.width <= width, `${at}: project menu on screen`);
      await page.keyboard.press("Escape");
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/workspace-${width}.png` });

      await page.evaluate(() => ZM.open("m2"));
      assert.equal(await page.locator("#recordingsBox").isVisible(), false, "no recordings, no list");
      assert.equal(await page.locator("#transcriptExpandBtn").isVisible(), false);
      await page.click("#zmFollowUpMenu > summary");
      await page.click("#moreBtn");
      await page.locator("#modal [value=ok]").click();
      await page.waitForFunction(() => !ZM.data.meetings.some((m) => m.id === "m2"));
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log("PASS workspace: compact header, menus, recording panel and transcript window at 1440-390 px");
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
