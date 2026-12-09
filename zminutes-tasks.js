/* Global task workspace. Uses the existing ZM repository so Drive sync remains automatic. */
(() => {
  const A = window.ZM;
  if (!A) return;
  const esc = A.esc;
  const today = () => A.today();
  const plusDays = (count) => {
    const d = new Date(today() + "T12:00:00");
    d.setDate(d.getDate() + count);
    return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  const projectName = (id) => A.data.projects.find((p) => p.id === id)?.name || "Personal Workspace";
  const meetingName = (id) => A.data.meetings.find((m) => m.id === id)?.title || "";
  const taskMatches = (task, filter) => {
    if (filter === "today") return task.status !== "done" && !!task.due && task.due <= today();
    if (filter === "upcoming") return task.status !== "done" && task.due > today() && task.due <= plusDays(7);
    if (filter === "none") return task.status !== "done" && !task.due;
    return true;
  };
  async function create(form) {
    const title = form.elements.title.value.trim();
    if (!title) return;
    await A.save("tasks", { id: crypto.randomUUID(), title, projectId: form.elements.projectId.value || "inbox", due: form.elements.due.value, priority: form.elements.priority.value, recurrence: form.elements.recurrence.value, meetingId: form.elements.meetingId.value, status: "in-progress" });
    form.reset();
    A.renderSection();
  }
  A.tasks = {
    render(box, helpers) {
      const filter = A.taskFilter || "today";
      const list = A.data.tasks.filter((t) => taskMatches(t, filter)).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
      const tabs = [["today", "Today & overdue"], ["upcoming", "Upcoming"], ["none", "No date"], ["all", "By project"]];
      box.innerHTML = helpers.head("Tasks", "One synced task list across every project and device.") +
        `<section class="ov-card task-create"><h2>Quick capture</h2><form id="globalTaskForm" class="task-form"><label>Task<input name="title" required placeholder="What needs to be done?"></label><label>Project<select name="projectId">${A.data.projects.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></label><label>Due<input name="due" type="date"></label><label>Priority<select name="priority"><option value="high">High</option><option value="medium" selected>Medium</option><option value="low">Low</option></select></label><label>Repeat<select name="recurrence"><option value="">Does not repeat</option><option value="weekly">Weekly</option><option value="biweekly">Every 2 weeks</option></select></label><label>Meeting context<select name="meetingId"><option value="">No linked meeting</option>${A.data.meetings.map(m => `<option value="${esc(m.id)}">${esc(m.title)}</option>`).join("")}</select></label><button class="primary">+ Add task</button></form></section><section class="ov-card"><nav class="pill-tabs" aria-label="Task filters">${tabs.map(([id, label]) => `<button type="button" class="tab-pill ${filter === id ? "active" : ""}" data-task-filter="${id}">${label}</button>`).join("")}</nav>${list.map(t => `<article class="task-card"><span class="signal ${helpers.light(t)}"></span><div><strong>${esc(t.title)}</strong><small>${esc(projectName(t.projectId))} · ${esc(t.priority || "medium")} priority · ${esc(t.due || "No due date")}${t.recurrence ? " · " + esc(t.recurrence) : ""}</small>${t.meetingId ? `<button class="link-btn" data-open="${esc(t.meetingId)}">Meeting: ${esc(meetingName(t.meetingId))} →</button>` : ""}</div><select data-task-status="${esc(t.id)}"><option value="in-progress" ${t.status !== "done" ? "selected" : ""}>In progress</option><option value="done" ${t.status === "done" ? "selected" : ""}>Completed</option></select><button class="mini-delete" data-delete-task="${esc(t.id)}" aria-label="Delete task">×</button></article>`).join("") || helpers.empty("No tasks in this view.")}</section>`;
      box.querySelector("#globalTaskForm").addEventListener("submit", (event) => { event.preventDefault(); A.run(() => create(event.currentTarget)); });
      box.querySelectorAll("[data-task-filter]").forEach((button) => button.addEventListener("click", () => { A.taskFilter = button.dataset.taskFilter; A.renderSection(); }));
    },
  };
  // Task details (opened from Home): see everything about one task, edit it, finish it.
  function dialog() {
    let d = document.getElementById("taskDialog");
    if (d) return d;
    d = document.createElement("dialog");
    d.id = "taskDialog";
    d.className = "task-dialog";
    d.addEventListener("click", (event) => {
      if (event.target === d || event.target.closest(".dialog-close")) d.close();
    });
    document.body.append(d);
    return d;
  }
  A.tasks.openDetail = (id) => {
    const task = A.data.tasks.find((x) => x.id === id);
    if (!task) return;
    const d = dialog();
    const done = task.status === "done";
    const meeting = task.meetingId && A.data.meetings.find((m) => m.id === task.meetingId);
    const opt = (value, label, current) => `<option value="${esc(value)}" ${current === value ? "selected" : ""}>${esc(label)}</option>`;
    d.innerHTML = `<form method="dialog" class="task-detail"><button class="dialog-close" type="button" aria-label="Close">×</button><p class="eyebrow">TASK · ${done ? "COMPLETED" : "IN PROGRESS"}</p>
      <label>Task<textarea name="title" rows="2" required>${esc(task.title)}</textarea></label>
      <div class="task-detail-grid"><label>Project<select name="projectId">${A.data.projects.map((p) => opt(p.id, p.name, task.projectId)).join("")}</select></label>
      <label>Due date<input name="due" type="date" value="${esc(task.due || "")}"></label>
      <label>Remind at<input name="remindAt" type="datetime-local" value="${esc(task.remindAt || "")}"></label>
      <label>Priority<select name="priority">${[["high", "High"], ["medium", "Medium"], ["low", "Low"]].map(([v, l]) => opt(v, l, task.priority || "medium")).join("")}</select></label></div>
      ${meeting ? `<p class="task-detail-meeting">From meeting: <button type="button" class="link-btn" data-task-meeting>${esc(meeting.title || "Untitled meeting")} →</button></p>` : ""}
      <div class="task-detail-actions"><button type="button" class="primary" data-task-finish>${done ? "Reopen task" : "✓ Mark as done"}</button><button type="submit" class="secondary">Save changes</button></div></form>`;
    const form = d.querySelector("form");
    const values = () => ({ ...task, title: form.elements.title.value.trim() || task.title, projectId: form.elements.projectId.value, due: form.elements.due.value, remindAt: form.elements.remindAt.value, priority: form.elements.priority.value });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      A.run(async () => { await A.save("tasks", values()); d.close(); A.render(); A.notice?.("Task saved."); });
    });
    d.querySelector("[data-task-finish]").addEventListener("click", () => A.run(async () => {
      await A.setTaskStatus(values(), done ? "in-progress" : "done");
      d.close();
      A.render();
      A.notice?.(done ? "Task reopened." : "Task completed.");
    }));
    d.querySelector("[data-task-meeting]")?.addEventListener("click", () => { d.close(); A.run(() => A.open(meeting.id)); });
    d.showModal();
  };
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      A.run(async () => { await A.navigate("tasks"); document.querySelector("#globalTaskForm [name=title]")?.focus(); });
    }
  });
})();
