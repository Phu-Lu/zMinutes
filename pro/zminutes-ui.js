/* zMinutes Pro — UI for the preview: router, sidebar, the six screens,
 * modals, Quick Capture. Everything reads from ZMStore and re-renders when
 * the store changes, so a task ticked on one screen updates all of them. */
(() => {
  const S = window.ZMStore;
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  // ---------- icons (simple line icons drawn for this app) ----------
  const ICONS = {
    home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
    folder: "M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
    calendar: "M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10h16M8 2v4M16 2v4",
    check: "M20 11v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11M8 11l3 3 9-9",
    note: "M11 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-6M17.5 3.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z",
    gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
    bell: "M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0",
    search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3",
    plus: "M12 5v14M5 12h14",
    menu: "M4 6h16M4 12h16M4 18h16",
    chevR: "M9 6l6 6-6 6", chevL: "M15 6l-6 6 6 6", chevD: "M6 9l6 6 6-6",
    arrowR: "M5 12h14M13 6l6 6-6 6",
    video: "M15 10l5-3v10l-5-3zM3 7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
    share: "M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4",
    sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z",
    list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
    columns: "M4 4h16v16H4zM9.3 4v16M14.7 4v16",
    chart: "M5 20v-6M12 20V8M19 20V4",
    clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
    user: "M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z",
    users: "M17 21a6 6 0 0 0-12 0M11 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21a5 5 0 0 0-4-4.9M16 4.1a4 4 0 0 1 0 7.8",
    tag: "M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01",
    pin: "M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
    eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
    clip: "M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8L10 17.9a1.7 1.7 0 0 1-2.4-2.4l8-8",
    hourglass: "M6 2h12M6 22h12M7 2c0 5 5 6 5 10S7 17 7 22M17 2c0 5-5 6-5 10s5 5 5 10",
    more: "M12 6h.01M12 12h.01M12 18h.01",
    inbox: "M3 13h5l1 3h6l1-3h5M5 5h14l2 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6z",
    mic: "M12 15a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v7a3 3 0 0 0 3 3zM19 11a7 7 0 0 1-14 0M12 18v3",
    filter: "M3 4h18l-7 8v6l-4 2v-8z",
    edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  };
  const icon = (name, cls = "") => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name] || ""}"/></svg>`;
  const hydrateIcons = (root = document) => root.querySelectorAll("i[data-icon]").forEach((i) => { i.outerHTML = icon(i.dataset.icon); });

  // ---------- formatting ----------
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const DOW_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const dateOf = (key) => new Date(key + "T12:00:00");
  const ddmm = (key) => (key ? `${key.slice(8, 10)}/${key.slice(5, 7)}` : "");
  const ddmmyyyy = (key) => (key ? `${ddmm(key)}/${key.slice(0, 4)}` : "");
  const longDate = (key) => `${DOW_LONG[dateOf(key).getDay()]}, ${ddmmyyyy(key)}`;
  const dueText = (key) => {
    if (!key) return "No due date";
    const t = S.today();
    if (key === t) return `Today (${ddmm(key)})`;
    if (key === S.addDays(t, 1)) return `Tomorrow (${ddmm(key)})`;
    return ddmm(key);
  };
  const timeOf = (m) => m.date.slice(11, 16);
  const ago = (ts) => {
    const min = Math.round((Date.now() - (ts || Date.now())) / 60000);
    if (min < 2) return "just now";
    if (min < 60) return `${min} min ago`;
    const h = Math.round(min / 60);
    if (h < 24) return `${h} hour${h > 1 ? "s" : ""} ago`;
    const d = Math.round(h / 24);
    if (d === 1) return "yesterday";
    if (d < 7) return `${d} days ago`;
    return `${Math.round(d / 7)} week${d >= 14 ? "s" : ""} ago`;
  };
  const toMin = (hhmm) => { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + (m || 0); };
  const fromMin = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  // ---------- shared bits ----------
  const catTag = (cat) => (cat ? `<span class="tag cat" style="--c:${cat.color}">${esc(cat.name)}</span>` : "");
  const mention = (cat) => (cat ? ` <span class="mention">@${esc(cat.name)}</span>` : "");
  const STATUS = { active: "Active", waiting: "Waiting", survey: "Survey", done: "Done" };
  const meetingsOf = (projectId) => S.all("meetings").filter((m) => m.projectId === projectId).sort((a, b) => b.date.localeCompare(a.date));
  const tasksOf = (projectId) => S.all("tasks").filter((t) => t.projectId === projectId);
  const isPast = (m) => `${m.date.slice(0, 10)}T${m.end || timeOf(m)}` < nowKey();
  const nowKey = () => { const d = new Date(); return `${S.today()}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const notePreview = (m) => (m.aiSummary || m.rawNotes || "").replace(/\s+/g, " ").trim();
  const htmlFromText = (text) => esc(text).replace(/\n/g, "<br>");

  // ---------- UI state ----------
  const ui = {
    catsOpen: true, expanded: new Set(["zebra"]),
    catTab: "all", projTab: "meeting", session: {}, review: null,
    tasksView: "kanban", tasksFilter: "all", tasksProject: "",
    calView: "week", calAnchor: S.today(),
    notesFilter: "all", notesTag: "", notesQuery: "", noteId: null, notesReading: false,
    refocus: null,
  };

  // ---------- router ----------
  function route() {
    const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
    const name = parts[0] || "home";
    return { name, id: parts[1] || null };
  }
  const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

  // ---------- sidebar ----------
  function renderSidebar(r) {
    const activeCat = r.name === "category" ? r.id : r.name === "project" ? S.project(r.id)?.categoryId : null;
    const item = (href, ic, label, on, extra = "") => `<a class="nav-item${on ? " active" : ""}" href="${href}">${icon(ic)}<span>${label}</span>${extra}</a>`;
    const tree = S.all("categories").map((c) => {
      const open = ui.expanded.has(c.id);
      const projects = S.all("projects").filter((p) => p.categoryId === c.id);
      return `<a class="nav-item${r.name === "category" && r.id === c.id ? " active" : ""}" href="#/category/${c.id}"><span class="emoji">${c.icon}</span><span>${esc(c.name)}</span>
          <button class="icon-btn chev-btn" data-action="expand" data-id="${c.id}" aria-label="${open ? "Collapse" : "Expand"} ${esc(c.name)}" style="margin-left:auto;width:26px;height:26px">${icon(open ? "chevD" : "chevR", "sm")}</button></a>
        ${open ? `<div class="tree">${projects.map((p) => `<a class="nav-item${r.name === "project" && r.id === p.id ? " active" : ""}" href="#/project/${p.id}"><span class="emoji">${p.icon}</span><span>${esc(p.name)}</span></a>`).join("") || '<span class="faint" style="padding:6px 10px;font-size:13px">No projects yet</span>'}</div>` : ""}`;
    }).join("");
    $("#sidebar").innerHTML = `
      ${item("#/home", "home", "Home", r.name === "home")}
      <a class="nav-item${["categories", "category", "project"].includes(r.name) && !activeCat ? " active" : ""}${ui.catsOpen ? " open" : ""}" href="#/categories">${icon("folder")}<span>Categories</span>
        <button class="icon-btn" data-action="toggle-cats" aria-label="Show or hide categories" style="margin-left:auto;width:28px;height:28px">${icon(ui.catsOpen ? "chevD" : "chevR", "sm")}</button></a>
      ${ui.catsOpen ? `<div class="tree">${tree}</div>` : ""}
      ${item("#/calendar", "calendar", "Calendar", r.name === "calendar")}
      ${item("#/tasks", "check", "All Tasks", r.name === "tasks")}
      ${item("#/notes", "note", "Notes &amp; Summaries", r.name === "notes")}
      ${item("#/settings", "gear", "Settings", r.name === "settings")}
      <div class="nav-sep"></div>
      <p class="nav-label">Quick categories</p>
      ${S.all("categories").map((c) => `<a class="nav-item${activeCat === c.id ? " active" : ""}" href="#/category/${c.id}"><span class="swatch" style="--c:${c.color}"></span><span>${esc(c.name)}</span><span class="count">${S.categoryStats(c.id).open}</span></a>`).join("")}
      <p class="sidebar-foot">Preview · sample data</p>`;
  }

  function renderCrumbs(list) {
    $("#crumbs").innerHTML = list.map((c, i) => (i === list.length - 1
      ? `<span class="here">${c.label}</span>`
      : `<a href="${c.href}">${c.label}</a><span class="sep">›</span>`)).join("");
  }

  // ---------- task pieces ----------
  function taskMeta(t, { showCat = true } = {}) {
    const cat = S.categoryOf(t), urgentDue = t.status !== "done" && t.dueDate && t.dueDate <= S.today();
    const bits = [];
    if (t.dueDate) bits.push(`<span class="${urgentDue ? "red-text" : ""}">Due: ${dueText(t.dueDate)}</span>`);
    if (t.assignee) bits.push(`<span>${icon("user", "sm")} ${esc(t.assignee)}</span>`);
    if (t.priority === "high" && t.status !== "done") bits.push(`<span class="red-text">● Urgent</span>`);
    if (t.status === "waiting") bits.push(`<span class="amber-text">${icon("hourglass", "sm")} ${esc(t.waitingNote || "Waiting")}</span>`);
    if (showCat && cat) bits.push(`<span>${icon("tag", "sm")} #${esc(cat.name.replace(/\W+/g, ""))}</span>`);
    if (t.draft) bits.push(`<span class="tag purple">Draft</span>`);
    return bits.join('<span class="pipe">|</span>');
  }
  const taskCheck = (t) => `<input type="checkbox" class="check${t.status === "waiting" ? " wait" : ""}" data-check="${t.id}" ${t.status === "done" ? "checked" : ""} aria-label="Mark “${esc(t.title)}” done">`;
  function tcard(t) {
    return `<div class="tcard ${t.status}${t.draft ? " draft" : ""}">${taskCheck(t)}<div class="grow"><div class="title" data-action="edit-task" data-id="${t.id}">${esc(t.title)}</div>
      <div class="meta">${taskMeta(t)}</div>${t.note ? `<div class="note">(${esc(t.note)})</div>` : ""}</div></div>`;
  }
  function kcard(t) {
    const cat = S.categoryOf(t), m = t.meetingId && S.meeting(t.meetingId);
    const due = t.dueDate ? `<span class="tag red">Due: ${dueText(t.dueDate)}</span>` : "";
    let lead, tags, sub = "";
    if (t.status === "done") {
      lead = `<span class="ok-dot">✓</span>`;
      tags = `${catTag(cat)}${t.completedAt ? `<span class="tag green">Done ${ddmm(t.completedAt)}</span>` : ""}${t.assignee ? `<span class="tag">${icon("user", "sm")} ${esc(t.assignee)}</span>` : ""}`;
    } else if (t.status === "waiting") {
      lead = `<span class="hourglass">${icon("hourglass")}</span>`;
      tags = `${catTag(cat)}<span class="tag amber">${esc(t.waitingNote || "Waiting")}${t.assignee ? " · " + esc(t.assignee) : ""}</span>${due}`;
      if (t.note) sub = esc(t.note);
    } else {
      lead = `<span class="prio ${t.priority}" title="${t.priority} priority"></span>`;
      tags = `${catTag(cat)}${due}${t.priority === "high" ? '<span class="tag red">Urgent</span>' : ""}${t.tags?.map((x) => `<span class="tag">${esc(x)}</span>`).join("") || ""}`;
      const from = m ? `↳ from ${esc(m.title)}` : "";
      sub = [from, t.assignee ? `${icon("user", "sm")} ${esc(t.assignee)}` : ""].filter(Boolean).join(" · ");
    }
    return `<div class="kcard ${t.status}" draggable="true" data-drag="${t.id}"><span class="lead">${lead}</span><div class="grow"><div class="title" data-action="edit-task" data-id="${t.id}">${esc(t.title)}</div><div class="tags">${tags}</div>${sub ? `<div class="sub">${sub}</div>` : ""}</div></div>`;
  }
  function kanban(list, { compact = false } = {}) {
    const cols = [["todo", "TO DO", "#94a3b8"], ["waiting", "WAITING", "#f59e0b"], ["done", "DONE", "#10b981"]];
    return `<div class="kanban"${compact ? ' style="grid-template-columns:minmax(0,1fr)"' : ""}>${cols.map(([status, label, c]) => {
      const items = list.filter((t) => t.status === status);
      return `<div class="kcol ${status}" data-drop="${status}"><div class="kcol-head"><span class="dotc" style="--c:${c}"></span>${label} (${items.length})${status !== "done" ? `<button class="add" data-action="new-task" data-status="${status}" aria-label="Add a ${label.toLowerCase()} task">+</button>` : ""}</div>
        ${items.map(kcard).join("") || '<p class="faint" style="margin:6px 4px">Nothing here.</p>'}
        ${status !== "done" ? `<button class="dashed-add" data-action="new-task" data-status="${status}">${icon("plus", "sm")} Add card</button>` : ""}</div>`;
    }).join("")}</div>`;
  }

  // ---------- Screen 1: Home ----------
  function viewHome() {
    const t = S.today(), hour = new Date().getHours();
    const greet = hour < 12 ? "Good morning!" : hour < 18 ? "Good afternoon!" : "Good evening!";
    const todays = S.all("meetings").filter((m) => m.type === "meeting" && m.date.slice(0, 10) === t).sort((a, b) => a.date.localeCompare(b.date));
    const tasks = S.tasks();
    const toDo = tasks.filter((x) => x.status === "todo" && x.dueDate && x.dueDate <= t);
    const urgent = tasks.filter(S.isUrgent).sort((a, b) => (a.dueDate || "9").localeCompare(b.dueDate || "9"));
    const waiting = tasks.filter((x) => x.status === "waiting");
    const now = nowKey();
    const meetRow = (m) => {
      const cat = S.categoryOf(m), past = isPast(m), live = !past && m.date <= now;
      return `<div class="meet-row${past ? " past" : ""}${live ? " now" : ""}" style="--c:${cat?.color || "var(--blue)"}">
        <div class="time">${timeOf(m)} – ${esc(m.end || "")}${live ? ' · <span class="green-text">In progress</span>' : ""}</div>
        <div class="side">${catTag(cat)}<span class="actions">${m.meetUrl && !past ? `<a class="btn sm blue" href="${esc(m.meetUrl)}" target="_blank" rel="noopener">Join</a>` : ""}<a class="btn sm" href="#/project/${m.projectId}" data-action="open-session" data-id="${m.id}">${icon("note", "sm")} Notes</a></span></div>
        <div class="title">${esc(m.title)}</div></div>`;
    };
    const focusLine = (x) => {
      const m = x.meetingId && S.meeting(x.meetingId);
      const extra = [m ? `from ${esc(m.title)}` : "", x.dueDate ? `Due: ${dueText(x.dueDate).replace(/ \(.*\)/, "")}` : ""].filter(Boolean).join(" – ");
      return `<div class="focus-line">${taskCheck(x)}<div class="txt"><span data-action="edit-task" data-id="${x.id}" style="cursor:pointer">${esc(x.title)}</span>${mention(S.categoryOf(x))}${extra ? ` <span class="muted">(${extra})</span>` : ""}</div></div>`;
    };
    const waitLine = (x) => `<div class="focus-line"><span class="mark" data-action="edit-task" data-id="${x.id}" style="cursor:pointer">[~]</span><div class="txt"><span data-action="edit-task" data-id="${x.id}" style="cursor:pointer">${esc(x.title)}</span>${mention(S.categoryOf(x))} <span class="muted">(${esc(x.waitingNote || "Waiting")}${x.assignee ? " from " + esc(x.assignee) : ""})</span></div></div>`;
    return `
      <section class="card hero"><div><h1>${greet}</h1><p>${longDate(t)}</p></div>
        <div class="kpis"><a class="kpi blue" href="#/calendar"><b>${todays.length}</b><span>Meetings today</span></a><a class="kpi green" href="#/tasks" data-action="tasks-filter" data-filter="today"><b>${toDo.length}</b><span>To do today</span></a><a class="kpi amber" href="#/tasks" data-action="tasks-filter" data-filter="waiting"><b>${waiting.length}</b><span>Waiting</span></a></div></section>
      <div class="home-grid">
        <section class="card"><h2 class="card-title">🗓️ Today's meetings (Calendar)</h2>${todays.map(meetRow).join("") || '<div class="empty">No meetings today.</div>'}</section>
        <section class="card"><h2 class="card-title">🎯 Today's focus</h2>
          <div class="focus-head red">● Needs action now (${urgent.length})</div>${urgent.slice(0, 5).map(focusLine).join("") || '<p class="muted">Nothing urgent. Nice.</p>'}
          <div class="focus-head amber">${icon("hourglass")} Waiting for reply (${waiting.length})</div>${waiting.slice(0, 4).map(waitLine).join("") || '<p class="muted">Nobody to chase.</p>'}
        </section>
      </div>
      <h2 class="section-head">📁 Main categories</h2>
      <div class="cat-grid">${S.all("categories").map(catCard).join("")}<button class="add-card" data-action="new-category"><span class="plus">+</span>Add a category</button></div>`;
  }
  function catCard(c) {
    const s = S.categoryStats(c.id);
    const bits = [plural(s.projects, "project"), plural(s.open, "task"), s.meetingsThisWeek ? plural(s.meetingsThisWeek, "meeting") + " this week" : ""].filter(Boolean).join(" • ");
    return `<a class="card cat-card" href="#/category/${c.id}"><span class="emoji">${c.icon}</span><h3>${esc(c.fullName || c.name)}</h3><span class="stats">${bits}</span><div class="bar" style="--c:${c.color}"><span style="width:${s.progress}%"></span></div></a>`;
  }

  // ---------- Screen 2: Categories ----------
  function viewCategories() {
    return `<div class="page-head"><span class="head-icon">${icon("folder")}</span><div class="head-text"><h1>Categories</h1><p>Every area of your work and life, each with its own projects.</p></div><div class="actions"><button class="btn primary" data-action="new-category">${icon("plus")} New category</button></div></div>
      <div class="cat-grid">${S.all("categories").map(catCard).join("")}<button class="add-card" data-action="new-category"><span class="plus">+</span>Add a category</button></div>`;
  }
  function viewCategory(id) {
    const c = S.category(id);
    if (!c) return notFound("This category no longer exists.");
    const s = S.categoryStats(id);
    const projects = S.all("projects").filter((p) => p.categoryId === id).sort((a, b) => b.updated - a.updated);
    const count = (st) => projects.filter((p) => p.status === st).length;
    const tabs = [["all", "All projects", projects.length], ["active", "Active", count("active")], ["waiting", "Waiting", count("waiting")], ["done", "Done", count("done")]];
    const shown = ui.catTab === "all" ? projects : projects.filter((p) => p.status === ui.catTab);
    return `<div class="page-head"><span class="head-icon">${c.icon}</span><div class="head-text"><h1>Category: ${esc(c.fullName || c.name)}</h1>
        <p>${plural(s.active, "active project")} • ${plural(s.open, "open task")} • ${plural(s.meetingsThisWeek, "meeting")} this week • ${s.progress}% done</p></div>
        <div class="actions"><button class="btn primary" data-action="new-project" data-cat="${id}">${icon("plus")} New project</button><button class="btn" data-action="cat-stats" data-cat="${id}">${icon("chart")} Stats</button><button class="btn" data-action="edit-category" data-cat="${id}">${icon("gear")} Category settings</button></div></div>
      <div class="seg-tabs" role="tablist">${tabs.map(([k, l, n]) => `<button role="tab" class="${ui.catTab === k ? "active" : ""}" data-action="cat-tab" data-tab="${k}">${l} (${n})</button>`).join("")}</div>
      <div class="proj-grid">${shown.map(projCard).join("")}${ui.catTab === "all" || ui.catTab === "active" ? `<button class="card add-card proj-card" data-action="new-project" data-cat="${id}">+ New project in ${esc(c.name)}</button>` : ""}</div>
      ${shown.length ? "" : '<p class="muted">No projects with this status.</p>'}`;
  }
  function projCard(p) {
    const st = S.projectStats(p.id);
    const ms = meetingsOf(p.id);
    const next = ms.filter((m) => m.type === "meeting" && !isPast(m)).sort((a, b) => a.date.localeCompare(b.date))[0];
    const waitingOn = tasksOf(p.id).find((t) => t.status === "waiting" && !t.draft);
    const line = next ? `${esc(next.title)} (${ddmm(next.date.slice(0, 10))} – ${timeOf(next)})` : p.status === "waiting" && waitingOn ? `Waiting: ${esc(waitingOn.title)}` : "No meeting scheduled";
    const open = tasksOf(p.id).filter((t) => t.status === "todo" && !t.draft).slice(0, 3);
    const people = new Set(ms.flatMap((m) => m.participants || [])).size;
    return `<a class="card proj-card" href="#/project/${p.id}"><h3>${p.icon} ${esc(p.name)}</h3>
      <div class="badges"><span class="badge ${p.status}">${STATUS[p.status] || p.status}</span>${p.priority === "high" ? '<span class="badge high">High priority</span>' : ""}</div>
      <div><b>${st.done} / ${st.total}</b> tasks done (${st.progress}%)</div><div class="bar"><span style="width:${st.progress}%"></span></div>
      <div class="line">${icon("calendar", "sm")} ${line}</div>
      <div class="bullets">${open.map((t) => "• " + esc(t.title)).join(" ") || '<span class="muted">No open tasks.</span>'}</div>
      <div class="foot">${icon("note", "sm")} ${plural(ms.length, "meeting note")}${people ? ` • ${icon("users", "sm")} ${plural(people, "person")}` : ""} • Updated: ${ago(p.updated)}</div></a>`;
  }

  // ---------- Screen 3: Project workspace ----------
  function viewProject(id) {
    const p = S.project(id);
    if (!p) return notFound("This project no longer exists.");
    const ms = meetingsOf(id);
    let sid = ui.session[id];
    // Default: the latest meeting that has already started (its notes are the fresh ones).
    if (!ms.some((m) => m.id === sid)) sid = ui.session[id] = (ms.find((m) => m.date <= nowKey()) || ms[ms.length - 1])?.id;
    const m = sid && S.meeting(sid);
    const all = tasksOf(id);
    const fromMeeting = m ? all.filter((t) => t.meetingId === m.id) : [];
    const drafts = all.filter((t) => t.draft);
    const tab = ui.projTab;
    const list = tab === "meeting" ? fromMeeting : all;
    let left;
    if (!m) {
      left = `<div class="note-top"></div><div class="doc"><div class="empty">No meetings or notes in this project yet.<br><br><button class="btn primary" data-action="new-session" data-project="${id}">${icon("plus")} New meeting session</button></div></div>`;
    } else {
      const summary = String(m.aiSummary || "").split(/\n+/).filter(Boolean);
      left = `<div class="note-top"><select class="field" data-change="session" data-project="${id}" aria-label="Meeting session">${ms.map((x) => `<option value="${x.id}" ${x.id === m.id ? "selected" : ""}>${x.type === "quick" ? "Quick note" : "Meeting"} ${ddmm(x.date.slice(0, 10))}: ${esc(x.title)}</option>`).join("")}</select>
          <button class="btn sm" data-action="new-session" data-project="${id}">${icon("plus", "sm")} New session</button></div>
        ${toolbar(m)}
        <div class="doc"><h2><span class="hash">#</span> ${esc(m.title)}</h2>
          <div class="meta-line">${m.participants?.length ? `<span>👥 Attendees: ${esc(m.participants.join(", "))}</span>` : ""}${m.location ? `<span>📍 ${esc(m.location)}</span>` : ""}</div>
          <h3><span class="hash">##</span> 🎯 Key summary (AI Summary)</h3>
          ${summary.length ? `<ul>${summary.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : `<div class="ai-empty">${icon("sparkle")} No summary yet. Write notes below, then press <b>AI Summary</b>.</div>`}
          <h3><span class="hash">##</span> 📝 Detailed notes</h3>
          <div class="editable" contenteditable="true" data-notes="${m.id}" data-placeholder="Type meeting notes… one action per line works best for task extraction.">${m.rawHtml || htmlFromText(m.rawNotes)}</div></div>`;
    }
    const reviewing = ui.review && m && ui.review.meetingId === m.id ? reviewPanel() : "";
    return `<div class="ws-title">${p.icon} ${esc(p.name)} <span class="actions"><button class="btn" data-action="join" data-project="${id}">${icon("video")} Join Meet</button><button class="btn" data-action="share-project" data-project="${id}">${icon("share")} Share</button><button class="btn" data-action="edit-project" data-project="${id}">${icon("gear")} Project settings</button></span></div>
      <div class="ws-grid">
        <div><p class="col-label">📝 Meeting notes &amp; summary</p><section class="card note-card-main">${left}</section></div>
        <div><p class="col-label">🎯 Action items &amp; project tasks</p>
          <section class="card">
            <h2 class="card-title" style="font-size:18px;text-transform:none;letter-spacing:0">🎯 Action Items &amp; Tasks <span class="right"><button class="btn sm ai" data-action="extract" data-meeting="${m?.id || ""}" ${m ? "" : "disabled"}>${icon("sparkle", "sm")} Extract from notes</button></span></h2>
            ${reviewing}
            <div class="underline-tabs" role="tablist"><button class="${tab === "meeting" ? "active" : ""}" data-action="proj-tab" data-tab="meeting">From meeting (${fromMeeting.length})</button><button class="${tab === "all" ? "active" : ""}" data-action="proj-tab" data-tab="all">All tasks (${all.length})</button><button class="${tab === "kanban" ? "active" : ""}" data-action="proj-tab" data-tab="kanban">Kanban</button></div>
            ${tab === "kanban" ? kanban(all, { compact: true }) : list.map(tcard).join("") || `<div class="empty">${tab === "meeting" ? "No action items from this meeting yet. Try “Extract from notes”." : "No tasks yet."}</div>`}
            <form class="add-task" data-form="project-task" data-project="${id}" data-meeting="${tab === "meeting" && m ? m.id : ""}">${icon("plus")}<input name="title" placeholder="Add a task to this project… (#urgent, tomorrow)" aria-label="New project task" autocomplete="off"></form>
            <div class="push-row"><button class="btn gradient" data-action="push" data-project="${id}" ${drafts.length ? "" : "disabled"}>${icon("sparkle")} ${drafts.length ? `Push ${plural(drafts.length, "action item")} to the shared To-Do` : "All action items are in the shared To-Do"}</button></div>
          </section></div>
      </div>`;
  }
  function toolbar(m) {
    const b = (cmd, label, title) => `<button class="tb" type="button" data-cmd="${cmd}" title="${title}" aria-label="${title}">${label}</button>`;
    return `<div class="toolbar">${b("bold", "<b>B</b>", "Bold")}${b("italic", "<i>I</i>", "Italic")}${b("underline", "<u>U</u>", "Underline")}<span class="vsep"></span>${b("insertUnorderedList", "•", "Bulleted list")}${b("insertOrderedList", "1.", "Numbered list")}<span class="vsep"></span>${b("createLink", icon("link", "sm"), "Link")}<button class="tb" type="button" data-action="attach" title="Attach a file" aria-label="Attach a file">${icon("clip", "sm")}</button><span class="vsep"></span>
      <button class="btn sm ai-soft" type="button" data-action="ai-summary" data-meeting="${m.id}">${icon("sparkle", "sm")} AI Summary</button>
      <span class="when">${icon("clock", "sm")} ${ddmmyyyy(m.date.slice(0, 10))} – ${timeOf(m)}</span></div>`;
  }
  function reviewPanel() {
    const items = ui.review.items;
    if (!items.length) return `<div class="review"><h4>${icon("sparkle", "sm")} Nothing new to extract</h4><p class="muted" style="margin:0">Every action line in these notes is already a task.</p><div class="foot"><button class="btn sm" data-action="review-cancel">Close</button></div></div>`;
    return `<div class="review"><h4>${icon("sparkle", "sm")} Review extracted action items (demo extraction)</h4>
      ${items.map((it, i) => `<label><input type="checkbox" class="check" data-review="${i}" ${it.keep ? "checked" : ""}><span>${esc(it.title)}${it.assignee ? ` <span class="muted">· ${esc(it.assignee)}</span>` : ""}${it.status === "waiting" ? ' <span class="tag amber">Waiting</span>' : ""}</span></label>`).join("")}
      <div class="foot"><button class="btn sm ghost" data-action="review-cancel">Cancel</button><button class="btn sm ai" data-action="review-add">Add ${plural(items.filter((x) => x.keep).length, "task")}</button></div></div>`;
  }

  // ---------- Screen 4: All tasks ----------
  function viewTasks() {
    const all = S.tasks(), t = S.today();
    const overdue = all.filter(S.isOverdue), waiting = all.filter((x) => x.status === "waiting");
    const open = all.filter((x) => x.status !== "done");
    const byProject = ui.tasksProject ? all.filter((x) => x.projectId === ui.tasksProject) : all;
    const filters = {
      all: () => true, today: (x) => S.isToday(x), waiting: (x) => x.status === "waiting",
      overdue: S.isOverdue, done: (x) => x.status === "done",
    };
    const list = byProject.filter(filters[ui.tasksFilter] || filters.all).sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
    const chip = (k, label, cls = "", n = null) => `<button class="chip ${cls}${ui.tasksFilter === k ? " active" : ""}" data-action="tasks-filter" data-filter="${k}">${label}${n === null ? "" : ` (${n})`}</button>`;
    const n = (f) => byProject.filter(filters[f]).length;
    const projOptions = S.all("categories").map((c) => `<optgroup label="${esc(c.name)}">${S.all("projects").filter((p) => p.categoryId === c.id).map((p) => `<option value="${p.id}" ${ui.tasksProject === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</optgroup>`).join("");
    let body;
    if (ui.tasksView === "kanban") body = kanban(list);
    else {
      const groups = [["todo", "To do", "#94a3b8"], ["waiting", "Waiting", "#f59e0b"], ["done", "Done", "#10b981"]];
      body = groups.map(([st, label, c]) => {
        const items = list.filter((x) => x.status === st);
        if (!items.length) return "";
        return `<h3 class="group-title"><span class="swatch" style="--c:${c}"></span>${label} (${items.length})</h3>${items.map(lrow).join("")}`;
      }).join("") || '<div class="empty">No tasks match this filter.</div>';
    }
    return `<section class="card tasks-head"><div class="top"><div><h1>${icon("check")} All tasks (global)</h1><p>${open.length} tasks tracked • ${overdue.length} overdue • ${waiting.length} waiting</p></div>
        <div class="seg"><button class="${ui.tasksView === "list" ? "active" : ""}" data-action="tasks-view" data-view="list">${icon("list", "sm")} List</button><button class="${ui.tasksView === "kanban" ? "active" : ""}" data-action="tasks-view" data-view="kanban">${icon("columns", "sm")} Kanban</button></div></div>
      <div class="controls">${chip("all", "All", "", n("all"))}${chip("today", "Today", "", n("today"))}${chip("waiting", "Waiting", "amber", n("waiting"))}${chip("overdue", "Overdue", "red", n("overdue"))}${chip("done", "Done")}<span class="vsep"></span>
        <select class="field" data-change="tasks-project" aria-label="Filter by project"><option value="">Project: All</option>${projOptions}</select>
        <button class="btn primary" data-action="new-task">${icon("plus")} Quick task</button></div></section>
      ${body}`;
    function lrow(x) {
      const cat = S.categoryOf(x);
      return `<div class="lrow ${x.status}">${taskCheck(x)}<span class="prio ${x.priority}"></span><span class="title" data-action="edit-task" data-id="${x.id}">${esc(x.title)}</span><span class="tags">${catTag(cat)}${x.status === "waiting" ? `<span class="tag amber">${esc(x.waitingNote || "Waiting")}${x.assignee ? " · " + esc(x.assignee) : ""}</span>` : ""}${x.dueDate && x.status !== "done" ? `<span class="tag ${x.dueDate <= t ? "red" : ""}">Due: ${dueText(x.dueDate)}</span>` : ""}${x.status === "done" && x.completedAt ? `<span class="tag green">Done ${ddmm(x.completedAt)}</span>` : ""}</span></div>`;
    }
  }

  // ---------- Screen 5: Calendar ----------
  const DAY_START = 8 * 60, DAY_END = 18 * 60, HOUR_PX = 64;
  function eventsOn(key) {
    const meetings = S.all("meetings").filter((m) => m.type === "meeting" && m.date.slice(0, 10) === key).map((m) => ({
      kind: "meeting", id: m.id, title: m.title, start: toMin(timeOf(m)), end: toMin(m.end || fromMin(toMin(timeOf(m)) + 60)),
      color: "#3b82f6", cat: S.categoryOf(m), projectId: m.projectId, label: "Google Meet",
    }));
    const tasks = S.tasks().filter((t) => t.scheduledDate === key && t.scheduledTime).map((t) => {
      const [a, b] = t.scheduledTime.split("-");
      const cat = S.categoryOf(t);
      return { kind: "task", id: t.id, title: t.title, start: toMin(a), end: toMin(b), color: cat?.color || "#94a3b8", cat, done: t.status === "done" };
    });
    const list = [...meetings, ...tasks].sort((x, y) => x.start - y.start || y.end - x.end);
    // Side-by-side lanes for overlapping events.
    const lanes = [];
    for (const ev of list) {
      let lane = lanes.findIndex((end) => end <= ev.start);
      if (lane < 0) { lane = lanes.length; lanes.push(0); }
      lanes[lane] = ev.end;
      ev.lane = lane;
    }
    for (const ev of list) ev.lanes = Math.max(1, ...list.filter((o) => o.start < ev.end && o.end > ev.start).map((o) => o.lane + 1));
    return list;
  }
  function evBlock(ev, positioned = true) {
    const top = ((Math.max(ev.start, DAY_START) - DAY_START) / 60) * HOUR_PX;
    const height = Math.max(26, ((Math.min(ev.end, DAY_END) - Math.max(ev.start, DAY_START)) / 60) * HOUR_PX - 3);
    const w = 100 / ev.lanes;
    const style = positioned ? `top:${top}px;height:${height}px;left:calc(${w * ev.lane}% + 3px);width:calc(${w}% - 6px);right:auto;` : "";
    return `<button class="ev ${ev.kind}-ev${ev.done ? " done-ev" : ""}" style="--c:${ev.color};${style}" data-action="open-event" data-kind="${ev.kind}" data-id="${ev.id}">
      <span class="t"><span class="sq${ev.kind === "meeting" ? " round" : ""}"></span>${fromMin(ev.start)} – ${fromMin(ev.end)}</span>${esc(ev.title)}
      ${height > 60 || !positioned ? `<br>${catTag(ev.cat)}` : ""}</button>`;
  }
  function viewCalendar() {
    const anchor = ui.calAnchor, t = S.today();
    const days = ui.calView === "day" ? [anchor] : Array.from({ length: 7 }, (_, i) => S.addDays(S.weekStart(anchor), i));
    const range = ui.calView === "month"
      ? dateOf(anchor).toLocaleDateString("en-GB", { month: "long", year: "numeric" })
      : days.length === 1 ? longDate(anchor) : `${DOW_LONG[1]}, ${ddmm(days[0])} – ${DOW_LONG[0]}, ${ddmmyyyy(days[6])}`;
    const unscheduled = S.tasks().filter((x) => x.status === "todo" && !x.scheduledTime).sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
    let grid;
    if (ui.calView === "month") grid = monthGrid(anchor);
    else {
      const hours = Array.from({ length: (DAY_END - DAY_START) / 60 }, (_, i) => `<div class="hour">${fromMin(DAY_START + i * 60)}</div>`).join("");
      const lunchTop = ((12 * 60 - DAY_START) / 60) * HOUR_PX;
      const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
      grid = `<div class="week" style="--days:${days.length}"><div class="corner"></div>${days.map((k) => `<div class="dh${k === t ? " today" : ""}">${DOW_LONG[dateOf(k).getDay()].slice(0, 3)} (${ddmm(k)})</div>`).join("")}
        <div class="hours">${hours}</div>${days.map((k) => `<div class="col${k === t ? " today" : ""}" data-day="${k}" style="height:${((DAY_END - DAY_START) / 60) * HOUR_PX}px">
          <div class="lunch" style="top:${lunchTop}px;height:${HOUR_PX}px">— Lunch break —</div>
          ${k === t && nowMin >= DAY_START && nowMin < DAY_END ? `<div class="now-line" style="top:${((nowMin - DAY_START) / 60) * HOUR_PX}px"></div>` : ""}
          ${eventsOn(k).map((ev) => evBlock(ev)).join("")}</div>`).join("")}</div>`;
    }
    const agendaDays = ui.calView === "month" ? Array.from({ length: 7 }, (_, i) => S.addDays(t, i)) : days;
    const agenda = `<div class="agenda">${agendaDays.map((k) => {
      const evs = eventsOn(k);
      return `<div><h4 class="${k === t ? "today" : ""}">${DOW_LONG[dateOf(k).getDay()]} ${ddmm(k)}${k === t ? " · Today" : ""}</h4>${evs.map((ev) => evBlock(ev, false)).join("") || '<p class="faint" style="margin:0">Free</p>'}</div>`;
    }).join("")}</div>`;
    const ucard = (x) => {
      const cat = S.categoryOf(x);
      return `<div class="ucard" draggable="true" data-drag="${x.id}"><div class="grow"><div class="title"><span data-action="edit-task" data-id="${x.id}" style="cursor:pointer">${esc(x.title)}</span>${cat ? ` <span class="mention" style="color:${cat.color}">#${esc(cat.name)}</span>` : ""}</div><div class="sub">${catTag(cat)}${x.dueDate ? `<span>Due: ${ddmm(x.dueDate)}</span>` : ""}</div></div><button class="arrow-btn" data-action="schedule" data-id="${x.id}" aria-label="Put “${esc(x.title)}” in the next free slot">${icon("arrowR")}</button></div>`;
    };
    return `<div class="cal-layout">
      <section class="card unsched"><h2 class="card-title">📥 Unscheduled tasks</h2><p class="hint">Drag a task onto the calendar, or press → for the next free slot.</p>
        <form class="add-task" data-form="quick-task" style="margin:0 0 14px">${icon("plus")}<input name="title" placeholder="Quick task… (@Zebra #urgent)" aria-label="Quick task" autocomplete="off"></form>
        ${unscheduled.map(ucard).join("") || '<div class="empty">Everything is on the calendar.</div>'}</section>
      <section class="card cal-main"><div class="cal-bar"><span class="cal-nav"><button data-action="cal-move" data-dir="-1" aria-label="Previous">${icon("chevL", "sm")}</button><button data-action="cal-today">Today</button><button data-action="cal-move" data-dir="1" aria-label="Next">${icon("chevR", "sm")}</button></span>
          <span class="range">${range}</span>
          <span class="seg cal-view-seg">${[["day", "Day"], ["week", "Week"], ["month", "Month"]].map(([k, l]) => `<button class="${ui.calView === k ? "active" : ""}" data-action="cal-view" data-view="${k}">${l}</button>`).join("")}</span>
          <button class="btn" data-action="new-event">${icon("plus", "sm")} Add event/meeting</button></div>
        <p class="cal-sub">🗓️ ${ui.calView === "month" ? "Month view" : ui.calView === "day" ? "Day view" : "Week view"}</p>
        ${grid}${agenda}
        <div class="legend"><span style="--c:#3b82f6">Google Calendar meeting</span>${S.all("categories").map((c) => `<span style="--c:${c.color}">${esc(c.name)} task</span>`).join("")}</div></section></div>`;
  }
  function monthGrid(anchor) {
    const first = anchor.slice(0, 8) + "01", start = S.weekStart(first), t = S.today();
    const cells = Array.from({ length: 42 }, (_, i) => S.addDays(start, i));
    return `<div class="month">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => `<div class="mh">${d}</div>`).join("")}${cells.map((k) => {
      const evs = eventsOn(k);
      return `<div class="md${k.slice(0, 7) !== anchor.slice(0, 7) ? " other" : ""}${k === t ? " today" : ""}" data-action="cal-day" data-day="${k}"><span class="dn">${Number(k.slice(8))}</span>${evs.slice(0, 3).map((ev) => `<span class="pill" style="--c:${ev.color}">${fromMin(ev.start)} ${esc(ev.title)}</span>`).join("")}${evs.length > 3 ? `<span class="faint">+${evs.length - 3} more</span>` : ""}</div>`;
    }).join("")}</div>`;
  }
  // Next free hour on a weekday, from now, skipping lunch and busy slots.
  function nextFreeSlot(minutes = 60) {
    const t = S.today(), d = new Date();
    for (let i = 0; i < 14; i++) {
      const key = S.addDays(t, i), dow = dateOf(key).getDay();
      if (dow === 0 || dow === 6) continue;
      const busy = eventsOn(key);
      let from = i === 0 ? Math.ceil((d.getHours() * 60 + d.getMinutes() + 1) / 30) * 30 : DAY_START;
      for (let s = Math.max(from, DAY_START); s + minutes <= DAY_END; s += 30) {
        const e = s + minutes;
        if (s < 13 * 60 && e > 12 * 60) continue;
        if (busy.some((ev) => ev.start < e && ev.end > s)) continue;
        return { date: key, start: s, end: e };
      }
    }
    return null;
  }
  function scheduleTask(id, slot) {
    const task = S.find("tasks", id);
    if (!task || !slot) return toast("No free slot in the next two weeks.");
    S.update("tasks", id, { scheduledDate: slot.date, scheduledTime: `${fromMin(slot.start)}-${fromMin(slot.end)}`, dueDate: task.dueDate || slot.date });
    ui.calAnchor = slot.date;
    toast(`Scheduled ${DOW[dateOf(slot.date).getDay()]} ${ddmm(slot.date)}, ${fromMin(slot.start)}–${fromMin(slot.end)}`);
  }

  // ---------- Screen 6: Notes hub ----------
  function viewNotes() {
    // Upcoming meetings with nothing written yet are not notes yet.
    const notes = S.all("meetings").filter((m) => m.date <= nowKey() || String(m.rawNotes || m.aiSummary || "").trim()).sort((a, b) => b.date.localeCompare(a.date));
    const pending = (m) => !m.aiSummary && !!String(m.rawNotes || "").trim();
    const filters = { all: () => true, meeting: (m) => m.type === "meeting", quick: (m) => m.type === "quick", pending };
    const tags = {};
    notes.forEach((m) => (m.tags || []).forEach((t) => { tags[t] = (tags[t] || 0) + 1; }));
    const q = ui.notesQuery.trim().toLowerCase();
    const shown = notes.filter(filters[ui.notesFilter] || filters.all)
      .filter((m) => !ui.notesTag || (m.tags || []).includes(ui.notesTag))
      .filter((m) => !q || `${m.title} ${m.rawNotes} ${m.aiSummary}`.toLowerCase().includes(q));
    // The open note stays listed even after it stops matching the filter
    // (e.g. summarizing a note from "AI summary pending").
    const open = ui.noteId && notes.find((m) => m.id === ui.noteId);
    if (open && !shown.includes(open) && ui.keepNote === open.id) shown.unshift(open);
    if (!shown.some((m) => m.id === ui.noteId)) ui.noteId = shown[0]?.id || null;
    ui.keepNote = ui.noteId;
    const m = ui.noteId && S.meeting(ui.noteId);
    const f = (k, ic, label, sub) => `<button class="${ui.notesFilter === k && !ui.notesTag ? "active" : ""}" data-action="notes-filter" data-filter="${k}">${icon(ic)}<span>${label}${sub ? `<br><span class="muted sub-en">${sub}</span>` : ""}</span><span class="n">(${notes.filter(filters[k]).length})</span></button>`;
    const card = (x) => {
      const cat = S.categoryOf(x);
      return `<button class="note-card${x.id === ui.noteId ? " active" : ""}" data-action="open-note" data-id="${x.id}"><b>${esc(x.title)}</b><span class="meta">${icon("calendar", "sm")} ${ddmmyyyy(x.date.slice(0, 10))}${cat ? ` • ${icon("tag", "sm")} ${esc(cat.name)}` : ""}</span><p>${esc(notePreview(x)) || "<i>Empty note</i>"}</p></button>`;
    };
    let detail = '<div class="ncol-body"><div class="empty">Pick a note on the left.</div></div>';
    if (m) {
      const cat = S.categoryOf(m), p = S.project(m.projectId);
      const summary = String(m.aiSummary || "").split(/\n+/).filter(Boolean);
      const actions = S.all("tasks").filter((t) => t.meetingId === m.id);
      const mark = (t) => (t.status === "done" ? "[x]" : t.status === "waiting" ? "[~]" : "[ ]");
      detail = `<div class="ncol-body" style="padding:0">${toolbar(m)}
        <div class="doc"><button class="btn sm ghost back-link" data-action="notes-back">${icon("chevL", "sm")} Back to list</button>
          <h2><span class="hash">#</span> ${esc(m.title)}</h2>
          <div class="meta-line">${icon("calendar", "sm")} ${longDate(m.date.slice(0, 10))}${m.participants?.length ? ` &nbsp; ${icon("users", "sm")} ${esc(m.participants.join(", "))}` : ""}</div>
          <div class="meta-line">${icon("tag", "sm")} Category: ${esc(cat?.name || "–")} › <a class="mention" href="#/project/${m.projectId}" data-action="open-session" data-id="${m.id}">${esc(p?.name || "")}</a></div>
          ${ui.review && ui.review.meetingId === m.id ? `<div style="margin-top:14px">${reviewPanel()}</div>` : ""}
          <div class="box"><h3><span class="hash">##</span> 🎯 Key summary (AI Summary)</h3>${summary.length ? summary.map((l) => `<div class="ai-line"><span>•</span><span>${esc(l)}</span></div>`).join("") : `<div class="ai-empty">${icon("sparkle")} Not summarized yet. Press <b>AI Summary</b>.</div>`}</div>
          <div class="box"><h3>🎯 Extracted action items (${plural(actions.length, "task")})</h3>${actions.map((t) => `<div class="action-line ${t.status}"><span class="mk" data-action="cycle-task" data-id="${t.id}" title="Change status">${mark(t)}</span><span class="txt">${esc(t.title)}${t.dueDate ? ` <span class="muted">(Due: ${dueText(t.dueDate).replace(/ \(.*\)/, "")})</span>` : ""}${t.status === "waiting" ? ' <span class="muted">(Waiting)</span>' : ""}${t.draft ? ' <span class="tag purple">Draft</span>' : ""}</span></div>`).join("") || '<p class="muted" style="margin:0">None yet — press “Extract tasks”.</p>'}</div>
          <details class="accordion" open><summary>📝 Raw notes</summary><div class="editable" contenteditable="true" data-notes="${m.id}" data-placeholder="Type notes…">${m.rawHtml || htmlFromText(m.rawNotes)}</div></details>
        </div></div>`;
    }
    return `<section class="card notes-shell${ui.notesReading ? " reading" : ""}">
      <section class="filter-col"><div class="ncol-head">${icon("folder")} Source filters</div><div class="ncol-body"><div class="filters">
        ${f("all", "note", "All notes")}${f("meeting", "mic", "Meeting notes")}${f("quick", "edit", "Quick notes")}${f("pending", "sparkle", "AI summary pending")}
        <h4>${icon("tag", "sm")} By tag</h4>${Object.entries(tags).sort().map(([t, n]) => `<button class="tag-filter${ui.notesTag === t ? " active" : ""}" data-action="notes-tag" data-tag="${esc(t)}"><span>#${esc(t)}</span><span class="n">(${n})</span></button>`).join("")}
      </div></div></section>
      <section class="list-col"><div class="ncol-head">📝 Note list <span class="right"><button class="btn sm" data-action="new-quick-note">${icon("plus", "sm")} Quick note</button></span></div><div class="ncol-body">
        <div class="note-search"><input class="field" data-input="notes-query" value="${esc(ui.notesQuery)}" placeholder="Search title, content…" aria-label="Search notes"></div>
        ${shown.map(card).join("") || '<div class="empty">No notes match.</div>'}</div></section>
      <section class="note-view"><div class="ncol-head">${icon("eye")} View &amp; edit <span class="right">${m ? `<button class="btn sm ai" data-action="extract" data-meeting="${m.id}">${icon("sparkle", "sm")} Extract tasks</button><button class="btn sm" data-action="share-note" data-id="${m.id}">${icon("share", "sm")} Share</button><button class="btn sm" data-action="delete-note" data-id="${m.id}" aria-label="Delete note" title="Delete note">${icon("more", "sm")}</button>` : ""}</span></div>${detail}</section>
    </section>`;
  }

  // ---------- Settings ----------
  function viewSettings() {
    return `<div class="page-head"><span class="head-icon">${icon("gear")}</span><div class="head-text"><h1>Settings</h1><p>This is a clickable preview of zMinutes Pro.</p></div></div>
      <div class="settings-grid">
        <section class="card"><h2 class="card-title">Preview data</h2><p>Everything here is sample data saved in this browser only. Your real zMinutes meetings and Drive sync are untouched.</p><button class="btn" data-action="reset">Reset sample data</button></section>
        <section class="card"><h2 class="card-title">Quick Capture</h2><p>Type in the top bar and press Enter:</p><p><code>Send RFID quote @Zebra #urgent tomorrow</code></p><p><b>@Category</b> or <b>@Project</b> files the task, <b>#urgent</b> / <b>#low</b> set priority, <b>today</b> / <b>tomorrow</b> set the due date, any other <b>#tag</b> is kept as a tag. Ctrl+K or / jumps to the box.</p></section>
        <section class="card"><h2 class="card-title">AI in this preview</h2><p><b>AI Summary</b> and <b>Extract tasks</b> use a simple stand-in here so the flow can be tried. In the real app they use the AI chosen in Settings → AI (Gemini, OpenAI or offline).</p></section>
      </div>`;
  }
  const notFound = (msg) => `<div class="empty">${msg} <a class="mention" href="#/home">Go home</a></div>`;

  // ---------- render ----------
  function render() {
    const r = route();
    if (r.name === "project" && S.project(r.id)) ui.expanded.add(S.project(r.id).categoryId);
    renderSidebar(r);
    const home = { label: "Home", href: "#/home" };
    const cats = { label: `${icon("folder", "sm")} Categories`, href: "#/categories" };
    let html, crumbs;
    switch (r.name) {
      case "categories": html = viewCategories(); crumbs = [home, { label: "Categories" }]; break;
      case "category": { const c = S.category(r.id); html = viewCategory(r.id); crumbs = [home, cats, { label: `${c?.icon || ""} ${esc(c?.fullName || "")}` }]; break; }
      case "project": { const p = S.project(r.id), c = p && S.category(p.categoryId); html = viewProject(r.id); crumbs = [home, { label: `${icon("folder", "sm")} Category: ${esc(c?.name || "")}`, href: `#/category/${c?.id}` }, { label: `${p?.icon || ""} ${esc(p?.name || "")}` }]; break; }
      case "tasks": html = viewTasks(); crumbs = [home, { label: `${icon("check", "sm")} All Tasks` }]; break;
      case "calendar": html = viewCalendar(); crumbs = [home, { label: `${icon("calendar", "sm")} Calendar` }]; break;
      case "notes": html = viewNotes(); crumbs = [home, { label: `${icon("note", "sm")} Notes &amp; Summaries` }]; break;
      case "settings": html = viewSettings(); crumbs = [home, { label: "Settings" }]; break;
      default: html = viewHome(); crumbs = [{ label: "Home" }];
    }
    renderCrumbs(crumbs);
    $("#view").innerHTML = html;
    document.querySelectorAll(".bottombar a").forEach((a) => a.classList.toggle("active", a.dataset.nav === r.name));
    $("#bellDot").hidden = !S.tasks().some(S.isOverdue);
    hydrateIcons();
    if (ui.refocus) { $(ui.refocus)?.focus(); ui.refocus = null; }
  }

  // ---------- toast, modal ----------
  let toastTimer;
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }
  function openModal(html, onSubmit, extra = {}) {
    const dlg = $("#modal");
    dlg.innerHTML = `<form method="dialog">${html}</form>`;
    hydrateIcons(dlg);
    const form = dlg.querySelector("form");
    form.addEventListener("submit", (e) => {
      if (e.submitter?.value === "cancel") return;
      e.preventDefault();
      if (onSubmit(new FormData(form), e.submitter?.value) !== false) dlg.close();
    });
    dlg.querySelectorAll("[data-modal-action]").forEach((b) => b.addEventListener("click", () => { extra[b.dataset.modalAction]?.(); dlg.close(); }));
    dlg.showModal();
    dlg.querySelector("input, select, textarea")?.focus();
  }
  const projectSelect = (selected, name = "projectId") => `<select class="field" name="${name}">${S.all("categories").map((c) => `<optgroup label="${esc(c.name)}">${S.all("projects").filter((p) => p.categoryId === c.id).map((p) => `<option value="${p.id}" ${selected === p.id ? "selected" : ""}>${p.icon} ${esc(p.name)}</option>`).join("")}</optgroup>`).join("")}</select>`;
  const opt = (value, label, cur) => `<option value="${value}" ${cur === value ? "selected" : ""}>${label}</option>`;

  function taskModal(task, defaults = {}) {
    const t = task || { status: "todo", priority: "normal", projectId: defaults.projectId || S.all("projects")[0]?.id, ...defaults };
    const [from, to] = (t.scheduledTime || "").split("-");
    openModal(`<h3>${task ? "Edit task" : "New task"}</h3>
      <label>Task<input class="field" name="title" required value="${esc(t.title || "")}" placeholder="What needs doing? (@Zebra #urgent tomorrow works too)"></label>
      <div class="two"><label>Status<select class="field" name="status">${opt("todo", "To do", t.status)}${opt("waiting", "Waiting", t.status)}${opt("done", "Done", t.status)}</select></label>
        <label>Priority<select class="field" name="priority">${opt("high", "High / urgent", t.priority)}${opt("normal", "Normal", t.priority)}${opt("low", "Low", t.priority)}</select></label></div>
      <label>Project${projectSelect(t.projectId)}</label>
      <div class="two"><label>Due date<input class="field" type="date" name="dueDate" value="${esc(t.dueDate || "")}"></label><label>Owner<input class="field" name="assignee" value="${esc(t.assignee || "")}" placeholder="Me, Kenny…"></label></div>
      <label>Waiting for (note)<input class="field" name="waitingNote" value="${esc(t.waitingNote || "")}" placeholder="Awaiting reply, quote, file…"></label>
      <div class="two"><label>Scheduled day<input class="field" type="date" name="scheduledDate" value="${esc(t.scheduledDate || "")}"></label><label>Time<span style="display:flex;gap:6px"><input class="field" type="time" name="from" value="${esc(from || "")}" style="flex:1"><input class="field" type="time" name="to" value="${esc(to || "")}" style="flex:1"></span></label></div>
      <label>Note<textarea name="note">${esc(t.note || "")}</textarea></label>
      <div class="foot">${task ? `<button class="btn ghost" type="button" data-modal-action="delete" style="color:#f87171">Delete</button>` : ""}<span class="spacer"></span><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">${task ? "Save" : "Add task"}</button></div>`,
    (fd) => {
      let title = String(fd.get("title")).trim();
      const parsed = !task ? S.parseQuick(title) : null;
      if (parsed?.title) title = parsed.title;
      const projectId = fd.get("projectId");
      const from = fd.get("from"), to = fd.get("to");
      const value = {
        title, status: fd.get("status"), priority: parsed && parsed.priority !== "normal" ? parsed.priority : fd.get("priority"), projectId, categoryId: S.project(projectId)?.categoryId,
        dueDate: fd.get("dueDate") || parsed?.dueDate || null, assignee: String(fd.get("assignee")).trim(), waitingNote: String(fd.get("waitingNote")).trim(), note: String(fd.get("note")).trim(),
        scheduledDate: fd.get("scheduledDate") || null, scheduledTime: fd.get("scheduledDate") && from && to ? `${from}-${to}` : null,
      };
      value.completedAt = value.status === "done" ? task?.completedAt || S.today() : null;
      if (task) { S.update("tasks", task.id, value); toast("Task saved"); } else { S.addTask({ ...defaults, ...value }); toast("Task added"); }
    }, { delete: () => { S.remove("tasks", task.id); toast("Task deleted"); } });
  }
  function projectModal(project, categoryId) {
    const p = project || { icon: "📁", status: "active", priority: "normal", categoryId };
    openModal(`<h3>${project ? "Project settings" : "New project"}</h3>
      <div class="two" style="grid-template-columns:90px 1fr"><label>Icon<input class="field" name="icon" value="${esc(p.icon)}" maxlength="4"></label><label>Name<input class="field" name="name" required value="${esc(p.name || "")}"></label></div>
      <label>Category<select class="field" name="categoryId">${S.all("categories").map((c) => opt(c.id, esc(c.name), p.categoryId)).join("")}</select></label>
      <div class="two"><label>Status<select class="field" name="status">${Object.entries(STATUS).map(([k, l]) => opt(k, l, p.status)).join("")}</select></label><label>Priority<select class="field" name="priority">${opt("high", "High", p.priority)}${opt("normal", "Normal", p.priority)}${opt("low", "Low", p.priority)}</select></label></div>
      <div class="foot">${project ? `<button class="btn ghost" type="button" data-modal-action="delete" style="color:#f87171">Delete project</button>` : ""}<span class="spacer"></span><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary">${project ? "Save" : "Create project"}</button></div>`,
    (fd) => {
      const value = { icon: fd.get("icon") || "📁", name: String(fd.get("name")).trim(), categoryId: fd.get("categoryId"), status: fd.get("status"), priority: fd.get("priority") };
      if (project) { S.update("projects", project.id, value); toast("Project saved"); }
      else { const created = S.add("projects", { ...value, updated: Date.now() }); toast("Project created"); go(`#/project/${created.id}`); }
    }, { delete: () => {
      if (!confirm(`Delete “${project.name}” with its tasks and notes?`)) return;
      S.all("tasks").filter((t) => t.projectId === project.id).forEach((t) => S.remove("tasks", t.id));
      S.all("meetings").filter((m) => m.projectId === project.id).forEach((m) => S.remove("meetings", m.id));
      S.remove("projects", project.id);
      go(`#/category/${project.categoryId}`);
    } });
  }
  function categoryModal(cat) {
    const c = cat || { icon: "🗂️", color: "#38bdf8" };
    openModal(`<h3>${cat ? "Category settings" : "New category"}</h3>
      <div class="two" style="grid-template-columns:90px 1fr"><label>Icon<input class="field" name="icon" value="${esc(c.icon)}" maxlength="4"></label><label>Short name<input class="field" name="name" required value="${esc(c.name || "")}" placeholder="e.g. Zebra"></label></div>
      <label>Full name<input class="field" name="fullName" value="${esc(c.fullName || "")}" placeholder="e.g. Zebra Work"></label>
      <label>Colour<input class="field" type="color" name="color" value="${esc(c.color)}" style="padding:4px;width:80px"></label>
      <div class="foot"><span class="spacer"></span><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary">${cat ? "Save" : "Create category"}</button></div>`,
    (fd) => {
      const value = { icon: fd.get("icon") || "🗂️", name: String(fd.get("name")).trim(), fullName: String(fd.get("fullName")).trim() || String(fd.get("name")).trim(), color: fd.get("color") };
      if (cat) { S.update("categories", cat.id, value); toast("Category saved"); }
      else { const created = S.add("categories", value); ui.expanded.add(created.id); go(`#/category/${created.id}`); toast("Category created"); }
    });
  }
  function eventModal(defaults = {}) {
    const slot = nextFreeSlot() || { date: S.today(), start: 9 * 60, end: 10 * 60 };
    openModal(`<h3>${defaults.projectId ? "New meeting session" : "Add event / meeting"}</h3>
      <label>Title<input class="field" name="title" required placeholder="e.g. Customer demo"></label>
      <label>Project${projectSelect(defaults.projectId)}</label>
      <div class="two"><label>Type<select class="field" name="type"><option value="meeting">Meeting</option><option value="quick">Quick note</option></select></label><label>Date<input class="field" type="date" name="date" required value="${defaults.date || slot.date}"></label></div>
      <div class="two"><label>Start<input class="field" type="time" name="start" value="${fromMin(slot.start)}"></label><label>End<input class="field" type="time" name="end" value="${fromMin(slot.end)}"></label></div>
      <label>Attendees<input class="field" name="participants" placeholder="Son, Kenny, Hai"></label>
      <label>Location / link<input class="field" name="location" placeholder="Room 2 / Google Meet"></label>
      <div class="foot"><span class="spacer"></span><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary">Create</button></div>`,
    (fd) => {
      const m = S.add("meetings", {
        type: fd.get("type"), source: "manual", projectId: fd.get("projectId"), title: String(fd.get("title")).trim(),
        date: `${fd.get("date")}T${fd.get("start") || "09:00"}`, end: fd.get("end") || "", location: String(fd.get("location")).trim(),
        participants: String(fd.get("participants")).split(",").map((x) => x.trim()).filter(Boolean), tags: [], rawNotes: "", aiSummary: "", meetUrl: /meet\.google|zoom|teams/i.test(fd.get("location")) ? String(fd.get("location")) : "",
      });
      ui.session[m.projectId] = m.id;
      toast(m.type === "quick" ? "Note created" : "Meeting added");
      if (defaults.projectId) render(); else ui.calAnchor = fd.get("date");
    });
  }
  function statsModal(catId) {
    const c = S.category(catId), projects = S.all("projects").filter((p) => p.categoryId === catId), s = S.categoryStats(catId);
    const tasks = S.tasks().filter((t) => projects.some((p) => p.id === t.projectId));
    openModal(`<h3>${c.icon} ${esc(c.fullName)} – stats</h3><table class="stat-table">
      <tr><td>Projects</td><td>${projects.length}</td></tr>${Object.entries(STATUS).map(([k, l]) => `<tr><td>&nbsp;&nbsp;${l}</td><td>${projects.filter((p) => p.status === k).length}</td></tr>`).join("")}
      <tr><td>Open tasks</td><td>${s.open}</td></tr><tr><td>&nbsp;&nbsp;Overdue</td><td>${tasks.filter(S.isOverdue).length}</td></tr><tr><td>&nbsp;&nbsp;Waiting</td><td>${tasks.filter((t) => t.status === "waiting").length}</td></tr>
      <tr><td>Done</td><td>${s.done} (${s.progress}%)</td></tr><tr><td>Meetings this week</td><td>${s.meetingsThisWeek}</td></tr></table>
      <div class="foot"><span class="spacer"></span><button class="btn primary" value="cancel">Close</button></div>`, () => true);
  }

  // ---------- AI stand-ins ----------
  function runSummary(id) {
    const m = S.meeting(id);
    saveOpenEditors();
    const text = S.demoSummary(m);
    if (!text) return toast("Write some notes first, then summarize.");
    S.update("meetings", id, { aiSummary: text });
    toast("Summary added (preview stand-in for the real AI)");
  }
  function runExtract(id) {
    saveOpenEditors();
    const m = S.meeting(id);
    ui.review = { meetingId: id, items: S.demoExtract(m).map((x) => ({ ...x, keep: true })) };
    render();
  }

  // ---------- notes editing ----------
  function saveEditor(el) {
    const m = S.meeting(el.dataset.notes);
    if (!m) return;
    const html = el.innerHTML, text = el.innerText.replace(/\n{3,}/g, "\n\n").trim();
    if (html === (m.rawHtml || htmlFromText(m.rawNotes)) || text === m.rawNotes && !m.rawHtml && !/<(b|i|u|a|ul|ol)\b/i.test(html)) return;
    S.update("meetings", m.id, { rawHtml: html, rawNotes: text });
  }
  const saveOpenEditors = () => document.querySelectorAll(".editable[data-notes]").forEach(saveEditor);

  // ---------- events ----------
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".capture")) $("#capturePop").hidden = true;
    if (!e.target.closest("[data-action='bell'], .bell-pop")) $("#bellPop").hidden = true;
    const el = e.target.closest("[data-action]");
    if (!el) {
      if (e.target.closest(".sidebar a") && innerWidth <= 960) $("#app").classList.remove("drawer");
      return;
    }
    const a = el.dataset.action, id = el.dataset.id;
    const prevent = () => { e.preventDefault(); e.stopPropagation(); };
    switch (a) {
      case "drawer": $("#app").classList.toggle("drawer"); break;
      case "expand": prevent(); ui.expanded.has(id) ? ui.expanded.delete(id) : ui.expanded.add(id); render(); break;
      case "toggle-cats": prevent(); ui.catsOpen = !ui.catsOpen; render(); break;
      case "bell": toggleBell(); break;
      case "edit-task": prevent(); taskModal(S.find("tasks", id)); break;
      case "new-task": {
        const r = route();
        taskModal(null, { status: el.dataset.status || "todo", projectId: r.name === "project" ? r.id : ui.tasksProject || undefined });
        break;
      }
      case "tasks-filter": ui.tasksFilter = el.dataset.filter; if (route().name === "tasks") { prevent(); render(); } break;
      case "tasks-view": ui.tasksView = el.dataset.view; render(); break;
      case "cat-tab": ui.catTab = el.dataset.tab; render(); break;
      case "new-category": categoryModal(null); break;
      case "edit-category": categoryModal(S.category(el.dataset.cat)); break;
      case "cat-stats": statsModal(el.dataset.cat); break;
      case "new-project": prevent(); projectModal(null, el.dataset.cat); break;
      case "edit-project": projectModal(S.project(el.dataset.project)); break;
      case "proj-tab": ui.projTab = el.dataset.tab; render(); break;
      case "open-session": {
        const m = S.meeting(id);
        if (!m) break;
        ui.session[m.projectId] = m.id;
        if (location.hash === `#/project/${m.projectId}`) { prevent(); render(); }
        break;
      }
      case "new-session": eventModal({ projectId: el.dataset.project }); break;
      case "join": {
        const ms = meetingsOf(el.dataset.project).filter((m) => m.meetUrl && !isPast(m)).sort((x, y) => x.date.localeCompare(y.date));
        if (ms[0]) window.open(ms[0].meetUrl, "_blank", "noopener"); else toast("No upcoming meeting with a Meet link in this project.");
        break;
      }
      case "share-project": {
        const p = S.project(el.dataset.project), st = S.projectStats(p.id);
        const text = `${p.icon} ${p.name}\n${st.done}/${st.total} tasks done\n\nOpen:\n${tasksOf(p.id).filter((t) => t.status !== "done" && !t.draft).map((t) => `- ${t.title}${t.dueDate ? ` (due ${ddmm(t.dueDate)})` : ""}`).join("\n")}`;
        copy(text, "Project summary copied – paste it into Teams, Zalo or email.");
        break;
      }
      case "share-note": {
        const m = S.meeting(id);
        const text = `# ${m.title}\n${longDate(m.date.slice(0, 10))}\n\n## Summary\n${m.aiSummary || "(not summarized)"}\n\n## Action items\n${S.all("tasks").filter((t) => t.meetingId === m.id).map((t) => `- [${t.status === "done" ? "x" : " "}] ${t.title}`).join("\n") || "-"}\n\n## Notes\n${m.rawNotes || ""}`;
        copy(text, "Note copied as text.");
        break;
      }
      case "delete-note": if (confirm("Delete this note? Its tasks stay.")) { S.remove("meetings", id); toast("Note deleted"); } break;
      case "attach": toast("Attachments come with the real app (Drive storage)."); break;
      case "ai-summary": runSummary(el.dataset.meeting); break;
      case "extract": if (el.dataset.meeting) runExtract(el.dataset.meeting); break;
      case "review-cancel": ui.review = null; render(); break;
      case "review-add": {
        const m = S.meeting(ui.review.meetingId), p = S.project(m.projectId);
        const keep = ui.review.items.filter((x) => x.keep);
        keep.forEach((x) => S.addTask({ title: x.title, assignee: x.assignee, status: x.status, waitingNote: x.status === "waiting" ? "Awaiting reply" : "", projectId: p.id, categoryId: p.categoryId, meetingId: m.id, draft: true }));
        ui.review = null;
        ui.projTab = "meeting";
        render();
        toast(`${plural(keep.length, "task")} added as drafts – push them to the shared To-Do when ready.`);
        break;
      }
      case "push": {
        const drafts = tasksOf(el.dataset.project).filter((t) => t.draft);
        drafts.forEach((t) => S.update("tasks", t.id, { draft: false }));
        toast(`${plural(drafts.length, "action item")} pushed to All Tasks.`);
        break;
      }
      case "cycle-task": { const t = S.find("tasks", id); S.setTaskStatus(id, t.status === "todo" ? "done" : t.status === "done" ? "waiting" : "todo"); if (t.draft) S.update("tasks", id, { draft: false }); break; }
      case "schedule": scheduleTask(id, nextFreeSlot()); break;
      case "open-event": {
        if (el.dataset.kind === "task") taskModal(S.find("tasks", id));
        else { const m = S.meeting(id); ui.session[m.projectId] = m.id; go(`#/project/${m.projectId}`); }
        break;
      }
      case "cal-move": {
        const n = Number(el.dataset.dir);
        if (ui.calView === "month") { const d = dateOf(ui.calAnchor); d.setMonth(d.getMonth() + n, 1); ui.calAnchor = S.dayKey(d); }
        else ui.calAnchor = S.addDays(ui.calAnchor, n * (ui.calView === "day" ? 1 : 7));
        render(); break;
      }
      case "cal-today": ui.calAnchor = S.today(); render(); break;
      case "cal-view": ui.calView = el.dataset.view; render(); break;
      case "cal-day": ui.calAnchor = el.dataset.day; ui.calView = "day"; render(); break;
      case "new-event": eventModal({ date: ui.calView === "day" ? ui.calAnchor : undefined }); break;
      case "notes-filter": ui.notesFilter = el.dataset.filter; ui.notesTag = ""; ui.keepNote = null; render(); break;
      case "notes-tag": ui.notesTag = ui.notesTag === el.dataset.tag ? "" : el.dataset.tag; ui.notesFilter = "all"; ui.keepNote = null; render(); break;
      case "open-note": saveOpenEditors(); ui.noteId = id; ui.notesReading = true; ui.review = null; render(); break;
      case "notes-back": ui.notesReading = false; render(); break;
      case "new-quick-note": {
        const r = S.all("projects")[0];
        const m = S.add("meetings", { type: "quick", source: "manual", projectId: r.id, title: "Quick note", date: `${S.today()}T${nowKey().slice(11)}`, participants: [], tags: [], rawNotes: "", aiSummary: "" });
        ui.noteId = m.id; ui.notesReading = true; ui.notesFilter = "all"; ui.notesTag = ""; ui.notesQuery = "";
        render();
        $(`.editable[data-notes="${m.id}"]`)?.focus();
        break;
      }
      case "reset": if (confirm("Reset all sample data?")) { S.reset(); toast("Sample data restored"); } break;
      case "add-quick": addFromCapture(); break;
      case "open-hit": $("#capturePop").hidden = true; $("#captureInput").value = ""; openHit(el.dataset.kind, id); break;
    }
  });

  document.addEventListener("change", (e) => {
    const el = e.target;
    if (el.dataset.check) {
      const t = S.find("tasks", el.dataset.check);
      S.setTaskStatus(t.id, el.checked ? "done" : t.waitingNote && t.status !== "done" ? "waiting" : "todo");
      toast(el.checked ? "Done ✓" : "Reopened");
    } else if (el.dataset.review) {
      ui.review.items[Number(el.dataset.review)].keep = el.checked;
      render();
    } else if (el.dataset.change === "session") {
      saveOpenEditors();
      ui.session[el.dataset.project] = el.value;
      ui.review = null;
      render();
    } else if (el.dataset.change === "tasks-project") {
      ui.tasksProject = el.value;
      render();
    }
  });
  document.addEventListener("input", (e) => {
    if (e.target.dataset.input === "notes-query") {
      ui.notesQuery = e.target.value;
      ui.keepNote = null;
      ui.refocus = "[data-input='notes-query']";
      const pos = e.target.selectionStart;
      render();
      const input = $("[data-input='notes-query']");
      input?.setSelectionRange(pos, pos);
    }
  });
  document.addEventListener("submit", (e) => {
    const form = e.target.closest("form[data-form]");
    if (!form) return;
    e.preventDefault();
    const text = form.elements.title.value.trim();
    if (!text) return;
    if (form.dataset.form === "project-task") {
      const p = S.project(form.dataset.project);
      S.addQuickTask(text, { projectId: p.id, categoryId: p.categoryId, meetingId: form.dataset.meeting || null });
      ui.refocus = `form[data-form="project-task"] input`;
    } else {
      S.addQuickTask(text);
      ui.refocus = `form[data-form="quick-task"] input`;
    }
    toast("Task added");
  });
  document.addEventListener("focusout", (e) => { if (e.target.matches?.(".editable[data-notes]")) saveEditor(e.target); });
  // Formatting buttons act on the focused notes editor.
  document.addEventListener("mousedown", (e) => {
    const b = e.target.closest("[data-cmd]");
    if (!b) return;
    e.preventDefault();
    const editor = b.closest(".card, .note-view")?.querySelector(".editable[data-notes]");
    if (!editor) return;
    if (document.activeElement !== editor) editor.focus();
    if (b.dataset.cmd === "createLink") { const url = prompt("Link address:"); if (url) document.execCommand("createLink", false, url); }
    else document.execCommand(b.dataset.cmd);
  });

  // ---------- drag & drop: Kanban status, calendar time-blocking ----------
  let dragId = null;
  document.addEventListener("dragstart", (e) => {
    const card = e.target.closest?.("[data-drag]");
    if (!card) return;
    dragId = card.dataset.drag;
    card.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", dragId);
  });
  document.addEventListener("dragend", () => { dragId = null; document.querySelectorAll(".dragging, .drop").forEach((x) => x.classList.remove("dragging", "drop")); });
  document.addEventListener("dragover", (e) => {
    const zone = dragId && e.target.closest("[data-drop], .week .col");
    if (!zone) return;
    e.preventDefault();
    document.querySelectorAll(".drop").forEach((x) => x !== zone && x.classList.remove("drop"));
    zone.classList.add("drop");
  });
  document.addEventListener("drop", (e) => {
    const zone = dragId && e.target.closest("[data-drop], .week .col");
    if (!zone) return;
    e.preventDefault();
    if (zone.dataset.drop) {
      S.setTaskStatus(dragId, zone.dataset.drop);
    } else {
      const y = e.clientY - zone.getBoundingClientRect().top;
      const start = Math.min(DAY_END - 60, DAY_START + Math.max(0, Math.round((y / HOUR_PX) * 2) / 2) * 60);
      scheduleTask(dragId, { date: zone.dataset.day, start, end: start + 60 });
    }
  });

  // ---------- Quick Capture (top bar) ----------
  const input = $("#captureInput"), pop = $("#capturePop");
  let hits = [], cursor = -1;
  function addFromCapture() {
    const text = input.value.trim();
    if (!text) return;
    const t = S.addQuickTask(text);
    if (!t) return;
    input.value = "";
    pop.hidden = true;
    const cat = S.categoryOf(t);
    toast(`Added “${t.title}” to ${cat?.name || "tasks"}${t.priority === "high" ? " · urgent" : ""}${t.dueDate ? " · due " + dueText(t.dueDate) : ""}`);
  }
  function openHit(kind, id) {
    if (kind === "task") taskModal(S.find("tasks", id));
    else if (kind === "project") go(`#/project/${id}`);
    else if (kind === "meeting") { ui.noteId = id; ui.notesReading = true; ui.notesFilter = "all"; ui.notesTag = ""; ui.notesQuery = ""; go("#/notes"); }
  }
  function capturePop() {
    const text = input.value.trim();
    if (!text) { pop.hidden = true; return; }
    const p = S.parseQuick(text), cat = S.category(p.categoryId), proj = S.project(p.projectId);
    const q = text.toLowerCase().replace(/[@#]\S+/g, "").trim();
    hits = q.length < 2 ? [] : [
      ...S.tasks().filter((t) => t.title.toLowerCase().includes(q)).slice(0, 4).map((t) => ({ kind: "task", id: t.id, label: t.title, sub: S.categoryOf(t)?.name || "Task" })),
      ...S.all("projects").filter((x) => x.name.toLowerCase().includes(q)).slice(0, 2).map((x) => ({ kind: "project", id: x.id, label: `${x.icon} ${x.name}`, sub: "Project" })),
      ...S.all("meetings").filter((m) => `${m.title} ${m.rawNotes}`.toLowerCase().includes(q)).slice(0, 3).map((m) => ({ kind: "meeting", id: m.id, label: m.title, sub: ddmm(m.date.slice(0, 10)) })),
    ];
    const preview = `<span class="parse-preview">${esc(p.title || "…")} ${cat ? catTag(cat) : '<span class="tag">Personal</span>'}${proj ? `<span class="tag">${proj.icon} ${esc(proj.name)}</span>` : ""}${p.priority === "high" ? '<span class="tag red">Urgent</span>' : p.priority === "low" ? '<span class="tag">Low</span>' : ""}${p.dueDate ? `<span class="tag blue">Due ${dueText(p.dueDate)}</span>` : ""}${p.tags.map((t) => `<span class="tag">#${esc(t)}</span>`).join("")}</span>`;
    pop.innerHTML = `<button class="pop-item${cursor === -1 ? " active" : ""}" data-action="add-quick">${icon("plus")} ${preview}<small>Enter</small></button>
      ${hits.length ? `<div class="pop-label">Search results</div>${hits.map((h, i) => `<button class="pop-item${cursor === i ? " active" : ""}" data-action="open-hit" data-kind="${h.kind}" data-id="${h.id}">${icon(h.kind === "task" ? "check" : h.kind === "project" ? "folder" : "note")} <span>${esc(h.label)}</span><small>${esc(h.sub)}</small></button>`).join("")}` : ""}`;
    pop.hidden = false;
  }
  input.addEventListener("input", () => { cursor = -1; capturePop(); });
  input.addEventListener("focus", capturePop);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); cursor = Math.min(hits.length - 1, cursor + 1); capturePop(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); cursor = Math.max(-1, cursor - 1); capturePop(); }
    else if (e.key === "Escape") { pop.hidden = true; input.blur(); }
    else if (e.key === "Enter") {
      e.preventDefault();
      if (cursor >= 0 && hits[cursor]) { const h = hits[cursor]; input.value = ""; pop.hidden = true; openHit(h.kind, h.id); }
      else addFromCapture();
    }
  });
  document.addEventListener("keydown", (e) => {
    const typing = e.target.closest?.("input, textarea, select, [contenteditable='true']");
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && !e.target.closest?.("[contenteditable='true']")) { e.preventDefault(); input.focus(); }
    else if (e.key === "/" && !typing) { e.preventDefault(); input.focus(); }
  });

  // ---------- notifications ----------
  function toggleBell() {
    const bell = $("#bellPop");
    if (!bell.hidden) { bell.hidden = true; return; }
    const overdue = S.tasks().filter(S.isOverdue);
    const soon = S.all("meetings").filter((m) => m.type === "meeting" && m.date.slice(0, 10) === S.today() && !isPast(m));
    bell.innerHTML = `<div class="pop-label">Overdue (${overdue.length})</div>${overdue.map((t) => `<button class="pop-item" data-action="edit-task" data-id="${t.id}">${icon("clock")} <span>${esc(t.title)}</span><small class="red-text">${ddmm(t.dueDate)}</small></button>`).join("") || '<p class="faint" style="margin:4px 10px">Nothing overdue.</p>'}
      <div class="pop-label">Still today (${soon.length})</div>${soon.map((m) => `<a class="pop-item" href="#/project/${m.projectId}" data-action="open-session" data-id="${m.id}">${icon("calendar")} <span>${esc(m.title)}</span><small>${timeOf(m)}</small></a>`).join("") || '<p class="faint" style="margin:4px 10px">No more meetings today.</p>'}`;
    hydrateIcons(bell);
    bell.hidden = false;
  }

  function copy(text, msg) {
    (navigator.clipboard?.writeText(text) || Promise.reject()).then(() => toast(msg), () => { prompt("Copy this text:", text); });
  }

  // ---------- start ----------
  S.subscribe(() => render());
  addEventListener("hashchange", () => {
    ui.review = null;
    if (route().name !== "notes") ui.notesReading = false;
    $("#app").classList.remove("drawer");
    render();
    scrollTo(0, 0);
  });
  hydrateIcons();
  render();
  window.ZMProUI = { render, ui, nextFreeSlot };
})();
