/* Timeline (Gantt) screen: projects and their tasks as bars on a calendar, with
 * progress, health, meetings and "starts after" links. zminutes-pro.js calls
 * ZMTimeline(helpers) and uses the returned view(), mounted() and actions.
 * Dates are "YYYY-MM-DD" keys; a bar covers both its first and last day. */
window.ZMTimeline = (h) => {
  const { A, ui, esc, icon, today, dateOf, addDays, weekStart, ddmm, plural } = h;
  const ZOOM = { week: 34, month: 12, quarter: 4 };
  const LABEL = { week: "Weeks", month: "Months", quarter: "Quarters" };
  const ROW = { cal: 40, cat: 32, project: 46, task: 36 };
  const HEAD = 52;
  const DAY = 86400000;
  const days = (a, b) => Math.round((dateOf(b) - dateOf(a)) / DAY);
  const min = (list) => list.filter(Boolean).sort()[0] || "";
  const max = (list) => list.filter(Boolean).sort().at(-1) || "";
  const saved = localStorage.getItem("zminutes-timeline-zoom");
  const state = { zoom: ZOOM[saved] ? saved : "month", cat: "all", project: "", done: false, empty: false, closed: new Set(), at: null, top: 0 };
  let from = today(); // first day drawn

  // ---- what the bars mean ----
  function taskSpan(t) {
    const end = t.due || t.startDate || t.scheduledDate;
    if (!end) return null;
    const start = t.startDate || (t.scheduledDate && t.scheduledDate < end ? t.scheduledDate : end);
    return { start: start > end ? end : start, end };
  }
  function projectSpan(p, tasks) {
    const spans = tasks.map(taskSpan).filter(Boolean);
    const end = p.dueDate || max([p.startDate, ...spans.map((s) => s.end)]);
    if (!end) return null;
    const start = p.startDate || min(spans.map((s) => s.start)) || end;
    return { start: start > end ? end : start, end };
  }
  // Behind = the share of tasks done is well below the share of time used.
  function health(p, tasks, span) {
    const t = today(), open = tasks.filter((x) => x.status !== "done");
    if (p.status === "done" || (tasks.length && !open.length)) return { key: "done", text: "Done" };
    if (!span) return { key: "none", text: "No dates" };
    if (span.end < t) return { key: "late", text: `Late ${plural(days(span.end, t), "day")}` };
    const overdue = open.filter((x) => x.due && x.due < t).length;
    if (overdue) return { key: "risk", text: `${overdue} overdue` };
    if (span.start > t) return { key: "ok", text: "Upcoming" };
    if (!tasks.length) return { key: "none", text: "No tasks" };
    const time = days(span.start, t) / (days(span.start, span.end) + 1), work = 1 - open.length / tasks.length;
    return work < time - 0.2 ? { key: "risk", text: "Behind" } : { key: "ok", text: "On track" };
  }
  const tasksOf = (id) => A.data.tasks.filter((t) => t.projectId === id);
  const progress = (tasks) => (tasks.length ? Math.round((tasks.filter((t) => t.status === "done").length / tasks.length) * 100) : 0);

  // ---- rows ----
  function rows() {
    const out = [];
    if (!state.project) out.push({ kind: "cal" });
    for (const c of h.categories()) {
      if (!state.project && state.cat !== "all" && state.cat !== c.id) continue;
      const list = h.projectsIn(c.id)
        .filter((p) => (state.project ? p.id === state.project : state.done || p.status !== "done"))
        .map((p) => { const tasks = tasksOf(p.id); return { p, tasks, span: projectSpan(p, tasks) }; })
        // A project with no tasks and no dates of its own has nothing to follow here.
        .filter((x) => state.project || state.empty || x.tasks.length || x.p.startDate || x.p.dueDate)
        .sort((a, b) => (a.span?.end || "9999").localeCompare(b.span?.end || "9999") || a.p.name.localeCompare(b.p.name));
      if (!list.length) continue;
      out.push({ kind: "cat", c });
      for (const { p, tasks, span } of list) {
        out.push({ kind: "project", p, c, tasks, span, health: health(p, tasks, span) });
        if (state.closed.has(p.id)) continue;
        tasks.filter((t) => state.done || t.status !== "done")
          .map((t) => ({ kind: "task", t, c, span: taskSpan(t) }))
          .sort((a, b) => (a.span?.start || "9999").localeCompare(b.span?.start || "9999") || (a.span?.end || "").localeCompare(b.span?.end || ""))
          .forEach((r) => out.push(r));
      }
    }
    return out;
  }
  const place = (span, px) => `left:${days(from, span.start) * px}px;width:${Math.max(px, (days(span.start, span.end) + 1) * px)}px`;
  const spanText = (s) => (s.start === s.end ? ddmm(s.end) : `${ddmm(s.start)} – ${ddmm(s.end)}`);

  function header(count, px) {
    const months = [], cells = [];
    const month = (key, long) => dateOf(key).toLocaleDateString("en-GB", long ? { month: "long", year: "numeric" } : { month: "short" });
    for (let i = 0; i < count;) {
      const key = addDays(from, i), d = dateOf(key);
      const unit = state.zoom === "quarter" ? new Date(d.getFullYear() + 1, 0, 1, 12) : new Date(d.getFullYear(), d.getMonth() + 1, 1, 12);
      const n = Math.min(count - i, Math.round((unit - d) / DAY));
      months.push(`<span style="width:${n * px}px"><b>${state.zoom === "quarter" ? d.getFullYear() : month(key, true)}</b></span>`);
      i += n;
    }
    for (let i = 0; i < count;) {
      const key = addDays(from, i), d = dateOf(key);
      const n = Math.min(count - i, state.zoom === "week" ? 1 : state.zoom === "month" ? 7 : Math.round((new Date(d.getFullYear(), d.getMonth() + 1, 1, 12) - d) / DAY));
      cells.push(`<span class="${key <= today() && today() < addDays(key, n) ? "now" : ""}" style="width:${n * px}px">${state.zoom === "week" ? `${"SMTWTFS"[d.getDay()]} ${d.getDate()}` : n * px < 26 ? "" : state.zoom === "month" ? ddmm(key) : month(key)}</span>`);
      i += n;
    }
    return `<div class="tl-head"><div class="tl-corner">Project / task</div><div class="tl-scale"><div class="tl-months">${months.join("")}</div><div class="tl-cells">${cells.join("")}</div></div></div>`;
  }

  // "Starts after" links; red when the follower starts before the first one ends.
  function links(list, px) {
    const at = new Map();
    let y = 0;
    for (const r of list) {
      if (r.kind === "task" && r.span) at.set(r.t.id, { y: y + ROW.task / 2, span: r.span });
      y += ROW[r.kind];
    }
    const paths = [];
    for (const r of list) {
      const to = r.kind === "task" && at.get(r.t.id), prev = to && at.get(r.t.afterId);
      if (!prev) continue;
      const x1 = (days(from, prev.span.end) + 1) * px, x2 = days(from, to.span.start) * px, bad = to.span.start <= prev.span.end;
      const turn = to.y > prev.y ? to.y - ROW.task / 2 : to.y + ROW.task / 2;
      const d = x2 >= x1 + 14 ? `M${x1} ${prev.y}h7V${to.y}H${x2 - 2}` : `M${x1} ${prev.y}h7V${turn}H${x2 - 10}V${to.y}H${x2 - 2}`;
      paths.push(`<path class="${bad ? "bad" : ""}" d="${d}" marker-end="url(#${bad ? "tlArrowBad" : "tlArrow"})"/>`);
    }
    if (!paths.length) return "";
    const marker = (id, cls) => `<marker id="${id}" class="${cls}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z"/></marker>`;
    return `<svg class="tl-links" height="${y}" aria-hidden="true"><defs>${marker("tlArrow", "")}${marker("tlArrowBad", "bad")}</defs>${paths.join("")}</svg>`;
  }

  // Meetings and Google events of every project: several days as a bar, one day as a dot.
  function calendarRow(px, count) {
    const byDay = new Map(), bars = [], last = addDays(from, count - 1);
    for (const ev of h.calendarEvents()) {
      if (ev.date > last || (ev.endDate || ev.date) < from) continue;
      if (ev.endDate > ev.date) bars.push(ev);
      else byDay.set(ev.date, [...(byDay.get(ev.date) || []), ev]);
    }
    const time = (ev) => (ev.allDay ? "All day" : `${String(Math.floor(ev.start / 60)).padStart(2, "0")}:${String(ev.start % 60).padStart(2, "0")}`);
    const go = (day, title) => `data-action="tl-day" data-day="${day}" title="${esc(title)}" aria-label="${esc(title)}. Open this day in the Calendar"`;
    return `<div class="tl-row cal"><div class="tl-name">${icon("calendar", "sm")}<button type="button" class="tl-open" data-action="tl-day" data-day="${today()}">Calendar</button></div><div class="tl-track">${bars.map((ev) => `<button type="button" class="tl-busy" ${go(ev.date < from ? from : ev.date, `${spanText({ start: ev.date, end: ev.endDate })}: ${ev.title}`)} style="${place({ start: ev.date < from ? from : ev.date, end: ev.endDate > last ? last : ev.endDate }, px)}">${esc(ev.title)}</button>`).join("")}${[...byDay].map(([day, evs]) => `<button type="button" class="tl-dot" ${go(day, `${ddmm(day)}: ${evs.map((ev) => `${time(ev)} ${ev.title}`).join(", ")}`)} style="left:${(days(from, day) + 0.5) * px}px">${px >= 12 && evs.length > 1 ? evs.length : ""}</button>`).join("")}</div></div>`;
  }
  function row(r, px, count) {
    if (r.kind === "cal") return calendarRow(px, count);
    if (r.kind === "cat") return `<div class="tl-row cat" style="--c:${esc(r.c.color)}"><div class="tl-name"><span class="swatch"></span>${esc(r.c.icon || "")} ${esc(r.c.name)}</div><div class="tl-track"></div></div>`;
    const project = r.kind === "project", id = project ? r.p.id : r.t.id, name = project ? r.p.name : r.t.title;
    const open = project ? `data-action="edit-project" data-project="${esc(id)}"` : `data-action="edit-task" data-id="${esc(id)}"`;
    const key = `data-tl="${project ? "project" : "task"}:${esc(id)}"`;
    const pct = project ? progress(r.tasks) : 0;
    const status = project ? r.health.key : r.t.status === "done" ? "done" : r.t.due && r.t.due < today() ? "late" : r.t.status === "waiting" ? "waiting" : "todo";
    const track = r.span
      ? `<button type="button" class="tl-bar ${r.kind} ${status}" ${key} ${open} style="${place(r.span, px)}" title="${esc(name)}: ${spanText(r.span)}${project ? `, ${pct}% done, ${r.health.text}` : ""}">${project ? `<span class="fill" style="width:${pct}%"></span>` : ""}<span class="txt">${project ? `${pct}%` : (days(r.span.start, r.span.end) + 1) * px < 34 ? "" : esc(name)}</span><span class="edge l"></span><span class="edge r"></span></button>`
      : `<button type="button" class="tl-hint" ${open}>No dates: drag here, or click to set them</button>`;
    const meetings = project ? A.data.meetings.filter((m) => m.projectId === id && m.date).map((m) => {
      const x = days(from, m.date.slice(0, 10));
      return x < 0 ? "" : `<button type="button" class="tl-meet" data-action="open-meeting" data-id="${esc(m.id)}" style="left:${(x + 0.5) * px}px" title="Meeting ${ddmm(m.date.slice(0, 10))}: ${esc(m.title || "Untitled meeting")}" aria-label="Open meeting ${esc(m.title || "Untitled meeting")}"></button>`;
    }).join("") : "";
    const slot = !project && r.t.scheduledTime && r.t.scheduledDate >= from ? `<button type="button" class="tl-slot" data-action="tl-day" data-day="${r.t.scheduledDate}" style="left:${days(from, r.t.scheduledDate) * px}px;width:${px}px" title="On the calendar ${ddmm(r.t.scheduledDate)}, ${esc(r.t.scheduledTime)}" aria-label="Time slot ${ddmm(r.t.scheduledDate)}, open the Calendar"></button>` : "";
    const label = project
      ? `<button type="button" class="tl-fold" data-action="tl-fold" data-id="${esc(id)}" aria-expanded="${!state.closed.has(id)}" aria-label="Show or hide the tasks of ${esc(name)}">${icon(state.closed.has(id) ? "chevR" : "chevD", "sm")}</button><button type="button" class="tl-open" data-action="go-project" data-id="${esc(id)}"><b>${esc(r.p.icon || "📁")} ${esc(name)}</b><small class="${r.health.key}">${r.tasks.length ? `${pct}% · ` : ""}${r.health.text}</small></button>`
      : `<input type="checkbox" class="check${r.t.status === "waiting" ? " wait" : ""}" data-check="${esc(id)}" ${r.t.status === "done" ? "checked" : ""} aria-label="Mark “${esc(name)}” done"><button type="button" class="tl-open" ${open}>${esc(name)}</button>`;
    return `<div class="tl-row ${r.kind}${status === "done" ? " is-done" : ""}" style="--c:${esc(r.c.color)}"><div class="tl-name">${label}</div><div class="tl-track" ${r.span ? "" : `data-draw="${project ? "project" : "task"}:${esc(id)}"`}>${track}${meetings}${slot}</div></div>`;
  }

  function view() {
    if (state.project && !A.data.projects.some((p) => p.id === state.project)) state.project = "";
    const list = rows(), px = ZOOM[state.zoom], t = today();
    const spans = list.map((r) => r.span).filter(Boolean);
    const first = max([addDays(t, -365), min([addDays(t, -14), ...spans.map((s) => addDays(s.start, -7))])]);
    const last = min([addDays(t, 730), max([addDays(t, 60), ...spans.map((s) => addDays(s.end, 21))])]);
    from = weekStart(first);
    const count = Math.max(days(from, last) + 1, Math.ceil(1600 / px)), width = count * px;
    const health = list.filter((r) => r.kind === "project").map((r) => r.health.key);
    const n = (k) => health.filter((x) => x === k).length;
    const item = (action, on, label, attrs = "") => `<button type="button" role="menuitemcheckbox" aria-checked="${on}" class="menu-item" data-action="${action}" ${attrs}><span class="tick">${on ? "✓" : ""}</span>${label}</button>`;
    const cat = (id, label) => item("tl-cat", !state.project && state.cat === id, label, `data-id="${esc(id)}"`);
    const only = state.project ? A.data.projects.find((p) => p.id === state.project) : h.categories().find((c) => c.id === state.cat);
    return `<section class="tl-top"><h1>${icon("gantt", "sm")} Timeline</h1><p>${plural(health.length, "project")} • <span class="green-text">${n("ok")} on track</span> • <span class="amber-text">${n("risk")} at risk</span> • <span class="red-text">${n("late")} late</span></p>
        <span class="tl-acts"><span class="menu-wrap"><button type="button" class="btn sm${only ? " blue" : ""}" data-action="menu" aria-haspopup="menu">${only ? `${esc(only.icon || "")} ${esc(only.name)}` : "Filter"} ${icon("chevD", "sm")}</button>
          <span class="menu-pop tl-filter" role="menu" hidden>${cat("all", "All categories")}${h.categories().map((c) => cat(c.id, `${esc(c.icon || "")} ${esc(c.name)}`)).join("")}
            <select class="field" data-change="tl-project" aria-label="Filter by project"><option value="">Project: All</option>${h.projectOptions(state.project)}</select>
            ${item("tl-done", state.done, "Show done")}${item("tl-empty", state.empty, "Show projects without tasks")}<button type="button" role="menuitem" class="menu-item" data-action="tl-today"><span class="tick"></span>Go to today</button></span></span>
        <span class="seg">${Object.keys(ZOOM).map((z) => `<button class="${state.zoom === z ? "active" : ""}" data-action="tl-zoom" data-zoom="${z}">${LABEL[z]}</button>`).join("")}</span>
        <button class="btn sm primary" data-action="new-task" ${state.project ? `data-project="${esc(state.project)}"` : ""}>${icon("plus", "sm")} Quick task</button></span></section>
      ${list.some((r) => r.kind !== "cal") ? `<section class="card tl-card"><div class="tl" data-zoom="${state.zoom}" style="--px:${px}px;--w:${width}px"><div class="tl-in">${header(count, px)}<div class="tl-body">${list.map((r) => row(r, px, count)).join("")}${links(list, px)}<div class="tl-today" style="--x:${(days(from, t) + 0.5) * px}px"></div></div></div></div>
        <div class="legend tl-legend"><span style="--c:#3b82f6">To do</span><span style="--c:#10b981">On track or done</span><span style="--c:#f59e0b">At risk or waiting</span><span style="--c:#ef4444">Late</span><span class="dia" style="--c:#60a5fa">Meeting</span><span style="--c:#22d3ee">Time slot on the Calendar</span><span style="--c:#94a3b8">Arrow: starts after</span></div>
        <p class="tl-tip">Drag a bar to move it, or its ends to change the dates. Click a bar for details.</p><div class="cal-tools tl-tools">${h.planToggle()}${window.ZMCalendar?.connected?.() ? `<button class="btn sm" data-action="gcal-sync">${icon("sync", "sm")} Sync Google</button>` : ""}</div></section>` : '<div class="empty">Nothing here yet. Projects show up once they have a task or a date. Add a task, or change the filter.</div>'}`;
  }

  // Keep the same days in view when the screen is redrawn; start a little before today.
  function mounted() {
    const box = document.querySelector(".zp .tl");
    if (!box) return;
    const px = ZOOM[state.zoom];
    box.scrollLeft = state.at === null
      ? (days(from, today()) + 0.5) * px - (box.clientWidth - box.querySelector(".tl-corner").offsetWidth) * 0.25
      : (state.at - dateOf(from) / DAY) * px;
    box.scrollTop = state.top;
    box.addEventListener("scroll", () => { state.at = dateOf(from) / DAY + box.scrollLeft / px; state.top = box.scrollTop; }, { passive: true });
  }

  // ---- changing dates ----
  const task = (id) => A.data.tasks.find((t) => t.id === id);
  const shifted = (span, n) => ({ start: addDays(span.start, n), end: addDays(span.end, n) });
  // Open tasks that start after this one and would now start too early, pushed back in turn.
  function followers(id, end, seen = new Set([id])) {
    const out = [];
    for (const t of A.data.tasks) {
      const span = t.afterId === id && t.status !== "done" && !seen.has(t.id) && taskSpan(t);
      if (!span || span.start > end) continue;
      seen.add(t.id);
      const next = shifted(span, days(span.start, end) + 1);
      out.push({ t, next }, ...followers(t.id, next.end, seen));
    }
    return out;
  }
  // A task with only a due date keeps having only a due date.
  const withSpan = (t, s, keepStart) => ({ ...t, due: s.end, startDate: s.start === s.end && !keepStart && !t.startDate ? "" : s.start });
  async function setTask(id, span) {
    const t = task(id);
    if (!t) return;
    await A.save("tasks", withSpan(t, span, false));
    const later = followers(id, span.end);
    A.render();
    h.toast(`${t.title}: ${spanText(span)}`);
    if (!later.length) return h.push({ tasks: [id] });
    if (!(await h.confirm(`${later.map((x) => `“${esc(x.t.title)}” → ${spanText(x.next)}`).join("<br>")}`, { title: `Move ${plural(later.length, "following task")} too?`, ok: "Move them", danger: false }))) return h.push({ tasks: [id] });
    for (const x of later) await A.save("tasks", withSpan(task(x.t.id), x.next, true));
    A.render();
    await h.push({ tasks: [id, ...later.map((x) => x.t.id)] });
  }
  async function setProject(id, span, moved) {
    const p = A.data.projects.find((x) => x.id === id);
    if (!p) return;
    const open = moved ? tasksOf(id).filter((t) => t.status !== "done" && taskSpan(t)) : [];
    if (open.length && !(await h.confirm(`“${esc(p.name)}” and its ${plural(open.length, "open task")} with dates will move by ${moved > 0 ? "+" : "−"}${plural(Math.abs(moved), "day")}.`, { title: "Move the whole project?", ok: "Move all", danger: false }))) return;
    for (const t of open) await A.save("tasks", withSpan(task(t.id), shifted(taskSpan(t), moved), false));
    await A.save("projects", { ...A.data.projects.find((x) => x.id === id), startDate: span.start, dueDate: span.end });
    A.render();
    h.toast(`${p.name}: ${spanText(span)}`);
    await h.push({ projects: [id], tasks: open.map((t) => t.id) });
  }

  let drag = null, eatClick = false;
  const track = () => [...document.querySelectorAll(drag.mode === "draw" ? ".zp [data-draw]" : ".zp [data-tl]")].find((el) => (drag.mode === "draw" ? el.dataset.draw : el.dataset.tl) === drag.key);
  document.addEventListener("pointerdown", (e) => {
    if (e.button || !e.isPrimary || e.pointerType === "touch") return;
    const bar = e.target.closest(".zp .tl-bar"), empty = !bar && e.target.closest(".zp .tl-track[data-draw]");
    if (!bar && !empty) return;
    const [kind, ...rest] = (bar?.dataset.tl || empty.dataset.draw).split(":"), id = rest.join(":");
    const span = bar && (kind === "task" ? taskSpan(task(id)) : projectSpan(A.data.projects.find((p) => p.id === id), tasksOf(id)));
    const box = e.target.closest(".tl"), at = empty ? addDays(from, Math.floor((e.clientX - empty.getBoundingClientRect().left) / ZOOM[state.zoom])) : "";
    drag = { kind, id, key: `${kind}:${id}`, span: span || { start: at, end: at }, mode: empty ? "draw" : e.target.closest(".edge.l") ? "start" : e.target.closest(".edge.r") ? "end" : "move", x: e.clientX, scroll: box.scrollLeft, next: null };
  });
  document.addEventListener("pointermove", (e) => {
    if (!drag || drag.off) return;
    if (!drag.next && Math.abs(e.clientX - drag.x) < 5) return;
    const el = track(), box = el?.closest(".tl");
    if (!el) return;
    const px = ZOOM[state.zoom], n = Math.round((e.clientX - drag.x + box.scrollLeft - drag.scroll) / px), s = drag.span;
    const limit = (key, low, high) => (low && key < low ? low : high && key > high ? high : key);
    drag.next = drag.mode === "move" ? shifted(s, n)
      : drag.mode === "start" ? { start: limit(addDays(s.start, n), "", s.end), end: s.end }
      : drag.mode === "end" ? { start: s.start, end: limit(addDays(s.end, n), s.start, "") }
      : n < 0 ? { start: addDays(s.start, n), end: s.end } : { start: s.start, end: addDays(s.end, n) };
    drag.n = n;
    let show = el;
    if (drag.mode === "draw") {
      show = el.querySelector(".tl-bar") || el.appendChild(Object.assign(document.createElement("span"), { className: `tl-bar ${drag.kind} todo` }));
      show.textContent = spanText(drag.next);
    } else {
      show.classList.add("dragging");
      show.querySelector(".txt").textContent = spanText(drag.next);
    }
    show.style.cssText = place(drag.next, px);
  });
  document.addEventListener("pointerup", () => {
    const d = drag;
    drag = null;
    if (!d || (!d.next && !d.off)) return; // a plain click
    eatClick = true;
    setTimeout(() => { eatClick = false; }, 50);
    if (d.off) return;
    if (d.mode !== "draw" && d.next.start === d.span.start && d.next.end === d.span.end) return A.render();
    A.run(async () => {
      try { await (d.kind === "task" ? setTask(d.id, d.next) : setProject(d.id, d.next, d.mode === "move" ? d.n : 0)); }
      finally { A.render(); }
    });
  });
  const cancel = () => { if (drag?.next) { drag.off = true; A.render(); } };
  document.addEventListener("pointercancel", () => { cancel(); drag = null; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") cancel(); });
  window.addEventListener("click", (e) => {
    if (!eatClick) return;
    eatClick = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);

  // ---- buttons ----
  function action(name, el) {
    if (name === "tl-zoom") {
      state.zoom = el.dataset.zoom;
      state.at = null;
      localStorage.setItem("zminutes-timeline-zoom", state.zoom);
    } else if (name === "tl-cat") { state.cat = el.dataset.id; state.project = ""; }
    else if (name === "tl-done") state.done = !state.done;
    else if (name === "tl-empty") state.empty = !state.empty;
    else if (name === "tl-today") state.at = null;
    else if (name === "tl-fold") state.closed.has(el.dataset.id) ? state.closed.delete(el.dataset.id) : state.closed.add(el.dataset.id);
    A.render();
  }
  const show = (projectId) => { state.project = projectId || ""; state.cat = "all"; state.at = null; state.top = 0; if (projectId) state.closed.delete(projectId); };
  // Tasks that may come before this one: same project, and not already waiting for it.
  function canPrecede(t) {
    const behind = new Set([t.id]);
    for (let grew = true; grew;) {
      grew = false;
      for (const x of A.data.tasks) if (behind.has(x.afterId) && !behind.has(x.id)) { behind.add(x.id); grew = true; }
    }
    return A.data.tasks.filter((x) => x.projectId === t.projectId && !behind.has(x.id) && (x.status !== "done" || x.id === t.afterId));
  }
  return { view, mounted, action, show, canPrecede, state, setFilter: (id) => { state.project = id; state.top = 0; A.render(); } };
};
