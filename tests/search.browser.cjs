// Ctrl+K palette: diacritic-insensitive search, Enter opens the meeting,
// commands work, Ctrl+K inside the editor stays a link shortcut, and the
// phone search button opens it. Also checks the tabbed Settings page.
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
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => window.ZM?.ready);
    await page.evaluate(async () => {
      await ZM.save("projects", { id: "p-kho", name: "Kho Bình Dương" });
      await ZM.save("meetings", { id: "m-hop", projectId: "p-kho", title: "Họp giao ban kho", location: "Phòng 2", note: "Chốt lịch giao hàng với đội vận chuyển.", date: "2026-12-09T09:00" });
      await ZM.save("meetings", { id: "m-other", projectId: "p-kho", title: "Planning", note: "Nothing relevant here." });
      await ZM.save("tasks", { id: "t-1", projectId: "p-kho", title: "Gửi báo giá cho Đặng", status: "in-progress" });
      await ZM.navigate("home");
    });

    // Ctrl+K opens; unaccented query finds accented text in the body.
    await page.keyboard.press("Control+k");
    await page.locator("#commandPalette[open]").waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.id), "commandPaletteInput");
    assert.ok(await page.locator("#commandPalette .cp-group").count() >= 2, "empty query shows Recent and Commands");
    await page.keyboard.type("lich giao hang");
    await page.waitForFunction(() => document.querySelector("#commandPalette .cp-row strong")?.textContent === "Họp giao ban kho");
    assert.ok((await page.locator("#commandPalette mark").allTextContents()).includes("lịch"), "body snippet marks the accented match");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => ZM.meetingId === "m-hop");
    assert.equal(await page.locator("#commandPalette").evaluate((d) => d.open), false);

    // Ctrl+K inside the editor keeps its link meaning.
    await page.locator("#noteEditor .ProseMirror").click();
    await page.keyboard.press("Control+k");
    await page.waitForTimeout(200);
    assert.equal(await page.locator("#commandPalette").evaluate((d) => d.open), false, "editor Ctrl+K must not open the palette");
    await page.keyboard.press("Escape");
    // Ctrl+Shift+K opens it from anywhere, Esc closes.
    await page.keyboard.press("Control+Shift+K");
    await page.locator("#commandPalette[open]").waitFor();
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#commandPalette").evaluate((d) => d.open), false);

    // Tasks are found by title with "đ" typed as "d"; commands run.
    await page.locator("body").click({ position: { x: 5, y: 5 } }).catch(() => {});
    await page.evaluate(() => ZM.search.open());
    await page.keyboard.type("dang");
    await page.waitForFunction(() => [...document.querySelectorAll("#commandPalette .cp-row strong")].some((n) => n.textContent.includes("Đặng")));
    await page.locator("#commandPaletteInput").fill("go to tasks");
    await page.waitForFunction(() => document.querySelector("#commandPalette .cp-row strong")?.textContent === "Go to Tasks");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => ZM.section === "tasks");
    await page.evaluate(() => ZM.search.open());
    await page.locator("#commandPaletteInput").fill("theme terminal");
    await page.waitForFunction(() => document.querySelector("#commandPalette .cp-row strong")?.textContent === "Theme: Terminal");
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "terminal");
    await page.evaluate(() => ZMTheme.set("default"));
    // Arrow keys move the selection.
    await page.evaluate(() => ZM.search.open());
    await page.keyboard.press("ArrowDown");
    assert.equal(await page.locator('#commandPalette .cp-row[aria-selected="true"]').getAttribute("data-row"), "1");
    await page.keyboard.press("Escape");
    console.log("PASS: Ctrl+K palette finds accented text, opens meetings, runs commands and leaves editor Ctrl+K alone");

    // Phone: the search button opens the palette and nothing overflows.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => ZM.navigate("home"));
    await page.locator("#searchBtn").click();
    await page.locator("#commandPalette[open]").waitFor();
    const box = await page.locator("#commandPalette").boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 391, "palette fits the phone screen");
    await page.keyboard.press("Escape");
    console.log("PASS: phone search button opens the palette");

    // Settings: four tabs, one panel visible, arrow keys, controls reachable.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.evaluate(() => ZM.navigate("settings"));
    assert.equal(await page.locator("#settingsView [role=tab]").count(), 4);
    assert.equal(await page.locator("#settingsView .settings-panel:not([hidden])").count(), 1);
    await page.locator('[data-settings-tab="ai"]').click();
    assert.equal(await page.locator("#aiProvider").isVisible(), true);
    assert.equal(await page.locator("#themePicker").isVisible(), false);
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.locator('[data-settings-tab="sync"]').getAttribute("aria-selected"), "true");
    assert.equal(await page.locator("#syncSettingsBtn").isVisible(), true);
    await page.keyboard.press("End");
    assert.equal(await page.locator("#syncConflictsDetails").isVisible(), true);
    await page.evaluate(() => ZM.settingsTab("general"));
    assert.equal(await page.locator("#updateAppBtn").isVisible(), true);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const tab of ["general", "ai", "sync", "data"]) {
        await page.evaluate((t) => ZM.settingsTab(t), tab);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        assert.equal(overflow, false, `settings ${tab} overflows at ${width}`);
      }
    }
    console.log("PASS: Settings tabs show one section at a time, keyboard switching and no overflow");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
