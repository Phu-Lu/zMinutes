const test = require("node:test"),
  assert = require("node:assert/strict"),
  M = require("../zminutes-model");

// Categories, project status, waiting tasks and time-blocking (zMinutes Pro screens).
test("categories are project records, so older builds keep syncing them", () => {
  const c = M.normalize("projects", { id: "zebra", type: "category", name: "Zebra", icon: "🏢", categoryId: "other" });
  assert.equal(c.type, "category");
  assert.equal(c.categoryId, "", "a category never sits inside another");
  assert.equal(M.normalize("projects", { id: "inbox", type: "category" }).type, "", "Personal Workspace stays a project");
  const p = M.normalize("projects", { id: "poc", name: "PoC", categoryId: "zebra", status: "survey" });
  assert.deepEqual([p.type, p.categoryId, p.status], ["", "zebra", "survey"]);
  assert.equal(M.normalize("projects", { id: "x", status: "archived?" }).status, "active");
  // Sync accepts a category change like any project change.
  const r = M.reduce([{ id: "op1", kind: "projects", entityId: "zebra", parents: [], value: c }]);
  assert.equal(Object.values(r.entities)[0].value.type, "category");
});

test("tasks keep waiting status, who they wait on, schedule slots and tags", () => {
  const t = M.normalize("tasks", {
    id: "t", title: "Quote", status: "waiting", waitingOn: "Kenny", owner: "Son",
    scheduledDate: "2026-12-22", scheduledTime: "09:00-10:30", tags: ["#RFID", "RFID", "poc", 4, ""],
  });
  assert.deepEqual(
    [t.status, t.waitingOn, t.owner, t.scheduledDate, t.scheduledTime, t.tags],
    ["waiting", "Kenny", "Son", "2026-12-22", "09:00-10:30", ["RFID", "poc"]],
  );
  assert.equal(M.normalize("tasks", { id: "t", status: "later" }).status, "in-progress");
  for (const [date, time] of [["2026-12-22", "10:00-09:00"], ["2026-12-22", "25:00-26:00"], ["", "09:00-10:00"], ["22/12", "09:00-10:00"]]) {
    const x = M.normalize("tasks", { id: "t", scheduledDate: date, scheduledTime: time });
    assert.equal(x.scheduledTime, "", `${date} ${time} is not a valid slot`);
  }
});

test("backups with categories restore, and records in a category-less project stay put", () => {
  const out = M.validateBackup({
    app: "zMinutes",
    projects: [{ id: "zebra", type: "category", name: "Zebra" }, { id: "poc", name: "PoC", categoryId: "zebra" }],
    meetings: [{ id: "m", projectId: "poc", title: "Kickoff" }],
    tasks: [{ id: "t", projectId: "poc", title: "Quote", status: "waiting" }],
  });
  assert.equal(out.projects.find((p) => p.id === "zebra").type, "category");
  assert.equal(out.meetings[0].projectId, "poc");
  assert.equal(out.tasks[0].status, "waiting");
});

test("timeline dates are valid, in order, and a task never follows itself", () => {
  const t = M.normalize("tasks", { id: "a", startDate: "2026-12-20", due: "2026-12-24", afterId: "b" });
  assert.deepEqual([t.startDate, t.due, t.afterId], ["2026-12-20", "2026-12-24", "b"]);
  assert.equal(M.normalize("tasks", { id: "a", startDate: "2026-12-30", due: "2026-12-24", afterId: "a" }).startDate, "2026-12-24");
  assert.equal(M.normalize("tasks", { id: "a", startDate: "soon", afterId: "a" }).startDate, "");
  assert.equal(M.normalize("tasks", { id: "a", afterId: "a" }).afterId, "");
  const p = M.normalize("projects", { id: "p", startDate: "2026-12-01", dueDate: "2027-02-01" });
  assert.deepEqual([p.startDate, p.dueDate], ["2026-12-01", "2027-02-01"]);
  assert.equal(M.normalize("projects", { id: "p", dueDate: "x" }).dueDate, "");
});

test("an icon made of several joined emoji is kept whole", () => {
  assert.equal(M.normalize("projects", { id: "p", icon: "👨‍👩‍👧" }).icon, "👨‍👩‍👧");
});
