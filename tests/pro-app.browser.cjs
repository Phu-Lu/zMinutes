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
// The Pro screens on real data: categories and projects, Quick Capture,
// ticking a task everywhere, Kanban drag, time-blocking, the meeting
// workspace (editor + tasks), the Notes hub, in-app dialogs only, and no
// sideways scrolling on desktop or phone.
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.platform === "win32" && process.env.ZMINUTES_BROWSER !== "chromium" ? { channel: "msedge" } : {}), headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => { errors.push("native browser dialog: " + d.message()); d.dismiss(); });
    await page.goto(base);
    await page.waitForFunction(() => window.ZM?.ready && window.ZMPro);
    await page.evaluate(async () => {
      const t = ZM.today();
      await ZM.save("projects", { id: "c-zebra", type: "category", name: "Zebra", description: "Zebra Work", icon: "💼", color: "#3b82f6" });
      await ZM.save("projects", { id: "p-rfid", name: "RFID POC", icon: "📦", categoryId: "c-zebra" });
      await ZM.save("meetings", { id: "m1", projectId: "p-rfid", title: "RFID kickoff", date: t + "T09:00", summary: "## Decisions\n- Pilot at dock door 3" });
      await ZM.save("tasks", { id: "t1", projectId: "p-rfid", meetingId: "m1", title: "Send RFID quote", priority: "high", due: t, status: "in-progress" });
      await ZM.navigate("home");
    });
    const data = (fn) => page.evaluate(fn);

    // Home: category card, today's meeting, focus list.
    await page.locator(".cat-card", { hasText: "Zebra Work" }).waitFor();
    await page.locator(".meet-row", { hasText: "RFID kickoff" }).waitFor();
    await page.locator(".focus-line", { hasText: "Send RFID quote" }).waitFor();

    // Quick Capture: @Category #urgent tomorrow → a task in the category's project.
    await page.keyboard.press("/");
    await page.locator("#captureInput").fill("Book site visit @Zebra #urgent tomorrow");
    await page.locator("#capturePop .parse-preview", { hasText: "Due Tomorrow" }).waitFor();
    await page.keyboard.press("Enter");
    await page.locator("#toast", { hasText: "Book site visit" }).waitFor();
    const added = await data(() => ZM.data.tasks.find((t) => t.title === "Book site visit"));
    assert.equal(added.projectId, "p-rfid");
    assert.equal(added.priority, "high");
    assert.ok(added.due > (await data(() => ZM.today())));

    // A new category from the sidebar, then a project in it.
    await page.locator("#sidebar .nav-item", { hasText: "Categories" }).first().click();
    await page.getByRole("button", { name: "New category" }).click();
    await page.locator("#modal [name=name]").fill("Home");
    await page.click("#modal .icon-btn");
    await page.locator("#modal [name=icon]").fill("🏠");
    await page.locator("#modal").getByRole("button", { name: "Create category" }).click();
    await page.locator(".page-head h1", { hasText: "Category: Home" }).waitFor();
    await page.locator(".page-head").getByRole("button", { name: "New project" }).click();
    await page.locator("#modal [name=name]").fill("Kitchen");
    await page.locator("#modal").getByRole("button", { name: "Create project" }).click();
    await page.locator(".ws-title", { hasText: "Kitchen" }).waitFor();
    const kitchen = await data(() => ZM.data.projects.find((p) => p.name === "Kitchen"));
    const home = await data(() => ZM.data.projects.find((p) => p.name === "Home"));
    assert.equal(home.type, "category");
    assert.equal(kitchen.categoryId, home.id);

    // All Tasks: drag to Waiting, then tick it done from the list.
    await page.locator("#bottombar, #sidebar").locator("[data-section=tasks]").first().click();
    await page.locator(".kanban").waitFor();
    await page.evaluate(() => {
      const dt = new DataTransfer(), src = document.querySelector('.kcard[data-drag="t1"]'), dst = document.querySelector(".kcol.waiting");
      src.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt }));
      dst.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
      dst.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
    });
    await page.waitForFunction(() => ZM.data.tasks.find((t) => t.id === "t1").status === "waiting");
    await page.locator(".kcol.waiting .kcard", { hasText: "Send RFID quote" }).waitFor();
    await page.getByRole("button", { name: "List" }).click();
    await page.getByRole("checkbox", { name: "Mark “Send RFID quote” done" }).click();
    await page.waitForFunction(() => ZM.data.tasks.find((t) => t.id === "t1").status === "done");

    // Task dialog: edit owner and waiting note.
    await page.locator(".lrow .title", { hasText: "Book site visit" }).click();
    await page.locator("#modal [name=owner]").fill("Kenny");
    await page.locator("#modal").getByRole("button", { name: "Save" }).click();
    await page.waitForFunction(() => ZM.data.tasks.find((t) => t.title === "Book site visit").owner === "Kenny");

    // Calendar: → puts the task in the next free slot.
    await page.locator("#sidebar [data-section=calendar]").click();
    await page.getByRole("button", { name: "Put “Book site visit” in the next free slot" }).click();
    await page.waitForFunction(() => /^\d\d:\d\d-\d\d:\d\d$/.test(ZM.data.tasks.find((t) => t.title === "Book site visit").scheduledTime));

    // Meeting workspace: Home → Notes opens the real editor beside the tasks.
    await page.locator("#sidebar [data-section=home]").click();
    await page.locator(".meet-row", { hasText: "RFID kickoff" }).getByRole("button", { name: "Notes" }).click();
    await page.waitForFunction(() => ZM.meetingId === "m1");
    assert.ok(await page.locator("#editorView").isVisible());
    assert.ok(await page.locator("#recordBtn").isVisible());
    await page.locator("#wsSide .task-panel").waitFor();
    await page.locator("#wsSide form[data-form=project-task] input").fill("Ask for floor plan");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => ZM.data.tasks.some((t) => t.title === "Ask for floor plan" && t.meetingId === "m1" && t.projectId === "p-rfid"));
    assert.equal(await page.locator("#crumbs .here").textContent(), "RFID kickoff");

    // Notes hub: the recap shows; deleting asks in-app and Cancel keeps it.
    await page.locator("#sidebar [data-section=notes]").click();
    await page.locator(".note-view .recap-html", { hasText: "Pilot at dock door 3" }).waitFor();
    await page.locator(".note-view [data-action=menu]").click();
    await page.getByRole("menuitem", { name: "Delete meeting" }).click();
    await page.locator("#modal", { hasText: "Delete this meeting?" }).waitFor();
    await page.locator("#modal").getByRole("button", { name: "Cancel" }).click();
    assert.ok(await data(() => ZM.data.meetings.some((m) => m.id === "m1")));

    // Personal notes are in the hub, and open in their own editor.
    await page.getByRole("button", { name: "Quick note" }).click();
    await page.waitForFunction(() => ZM.section === "personal");
    assert.ok(await page.locator("#personalView").isVisible());

    // No sideways scrolling, desktop and phone.
    for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(size);
      for (const section of ["home", "categories", "tasks", "calendar", "notes", "settings"]) {
        await page.evaluate((s) => ZM.navigate(s), section);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(overflow <= 1, `${section} at ${size.width}px scrolls sideways by ${overflow}px`);
      }
    }
    assert.deepEqual(errors, []);
    console.log("PASS pro app: categories, quick capture, kanban, schedule, workspace, notes hub, no native dialogs");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
