/* zMinutes Pro screens on the real data: shell (sidebar, breadcrumbs, Quick
 * Capture, bell), Home, Categories, Category, Project, the meeting workspace's
 * task column, All Tasks, Calendar and the Notes hub. The meeting editor,
 * Settings and the personal-note editor are the existing ones.
 * Categories are project records with type "category" (see zminutes-model.js). */
(() => {
  const A = window.ZM, M = window.ZMinutesModel, Store = window.ZMinutesStore;
  const q = (sel, root = document) => root.querySelector(sel);
  const byId = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const PRO = ["home", "categories", "category", "project", "tasks", "timeline", "calendar", "notes"];
  const PROJECT_SECTIONS = ["project", "overview", "meetings", "field", "files"];

  // ---------- icons ----------
  const ICONS = {
    gantt: "M4 5h9M8 12h9M13 19h7M4 5v14",
    home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
    folder: "M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
    calendar: "M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10h16M8 2v4M16 2v4",
    check: "M20 11v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11M8 11l3 3 9-9",
    note: "M11 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-6M17.5 3.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z",
    settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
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
    hourglass: "M6 2h12M6 22h12M7 2c0 5 5 6 5 10S7 17 7 22M17 2c0 5-5 6-5 10s5 5 5 10",
    more: "M12 6h.01M12 12h.01M12 18h.01",
    mic: "M12 15a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v7a3 3 0 0 0 3 3zM19 11a7 7 0 0 1-14 0M12 18v3",
    edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
    x: "M6 6l12 12M18 6L6 18",
    sync: "M20 7v5h-5M4 17v-5h5M6 6a8 8 0 0 1 13 3M18 18A8 8 0 0 1 5 15",
    install: "M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5",
    restore: "M3 4v5h5M4 9a8 8 0 1 1 0 6M12 8v5l3 2",
    import: "M12 16V3m-4 4 4-4 4 4M4 14v7h16v-7",
    open: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
  };
  const icon = (name, cls = "") => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name] || ""}"/></svg>`;
  const hydrateIcons = (root = document) => root.querySelectorAll("i[data-icon]").forEach((i) => { i.outerHTML = icon(i.dataset.icon); });

  // ---------- dates ----------
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const DOW_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const today = () => A.today();
  const dateOf = (key) => new Date(key + "T12:00:00");
  const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const addDays = (key, n) => { const d = dateOf(key); d.setDate(d.getDate() + n); return dayKey(d); };
  const weekStart = (key) => { const d = dateOf(key); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dayKey(d); };
  const ddmm = (key) => (key ? `${key.slice(8, 10)}/${key.slice(5, 7)}` : "");
  const ddmmyyyy = (key) => (key ? `${ddmm(key)}/${key.slice(0, 4)}` : "");
  const longDate = (key) => `${DOW_LONG[dateOf(key).getDay()]}, ${ddmmyyyy(key)}`;
  const dueText = (key) => {
    if (!key) return "No due date";
    const t = today();
    if (key === t) return `Today (${ddmm(key)})`;
    if (key === addDays(t, 1)) return `Tomorrow (${ddmm(key)})`;
    return ddmm(key);
  };
  const toMin = (hhmm) => { const [h, m] = String(hhmm || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
  const fromMin = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  const nowKey = () => { const d = new Date(); return `${today()}T${fromMin(d.getHours() * 60 + d.getMinutes())}`; };
  const plural = (n, word, many = word + "s") => `${n} ${n === 1 ? word : many}`;
  const ago = (ts) => {
    if (!ts) return "never";
    const min = Math.round((Date.now() - ts) / 60000);
    if (min < 2) return "just now";
    if (min < 60) return `${min} min ago`;
    const h = Math.round(min / 60);
    if (h < 24) return `${h} hour${h > 1 ? "s" : ""} ago`;
    const d = Math.round(h / 24);
    if (d === 1) return "yesterday";
    if (d < 7) return `${d} days ago`;
    return `${Math.round(d / 7)} week${d >= 14 ? "s" : ""} ago`;
  };

  // ---------- data ----------
  const UNCAT = { id: "none", name: "Uncategorized", icon: "🗂️", color: "#64748b", type: "category" };
  const byName = (a, b) => a.name.localeCompare(b.name);
  const cats = () => A.data.projects.filter((p) => p.type === "category").sort(byName);
  const catsWithUncat = () => [...cats(), ...(projects().some((p) => !catOfProject(p)) ? [UNCAT] : [])];
  const projects = () => A.data.projects.filter((p) => p.type !== "category");
  const project = (id) => A.data.projects.find((p) => p.id === id && p.type !== "category");
  const category = (id) => (id === "none" ? UNCAT : A.data.projects.find((p) => p.id === id && p.type === "category"));
  const catOfProject = (p) => (p?.categoryId && A.data.projects.find((c) => c.id === p.categoryId && c.type === "category")) || null;
  const catOf = (x) => catOfProject(project(x?.projectId)) || null;
  const projectsIn = (catId) => projects().filter((p) => (catId === "none" ? !catOfProject(p) : p.categoryId === catId));
  const meeting = (id) => A.data.meetings.find((m) => m.id === id);
  const task = (id) => A.data.tasks.find((t) => t.id === id);
  const st = (t) => (t.status === "in-progress" ? "todo" : t.status);
  const isOpen = (t) => t.status !== "done";
  const isOverdue = (t) => isOpen(t) && t.due && t.due < today();
  const isToday = (t) => isOpen(t) && (t.due === today() || t.scheduledDate === today());
  const isUrgent = (t) => st(t) === "todo" && (t.priority === "high" || (t.due && t.due <= today()));
  const mDay = (m) => String(m.date || "").slice(0, 10);
  const mTime = (m) => (/T\d\d:\d\d/.test(m.date || "") ? m.date.slice(11, 16) : "");
  const meetingsOf = (pid) => A.data.meetings.filter((m) => m.projectId === pid).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const tasksOf = (pid) => A.data.tasks.filter((t) => t.projectId === pid);
  const projectStats = (pid) => {
    const all = tasksOf(pid), done = all.filter((t) => t.status === "done").length;
    return { total: all.length, done, open: all.length - done, progress: all.length ? Math.round((done / all.length) * 100) : 0 };
  };
  const categoryStats = (cid) => {
    const ps = projectsIn(cid), ids = new Set(ps.map((p) => p.id));
    const all = A.data.tasks.filter((t) => ids.has(t.projectId)), done = all.filter((t) => t.status === "done").length;
    const ws = weekStart(today()), we = addDays(ws, 6);
    return {
      projects: ps.length, active: ps.filter((p) => p.status === "active").length, open: all.length - done, done,
      progress: all.length ? Math.round((done / all.length) * 100) : 0,
      meetingsThisWeek: A.data.meetings.filter((m) => ids.has(m.projectId) && mDay(m) >= ws && mDay(m) <= we).length,
    };
  };
  const STATUS = { active: "Active", waiting: "Waiting", survey: "Survey", done: "Done" };
  const noteText = (m) => String(m.note || "").replace(/\s+/g, " ").trim();
  const summaryText = (m) => String(m.summary || "").replace(/<[^>]+>/g, " ").replace(/[#*_`>-]+/g, " ").replace(/\s+/g, " ").trim();
  const joinUrlOf = (text) => (String(text || "").match(/https?:\/\/\S*(meet\.google|zoom\.us|teams\.microsoft|teams\.live)\S*/i) || [])[0] || "";

  async function save(kind, value) { const saved = await A.save(kind, value); A.render(); return saved; }
  const run = (fn) => A.run(fn);

  // ---------- Quick Capture parsing ----------
  function parseQuick(text) {
    const fold = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]/g, "");
    let title = " " + String(text || "").trim() + " ";
    let categoryId = null, projectId = null, priority = "medium", due = "";
    const tags = [];
    title = title.replace(/\s@([^\s#@]+)/g, (all, name) => {
      const key = fold(name);
      if (!key) return all;
      const p = projects().find((x) => fold(x.name) === key) || projects().find((x) => fold(x.name).startsWith(key));
      if (p) { projectId = p.id; categoryId = p.categoryId || null; return " "; }
      const c = cats().find((x) => { const n = fold(x.name); return n.startsWith(key) || key.startsWith(n) || (key.length >= 4 && n.slice(0, 4) === key.slice(0, 4)); });
      if (c) { categoryId = c.id; return " "; }
      const p2 = projects().find((x) => fold(x.name).includes(key));
      if (p2) { projectId = p2.id; categoryId = p2.categoryId || null; return " "; }
      return all;
    });
    title = title.replace(/\s#([^\s#@]+)/g, (all, tag) => {
      const key = fold(tag);
      if (["urgent", "high", "asap", "gap"].includes(key)) priority = "high";
      else if (["low", "later"].includes(key)) priority = "low";
      else tags.push(tag);
      return " ";
    });
    const dates = [[/\s(today|hôm nay|hom nay)(?=\s)/i, 0], [/\s(tomorrow|tmr|ngày mai|ngay mai)(?=\s)/i, 1]];
    for (const [re, n] of dates) if (re.test(title)) { due = addDays(today(), n); title = title.replace(re, " "); break; }
    if (!projectId && categoryId) projectId = projectsIn(categoryId).filter((p) => p.status !== "done").sort((a, b) => b.updated - a.updated)[0]?.id || null;
    return { title: title.replace(/\s+/g, " ").trim(), categoryId, projectId, priority, due, tags };
  }
  async function addQuickTask(text, defaults = {}) {
    const p = parseQuick(text);
    if (!p.title) return null;
    const value = {
      id: crypto.randomUUID(), status: "in-progress", title: p.title, priority: p.priority, due: p.due || defaults.due || "", tags: p.tags,
      projectId: p.projectId || defaults.projectId || (A.project && project(A.project) ? A.project : "inbox"), meetingId: defaults.meetingId || "",
      ...(defaults.status ? { status: defaults.status } : {}),
    };
    await save("tasks", value);
    return value;
  }

  // ---------- UI state ----------
  const ui = {
    catsOpen: true, expanded: new Set(), catTab: "all", sideTab: "meeting",
    tasksView: "kanban", tasksFilter: "all", tasksProject: "",
    calView: "week", calAnchor: null,
    notesFilter: "all", notesTag: "", notesQuery: "", noteId: null, notesReading: false, keepNote: null,
    refocus: null,
  };
  let personalRows = [];
  const personalNotes = () => personalRows.map((r) => r.value).filter((n) => n && !n.trashed);
  async function loadPersonal() {
    try { personalRows = await window.ZMinutesPersonalStore.all(); } catch { personalRows = []; }
  }

  // ---------- sidebar & crumbs ----------
  function renderSidebar() {
    const sec = A.meetingId ? "project" : A.section;
    const curProject = PROJECT_SECTIONS.includes(sec) || A.meetingId ? project(A.project) : null;
    const activeCat = sec === "category" ? A.proCategory : curProject ? (catOfProject(curProject)?.id || "none") : null;
    if (activeCat) ui.expanded.add(activeCat);
    const item = (section, ic, label, on, extra = "") => `<a class="nav-item${on ? " active" : ""}" href="#" data-action="go" data-section="${section}"${on ? ' aria-current="page"' : ""}>${icon(ic)}<span>${label}</span>${extra}</a>`;
    const tree = catsWithUncat().map((c) => {
      const open = ui.expanded.has(c.id), ps = projectsIn(c.id).sort(byName);
      return `<a class="nav-item${sec === "category" && A.proCategory === c.id ? " active" : ""}" href="#" data-action="go-category" data-id="${c.id}"><span class="emoji">${esc(c.icon || "🗂️")}</span><span>${esc(c.name)}</span>
          <button class="icon-btn chev-btn" data-action="expand" data-id="${c.id}" aria-label="${open ? "Collapse" : "Expand"} ${esc(c.name)}" style="margin-left:auto;width:26px;height:26px">${icon(open ? "chevD" : "chevR", "sm")}</button></a>
        ${open ? `<div class="tree">${ps.map((p) => `<a class="nav-item${curProject?.id === p.id ? " active" : ""}" href="#" data-action="go-project" data-id="${p.id}"><span class="emoji">${esc(p.icon || "📁")}</span><span>${esc(p.name)}</span></a>`).join("") || '<span class="faint" style="padding:6px 10px;font-size:13px">No projects yet</span>'}</div>` : ""}`;
    }).join("");
    byId("sidebar").innerHTML = `
      ${item("home", "home", "Home", sec === "home")}
      <a class="nav-item${sec === "categories" ? " active" : ""}${ui.catsOpen ? " open" : ""}" href="#" data-action="go" data-section="categories">${icon("folder")}<span>Categories</span>
        <button class="icon-btn" data-action="toggle-cats" aria-label="Show or hide categories" style="margin-left:auto;width:28px;height:28px">${icon(ui.catsOpen ? "chevD" : "chevR", "sm")}</button></a>
      ${ui.catsOpen ? `<div class="tree">${tree}</div>` : ""}
      ${item("calendar", "calendar", "Calendar", sec === "calendar")}
      ${item("tasks", "check", "All Tasks", sec === "tasks")}
      ${item("timeline", "gantt", "Timeline", sec === "timeline")}
      ${item("notes", "note", "Notes &amp; Summaries", sec === "notes" || sec === "personal")}
      ${item("settings", "settings", "Settings", sec === "settings")}
      <button class="nav-item drawer-only" data-action="sync-now">${icon("sync")}<span>Sync now</span><span class="count">${esc(byId("syncState")?.textContent || "")}</span></button>
      <div class="nav-sep"></div>
      <p class="nav-label">Quick categories</p>
      ${cats().map((c) => `<a class="nav-item${activeCat === c.id ? " active" : ""}" href="#" data-action="go-category" data-id="${c.id}"><span class="swatch" style="--c:${esc(c.color)}"></span><span>${esc(c.name)}</span><span class="count">${categoryStats(c.id).open}</span></a>`).join("") || `<button class="nav-item" data-action="new-category">${icon("plus", "sm")}<span>Add a category</span></button>`}`;
  }
  function renderCrumbs(list) {
    byId("crumbs").innerHTML = list.map((c, i) => (i === list.length - 1
      ? `<span class="here">${c.label}</span>`
      : `<a href="#" ${c.attrs || 'data-action="go" data-section="home"'}>${c.label}</a><span class="sep">›</span>`)).join("");
  }
  const HOME = { label: "Home" };
  const catCrumb = (c) => ({ label: `${icon("folder", "sm")} ${esc(c?.name || "Uncategorized")}`, attrs: `data-action="go-category" data-id="${c?.id || "none"}"` });

  // ---------- task pieces ----------
  const catTag = (c) => (c ? `<span class="tag cat" style="--c:${esc(c.color)}">${esc(c.name)}</span>` : "");
  const mention = (c) => (c ? ` <span class="mention">@${esc(c.name)}</span>` : "");
  const prio = (t) => (t.priority === "medium" ? "normal" : t.priority);
  function taskMeta(t) {
    const urgentDue = isOpen(t) && t.due && t.due <= today();
    const bits = [];
    if (t.due) bits.push(`<span class="${urgentDue ? "red-text" : ""}">Due: ${dueText(t.due)}</span>`);
    if (t.owner) bits.push(`<span>${icon("user", "sm")} ${esc(t.owner)}</span>`);
    if (t.priority === "high" && isOpen(t)) bits.push(`<span class="red-text">● Urgent</span>`);
    if (st(t) === "waiting") bits.push(`<span class="amber-text">${icon("hourglass", "sm")} ${esc(t.waitingOn || "Waiting")}</span>`);
    if (t.recurrence) bits.push(`<span>↻ ${t.recurrence === "weekly" ? "Weekly" : "Every 2 weeks"}</span>`);
    for (const tag of t.tags || []) bits.push(`<span>${icon("tag", "sm")} #${esc(tag)}</span>`);
    return bits.join('<span class="pipe">|</span>');
  }
  const taskCheck = (t) => `<input type="checkbox" class="check${st(t) === "waiting" ? " wait" : ""}" data-check="${esc(t.id)}" ${t.status === "done" ? "checked" : ""} aria-label="Mark “${esc(t.title)}” done">`;
  const tcard = (t) => `<div class="tcard ${st(t)}">${taskCheck(t)}<div class="grow"><div class="title" data-action="edit-task" data-id="${esc(t.id)}">${esc(t.title)}</div><div class="meta">${taskMeta(t)}</div></div></div>`;
  function kcard(t) {
    const c = catOf(t), m = t.meetingId && meeting(t.meetingId), s = st(t);
    const due = t.due && s !== "done" ? `<span class="tag ${t.due <= today() ? "red" : ""}">Due: ${dueText(t.due)}</span>` : "";
    let lead, tags, sub = "";
    if (s === "done") {
      lead = `<span class="ok-dot">✓</span>`;
      tags = `${catTag(c)}${t.owner ? `<span class="tag">${icon("user", "sm")} ${esc(t.owner)}</span>` : ""}`;
    } else if (s === "waiting") {
      lead = `<span class="hourglass">${icon("hourglass")}</span>`;
      tags = `${catTag(c)}<span class="tag amber">${esc(t.waitingOn || "Waiting")}</span>${due}`;
    } else {
      lead = `<span class="prio ${prio(t)}" title="${esc(t.priority)} priority"></span>`;
      tags = `${catTag(c)}${due}${t.priority === "high" ? '<span class="tag red">Urgent</span>' : ""}${(t.tags || []).map((x) => `<span class="tag">#${esc(x)}</span>`).join("")}`;
    }
    sub = [m ? `↳ from ${esc(m.title || "Untitled meeting")}` : "", t.owner && s !== "done" ? `${icon("user", "sm")} ${esc(t.owner)}` : ""].filter(Boolean).join(" · ");
    return `<div class="kcard ${s}" draggable="true" data-drag="${esc(t.id)}"><span class="lead">${lead}</span><div class="grow"><div class="title" data-action="edit-task" data-id="${esc(t.id)}">${esc(t.title)}</div><div class="tags">${tags}</div>${sub ? `<div class="sub">${sub}</div>` : ""}</div></div>`;
  }
  function kanban(list, { compact = false, defaults = "" } = {}) {
    const cols = [["todo", "TO DO", "#94a3b8"], ["waiting", "WAITING", "#f59e0b"], ["done", "DONE", "#10b981"]];
    return `<div class="kanban"${compact ? ' style="grid-template-columns:minmax(0,1fr)"' : ""}>${cols.map(([s, label, c]) => {
      const items = list.filter((t) => st(t) === s);
      return `<div class="kcol ${s}" data-drop="${s}"><div class="kcol-head"><span class="dotc" style="--c:${c}"></span>${label} (${items.length})${s !== "done" ? `<button class="add" data-action="new-task" data-status="${s}" ${defaults} aria-label="Add a ${label.toLowerCase()} task">+</button>` : ""}</div>
        ${items.map(kcard).join("") || '<p class="faint" style="margin:6px 4px">Nothing here.</p>'}
        ${s !== "done" ? `<button class="dashed-add" data-action="new-task" data-status="${s}" ${defaults}>${icon("plus", "sm")} Add card</button>` : ""}</div>`;
    }).join("")}</div>`;
  }

  // ---------- calendar items (Google / .ics events, meetings, time-blocked tasks) ----------
  const DAY_MIN = 24 * 60;
  function calendarEvents() {
    const sched = window.ZMCalendar?.items?.() || [];
    const listed = new Set(sched.map((e) => e.meetingId).filter(Boolean));
    // Blank copies older builds made from an event: the event already stands for them.
    const evKey = (title, at) => String(title || "").trim().toLowerCase() + "|" + String(at || "").slice(0, 16);
    const eventKeys = new Set(sched.map((e) => evKey(e.title, e.datetimeLocal)));
    const out = [];
    for (const ev of sched) {
      const time = String(ev.datetimeLocal || "").slice(11, 16);
      if (!ev.date) continue;
      const allDay = ev.allDay || ev.time === "All day" || !time;
      const start = allDay ? 0 : toMin(time);
      const until = ev.endIso ? new Date(ev.endIso) : null;
      const end = allDay ? DAY_MIN - 1 : !until ? Math.min(DAY_MIN, start + (meeting(ev.meetingId)?.durationMin || 60)) : dayKey(until) > ev.date ? DAY_MIN : Math.max(start + 15, until.getHours() * 60 + until.getMinutes());
      const google = ev.source === "gcal";
      const locked = !google ? "This meeting comes from an imported calendar file. Change it in that calendar."
        : allDay ? "Change all-day events in Google Calendar."
        : ev.canEdit === undefined ? "Press Sync Google first, then you can change this event."
        : !ev.canEdit ? "Only the organizer can change this event." : "";
      out.push({ kind: "meeting", id: ev.meetingId || "", eventId: ev.source === "meeting" ? "" : ev.id, title: ev.title, date: ev.date, endDate: ev.endDate || ev.date, start, end, allDay, joinUrl: ev.joinUrl || "", c: catOf(meeting(ev.meetingId)), google, locked, place: ev.place || "" });
    }
    for (const m of A.data.meetings) {
      if (listed.has(m.id) || !mDay(m) || m.trashed || eventKeys.has(evKey(m.title, m.date))) continue;
      const time = mTime(m);
      const start = time ? toMin(time) : 0;
      out.push({ kind: "meeting", id: m.id, eventId: "", title: m.title || "Untitled meeting", date: mDay(m), start, end: time ? Math.min(DAY_MIN, start + (m.durationMin || 60)) : DAY_MIN - 1, allDay: !time, joinUrl: joinUrlOf(m.location), c: catOf(m), place: m.location || "", locked: m.externalCalendarUid ? "This meeting comes from an imported calendar file. Change it in that calendar." : "" });
    }
    return out;
  }
  // Start and due dates from the Timeline, shown with the all-day events.
  function planOn(key) {
    const item = (r, type, label, c) => ({ kind: "plan", type, id: r.id, label, title: type === "project" ? `${r.icon || "📁"} ${r.name}` : r.title, date: key, start: 0, end: DAY_MIN - 1, allDay: true, locked: true, color: c?.color || "#94a3b8", c, done: r.status === "done" });
    const out = [];
    for (const p of projects()) {
      if (p.dueDate === key) out.push(item(p, "project", "Target", catOfProject(p)));
      else if (p.startDate === key) out.push(item(p, "project", "Start", catOfProject(p)));
    }
    for (const t of A.data.tasks) {
      // A task with a time slot that day is on the grid already.
      if (t.scheduledDate === key && t.scheduledTime) continue;
      if (t.due === key) out.push(item(t, "task", "Due", catOf(t)));
      else if (t.startDate === key) out.push(item(t, "task", "Start", catOf(t)));
    }
    return out;
  }
  function eventsOn(key, all = calendarEvents()) {
    const meetings = all.filter((e) => (e.allDay && e.endDate ? e.date <= key && key <= e.endDate : e.date === key)).map((e) => ({ ...e, color: "#3b82f6" }));
    const tasks = A.data.tasks.filter((t) => t.scheduledDate === key && t.scheduledTime).map((t) => {
      const [a, b] = t.scheduledTime.split("-"), c = catOf(t);
      return { kind: "task", id: t.id, title: t.title, start: toMin(a), end: toMin(b), color: c?.color || "#94a3b8", c, done: t.status === "done" };
    });
    const list = [...meetings, ...tasks, ...planOn(key)].sort((x, y) => x.start - y.start || y.end - x.end);
    const lanes = [];
    for (const ev of list) {
      if (ev.allDay) { ev.lane = 0; ev.lanes = 1; continue; } // shown in its own row
      let lane = lanes.findIndex((end) => end <= ev.start);
      if (lane < 0) { lane = lanes.length; lanes.push(0); }
      lanes[lane] = ev.end;
      ev.lane = lane;
    }
    for (const ev of list) if (!ev.allDay) ev.lanes = Math.max(1, ...list.filter((o) => !o.allDay && o.start < ev.end && o.end > ev.start).map((o) => o.lane + 1));
    return list;
  }

  // ---------- Screen: Home ----------
  function meetRow(ev) {
    const now = nowKey(), at = `${ev.date}T${fromMin(ev.start)}`, endAt = `${ev.date}T${fromMin(ev.end)}`;
    const past = endAt < now, live = !past && !ev.allDay && at <= now;
    const notes = ev.id ? `data-action="open-meeting" data-id="${esc(ev.id)}"` : `data-action="start-event" data-id="${esc(ev.eventId)}"`;
    return `<div class="meet-row${past ? " past" : ""}${live ? " now" : ""}" style="--c:${esc(ev.c?.color || "var(--blue)")}">
      <div class="time">${ev.allDay ? "All day" : `${fromMin(ev.start)} – ${fromMin(ev.end)}`}${live ? ' · <span class="green-text">In progress</span>' : ""}</div>
      <div class="side">${catTag(ev.c)}<span class="actions">${ev.joinUrl && !past ? `<a class="btn sm blue" href="${esc(ev.joinUrl)}" target="_blank" rel="noopener">Join</a>` : ""}<button class="btn sm" ${notes}>${icon("note", "sm")} Notes</button></span></div>
      <div class="title">${esc(ev.title)}</div></div>`;
  }
  // Google Calendar controls shared by Home and Calendar: sync, last sync time, reminders.
  function calendarControls() {
    const last = window.ZMCalendar?.lastSync?.() || 0;
    const mins = last ? Math.round((Date.now() - last) / 60000) : -1;
    const ago = mins < 0 ? "Not synced yet" : mins < 1 ? "Synced just now" : mins < 60 ? `Synced ${mins} min ago` : mins < 1440 ? `Synced ${Math.round(mins / 60)} h ago` : `Synced ${ddmm(dayKey(new Date(last)))}`;
    const on = !!window.ZMCalendar?.alerts?.();
    return `<span class="cal-sync"><span class="muted sync-ago">${ago}</span><button class="btn sm" data-action="gcal-sync" title="Pull meetings from Google Calendar">${icon("sync", "sm")} Sync Google</button><button class="btn sm${on ? " blue" : ""}" data-action="cal-alerts" title="Reminder 10 min and 1 min before a meeting" aria-pressed="${on}">${icon("bell", "sm")} ${on ? "Reminders on" : "Reminders off"}</button></span>`;
  }
  const planToggle = () => {
    if (!window.ZMCalendar?.connected?.()) return "";
    const on = window.ZMCalendar.timeline();
    return `<button class="btn sm${on ? " blue" : ""}" data-action="plan-google" aria-pressed="${on}" title="Show tasks and projects with dates as all-day events in Google Calendar">${icon("gantt", "sm")} ${on ? "Timeline on Google: on" : "Timeline on Google: off"}</button>`;
  };
  function comingUp(all = calendarEvents()) {
    const t = today(), until = addDays(t, 7);
    const list = all.filter((e) => e.date > t && e.date <= until).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start).slice(0, 6);
    if (!list.length) return "";
    return `<div class="focus-head">Coming up (next 7 days)</div>` + list.map((ev) => {
      const notes = ev.id ? `data-action="open-meeting" data-id="${esc(ev.id)}"` : `data-action="start-event" data-id="${esc(ev.eventId)}"`;
      return `<div class="focus-line upcoming-line"><span class="mark">${DOW[dateOf(ev.date).getDay()]} ${ddmm(ev.date)}</span><div class="txt"><span ${notes} style="cursor:pointer">${esc(ev.title)}</span> <span class="muted">${ev.allDay ? "All day" : fromMin(ev.start)}</span>${ev.joinUrl ? ` <a href="${esc(ev.joinUrl)}" target="_blank" rel="noopener">Join</a>` : ""}</div></div>`;
    }).join("");
  }
  function viewHome() {
    const t = today(), hour = new Date().getHours();
    const greet = hour < 12 ? "Good morning!" : hour < 18 ? "Good afternoon!" : "Good evening!";
    const allEvents = calendarEvents();
    const todays = eventsOn(t, allEvents).filter((e) => e.kind === "meeting");
    const tasks = A.data.tasks;
    const toDo = tasks.filter((x) => st(x) === "todo" && isToday(x));
    const urgent = tasks.filter(isUrgent).sort((a, b) => (a.due || "9").localeCompare(b.due || "9"));
    const waiting = tasks.filter((x) => st(x) === "waiting");
    const focusLine = (x) => {
      const m = x.meetingId && meeting(x.meetingId);
      const extra = [m ? `from ${esc(m.title)}` : "", x.due ? `Due: ${dueText(x.due).replace(/ \(.*\)/, "")}` : ""].filter(Boolean).join(" – ");
      return `<div class="focus-line">${taskCheck(x)}<div class="txt"><span data-action="edit-task" data-id="${esc(x.id)}" style="cursor:pointer">${esc(x.title)}</span>${mention(catOf(x))}${extra ? ` <span class="muted">(${extra})</span>` : ""}</div></div>`;
    };
    const waitLine = (x) => `<div class="focus-line"><span class="mark" data-action="edit-task" data-id="${esc(x.id)}" style="cursor:pointer">[~]</span><div class="txt"><span data-action="edit-task" data-id="${esc(x.id)}" style="cursor:pointer">${esc(x.title)}</span>${mention(catOf(x))} <span class="muted">(${esc(x.waitingOn || "Waiting")})</span></div></div>`;
    return `
      <section class="card hero"><div><h1>${greet}</h1><p>${longDate(t)}</p></div>
        <div class="kpis"><a class="kpi blue" href="#" data-action="go" data-section="calendar"><b>${todays.length}</b><span>Meetings today</span></a><a class="kpi green" href="#" data-action="tasks-filter" data-filter="today"><b>${toDo.length}</b><span>To do today</span></a><a class="kpi amber" href="#" data-action="tasks-filter" data-filter="waiting"><b>${waiting.length}</b><span>Waiting</span></a></div></section>
      <div class="home-grid">
        <section class="card"><h2 class="card-title">🗓️ Today's meetings (Calendar) <span class="right"><button class="btn sm" data-action="new-meeting">${icon("plus", "sm")} New meeting</button></span></h2><div class="cal-controls">${calendarControls()}</div>${todays.map(meetRow).join("") || '<div class="empty">No meetings today.</div>'}${comingUp(allEvents)}</section>
        <section class="card"><h2 class="card-title">🎯 Today's focus</h2>
          <div class="focus-head red">● Needs action now (${urgent.length})</div>${urgent.slice(0, 6).map(focusLine).join("") || '<p class="muted">Nothing urgent. Nice.</p>'}
          <div class="focus-head amber">${icon("hourglass")} Waiting for reply (${waiting.length})</div>${waiting.slice(0, 5).map(waitLine).join("") || '<p class="muted">Nobody to chase.</p>'}
        </section>
      </div>
      <h2 class="section-head">📁 Main categories</h2>
      <div class="cat-grid">${catsWithUncat().map(catCard).join("")}<button class="add-card" data-action="new-category"><span class="plus">+</span>Add a category</button></div>`;
  }
  function catCard(c) {
    const s = categoryStats(c.id);
    const bits = [plural(s.projects, "project"), plural(s.open, "open task"), s.meetingsThisWeek ? plural(s.meetingsThisWeek, "meeting") + " this week" : ""].filter(Boolean).join(" • ");
    return `<a class="card cat-card" href="#" data-action="go-category" data-id="${c.id}"><span class="emoji">${esc(c.icon || "🗂️")}</span><h3>${esc(c.description || c.name)}</h3><span class="stats">${bits}</span><div class="bar" style="--c:${esc(c.color)}"><span style="width:${s.progress}%"></span></div></a>`;
  }

  // ---------- Screen: Categories / Category ----------
  function viewCategories() {
    return `<div class="page-head"><span class="head-icon">${icon("folder")}</span><div class="head-text"><h1>Categories</h1><p>Every area of your work and life, each with its own projects.</p></div><div class="actions"><button class="btn primary" data-action="new-category">${icon("plus")} New category</button></div></div>
      <div class="cat-grid">${catsWithUncat().map(catCard).join("")}<button class="add-card" data-action="new-category"><span class="plus">+</span>Add a category</button></div>`;
  }
  function viewCategory(id) {
    const c = category(id);
    if (!c) return notFound("This category no longer exists.");
    const s = categoryStats(id);
    const ps = projectsIn(id).sort((a, b) => b.updated - a.updated);
    const count = (x) => ps.filter((p) => p.status === x).length;
    const tabs = [["all", "All projects", ps.length], ["active", "Active", count("active")], ["waiting", "Waiting", count("waiting")], ["done", "Done", count("done")]];
    const shown = ui.catTab === "all" ? ps : ps.filter((p) => p.status === ui.catTab);
    const real = id !== "none";
    return `<div class="page-head"><span class="head-icon">${real ? titleIcon(c, "🗂️") : esc(c.icon || "🗂️")}</span><div class="head-text"><h1>${real ? "Category: " : ""}${esc(c.description || c.name)}</h1>
        <p>${plural(s.active, "active project")} • ${plural(s.open, "open task")} • ${plural(s.meetingsThisWeek, "meeting")} this week • ${s.progress}% done</p></div>
        <div class="actions"><button class="btn primary" data-action="new-project" data-cat="${id}">${icon("plus")} New project</button>${real ? `<button class="btn" data-action="cat-stats" data-cat="${id}">${icon("chart")} Stats</button><button class="btn" data-action="edit-category" data-cat="${id}">${icon("settings")} Category settings</button>` : ""}</div></div>
      ${real ? "" : '<p class="muted" style="margin-top:-8px">Projects that are not in a category yet. Open a project’s settings to move it into one.</p>'}
      <div class="seg-tabs" role="tablist">${tabs.map(([k, l, n]) => `<button role="tab" class="${ui.catTab === k ? "active" : ""}" data-action="cat-tab" data-tab="${k}">${l} (${n})</button>`).join("")}</div>
      <div class="proj-grid">${shown.map(projCard).join("")}${ui.catTab === "all" || ui.catTab === "active" ? `<button class="card add-card proj-card" data-action="new-project" data-cat="${id}">+ New project${real ? " in " + esc(c.name) : ""}</button>` : ""}</div>
      ${shown.length ? "" : '<p class="muted">No projects with this status.</p>'}`;
  }
  function projCard(p) {
    const s = projectStats(p.id), ms = meetingsOf(p.id);
    const now = nowKey();
    const next = ms.filter((m) => mTime(m) && m.date >= now).sort((a, b) => a.date.localeCompare(b.date))[0];
    const waitingOn = tasksOf(p.id).find((t) => st(t) === "waiting");
    const line = next ? `${esc(next.title)} (${ddmm(mDay(next))} – ${mTime(next)})` : p.status === "waiting" && waitingOn ? `Waiting: ${esc(waitingOn.title)}` : "No meeting scheduled";
    const open = tasksOf(p.id).filter((t) => st(t) === "todo").slice(0, 3);
    const people = new Set(ms.flatMap((m) => (m.stakeholders || []).map((x) => x.name))).size;
    const last = Math.max(p.updated || 0, ...ms.map((m) => m.updated || 0), ...tasksOf(p.id).map((t) => t.updated || 0));
    return `<a class="card proj-card" href="#" data-action="go-project" data-id="${p.id}"><h3>${esc(p.icon || "📁")} ${esc(p.name)}</h3>
      <div class="badges"><span class="badge ${p.status}">${STATUS[p.status] || p.status}</span></div>
      <div><b>${s.done} / ${s.total}</b> tasks done (${s.progress}%)</div><div class="bar"><span style="width:${s.progress}%"></span></div>
      <div class="line">${icon("calendar", "sm")} ${line}</div>
      <div class="bullets">${open.map((t) => "• " + esc(t.title)).join(" ") || (s.total ? '<span class="muted">All tasks are done.</span>' : `<span class="card-add" role="button" data-action="new-task" data-project="${esc(p.id)}">${icon("plus", "sm")} Add the first task</span>`)}</div>
      <div class="foot">${icon("note", "sm")} ${plural(ms.length, "meeting note")}${people ? ` • ${icon("users", "sm")} ${plural(people, "person")}` : ""} • Updated: ${ago(last)}</div></a>`;
  }

  // ---------- Screen: Project (no meeting open) and the workspace column ----------
  function projectHead(p, extra = "", all = "") {
    const fieldCount = A.data.fieldNotes.filter((f) => f.projectId === p.id).length;
    return `<div class="ws-title">${titleIcon(p, "📁")} <span class="ws-name">${esc(p.name)}</span> ${extra}<span class="actions"><button class="btn sm" data-action="join" data-project="${p.id}">${icon("video", "sm")} Join Meet</button><span class="menu-wrap"><button class="btn sm" data-action="menu" aria-haspopup="menu" aria-label="Project menu" title="Project menu">Project ▾</button><span class="menu-pop" role="menu" hidden>${all}<button role="menuitem" class="menu-item" data-action="go-timeline" data-project="${p.id}">${icon("gantt", "sm")} Timeline</button><button role="menuitem" class="menu-item" data-action="go-legacy" data-section="field" data-project="${p.id}">${icon("pin", "sm")} Field notes${fieldCount ? ` (${fieldCount})` : ""}</button><button role="menuitem" class="menu-item" data-action="go-legacy" data-section="files" data-project="${p.id}">${icon("folder", "sm")} Files</button><button role="menuitem" class="menu-item" data-action="share-project" data-project="${p.id}">${icon("share", "sm")} Share</button><button role="menuitem" class="menu-item" data-action="edit-project" data-project="${p.id}">${icon("settings", "sm")} Project settings</button></span></span></span></div>`;
  }
  function viewProject(id) {
    const p = project(id);
    if (!p) return notFound("This project no longer exists.");
    const ms = meetingsOf(id);
    const card = (m) => `<div class="session"><button class="note-card" data-action="open-meeting" data-id="${esc(m.id)}"><b>${esc(m.title || "Untitled meeting")}</b><span class="meta">${icon("calendar", "sm")} ${mDay(m) ? ddmmyyyy(mDay(m)) : "No date"}${mTime(m) ? " – " + mTime(m) : ""}${m.summary ? ` • <span class="green-text">Recap ready</span>` : ""}</span><p>${esc(summaryText(m) || noteText(m)).slice(0, 220) || "<i>No notes yet</i>"}</p></button>${canBeTask(m) ? `<button class="btn sm to-task" data-action="meeting-to-task" data-id="${esc(m.id)}" title="Not a meeting? Make it a task of this project" aria-label="Turn “${esc(m.title || "Untitled meeting")}” into a task">${icon("check", "sm")} Turn into task</button>` : ""}</div>`;
    return `${projectHead(p)}
      <div class="ws-grid">
        <div><p class="col-label">📝 Meeting notes &amp; summary</p><section class="card note-card-main"><div class="note-top"><span class="muted">${plural(ms.length, "meeting session")}</span><button class="btn sm primary" data-action="new-meeting" data-project="${id}">${icon("plus", "sm")} New meeting session</button></div>
          <div class="doc session-list">${ms.map(card).join("") || '<div class="empty">No meetings or notes in this project yet.</div>'}</div></section></div>
        <div><p class="col-label">🎯 Action items &amp; project tasks</p>${taskPanel(id, null)}</div>
      </div>`;
  }
  function firstTask(pid) {
    const n = emptyMeetings(pid).length;
    return `<b>No tasks in this project yet</b><p>Split the work into tasks. Progress and the Timeline are counted from them.</p><div class="first-task"><button class="btn primary" data-action="new-task" data-project="${esc(pid)}">${icon("plus", "sm")} Add the first task</button>${n ? `<button class="btn" data-action="meetings-to-tasks" data-project="${esc(pid)}">${icon("check", "sm")} Turn ${plural(n, "meeting")} into tasks</button>` : ""}</div>`;
  }
  function taskPanel(pid, m) {
    const all = tasksOf(pid);
    const fromMeeting = m ? all.filter((t) => t.meetingId === m.id) : [];
    const tab = m ? ui.sideTab : ui.sideTab === "meeting" ? "all" : ui.sideTab;
    const list = tab === "meeting" ? fromMeeting : all.slice().sort((a, b) => (a.status === "done") - (b.status === "done") || (a.due || "9").localeCompare(b.due || "9"));
    const pending = m ? (m.actionItems || []).filter((x) => x.state === "pending").length : 0;
    return `<section class="card task-panel">
      <h2 class="card-title" style="font-size:18px;text-transform:none;letter-spacing:0">🎯 Action Items &amp; Tasks ${m ? `<span class="right"><button class="btn sm ai" data-action="ai-recap" data-meeting="${esc(m.id)}">${icon("sparkle", "sm")} ${m.summary ? "Recap &amp; action items" : "AI recap → action items"}</button></span>` : ""}</h2>
      ${pending ? `<div class="review"><h4>${icon("sparkle", "sm")} ${plural(pending, "suggested action item")} from the recap</h4><p class="muted" style="margin:0">Review them in the Recap tab, then create the ones you want as tasks.</p><div class="foot"><button class="btn sm ai" data-action="ai-review" data-meeting="${esc(m.id)}">Review in Recap</button></div></div>` : ""}
      <div class="underline-tabs" role="tablist">${m ? `<button class="${tab === "meeting" ? "active" : ""}" data-action="side-tab" data-tab="meeting">From this meeting (${fromMeeting.length})</button>` : ""}<button class="${tab === "all" ? "active" : ""}" data-action="side-tab" data-tab="all">All tasks (${all.length})</button><button class="${tab === "kanban" ? "active" : ""}" data-action="side-tab" data-tab="kanban">Kanban</button></div>
      ${tab === "kanban" ? kanban(all, { compact: true, defaults: `data-project="${esc(pid)}"` }) : (list.length ? `<div class="task-list">${list.map(tcard).join("")}</div>` : "") || `<div class="empty">${tab === "meeting" ? "No tasks from this meeting yet. Add one below, or run the AI recap." : firstTask(pid)}</div>`}
      <form class="add-task" data-form="project-task" data-project="${esc(pid)}" data-meeting="${tab === "meeting" && m ? esc(m.id) : ""}">${icon("plus")}<input name="title" placeholder="Add a task… (#urgent, tomorrow)" aria-label="New task in this project" autocomplete="off"></form>
    </section>`;
  }
  function renderWorkspace() {
    const m = A.current();
    if (!m) return;
    const p = project(m.projectId) || project("inbox");
    const ms = meetingsOf(m.projectId);
    const sessions = `<span class="ws-sessions"><select class="field" data-change="session" aria-label="Meeting session">${ms.map((x) => `<option value="${esc(x.id)}" ${x.id === m.id ? "selected" : ""}>${mDay(x) ? ddmm(mDay(x)) : "–"}: ${esc(x.title || "Untitled meeting")}</option>`).join("")}</select><button class="btn sm" data-action="new-meeting" data-project="${esc(m.projectId)}" title="New session">${icon("plus", "sm")} New</button></span>`;
    byId("wsHead").innerHTML = projectHead(p, sessions, `<button role="menuitem" class="menu-item" data-action="go-project" data-id="${esc(m.projectId)}">${icon("list", "sm")} All sessions</button>`);
    byId("wsSide").innerHTML = taskPanel(m.projectId, m);
    hydrateIcons(byId("wsHead"));
    hydrateIcons(byId("wsSide"));
  }

  // ---------- Screen: All tasks ----------
  function viewTasks() {
    const all = A.data.tasks, t = today();
    const overdue = all.filter(isOverdue), waiting = all.filter((x) => st(x) === "waiting");
    const open = all.filter(isOpen);
    const byProject = ui.tasksProject ? all.filter((x) => x.projectId === ui.tasksProject) : all;
    const filters = { all: () => true, today: isToday, waiting: (x) => st(x) === "waiting", overdue: isOverdue, done: (x) => x.status === "done" };
    const list = byProject.filter(filters[ui.tasksFilter] || filters.all).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
    const chip = (k, label, cls = "", n = null) => `<button class="chip ${cls}${ui.tasksFilter === k ? " active" : ""}" data-action="tasks-filter" data-filter="${k}">${label}${n === null ? "" : ` (${n})`}</button>`;
    const n = (f) => byProject.filter(filters[f]).length;
    let body;
    if (ui.tasksView === "kanban") body = kanban(list, { defaults: ui.tasksProject ? `data-project="${esc(ui.tasksProject)}"` : "" });
    else {
      const groups = [["todo", "To do", "#94a3b8"], ["waiting", "Waiting", "#f59e0b"], ["done", "Done", "#10b981"]];
      body = groups.map(([s, label, c]) => {
        const items = list.filter((x) => st(x) === s);
        if (!items.length) return "";
        return `<h3 class="group-title"><span class="swatch" style="--c:${c}"></span>${label} (${items.length})</h3>${items.map(lrow).join("")}`;
      }).join("") || '<div class="empty">No tasks match this filter.</div>';
    }
    return `<section class="card tasks-head"><div class="top"><div><h1>${icon("check")} All tasks (global)</h1><p>${open.length} open • ${overdue.length} overdue • ${waiting.length} waiting</p></div>
        <div class="seg"><button class="${ui.tasksView === "list" ? "active" : ""}" data-action="tasks-view" data-view="list">${icon("list", "sm")} List</button><button class="${ui.tasksView === "kanban" ? "active" : ""}" data-action="tasks-view" data-view="kanban">${icon("columns", "sm")} Kanban</button><button data-action="go-timeline" data-project="${esc(ui.tasksProject)}">${icon("gantt", "sm")} Timeline</button></div></div>
      <div class="controls">${chip("all", "All", "", n("all"))}${chip("today", "Today", "", n("today"))}${chip("waiting", "Waiting", "amber", n("waiting"))}${chip("overdue", "Overdue", "red", n("overdue"))}${chip("done", "Done")}<span class="vsep"></span>
        <select class="field" data-change="tasks-project" aria-label="Filter by project"><option value="">Project: All</option>${projectOptions(ui.tasksProject)}</select>
        <button class="btn primary" data-action="new-task" ${ui.tasksProject ? `data-project="${esc(ui.tasksProject)}"` : ""}>${icon("plus")} Quick task</button></div></section>
      ${body}`;
    function lrow(x) {
      const c = catOf(x), s = st(x);
      return `<div class="lrow ${s}">${taskCheck(x)}<span class="prio ${prio(x)}"></span><span class="title" data-action="edit-task" data-id="${esc(x.id)}">${esc(x.title)}</span><span class="tags">${catTag(c)}${s === "waiting" ? `<span class="tag amber">${esc(x.waitingOn || "Waiting")}</span>` : ""}${x.due && s !== "done" ? `<span class="tag ${x.due <= t ? "red" : ""}">Due: ${dueText(x.due)}</span>` : ""}</span></div>`;
    }
  }
  function projectOptions(selected) {
    const group = (label, ps) => (ps.length ? `<optgroup label="${esc(label)}">${ps.sort(byName).map((p) => `<option value="${esc(p.id)}" ${selected === p.id ? "selected" : ""}>${esc(p.icon ? p.icon + " " : "")}${esc(p.name)}</option>`).join("")}</optgroup>` : "");
    return catsWithUncat().map((c) => group(c.name, projectsIn(c.id))).join("");
  }

  // ---------- Screen: Calendar ----------
  const DAY_START = 8 * 60, DAY_END = 18 * 60, HOUR_PX = 64;
  // Hours shown: the working day, longer when a day on screen has earlier or later events.
  let gridStart = DAY_START, gridEnd = DAY_END;
  const evMap = new Map();
  function evBlock(ev, positioned = true) {
    const top = ((ev.start - gridStart) / 60) * HOUR_PX;
    const height = Math.max(26, ((ev.end - ev.start) / 60) * HOUR_PX - 3);
    const key = `${ev.kind}:${ev.id || ev.eventId}:${ev.date || ""}`;
    evMap.set(key, ev);
    const editable = ev.kind === "meeting" && !ev.locked;
    const w = 100 / ev.lanes;
    const style = positioned ? `top:${top}px;height:${height}px;left:calc(${w * ev.lane}% + 3px);width:calc(${w}% - 6px);right:auto;` : "";
    const target = ev.kind === "plan" ? `data-kind="plan-${ev.type}" data-id="${esc(ev.id)}"` : ev.kind === "task" ? `data-kind="task" data-id="${esc(ev.id)}"` : ev.id ? `data-kind="meeting" data-id="${esc(ev.id)}"` : `data-kind="event" data-id="${esc(ev.eventId)}"`;
    return `<div role="button" tabindex="0" class="ev ${ev.kind}-ev${ev.done ? " done-ev" : ""}${ev.locked ? " locked" : ""}" style="--c:${ev.color};${style}" data-ev="${esc(key)}" data-action="open-event" ${target}>
      <span class="t"><span class="sq${ev.kind === "meeting" ? " round" : ""}"></span>${ev.kind === "plan" ? ev.label : ev.allDay ? "All day" : `${fromMin(ev.start)}${positioned ? "–" : " – "}${fromMin(ev.end)}`}</span>${esc(ev.title)}${ev.google ? " <span class='faint'>(Google)</span>" : ""}
      ${height > 60 || !positioned ? `<br>${catTag(ev.c)}` : ""}${editable ? `<button class="ev-edit" type="button" data-action="edit-event" data-id="${esc(key)}" aria-label="Edit “${esc(ev.title)}”" title="Edit time and details">${icon("edit", "sm")}</button>` : ""}${positioned && !ev.locked ? '<span class="rs"></span>' : ""}</div>`;
  }
  function viewCalendar() {
    const anchor = ui.calAnchor || (ui.calAnchor = today()), t = today();
    const all = calendarEvents();
    evMap.clear();
    const days = ui.calView === "day" ? [anchor] : Array.from({ length: 7 }, (_, i) => addDays(weekStart(anchor), i));
    const range = ui.calView === "month"
      ? dateOf(anchor).toLocaleDateString("en-GB", { month: "long", year: "numeric" })
      : days.length === 1 ? longDate(anchor) : `${DOW_LONG[1]}, ${ddmm(days[0])} – ${DOW_LONG[0]}, ${ddmmyyyy(days[6])}`;
    const unscheduled = A.data.tasks.filter((x) => st(x) === "todo" && !x.scheduledTime).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
    let grid;
    if (ui.calView === "month") grid = monthGrid(anchor, all);
    else {
      const byDay = days.map((k) => eventsOn(k, all));
      const timed = byDay.flat().filter((ev) => !ev.allDay);
      gridStart = Math.min(DAY_START, ...timed.map((ev) => Math.floor(ev.start / 60) * 60));
      gridEnd = Math.max(DAY_END, ...timed.map((ev) => Math.ceil(ev.end / 60) * 60));
      const hours = Array.from({ length: (gridEnd - gridStart) / 60 }, (_, i) => `<div class="hour">${fromMin(gridStart + i * 60)}</div>`).join("");
      const lunchTop = ((12 * 60 - gridStart) / 60) * HOUR_PX;
      const wholeDay = byDay.map((evs) => evs.filter((ev) => ev.allDay));
      const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
      grid = `<div class="week" style="--days:${days.length}"><div class="corner"></div>${days.map((k) => `<div class="dh${k === t ? " today" : ""}">${DOW[dateOf(k).getDay()]} (${ddmm(k)})</div>`).join("")}
        ${wholeDay.some((x) => x.length) ? `<div class="ad-label">All day</div>${wholeDay.map((evs) => `<div class="ad">${evs.map((ev) => evBlock(ev, false)).join("")}</div>`).join("")}` : ""}
        <div class="hours">${hours}</div>${days.map((k, i) => `<div class="col${k === t ? " today" : ""}" data-day="${k}" style="height:${((gridEnd - gridStart) / 60) * HOUR_PX}px">
          <div class="lunch" style="top:${lunchTop}px;height:${HOUR_PX}px">— Lunch break —</div>
          ${k === t && nowMin >= gridStart && nowMin < gridEnd ? `<div class="now-line" style="top:${((nowMin - gridStart) / 60) * HOUR_PX}px"></div>` : ""}
          ${byDay[i].filter((ev) => !ev.allDay).map((ev) => evBlock(ev)).join("")}</div>`).join("")}</div>`;
    }
    const agendaDays = ui.calView === "month" ? Array.from({ length: 7 }, (_, i) => addDays(t, i)) : days;
    const agenda = `<div class="agenda">${agendaDays.map((k) => {
      const evs = eventsOn(k, all);
      return `<div><h4 class="${k === t ? "today" : ""}">${DOW_LONG[dateOf(k).getDay()]} ${ddmm(k)}${k === t ? " · Today" : ""}</h4>${evs.map((ev) => evBlock(ev, false)).join("") || '<p class="faint" style="margin:0">Free</p>'}</div>`;
    }).join("")}</div>`;
    const ucard = (x) => {
      const c = catOf(x);
      return `<div class="ucard" draggable="true" data-drag="${esc(x.id)}"><div class="grow"><div class="title"><span data-action="edit-task" data-id="${esc(x.id)}" style="cursor:pointer">${esc(x.title)}</span>${c ? ` <span class="mention" style="color:${esc(c.color)}">#${esc(c.name)}</span>` : ""}</div><div class="sub">${catTag(c)}${x.due ? `<span>Due: ${ddmm(x.due)}</span>` : ""}</div></div><button class="arrow-btn" data-action="schedule" data-id="${esc(x.id)}" aria-label="Put “${esc(x.title)}” in the next free slot">${icon("arrowR")}</button></div>`;
    };
    return `<div class="cal-layout">
      <section class="card unsched"><h2 class="card-title">📥 Unscheduled tasks</h2><p class="hint">Drag a task onto the calendar, or press → for the next free slot.</p>
        <form class="add-task" data-form="quick-task" style="margin:0 0 14px">${icon("plus")}<input name="title" placeholder="Quick task… (@Category #urgent)" aria-label="Quick task" autocomplete="off"></form>
        ${unscheduled.map(ucard).join("") || '<div class="empty">Everything is on the calendar.</div>'}</section>
      <section class="card cal-main"><div class="cal-bar"><span class="cal-nav"><button data-action="cal-move" data-dir="-1" aria-label="Previous">${icon("chevL", "sm")}</button><button data-action="cal-today">Today</button><button data-action="cal-move" data-dir="1" aria-label="Next">${icon("chevR", "sm")}</button></span>
          <span class="range">${range}</span>
          <span class="seg cal-view-seg">${[["day", "Day"], ["week", "Week"], ["month", "Month"]].map(([k, l]) => `<button class="${ui.calView === k ? "active" : ""}" data-action="cal-view" data-view="${k}">${l}</button>`).join("")}</span>
          <button class="btn" data-action="new-event">${icon("plus", "sm")} Add to calendar</button></div>
        <p class="cal-sub">🗓️ ${ui.calView === "month" ? "Month view" : ui.calView === "day" ? "Day view" : "Week view"}${ui.calView === "month" ? "" : ' <span class="tip">Drag on an empty slot to add, drag an event to move it, drag its bottom edge to change its length</span>'}</p>
        ${grid}${agenda}
        <div class="legend"><span style="--c:#3b82f6">Meeting / Google Calendar</span>${cats().map((c) => `<span style="--c:${esc(c.color)}">${esc(c.name)} task</span>`).join("")}</div>
        <div class="cal-tools">${calendarControls()}${window.ZMCalendar?.connected?.() ? `<button class="btn sm${window.ZMCalendar.taskBlocks() ? " blue" : ""}" data-action="task-blocks" aria-pressed="${window.ZMCalendar.taskBlocks()}" title="Show scheduled tasks as private busy blocks in Google Calendar">${icon("check", "sm")} ${window.ZMCalendar.taskBlocks() ? "Tasks on Google: on" : "Tasks on Google: off"}</button>` : ""}${planToggle()}<label class="btn sm">${icon("import", "sm")} Import .ics<input type="file" accept=".ics,text/calendar" data-change="ics-import" hidden></label><button class="btn sm ghost" data-action="ics-export">${icon("install", "sm")} Export .ics</button></div></section></div>`;
  }
  function monthGrid(anchor, all) {
    const first = anchor.slice(0, 8) + "01", start = weekStart(first), t = today();
    const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
    return `<div class="month">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => `<div class="mh">${d}</div>`).join("")}${cells.map((k) => {
      const evs = eventsOn(k, all);
      return `<div class="md${k.slice(0, 7) !== anchor.slice(0, 7) ? " other" : ""}${k === t ? " today" : ""}" data-action="cal-day" data-day="${k}"><span class="dn">${Number(k.slice(8))}</span>${evs.slice(0, 3).map((ev) => `<span class="pill" style="--c:${ev.color}">${ev.kind === "plan" ? ev.label + ": " : ev.allDay ? "" : fromMin(ev.start) + " "}${esc(ev.title)}</span>`).join("")}${evs.length > 3 ? `<span class="faint">+${evs.length - 3} more</span>` : ""}</div>`;
    }).join("")}</div>`;
  }
  // Next free hour on a weekday, from now, skipping lunch and busy slots.
  function nextFreeSlot(minutes = 60) {
    const t = today(), d = new Date(), all = calendarEvents();
    for (let i = 0; i < 14; i++) {
      const key = addDays(t, i), dow = dateOf(key).getDay();
      if (dow === 0 || dow === 6) continue;
      const busy = eventsOn(key, all);
      const from = i === 0 ? Math.ceil((d.getHours() * 60 + d.getMinutes() + 1) / 30) * 30 : DAY_START;
      for (let s = Math.max(from, DAY_START); s + minutes <= DAY_END; s += 30) {
        const e = s + minutes;
        if (s < 13 * 60 && e > 12 * 60) continue;
        if (busy.some((ev) => !ev.allDay && ev.start < e && ev.end > s)) continue;
        return { date: key, start: s, end: e };
      }
    }
    return null;
  }
  async function scheduleTask(id, slot) {
    const t = task(id);
    if (!t) return;
    if (!slot) return toast("No free slot in the next two weeks.");
    ui.calAnchor = slot.date;
    await save("tasks", { ...t, scheduledDate: slot.date, scheduledTime: `${fromMin(slot.start)}-${fromMin(Math.min(slot.end, DAY_MIN - 1))}`, due: t.due || slot.date });
    toast(`Scheduled ${DOW[dateOf(slot.date).getDay()]} ${ddmm(slot.date)}, ${fromMin(slot.start)}–${fromMin(slot.end)}`);
    await pushTask(id);
  }
  const pushTask = (id) => pushPlan({ tasks: [id] });
  // Update tasks and projects in Google (does nothing for the parts that are off).
  async function pushPlan(changed) {
    try { await window.ZMCalendar?.pushPlan?.(changed); }
    catch (err) { A.notice(`Saved here, but Google Calendar was not updated: ${err.message}`, true); }
  }

  // ---------- Changing meetings from the Calendar (and in Google, for Google events) ----------
  // null = cancelled, "all" = email the guests, "none" = change it quietly.
  function askGuests(title, n, verb) {
    return new Promise((resolve) => {
      let answer = null;
      openModal(`<h3>${verb} a meeting with guests?</h3><p class="dialog-text">“${esc(title)}” has ${plural(n, "guest")}. The change shows in their calendars too.</p>
        <div class="foot"><button class="btn" value="cancel" formnovalidate>Cancel</button><span class="spacer"></span><button class="btn" value="none">${verb}, no email</button><button class="btn primary" value="all">${verb} and email guests</button></div>`,
      (fd, value) => { answer = value === "all" ? "all" : "none"; });
      onModalClosed(() => resolve(answer));
    });
  }
  const slotText = (s) => `${DOW[dateOf(s.date).getDay()]} ${ddmm(s.date)}, ${fromMin(s.start)}–${fromMin(s.end)}`;
  // Google first: if it refuses, nothing changes here either.
  async function changeMeeting(ev, slot, extra = {}) {
    const cal = window.ZMCalendar;
    const googleId = ev.google ? ev.eventId : cal?.connected() ? meeting(ev.id)?.calendarEventId : "";
    const remote = googleId ? await cal.event(googleId) : null;
    if (ev.google && !remote) throw new Error("This event is no longer in Google Calendar. Press Sync Google.");
    if (remote && !remote.canEdit) throw new Error("Only the organizer can change this event.");
    if (remote?.allDay) throw new Error("Change all-day events in Google Calendar.");
    if (remote) {
      const notify = remote.guests ? await askGuests(ev.title, remote.guests, "Change") : "none";
      if (!notify) return;
      await cal.update(googleId, { ...slot, ...extra }, notify);
    }
    const m = meeting(ev.id);
    if (m) await A.save("meetings", { ...m, ...extra, date: `${slot.date}T${fromMin(slot.start)}`, durationMin: slot.end - slot.start });
    A.render();
    toast(`${slotText(slot)}${remote ? " · Google updated" : ""}${remote?.recurring ? " · only this occurrence" : ""}`);
  }
  function readSlot(fd) {
    const slot = { date: String(fd.get("date")), start: toMin(fd.get("from")), end: toMin(fd.get("to")) };
    if (slot.end - slot.start < 5) throw new Error("The end time must be after the start time.");
    return slot;
  }
  const slotFields = (s) => `<div class="two"><label>Day<input class="field" type="date" name="date" required value="${esc(s.date)}"></label><label>Time<span style="display:flex;gap:6px"><input class="field" type="time" name="from" required value="${fromMin(s.start)}" style="flex:1" aria-label="From"><input class="field" type="time" name="to" required value="${fromMin(Math.min(s.end, DAY_MIN - 1))}" style="flex:1" aria-label="To"></span></label></div>`;
  const ADD_GOOGLE_KEY = "zminutes-gcal-add-v1";
  function newEventModal(slot) {
    const cal = window.ZMCalendar, connected = !!cal?.connected();
    const saved = localStorage.getItem(ADD_GOOGLE_KEY);
    const checked = saved === null ? cal?.lastSync() > 0 : saved === "1";
    openModal(`<h3>New on the calendar</h3>
      <label>Title<input class="field" name="title" required placeholder="Title"></label>
      <fieldset class="kind-pick"><legend>What is it?</legend>
        <label><input type="radio" name="kind" value="task" required><span><b>${icon("check", "sm")} Task</b><small>Work to finish; counts in progress</small></span></label>
        <label><input type="radio" name="kind" value="meeting" required><span><b>${icon("calendar", "sm")} Meeting</b><small>With people; has notes and a recap</small></span></label></fieldset>
      <label>Project<select class="field" name="projectId">${projectOptions(project(A.project) ? A.project : "inbox")}</select></label>
      ${slotFields(slot)}
      <div class="meeting-only" hidden><label>Location or link<input class="field" name="location" placeholder="Room, address, Meet or Teams link"></label>
      ${connected ? `<label class="check-row"><input type="checkbox" name="google" value="1" ${checked ? "checked" : ""}> Also add to Google Calendar</label>` : ""}</div>
      <div class="foot"><span class="spacer"></span><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Add</button></div>`,
    async (fd, value) => {
      const title = String(fd.get("title")).trim(), s = readSlot(fd), projectId = fd.get("projectId"), id = crypto.randomUUID();
      if (!title) throw new Error("Give it a title.");
      ui.calAnchor = s.date;
      if (fd.get("kind") === "task") {
        await A.save("tasks", { id, title, projectId, status: "in-progress", priority: "medium" });
        await scheduleTask(id, s);
        return;
      }
      const button = q("#modal [value='save']");
      if (button.disabled) return false;
      button.disabled = true;
      try {
        const location = String(fd.get("location")).trim(), google = !!fd.get("google");
        if (connected) localStorage.setItem(ADD_GOOGLE_KEY, google ? "1" : "0");
        // Google first: if it fails, the form stays open with what was typed.
        const ev = google ? await cal.create({ title, location, ...s }) : null;
        await save("meetings", {
          id, projectId, title, location, calendarEventId: ev?.id || "", durationMin: s.end - s.start,
          date: `${s.date}T${fromMin(s.start)}`, cloudAudioAllowed: !!A.safeRead("zminutes-ai-settings-v1").cloudAudio,
        });
        toast(`Added ${slotText(s)}${ev ? " · also in Google" : ""}`);
      } finally { button.disabled = false; }
    });
    q("#modal .kind-pick").onchange = (e) => { q("#modal .meeting-only").hidden = e.target.value !== "meeting"; };
  }
  function editEventModal(ev) {
    const cal = window.ZMCalendar, m = meeting(ev.id);
    const slot = ev.allDay ? { date: ev.date, start: 9 * 60, end: 10 * 60 } : { date: ev.date, start: ev.start, end: ev.end };
    const canAdd = !ev.google && m && !m.calendarEventId && cal?.connected();
    openModal(`<h3>Edit ${ev.google ? "Google event" : "meeting"}</h3>
      <label>Title<input class="field" name="title" required value="${esc(ev.title)}"></label>
      ${slotFields(slot)}
      <label>Location or link<input class="field" name="location" value="${esc(ev.place || "")}"></label>
      ${canBeTask(m) ? `<button class="btn" type="button" data-modal-action="task">${icon("check", "sm")} Turn into task</button>` : ""}
      <div class="foot">${ev.google ? '<button class="btn ghost" type="button" data-modal-action="remove" style="color:#f87171">Delete from Google</button>' : canAdd ? `<button class="btn ghost" type="button" data-modal-action="add">${icon("calendar", "sm")} Add to Google</button>` : ""}<span class="spacer"></span><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save</button></div>`,
    (fd) => {
      const next = readSlot(fd), title = String(fd.get("title")).trim(), location = String(fd.get("location")).trim();
      const extra = { ...(title && title !== ev.title ? { title } : {}), ...(location !== (ev.place || "") ? { location } : {}) };
      if (!Object.keys(extra).length && next.date === slot.date && next.start === slot.start && next.end === slot.end && !ev.allDay) return;
      // An event running to midnight shows 23:59 here; keep its real end unless it was changed.
      if (slot.end === DAY_MIN && next.end === DAY_MIN - 1) next.end = DAY_MIN;
      ui.calAnchor = next.date;
      onModalClosed(() => run(() => changeMeeting(ev, next, extra)));
    }, {
      task: () => run(() => meetingToTask(m.id)),
      add: () => run(async () => {
        const made = await cal.create({ title: m.title || "Untitled meeting", location: m.location, ...slot });
        await save("meetings", { ...meeting(m.id), calendarEventId: made.id, date: `${slot.date}T${fromMin(slot.start)}`, durationMin: slot.end - slot.start });
        toast("Added to Google Calendar");
      }),
      remove: () => run(async () => {
        const remote = await cal.event(ev.eventId);
        const notify = remote?.guests ? await askGuests(ev.title, remote.guests, "Delete")
          : (await confirmDialog(`“${esc(ev.title)}” will be deleted from Google Calendar${remote?.recurring ? " (only this occurrence)" : ""}.${m ? " Its meeting notes stay here." : ""}`, { title: "Delete this event?", ok: "Delete event" })) ? "none" : null;
        if (!notify) return;
        await cal.remove(ev.eventId, notify);
        const linked = meeting(ev.id);
        if (linked) await A.save("meetings", { ...linked, calendarEventId: "" });
        A.render();
        toast("Deleted from Google Calendar");
      }),
    });
  }

  // ---------- Screen: Notes hub (meeting notes + personal notes) ----------
  function viewNotes() {
    const now = nowKey();
    const meetingNotes = A.data.meetings
      .filter((m) => String(m.date || "") <= now || noteText(m) || m.summary)
      .map((m) => ({ kind: "meeting", id: m.id, title: m.title || "Untitled meeting", date: mDay(m), text: summaryText(m) || noteText(m), pending: !m.summary && !!noteText(m), labels: [], c: catOf(m), m }));
    const personal = personalNotes().filter((n) => !n.archived)
      .map((n) => ({ kind: "personal", id: n.id, title: n.title || "Untitled note", date: n.updated ? dayKey(new Date(n.updated)) : "", text: String(n.note || "").replace(/\s+/g, " ").trim(), pending: false, labels: n.labels || [], c: null, n }));
    const notes = [...meetingNotes, ...personal].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const filters = { all: () => true, meeting: (x) => x.kind === "meeting", personal: (x) => x.kind === "personal", pending: (x) => x.pending };
    const tags = {};
    notes.forEach((x) => x.labels.forEach((t) => { tags[t] = (tags[t] || 0) + 1; }));
    const qq = ui.notesQuery.trim().toLowerCase();
    const shown = notes.filter(filters[ui.notesFilter] || filters.all)
      .filter((x) => !ui.notesTag || x.labels.includes(ui.notesTag))
      .filter((x) => !qq || `${x.title} ${x.text}`.toLowerCase().includes(qq));
    const key = (x) => x.kind + ":" + x.id;
    const open = ui.noteId && notes.find((x) => key(x) === ui.noteId);
    if (open && !shown.includes(open) && ui.keepNote === ui.noteId) shown.unshift(open);
    if (!shown.some((x) => key(x) === ui.noteId)) ui.noteId = shown[0] ? key(shown[0]) : null;
    ui.keepNote = ui.noteId;
    const cur = ui.noteId && notes.find((x) => key(x) === ui.noteId);
    const f = (k, ic, label) => `<button class="${ui.notesFilter === k && !ui.notesTag ? "active" : ""}" data-action="notes-filter" data-filter="${k}">${icon(ic)}<span>${label}</span><span class="n">(${notes.filter(filters[k]).length})</span></button>`;
    const card = (x) => `<button class="note-card${key(x) === ui.noteId ? " active" : ""}" data-action="pick-note" data-id="${esc(key(x))}"><b>${esc(x.title)}</b><span class="meta">${icon(x.kind === "meeting" ? "mic" : "edit", "sm")} ${x.date ? ddmmyyyy(x.date) : "–"}${x.c ? ` • ${icon("tag", "sm")} ${esc(x.c.name)}` : x.kind === "personal" ? " • Personal note" : ""}</span><p>${esc(x.text.slice(0, 200)) || "<i>Empty note</i>"}</p></button>`;
    let detail = '<div class="ncol-body"><div class="empty">Pick a note on the left.</div></div>', actions = "";
    if (cur?.kind === "meeting") {
      const m = cur.m, p = project(m.projectId), c = cur.c;
      const ts = A.data.tasks.filter((t) => t.meetingId === m.id);
      const mark = (t) => (t.status === "done" ? "[x]" : st(t) === "waiting" ? "[~]" : "[ ]");
      const people = (m.stakeholders || []).map((x) => x.name + (x.role ? ` (${x.role})` : "")).join(", ");
      actions = `<button class="btn sm ai" data-action="ai-recap" data-meeting="${esc(m.id)}">${icon("sparkle", "sm")} ${m.summary ? "Recap" : "AI recap"}</button><button class="btn sm primary" data-action="open-meeting" data-id="${esc(m.id)}">${icon("open", "sm")} Open notes</button><span class="menu-wrap"><button class="btn sm" data-action="menu" aria-haspopup="menu" aria-label="More actions" title="More actions">${icon("more", "sm")}</button>
        <span class="menu-pop" role="menu" hidden><button role="menuitem" class="menu-item" data-action="share-note" data-id="${esc(m.id)}">${icon("share", "sm")} Copy as text</button>${canBeTask(m) ? `<button role="menuitem" class="menu-item" data-action="meeting-to-task" data-id="${esc(m.id)}">${icon("check", "sm")} Turn into task</button>` : ""}<button role="menuitem" class="menu-item danger" data-action="delete-meeting" data-id="${esc(m.id)}">${icon("x", "sm")} Delete meeting</button></span></span>`;
      detail = `<div class="ncol-body" style="padding:0"><div class="doc"><button class="btn sm ghost back-link" data-action="notes-back">${icon("chevL", "sm")} Back to list</button>
          <h2><span class="hash">#</span> ${esc(m.title || "Untitled meeting")}</h2>
          <div class="meta-line">${icon("calendar", "sm")} ${mDay(m) ? longDate(mDay(m)) : "No date"}${mTime(m) ? " – " + mTime(m) : ""}${people ? ` &nbsp; ${icon("users", "sm")} ${esc(people)}` : ""}</div>
          <div class="meta-line">${icon("tag", "sm")} ${c ? "Category: " + esc(c.name) + " ›" : ""} <a class="mention" href="#" data-action="go-project" data-id="${esc(m.projectId)}">${esc(p?.name || "Personal Workspace")}</a></div>
          <div class="box"><h3><span class="hash">##</span> 🎯 Key summary (AI recap)</h3>${m.summary ? `<div class="recap-html">${A.formatAiText(m.summary)}</div>` : `<div class="ai-empty">${icon("sparkle")}<span>No recap yet. Press <b>AI recap</b>.</span></div>`}</div>
          <div class="box"><h3>🎯 Action items (${plural(ts.length, "task")})</h3>${ts.map((t) => `<div class="action-line ${st(t)}"><span class="mk" data-action="cycle-task" data-id="${esc(t.id)}" title="Change status">${mark(t)}</span><span class="txt">${esc(t.title)}${t.due ? ` <span class="muted">(Due: ${dueText(t.due).replace(/ \(.*\)/, "")})</span>` : ""}${st(t) === "waiting" ? ' <span class="muted">(Waiting)</span>' : ""}</span></div>`).join("") || '<p class="muted" style="margin:0">None yet. Run the AI recap, or add tasks from the meeting.</p>'}</div>
          <details class="accordion" open><summary>📝 Notes</summary><div class="note-plain">${esc(m.note || "").replace(/\n/g, "<br>") || '<span class="muted">No notes yet.</span>'}</div></details>
        </div></div>`;
    } else if (cur?.kind === "personal") {
      const n = cur.n;
      actions = `<button class="btn sm primary" data-action="open-personal" data-id="${esc(n.id)}">${icon("open", "sm")} Open note</button>`;
      detail = `<div class="ncol-body" style="padding:0"><div class="doc"><button class="btn sm ghost back-link" data-action="notes-back">${icon("chevL", "sm")} Back to list</button>
          <h2><span class="hash">#</span> ${esc(n.title || "Untitled note")}</h2>
          <div class="meta-line">${icon("clock", "sm")} Updated ${ago(n.updated)}${n.labels?.length ? ` &nbsp; ${icon("tag", "sm")} ${n.labels.map((l) => "#" + esc(l)).join(" ")}` : ""}</div>
          <details class="accordion" open><summary>📝 Note</summary><div class="note-plain">${esc(n.note || "").replace(/\n/g, "<br>") || '<span class="muted">Empty note.</span>'}</div></details>
        </div></div>`;
    }
    return `<section class="card notes-shell${ui.notesReading ? " reading" : ""}">
      <section class="filter-col"><div class="ncol-head">${icon("folder")} Source filters</div><div class="ncol-body"><div class="filters">
        ${f("all", "note", "All notes")}${f("meeting", "mic", "Meeting notes")}${f("personal", "edit", "Personal notes")}${f("pending", "sparkle", "Recap pending")}
        ${Object.keys(tags).length ? `<h4>${icon("tag", "sm")} By label</h4>${Object.entries(tags).sort().map(([t, n]) => `<button class="tag-filter${ui.notesTag === t ? " active" : ""}" data-action="notes-tag" data-tag="${esc(t)}"><span>#${esc(t)}</span><span class="n">(${n})</span></button>`).join("")}` : ""}
      </div></div></section>
      <section class="list-col"><div class="ncol-head">📝 Note list <span class="right"><button class="btn sm" data-action="new-personal">${icon("plus", "sm")} Quick note</button></span></div><div class="ncol-body">
        <div class="note-search"><input class="field" data-input="notes-query" value="${esc(ui.notesQuery)}" placeholder="Search title, content…" aria-label="Search notes"></div>
        ${shown.map(card).join("") || '<div class="empty">No notes match.</div>'}</div></section>
      <section class="note-view"><div class="ncol-head">${icon("eye")} View <span class="right">${actions}</span></div>${detail}</section>
    </section>`;
  }

  const notFound = (msg) => `<div class="empty">${msg} <a class="mention" href="#" data-action="go" data-section="home">Go home</a></div>`;

  // ---------- render (replaces the old ZM.render) ----------
  const VIEWS = ["proView", "wsShell", "settingsView", "personalView", "placeholderView"];
  // Field notes and Files keep their existing screens, opened from a project.
  const LEGACY = { field: "Field notes", files: "Files" };
  const legacySection = A.renderSection;
  A.render = () => {
    if (!A.data) return;
    const sec = A.section || "home";
    let shown, html = null, crumbs = [HOME];
    if (A.meetingId) shown = "wsShell";
    else if (sec === "settings") shown = "settingsView";
    else if (sec === "personal") shown = "personalView";
    else if (LEGACY[sec]) shown = "placeholderView";
    else shown = "proView";
    for (const id of VIEWS) byId(id)?.classList.toggle("hidden", id !== shown);
    document.querySelector(".zp-app").classList.toggle("ws-open", !!A.meetingId);
    byId("editorView")?.classList.toggle("hidden", !A.meetingId);
    if (A.meetingId) {
      const m = A.current(), p = project(m?.projectId);
      crumbs = [HOME, catCrumb(catOfProject(p)), { label: `${esc(p?.icon || "📁")} ${esc(p?.name || "")}`, attrs: `data-action="go-project" data-id="${esc(m?.projectId)}"` }, { label: esc(m?.title || "Untitled meeting") }];
      A.renderEditor();
      renderWorkspace();
    } else if (sec === "settings") crumbs = [HOME, { label: `${icon("settings", "sm")} Settings` }];
    else if (LEGACY[sec]) {
      const p = project(A.project);
      crumbs = [HOME, catCrumb(catOfProject(p)), { label: `${esc(p?.icon || "📁")} ${esc(p?.name || "")}`, attrs: `data-action="go-project" data-id="${esc(A.project)}"` }, { label: LEGACY[sec] }];
      legacySection();
    }
    else if (sec === "personal") { crumbs = [HOME, { label: `${icon("note", "sm")} Notes`, attrs: 'data-action="go" data-section="notes"' }, { label: "Personal notes" }]; A.run(() => A.personal?.render()); }
    else if (sec === "categories") { html = viewCategories(); crumbs = [HOME, { label: "Categories" }]; }
    else if (sec === "category") { const c = category(A.proCategory); html = viewCategory(A.proCategory); crumbs = [HOME, { label: "Categories", attrs: 'data-action="go" data-section="categories"' }, { label: `${esc(c?.icon || "")} ${esc(c?.name || "")}` }]; }
    else if (PROJECT_SECTIONS.includes(sec)) { const p = project(A.project); html = viewProject(A.project); crumbs = [HOME, catCrumb(catOfProject(p)), { label: `${esc(p?.icon || "📁")} ${esc(p?.name || "")}` }]; }
    else if (sec === "tasks") { html = viewTasks(); crumbs = [HOME, { label: `${icon("check", "sm")} All Tasks` }]; }
    else if (sec === "timeline") { html = timeline.view(); crumbs = [HOME, { label: `${icon("gantt", "sm")} Timeline` }]; }
    else if (sec === "calendar") { html = viewCalendar(); crumbs = [HOME, { label: `${icon("calendar", "sm")} Calendar` }]; }
    else if (sec === "notes") { html = viewNotes(); crumbs = [HOME, { label: `${icon("note", "sm")} Notes &amp; Summaries` }]; }
    else { html = viewHome(); crumbs = [{ label: "Home" }]; }
    if (html !== null) { byId("proView").innerHTML = html; hydrateIcons(byId("proView")); if (sec === "timeline") timeline.mounted(); }
    renderSidebar();
    renderCrumbs(crumbs);
    const bottom = A.meetingId || PROJECT_SECTIONS.includes(sec) ? "" : sec === "personal" ? "notes" : sec === "timeline" ? "tasks" : sec;
    document.querySelectorAll("#bottombar a").forEach((a) => a.classList.toggle("active", a.dataset.section === bottom));
    byId("bellDot").hidden = !A.data.tasks.some(isOverdue);
    hydrateIcons();
    A.loadImages?.();
    if (ui.refocus) { q(ui.refocus)?.focus(); ui.refocus = null; }
  };
  // Older modules ask for these; everything now goes through A.render.
  A.renderSection = () => A.render();
  // Personal notes changed (e.g. a sync): reload them for the Notes hub.
  A.renderHome = async () => { await loadPersonal(); A.render(); };
  A.nav = (open) => {
    document.querySelector(".zp-app").classList.toggle("drawer", !!open);
    byId("menuBtn").setAttribute("aria-expanded", String(!!open));
  };
  const goSection = (section, extra = {}) => run(async () => {
    if (extra.project) A.project = extra.project;
    if (extra.category) A.proCategory = extra.category;
    await A.navigate(section, extra.project || A.project);
    ui.notesReading = false;
    scrollTo(0, 0);
  });

  // ---------- toast & dialogs ----------
  let toastTimer;
  function toast(msg) {
    const el = byId("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
  }
  function openModal(html, onSubmit, extra = {}) {
    const dlg = byId("modal");
    dlg.innerHTML = `<form method="dialog">${html}</form>`;
    hydrateIcons(dlg);
    const form = dlg.querySelector("form");
    // Enter presses the form's first submit button: Cancel must not be one.
    form.querySelectorAll("button[value='cancel']").forEach((b) => { b.type = "button"; b.addEventListener("click", () => dlg.close()); });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      form.querySelector(".modal-error")?.remove();
      const data = new FormData(form), value = e.submitter?.value;
      Promise.resolve().then(() => onSubmit(data, value)).then((r) => { if (r !== false) dlg.close(); }, (err) => {
        // Inside the dialog: a notice on the page would be hidden behind it.
        const p = Object.assign(document.createElement("p"), { className: "modal-error", textContent: err.message });
        p.setAttribute("role", "alert");
        form.querySelector(".modal-error")?.remove();
        form.querySelector(".foot").before(p);
      });
    });
    dlg.querySelectorAll("[data-modal-action]").forEach((b) => b.addEventListener("click", () => { dlg.close(); extra[b.dataset.modalAction]?.(); }));
    dlg.showModal();
    [...dlg.querySelectorAll("input:not([type=hidden]), select, textarea")].find((el) => el.offsetParent)?.focus();
  }
  // Run once the dialog is closed. The close event arrives late, so one that belongs to the
  // dialog before this one is ignored (this one is open by then).
  function onModalClosed(fn) {
    const dlg = byId("modal");
    const handler = () => {
      if (dlg.open) return;
      dlg.removeEventListener("close", handler);
      fn();
    };
    dlg.addEventListener("close", handler);
  }
  function confirmDialog(message, { title = "Are you sure?", ok = "Delete", danger = true } = {}) {
    return new Promise((resolve) => {
      let answered = false;
      openModal(`<h3>${title}</h3><p class="dialog-text">${message}</p>
        <div class="foot"><span class="spacer"></span><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn ${danger ? "danger" : "primary"}" value="ok">${ok}</button></div>`,
      () => { answered = true; resolve(true); });
      onModalClosed(() => { if (!answered) resolve(false); });
      q("#modal [value='ok']").focus();
    });
  }
  function promptDialog(title, { label = "", value = "", placeholder = "", ok = "OK", type = "text" } = {}) {
    return new Promise((resolve) => {
      let answered = false;
      openModal(`<h3>${title}</h3><label>${label}<input class="field" name="value" type="${type}" required value="${esc(value)}" placeholder="${esc(placeholder)}"></label>
        <div class="foot"><span class="spacer"></span><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">${ok}</button></div>`,
      (fd) => { answered = true; resolve(String(fd.get("value")).trim()); });
      onModalClosed(() => { if (!answered) resolve(null); });
    });
  }
  function copyDialog(text) {
    openModal(`<h3>Copy this text</h3><p class="dialog-text">The browser blocked copying. Select the text and press Ctrl+C.</p><textarea readonly rows="8">${esc(text)}</textarea>
      <div class="foot"><span class="spacer"></span><button class="btn primary" value="cancel">Done</button></div>`, () => true);
    q("#modal textarea").select();
  }
  // In-app replacements for the browser's confirm() and prompt(), for every module.
  A.confirm = (message, opts) => confirmDialog(esc(message), opts);
  A.prompt = (title, opts) => promptDialog(esc(title), opts);
  const copy = (text, msg) => (navigator.clipboard?.writeText(text) || Promise.reject()).then(() => toast(msg), () => copyDialog(text));
  const opt = (value, label, cur) => `<option value="${esc(value)}" ${cur === value ? "selected" : ""}>${label}</option>`;

  function taskModal(t, defaults = {}) {
    const x = t || { status: "in-progress", priority: "medium", projectId: defaults.projectId || (project(A.project) ? A.project : "inbox"), ...defaults };
    const [from, to] = (x.scheduledTime || "").split("-");
    const meetingOptions = meetingsOf(x.projectId).map((m) => opt(m.id, `${mDay(m) ? ddmm(mDay(m)) + " · " : ""}${esc(m.title || "Untitled meeting")}`, x.meetingId)).join("");
    const precede = timeline.canPrecede({ id: "", ...x });
    openModal(`<h3>${t ? "Edit task" : "New task"}</h3>
      <label>Task<input class="field" name="title" required value="${esc(x.title || "")}" placeholder="What needs doing? (@Category #urgent tomorrow works too)"></label>
      <div class="two"><label>Status<select class="field" name="status">${opt("in-progress", "To do", x.status)}${opt("waiting", "Waiting", x.status)}${opt("done", "Done", x.status)}</select></label>
        <label>Priority<select class="field" name="priority">${opt("high", "High / urgent", x.priority)}${opt("medium", "Normal", x.priority)}${opt("low", "Low", x.priority)}</select></label></div>
      <label>Project<select class="field" name="projectId">${projectOptions(x.projectId)}</select></label>
      ${meetingOptions ? `<label>From meeting<select class="field" name="meetingId"><option value="">No linked meeting</option>${meetingOptions}</select></label>` : ""}
      <div class="two"><label>Start date<input class="field" type="date" name="startDate" value="${esc(x.startDate || "")}"></label><label>Due date<input class="field" type="date" name="due" value="${esc(x.due || "")}"></label></div>
      ${precede.length ? `<label>Starts after<select class="field" name="afterId"><option value="">Nothing</option>${precede.map((y) => opt(y.id, esc(y.title), x.afterId)).join("")}</select></label>` : ""}
      <div class="two"><label>Owner<input class="field" name="owner" value="${esc(x.owner || "")}" placeholder="Me, Kenny…"></label><label>Waiting for<input class="field" name="waitingOn" value="${esc(x.waitingOn || "")}" placeholder="Reply, quote, file…"></label></div>
      <div class="two"><label>Scheduled day<input class="field" type="date" name="scheduledDate" value="${esc(x.scheduledDate || "")}"></label><label>Time<span style="display:flex;gap:6px"><input class="field" type="time" name="from" value="${esc(from || "")}" style="flex:1" aria-label="From"><input class="field" type="time" name="to" value="${esc(to || "")}" style="flex:1" aria-label="To"></span></label></div>
      <div class="two"><label>Repeat<select class="field" name="recurrence">${opt("", "Does not repeat", x.recurrence || "")}${opt("weekly", "Weekly", x.recurrence)}${opt("biweekly", "Every 2 weeks", x.recurrence)}</select></label><label>Remind me<input class="field" type="datetime-local" name="remindAt" value="${esc(x.remindAt || "")}"></label></div>
      <label>Tags<input class="field" name="tags" value="${esc((x.tags || []).join(" "))}" placeholder="rfid poc"></label>
      <div class="foot">${t ? `<button class="btn ghost" type="button" data-modal-action="delete" style="color:#f87171">Delete</button>${x.meetingId ? `<button class="btn ghost" type="button" data-modal-action="meeting">${icon("open", "sm")} Open meeting</button>` : ""}` : ""}<span class="spacer"></span><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">${t ? "Save" : "Add task"}</button></div>`,
    async (fd) => {
      let title = String(fd.get("title")).trim();
      const parsed = !t ? parseQuick(title) : null;
      if (parsed?.title) title = parsed.title;
      const from = fd.get("from"), to = fd.get("to"), sd = fd.get("scheduledDate");
      const status = fd.get("status");
      const value = {
        ...(t || { id: crypto.randomUUID() }), title, status: "in-progress",
        priority: parsed && parsed.priority !== "medium" ? parsed.priority : fd.get("priority"),
        projectId: parsed?.projectId && !defaults.projectId ? parsed.projectId : fd.get("projectId"),
        meetingId: fd.get("meetingId") ?? x.meetingId ?? "",
        startDate: fd.get("startDate"), due: fd.get("due") || parsed?.due || "", owner: String(fd.get("owner")).trim(), waitingOn: String(fd.get("waitingOn")).trim(),
        scheduledDate: sd || "", scheduledTime: sd && from && to ? `${from}-${to}` : "",
        recurrence: fd.get("recurrence"), remindAt: fd.get("remindAt") || "",
        tags: [...String(fd.get("tags")).split(/[\s,]+/), ...(parsed?.tags || [])].filter(Boolean),
      };
      // A link only makes sense inside one project.
      const after = fd.get("afterId") ?? x.afterId ?? "";
      value.afterId = after && task(after)?.projectId === value.projectId ? after : "";
      if (value.startDate && value.due && value.startDate > value.due) throw new Error("The start date must not be after the due date.");
      if (t) {
        await A.save("tasks", { ...value, status: t.status });
        if (status !== t.status) await A.setTaskStatus(task(t.id), status);
        A.render();
        toast("Task saved");
        await pushTask(t.id);
      } else {
        await save("tasks", { ...value, status });
        toast("Task added");
        await pushTask(value.id);
      }
    }, {
      delete: () => run(async () => {
        if (!(await confirmDialog(`“${esc(t.title)}” will be deleted.`, { title: "Delete this task?", ok: "Delete task" }))) return;
        await A.flush();
        await Store.remove("tasks", t.id);
        await A.reload();
        toast("Task deleted");
        await pushTask(t.id);
      }),
      meeting: () => run(() => A.open(t.meetingId)),
    });
  }
  function projectModal(p, categoryId) {
    const x = p || { icon: "📁", status: "active", categoryId: categoryId === "none" ? "" : categoryId || "" };
    openModal(`<h3>${p ? "Project settings" : "New project"}</h3>
      <div class="two" style="grid-template-columns:90px 1fr">${iconButton(x.icon || "📁")}<label>Name<input class="field" name="name" required value="${esc(x.name || "")}"></label></div>
      ${iconPanel(x.icon || "📁")}
      <label>Category<select class="field" name="categoryId"><option value="">Uncategorized</option>${cats().map((c) => opt(c.id, `${esc(c.icon || "")} ${esc(c.name)}`, x.categoryId)).join("")}</select></label>
      <label>Status<select class="field" name="status">${Object.entries(STATUS).map(([k, l]) => opt(k, l, x.status)).join("")}</select></label>
      <div class="two"><label>Start date<input class="field" type="date" name="startDate" value="${esc(x.startDate || "")}"></label><label>Target date<input class="field" type="date" name="dueDate" value="${esc(x.dueDate || "")}"></label></div>
      <label>Description<input class="field" name="description" value="${esc(x.description || "")}" placeholder="Optional"></label>
      <div class="foot">${p && p.id !== "inbox" ? `<button class="btn ghost" type="button" data-modal-action="delete" style="color:#f87171">Delete project</button>` : ""}<span class="spacer"></span><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary">${p ? "Save" : "Create project"}</button></div>`,
    async (fd) => {
      const value = { icon: String(fd.get("icon") || "📁").trim(), name: String(fd.get("name")).trim(), categoryId: fd.get("categoryId"), status: fd.get("status"), description: String(fd.get("description")).trim(), startDate: fd.get("startDate"), dueDate: fd.get("dueDate") };
      if (value.startDate && value.dueDate && value.startDate > value.dueDate) throw new Error("The start date must not be after the target date.");
      if (p) { await save("projects", { ...p, ...value }); toast("Project saved"); await pushPlan({ projects: [p.id] }); }
      else {
        const id = crypto.randomUUID();
        await A.save("projects", { id, color: "#0078d4", ...value });
        if (value.categoryId) ui.expanded.add(value.categoryId);
        await A.navigate("project", id);
        toast("Project created");
        await pushPlan({ projects: [id] });
      }
    }, { delete: () => run(async () => {
      if (!(await confirmDialog(`“${esc(p.name)}” will be deleted. Its meetings, tasks and field notes move to Personal Workspace.`, { title: "Delete this project?", ok: "Delete project" }))) return;
      await A.flush();
      for (const kind of ["meetings", "tasks", "fieldNotes", "files"])
        for (const r of A.data[kind].filter((r) => r.projectId === p.id)) await A.save(kind, { ...r, projectId: "inbox" });
      await Store.remove("projects", p.id);
      A.project = "inbox";
      A.proCategory = p.categoryId || "none";
      A.section = "category";
      await A.reload();
      toast("Project deleted");
      await pushPlan({ projects: [p.id] });
    }) });
  }
  function categoryModal(c) {
    const x = c || { icon: "🗂️", color: "#38bdf8" };
    const unfiled = projects().filter((p) => !catOfProject(p));
    openModal(`<h3>${c ? "Category settings" : "New category"}</h3>
      <div class="two" style="grid-template-columns:90px 1fr">${iconButton(x.icon || "🗂️")}<label>Short name<input class="field" name="name" required value="${esc(x.name || "")}" placeholder="e.g. Zebra (used with @ in Quick add)"></label></div>
      ${iconPanel(x.icon || "🗂️")}
      <label>Full name<input class="field" name="description" value="${esc(x.description || "")}" placeholder="e.g. Zebra Work"></label>
      <label>Colour<input class="field" type="color" name="color" value="${esc(x.color)}" style="padding:4px;width:80px"></label>
      ${!c && unfiled.length ? `<fieldset class="pick-projects"><legend>Move these projects into it</legend>${unfiled.map((p) => `<label class="check-row"><input type="checkbox" name="move" value="${esc(p.id)}"> ${esc(p.icon || "📁")} ${esc(p.name)}</label>`).join("")}</fieldset>` : ""}
      <div class="foot">${c ? `<button class="btn ghost" type="button" data-modal-action="delete" style="color:#f87171">Delete category</button>` : ""}<span class="spacer"></span><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary">${c ? "Save" : "Create category"}</button></div>`,
    async (fd) => {
      const value = { icon: String(fd.get("icon") || "🗂️").trim(), name: String(fd.get("name")).trim(), description: String(fd.get("description")).trim(), color: fd.get("color") };
      if (c) { await save("projects", { ...c, ...value }); toast("Category saved"); return; }
      const id = crypto.randomUUID();
      await A.save("projects", { id, type: "category", ...value });
      for (const pid of fd.getAll("move")) { const p = project(pid); if (p) await A.save("projects", { ...p, categoryId: id }); }
      ui.expanded.add(id);
      A.proCategory = id;
      await A.navigate("category");
      toast("Category created");
    }, { delete: () => run(async () => {
      const n = projectsIn(c.id).length;
      if (!(await confirmDialog(`“${esc(c.name)}” will be deleted.${n ? ` Its ${plural(n, "project")} stay, as Uncategorized.` : ""}`, { title: "Delete this category?", ok: "Delete category" }))) return;
      await A.flush();
      for (const p of projectsIn(c.id)) await A.save("projects", { ...p, categoryId: "" });
      await Store.remove("projects", c.id);
      A.section = "categories";
      await A.reload();
    }) });
  }
  function statsModal(catId) {
    const c = category(catId), ps = projectsIn(catId), s = categoryStats(catId);
    const ids = new Set(ps.map((p) => p.id)), ts = A.data.tasks.filter((t) => ids.has(t.projectId));
    openModal(`<h3>${esc(c.icon || "")} ${esc(c.description || c.name)} – stats</h3><table class="stat-table">
      <tr><td>Projects</td><td>${ps.length}</td></tr>${Object.entries(STATUS).map(([k, l]) => `<tr><td>&nbsp;&nbsp;${l}</td><td>${ps.filter((p) => p.status === k).length}</td></tr>`).join("")}
      <tr><td>Open tasks</td><td>${s.open}</td></tr><tr><td>&nbsp;&nbsp;Overdue</td><td>${ts.filter(isOverdue).length}</td></tr><tr><td>&nbsp;&nbsp;Waiting</td><td>${ts.filter((t) => st(t) === "waiting").length}</td></tr>
      <tr><td>Done</td><td>${s.done} (${s.progress}%)</td></tr><tr><td>Meetings this week</td><td>${s.meetingsThisWeek}</td></tr></table>
      <div class="foot"><span class="spacer"></span><button class="btn primary" value="cancel">Close</button></div>`, () => true);
  }
  // New meeting: the existing dialog, filed in the chosen project.
  function newMeeting(projectId, when) {
    if (projectId && project(projectId)) A.project = projectId;
    A.newDialog(when);
  }

  const timeline = window.ZMTimeline({ A, ui, esc, icon, today, dateOf, addDays, weekStart, ddmm, plural, projectsIn, projectOptions, toast, calendarEvents, planToggle, push: pushPlan, categories: catsWithUncat, confirm: confirmDialog });

  // ---------- events ----------
  // ---------- icons of projects and categories ----------
  const EMOJI = {
    Work: "📁 🗂️ 💼 🏢 🏭 🏪 📈 📊 💰 🧾 🤝 📞 📧 🎯 🚀 🏆 ⭐ 🔥 ⚡ ⏰",
    "Writing & study": "📝 ✍️ 📰 📚 📖 🎓 🧠 💡 🔬 🌐 🗣️ 📌 🔖 📅 ✅ 🧩",
    "Tech & making": "💻 🖥️ 📱 🖨️ 📡 🏷️ 📦 🚚 🔧 🛠️ ⚙️ 🔌 🤖 🔒 🎨 📷 🎬 🎙️ 🎮 🎵",
    Life: "🏠 👨‍👩‍👧 👶 ❤️ 💪 🏃 ⚽ 🚴 🧘 🍜 ☕ 🛒 ✈️ 🏖️ 🚗 🌱 🐶 🐱 🎁 🎉",
  };
  const iconButton = (value) => `<div class="icon-label">Icon<button type="button" class="field icon-btn" data-action="icon-toggle" aria-expanded="false" aria-label="Choose an icon"><span class="icon-now">${esc(value)}</span>${icon("chevD", "sm")}</button></div>`;
  const iconPanel = (value, open = false) => `<div class="icon-panel" ${open ? "" : "hidden"}>${Object.entries(EMOJI).map(([group, list]) => `<p>${esc(group)}</p><div class="icon-grid">${list.split(" ").map((e) => `<button type="button" class="${e === value ? "active" : ""}" data-action="icon-set" data-icon-value="${e}" aria-label="Use ${e}">${e}</button>`).join("")}</div>`).join("")}
      <label>Or type your own (Windows key + . opens all emoji)<input class="field" name="icon" value="${esc(value)}" maxlength="16" autocomplete="off"></label></div>`;
  // The icon in a page title: one click on a new icon saves it.
  const titleIcon = (r, fallback) => `<button type="button" class="title-icon" data-action="pick-icon" data-id="${esc(r.id)}" title="Change icon" aria-label="Change the icon of ${esc(r.name)}">${esc(r.icon || fallback)}</button>`;
  function iconModal(r) {
    openModal(`<h3>Icon for “${esc(r.name)}”</h3>${iconPanel(r.icon || "", true)}
      <div class="foot"><span class="spacer"></span><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary">Save</button></div>`,
    async (fd) => {
      const value = String(fd.get("icon")).trim(), now = A.data.projects.find((x) => x.id === r.id);
      if (!now || !value) return;
      await save("projects", { ...now, icon: value });
      if (now.type !== "category") await pushPlan({ projects: [r.id] });
    });
    q("#modal .icon-grid button.active, #modal .icon-grid button")?.focus();
  }
  document.addEventListener("input", (e) => {
    if (!e.target.matches?.("#modal .icon-panel [name=icon]")) return;
    const now = q("#modal .icon-now");
    if (now) now.textContent = e.target.value;
  });

  function closeMenus() { document.querySelectorAll(".zp .menu-pop").forEach((p) => { p.hidden = true; }); }
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".capture")) byId("capturePop").hidden = true;
    if (!e.target.closest("[data-action='bell'], .bell-pop")) byId("bellPop").hidden = true;
    if (!e.target.closest(".menu-wrap")) closeMenus();
    if (e.target.closest(".top-more .menu-item")) closeMenus();
    if (e.target === byId("scrim")) return A.nav(false);
    const el = e.target.closest("[data-action]");
    // Click (or tap) on an empty slot: one hour from there.
    const col = !el && e.target.closest(".zp .week .col");
    if (col) {
      const start = Math.min(gridEnd - 60, Math.floor(minuteAt(col, e.clientY) / 30) * 30);
      return newEventModal({ date: col.dataset.day, start, end: start + 60 });
    }
    if (!el || !el.closest(".zp")) return;
    const a = el.dataset.action, id = el.dataset.id;
    const prevent = () => { e.preventDefault(); e.stopPropagation(); };
    if (el.tagName === "A") e.preventDefault();
    switch (a) {
      case "go": prevent(); goSection(el.dataset.section); break;
      case "go-category": prevent(); goSection("category", { category: id }); break;
      case "go-project": prevent(); goSection("project", { project: id }); break;
      case "go-legacy": goSection(el.dataset.section, { project: el.dataset.project }); break;
      case "expand": prevent(); ui.expanded.has(id) ? ui.expanded.delete(id) : ui.expanded.add(id); A.render(); break;
      case "toggle-cats": prevent(); ui.catsOpen = !ui.catsOpen; A.render(); break;
      case "bell": toggleBell(); break;
      case "top-menu": case "menu": {
        prevent();
        const pop = el.parentElement.querySelector(".menu-pop"), open = pop.hidden;
        closeMenus();
        pop.hidden = !open;
        if (open) pop.querySelector(".menu-item")?.focus();
        break;
      }
      case "edit-task": prevent(); { const t = task(id); if (t) taskModal(t); } break;
      case "new-task": prevent(); taskModal(null, { status: el.dataset.status === "waiting" ? "waiting" : "in-progress", projectId: el.dataset.project || (A.meetingId ? A.current()?.projectId : PROJECT_SECTIONS.includes(A.section) ? A.project : undefined) }); break;
      case "tasks-filter": prevent(); ui.tasksFilter = el.dataset.filter; if (A.section === "tasks" && !A.meetingId) A.render(); else goSection("tasks"); break;
      case "go-timeline": timeline.show(el.dataset.project); goSection("timeline"); break;
      case "tl-zoom": case "tl-cat": case "tl-done": case "tl-empty": case "tl-today": case "tl-fold": timeline.action(a, el); break;
      case "tasks-view": ui.tasksView = el.dataset.view; A.render(); break;
      case "cat-tab": ui.catTab = el.dataset.tab; A.render(); break;
      case "pick-icon": prevent(); { const r = A.data.projects.find((x) => x.id === id); if (r) iconModal(r); } break;
      case "icon-toggle": {
        const panel = q("#modal .icon-panel");
        panel.hidden = !panel.hidden;
        el.setAttribute("aria-expanded", String(!panel.hidden));
        break;
      }
      case "icon-set": {
        const form = el.closest("form"), toggle = form.querySelector(".icon-btn");
        form.elements.icon.value = el.dataset.iconValue;
        if (!toggle) { form.requestSubmit(); break; }
        form.querySelector(".icon-now").textContent = el.dataset.iconValue;
        form.querySelectorAll(".icon-grid button").forEach((b) => b.classList.toggle("active", b === el));
        form.querySelector(".icon-panel").hidden = true;
        toggle.setAttribute("aria-expanded", "false");
        toggle.focus();
        break;
      }
      case "new-category": prevent(); categoryModal(null); break;
      case "edit-category": categoryModal(category(el.dataset.cat)); break;
      case "cat-stats": statsModal(el.dataset.cat); break;
      case "new-project": prevent(); projectModal(null, el.dataset.cat); break;
      case "edit-project": projectModal(project(el.dataset.project)); break;
      case "side-tab": ui.sideTab = el.dataset.tab; A.render(); break;
      case "open-meeting": prevent(); run(() => A.open(id)); break;
      case "start-event": prevent(); run(() => window.ZMCalendar.start(id)); break;
      case "new-meeting": newMeeting(el.dataset.project || (PROJECT_SECTIONS.includes(A.section) ? A.project : null)); break;
      case "join": {
        const now = nowKey();
        const ms = meetingsOf(el.dataset.project).filter((m) => joinUrlOf(m.location) && m.date >= now.slice(0, 10)).sort((x, y) => x.date.localeCompare(y.date));
        if (ms[0]) window.open(joinUrlOf(ms[0].location), "_blank", "noopener"); else toast("No upcoming meeting with a Meet, Zoom or Teams link in this project.");
        break;
      }
      case "share-project": {
        const p = project(el.dataset.project), s = projectStats(p.id);
        const text = `${p.icon || ""} ${p.name}\n${s.done}/${s.total} tasks done\n\nOpen:\n${tasksOf(p.id).filter(isOpen).map((t) => `- ${t.title}${t.due ? ` (due ${ddmm(t.due)})` : ""}${st(t) === "waiting" ? " [waiting]" : ""}`).join("\n") || "-"}`;
        copy(text, "Project summary copied – paste it into Teams, Zalo or email.");
        break;
      }
      case "share-note": {
        closeMenus();
        const m = meeting(id);
        const text = `# ${m.title}\n${mDay(m) ? longDate(mDay(m)) : ""}\n\n## Recap\n${summaryText(m) || "(no recap yet)"}\n\n## Action items\n${A.data.tasks.filter((t) => t.meetingId === m.id).map((t) => `- [${t.status === "done" ? "x" : " "}] ${t.title}`).join("\n") || "-"}\n\n## Notes\n${m.note || ""}`;
        copy(text, "Note copied as text.");
        break;
      }
      case "meetings-to-tasks": meetingsToTasks(el.dataset.project); break;
      case "meeting-to-task": closeMenus(); run(() => meetingToTask(id)); break;
      case "delete-meeting": closeMenus(); deleteMeeting(id); break;
      case "ai-recap": case "ai-review": run(async () => {
        const mid = el.dataset.meeting;
        await A.open(mid, "summary");
        if (a === "ai-recap" && !meeting(mid)?.summary) byId("generateSummaryBtn")?.click();
        byId("summaryPanel")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }); break;
      case "cycle-task": run(async () => { const t = task(id); await A.setTaskStatus(t, st(t) === "todo" ? "done" : t.status === "done" ? "waiting" : "in-progress"); A.render(); }); break;
      case "schedule": run(() => scheduleTask(id, nextFreeSlot())); break;
      case "open-event": {
        if (el.dataset.kind === "plan-project") { const p = project(id); if (p) projectModal(p); }
        else if (el.dataset.kind === "task" || el.dataset.kind === "plan-task") { const t = task(id); if (t) taskModal(t); }
        else if (el.dataset.kind === "meeting") run(() => A.open(id));
        else run(() => window.ZMCalendar.start(id));
        break;
      }
      case "cal-move": {
        const n = Number(el.dataset.dir);
        if (ui.calView === "month") { const d = dateOf(ui.calAnchor); d.setMonth(d.getMonth() + n, 1); ui.calAnchor = dayKey(d); }
        else ui.calAnchor = addDays(ui.calAnchor, n * (ui.calView === "day" ? 1 : 7));
        A.render(); break;
      }
      case "cal-today": ui.calAnchor = today(); A.render(); break;
      case "cal-view": ui.calView = el.dataset.view; A.render(); break;
      case "cal-day": ui.calAnchor = el.dataset.day; ui.calView = "day"; A.render(); break;
      case "new-event": newEventModal(nextFreeSlot() || { date: today(), start: 9 * 60, end: 10 * 60 }); break;
      case "edit-event": prevent(); { const ev = evMap.get(id); if (ev) editEventModal(ev); } break;
      case "task-blocks": run(async () => {
        const cal = window.ZMCalendar, on = !cal.taskBlocks();
        if (!(await confirmDialog(on ? "Scheduled tasks from today on will be added to your Google Calendar as private busy blocks. Moving one in Google moves the task here too." : "The task blocks from today on will be deleted from Google Calendar. The tasks stay here.",
          { title: on ? "Put tasks on Google Calendar?" : "Take tasks off Google Calendar?", ok: on ? "Turn on" : "Turn off", danger: !on }))) return;
        await cal.setTaskBlocks(on);
        A.render();
        toast(on ? "Tasks now show in Google Calendar" : "Tasks removed from Google Calendar");
      }); break;
      case "plan-google": run(async () => {
        const cal = window.ZMCalendar, on = !cal.timeline();
        const t = today(), n = [...A.data.tasks.map((x) => [x, x.due || x.startDate]), ...projects().map((x) => [x, x.dueDate])].filter(([x, end]) => x.status !== "done" && end && end >= t).length;
        if (!(await confirmDialog(on ? `${plural(n, "open task or project", "open tasks and projects")} with a date from today on will be added to your Google Calendar as private all-day events. They do not mark you busy. Moving one in Google moves it here too.` : "The all-day events of tasks and projects that end today or later will be deleted from Google Calendar. The tasks and projects stay here.",
          { title: on ? "Put the Timeline on Google Calendar?" : "Take the Timeline off Google Calendar?", ok: on ? "Turn on" : "Turn off", danger: !on }))) return;
        await cal.setTimeline(on);
        A.render();
        toast(on ? "The Timeline now shows in Google Calendar" : "Timeline removed from Google Calendar");
      }); break;
      case "tl-day": ui.calAnchor = el.dataset.day; ui.calView = "day"; goSection("calendar"); break;
      case "gcal-sync": run(() => window.ZMCalendar.sync()); break;
      case "cal-alerts": run(async () => { await window.ZMCalendar.toggleAlerts(); A.render(); }); break;
      case "ics-export": A.exports?.calendar(); break;
      case "notes-filter": ui.notesFilter = el.dataset.filter; ui.notesTag = ""; ui.keepNote = null; A.render(); break;
      case "notes-tag": ui.notesTag = ui.notesTag === el.dataset.tag ? "" : el.dataset.tag; ui.notesFilter = "all"; ui.keepNote = null; A.render(); break;
      case "pick-note": ui.noteId = id; ui.notesReading = true; A.render(); break;
      case "notes-back": ui.notesReading = false; A.render(); break;
      case "open-personal": run(async () => { await A.navigate("personal"); await A.personal?.open(id); }); break;
      case "new-personal": run(async () => { await A.navigate("personal"); byId("pnNew")?.click(); }); break;
      case "add-quick": addFromCapture(); break;
      case "sync-now": A.nav(false); byId("syncBtn").click(); break;
      case "open-hit": byId("capturePop").hidden = true; byId("captureInput").value = ""; openHit(el.dataset.kind, id); break;
    }
  });
  // Work that was added as a meeting: a task with the same title, project and time slot.
  // The meeting goes only when there is nothing in it.
  const canBeTask = (m) => !!m && !m.externalCalendarUid && !m.trashed;
  const hasContent = (m) => ["note", "transcript", "summary", "solutions", "transcriptSegments", "photos", "recordings", "agenda", "actionItems", "stakeholders"].some((k) => (typeof m[k] === "string" ? m[k].trim() : m[k]?.length))
    || [...A.data.tasks, ...A.data.fieldNotes, ...A.data.files].some((r) => r.meetingId === m.id);
  function taskPlan(m) {
    const cal = window.ZMCalendar, keep = hasContent(m), day = mDay(m), time = mTime(m);
    const ev = m.calendarEventId ? cal?.events().find((x) => x.id === m.calendarEventId) : null;
    const from = time ? toMin(time) : 0, to = Math.min(DAY_MIN - 1, from + (m.durationMin || 60));
    return { m, keep, day, title: m.title || "Untitled meeting", slot: time && to > from ? `${time}-${fromMin(to)}` : "", removeEvent: !keep && !!ev && ev.source === "gcal" && ev.canEdit && !ev.guests && cal.connected() };
  }
  async function convertMeetings(ids) {
    if (A.recording || A.personal?.busy()) return toast("Stop the recording first.");
    const made = [];
    try {
      for (const id of ids) {
        await A.flush();
        const m = meeting(id);
        if (!canBeTask(m)) continue;
        const x = taskPlan(m), taskId = crypto.randomUUID();
        // Google first: if that fails, nothing has changed for this meeting.
        if (x.removeEvent) await window.ZMCalendar.remove(m.calendarEventId, "none");
        await A.save("tasks", { id: taskId, title: x.title, projectId: m.projectId, status: "in-progress", priority: "medium", due: x.day || "", meetingId: x.keep ? id : "", ...(x.slot ? { scheduledDate: x.day, scheduledTime: x.slot } : {}) });
        made.push(taskId);
        if (x.keep) continue;
        await Store.remove("meetings", id);
        if (A.meetingId === id) A.meetingId = null;
        await A.reload();
      }
    } finally { A.render(); }
    toast(made.length === 1 ? "Turned into a task" : `${made.length} meetings turned into tasks`);
    await pushPlan({ tasks: made });
  }
  async function meetingToTask(id) {
    const m = meeting(id);
    if (!canBeTask(m)) return;
    const x = taskPlan(m);
    const parts = [`“${esc(x.title)}” becomes a task${x.day ? `, due ${ddmm(x.day)}${x.slot ? ` with the time slot ${x.slot.replace("-", "–")}` : ""}` : ""}.`,
      x.keep ? "The meeting has notes or other content, so it stays and the task links to it." : "The empty meeting is deleted.",
      x.removeEvent ? "Its event is deleted from Google Calendar." : m.calendarEventId && !x.keep ? "Its Google Calendar event stays there." : ""];
    if (await confirmDialog(parts.filter(Boolean).join(" "), { title: "Turn into a task?", ok: "Turn into task", danger: false })) await convertMeetings([id]);
  }
  // Meetings of a project with nothing in them: maybe work that was added as a meeting.
  const emptyMeetings = (pid) => meetingsOf(pid).filter((m) => canBeTask(m) && !hasContent(m));
  function meetingsToTasks(pid) {
    const list = emptyMeetings(pid).map(taskPlan).sort((x, y) => (x.day || "9999").localeCompare(y.day || "9999") || x.slot.localeCompare(y.slot));
    openModal(`<h3>Turn meetings into tasks</h3><p class="dialog-text">Tick the ones that are really work to finish. Each becomes a task on the same day and time, and its empty meeting is deleted.${list.some((x) => x.removeEvent) ? " Events marked “Google” are deleted from Google Calendar too." : ""}</p>
      <fieldset class="pick-projects"><legend>Meetings without notes</legend>${list.map((x) => `<label class="check-row"><input type="checkbox" name="pick" value="${esc(x.m.id)}" ${x.m.location ? "" : "checked"}> ${esc(x.title)}${x.day ? ` (${ddmm(x.day)}${x.slot ? " " + x.slot.slice(0, 5) : ""})` : ""}${x.removeEvent ? " · Google" : ""}</label>`).join("")}</fieldset>
      <div class="foot"><span class="spacer"></span><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary">Turn into tasks</button></div>`,
    (fd) => {
      const ids = fd.getAll("pick");
      if (!ids.length) throw new Error("Tick at least one.");
      onModalClosed(() => run(() => convertMeetings(ids)));
    });
  }
  async function deleteMeeting(id) {
    const m = meeting(id);
    if (!m) return;
    if (!(await confirmDialog(`“${esc(m.title || "Untitled meeting")}” and its notes, recordings and recap will be deleted. Its tasks stay.`, { title: "Delete this meeting?", ok: "Delete meeting" }))) return;
    run(async () => {
      await A.flush();
      await Store.remove("meetings", id);
      if (A.meetingId === id) A.meetingId = null;
      await A.reload();
      toast("Meeting deleted");
    });
  }

  document.addEventListener("change", (e) => {
    const el = e.target;
    if (!el.closest?.(".zp")) return;
    if (el.dataset.check) {
      const t = task(el.dataset.check);
      run(async () => {
        await A.setTaskStatus(t, el.checked ? "done" : t.waitingOn ? "waiting" : "in-progress");
        A.render();
        toast(el.checked ? "Done ✓" : "Reopened");
      });
    } else if (el.dataset.change === "session") run(() => A.open(el.value));
    else if (el.dataset.change === "tl-project") timeline.setFilter(el.value);
    else if (el.dataset.change === "tasks-project") { ui.tasksProject = el.value; A.render(); }
    else if (el.dataset.change === "ics-import") {
      const file = el.files[0];
      el.value = "";
      if (file) run(() => A.exports.importCalendar(file));
    }
  });
  document.addEventListener("input", (e) => {
    if (e.target.dataset?.input !== "notes-query") return;
    ui.notesQuery = e.target.value;
    ui.keepNote = null;
    ui.refocus = "[data-input='notes-query']";
    const pos = e.target.selectionStart;
    A.render();
    q("[data-input='notes-query']")?.setSelectionRange(pos, pos);
  });
  document.addEventListener("submit", (e) => {
    const form = e.target.closest("form[data-form]");
    if (!form || !form.closest(".zp")) return;
    e.preventDefault();
    const text = form.elements.title.value.trim();
    if (!text) return;
    run(async () => {
      if (form.dataset.form === "project-task") {
        ui.refocus = `form[data-form="project-task"] input`;
        await addQuickTask(text, { projectId: form.dataset.project, meetingId: form.dataset.meeting || "" });
      } else {
        ui.refocus = `form[data-form="quick-task"] input`;
        await addQuickTask(text);
      }
      toast("Task added");
    });
  });

  // ---------- drag & drop: Kanban status, calendar time-blocking ----------
  let dragId = null;
  document.addEventListener("dragstart", (e) => {
    const card = e.target.closest?.(".zp [data-drag]");
    if (!card) return;
    dragId = card.dataset.drag;
    card.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", dragId);
  });
  document.addEventListener("dragend", () => { dragId = null; document.querySelectorAll(".dragging, .drop").forEach((x) => x.classList.remove("dragging", "drop")); });
  document.addEventListener("dragover", (e) => {
    const zone = dragId && e.target.closest?.(".zp [data-drop], .zp .week .col");
    if (!zone) return;
    e.preventDefault();
    document.querySelectorAll(".drop").forEach((x) => x !== zone && x.classList.remove("drop"));
    zone.classList.add("drop");
  });
  document.addEventListener("drop", (e) => {
    const zone = dragId && e.target.closest?.(".zp [data-drop], .zp .week .col");
    if (!zone) return;
    e.preventDefault();
    const id = dragId;
    if (zone.dataset.drop) {
      const status = zone.dataset.drop === "todo" ? "in-progress" : zone.dataset.drop;
      run(async () => { await A.setTaskStatus(task(id), status); A.render(); });
    } else {
      const start = Math.min(gridEnd - 60, Math.max(gridStart, Math.round(minuteAt(zone, e.clientY) / 30) * 30));
      run(() => scheduleTask(id, { date: zone.dataset.day, start, end: start + 60 }));
    }
  });

  // ---------- calendar grid: drag to add, move or resize (mouse and pen; touch uses tap and Edit) ----------
  const minuteAt = (col, y) => gridStart + ((y - col.getBoundingClientRect().top) / HOUR_PX) * 60;
  const SNAP = 15, snap = (min) => Math.round(min / SNAP) * SNAP;
  let grid = null, eatClick = false;
  function gridSlot(e) {
    const cols = [...document.querySelectorAll(".zp .week .col")];
    const own = cols.find((c) => c.dataset.day === grid.date);
    if (!own) return null;
    const { ev, mode } = grid;
    if (mode === "create") {
      const at = Math.max(gridStart, Math.min(gridEnd, snap(minuteAt(own, e.clientY))));
      return { col: own, date: grid.date, start: Math.min(grid.from, at), end: Math.max(grid.from + SNAP, at) };
    }
    if (mode === "resize") return { col: own, date: grid.date, start: ev.start, end: Math.max(ev.start + SNAP, Math.min(gridEnd, snap(minuteAt(own, e.clientY)))) };
    const col = cols.reduce((best, c) => {
      const r = c.getBoundingClientRect(), d = Math.max(r.left - e.clientX, 0, e.clientX - r.right);
      return !best || d < best.d ? { c, d } : best;
    }, null).c;
    const len = ev.end - ev.start;
    const start = Math.max(gridStart, Math.min(gridEnd - len, snap(minuteAt(col, e.clientY) - grid.grab)));
    return { col, date: col.dataset.day, start, end: start + len };
  }
  function drawGhost(slot) {
    const g = grid.ghost || (grid.ghost = Object.assign(document.createElement("div"), { className: "ev-ghost" }));
    if (g.parentElement !== slot.col) slot.col.append(g);
    g.style.top = `${((slot.start - gridStart) / 60) * HOUR_PX}px`;
    g.style.height = `${((slot.end - slot.start) / 60) * HOUR_PX - 3}px`;
    g.textContent = `${fromMin(slot.start)} – ${fromMin(slot.end)}${grid.ev ? " " + grid.ev.title : ""}`;
  }
  document.addEventListener("pointerdown", (e) => {
    if (e.button || !e.isPrimary || e.pointerType === "touch" || e.target.closest(".ev-edit")) return;
    const col = e.target.closest(".zp .week .col");
    if (!col) return;
    const ev = evMap.get(e.target.closest(".ev")?.dataset.ev), at = minuteAt(col, e.clientY);
    grid = { ev, mode: !ev ? "create" : e.target.closest(".rs") ? "resize" : "move", date: col.dataset.day, x: e.clientX, y: e.clientY, grab: ev ? at - ev.start : 0, from: Math.floor(at / SNAP) * SNAP, slot: null };
  });
  document.addEventListener("pointermove", (e) => {
    if (!grid || grid.cancelled || (!grid.slot && Math.hypot(e.clientX - grid.x, e.clientY - grid.y) < 5)) return;
    if (grid.ev?.locked) { toast(grid.ev.locked); grid.cancelled = true; return; }
    const slot = gridSlot(e);
    if (slot) { grid.slot = slot; drawGhost(slot); }
  });
  const stopGrid = () => { grid.cancelled = true; grid.ghost?.remove(); };
  document.addEventListener("pointercancel", () => { if (grid) { stopGrid(); grid = null; } });
  document.addEventListener("pointerup", () => {
    if (!grid) return;
    const { ev, slot, ghost, cancelled } = grid;
    grid = null;
    if (!slot && !cancelled) return; // a plain click
    eatClick = true;
    setTimeout(() => { eatClick = false; }, 50);
    if (cancelled) return;
    const next = { date: slot.date, start: slot.start, end: slot.end };
    if (!ev) { ghost.remove(); return newEventModal(next); }
    const from = ev.kind === "task" ? task(ev.id)?.scheduledDate : ev.date;
    if (next.date === from && next.start === ev.start && next.end === ev.end) return ghost.remove();
    ghost.classList.add("saving");
    run(async () => {
      try { await (ev.kind === "task" ? scheduleTask(ev.id, next) : changeMeeting(ev, next)); }
      finally { ghost.remove(); }
    });
  });
  window.addEventListener("click", (e) => {
    if (!eatClick) return;
    eatClick = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && grid?.slot) stopGrid();
    else if ((e.key === "Enter" || e.key === " ") && e.target.matches?.(".zp .ev[role='button']")) { e.preventDefault(); e.target.click(); }
  });

  // ---------- Quick Capture (top bar) ----------
  const input = byId("captureInput"), pop = byId("capturePop");
  let hits = [], cursor = -1;
  function addFromCapture() {
    const text = input.value.trim();
    if (!text) return;
    run(async () => {
      const t = await addQuickTask(text);
      if (!t) return;
      input.value = "";
      pop.hidden = true;
      const p = project(t.projectId), c = catOfProject(p);
      toast(`Added “${t.title}” to ${p?.name || c?.name || "tasks"}${t.priority === "high" ? " · urgent" : ""}${t.due ? " · due " + dueText(t.due) : ""}`);
    });
  }
  function openHit(kind, id) {
    if (kind === "task") { const t = task(id); if (t) taskModal(t); }
    else if (kind === "project") goSection("project", { project: id });
    else if (kind === "meeting") run(() => A.open(id));
  }
  function capturePopup() {
    const text = input.value.trim();
    if (!text) { pop.hidden = true; return; }
    const p = parseQuick(text), c = category(p.categoryId), proj = project(p.projectId);
    const needle = text.toLowerCase().replace(/[@#]\S+/g, "").trim();
    hits = needle.length < 2 ? [] : [
      ...A.data.tasks.filter((t) => t.title.toLowerCase().includes(needle)).slice(0, 4).map((t) => ({ kind: "task", id: t.id, label: t.title, sub: catOf(t)?.name || "Task" })),
      ...projects().filter((x) => x.name.toLowerCase().includes(needle)).slice(0, 2).map((x) => ({ kind: "project", id: x.id, label: `${x.icon || "📁"} ${x.name}`, sub: "Project" })),
      ...A.data.meetings.filter((m) => `${m.title} ${m.note}`.toLowerCase().includes(needle)).slice(0, 3).map((m) => ({ kind: "meeting", id: m.id, label: m.title || "Untitled meeting", sub: ddmm(mDay(m)) })),
    ];
    const preview = `<span class="parse-preview">${esc(p.title || "…")} ${c ? catTag(c) : ""}${proj ? `<span class="tag">${esc(proj.icon || "📁")} ${esc(proj.name)}</span>` : ""}${p.priority === "high" ? '<span class="tag red">Urgent</span>' : p.priority === "low" ? '<span class="tag">Low</span>' : ""}${p.due ? `<span class="tag blue">Due ${dueText(p.due)}</span>` : ""}${p.tags.map((t) => `<span class="tag">#${esc(t)}</span>`).join("")}</span>`;
    pop.innerHTML = `<button class="pop-item${cursor === -1 ? " active" : ""}" data-action="add-quick">${icon("plus")} ${preview}<small>Enter</small></button>
      ${hits.length ? `<div class="pop-label">Search results</div>${hits.map((h, i) => `<button class="pop-item${cursor === i ? " active" : ""}" data-action="open-hit" data-kind="${h.kind}" data-id="${esc(h.id)}">${icon(h.kind === "task" ? "check" : h.kind === "project" ? "folder" : "note")} <span>${esc(h.label)}</span><small>${esc(h.sub)}</small></button>`).join("")}` : ""}`;
    pop.hidden = false;
  }
  input.addEventListener("input", () => { cursor = -1; capturePopup(); });
  input.addEventListener("focus", capturePopup);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); cursor = Math.min(hits.length - 1, cursor + 1); capturePopup(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); cursor = Math.max(-1, cursor - 1); capturePopup(); }
    else if (e.key === "Escape") { pop.hidden = true; input.blur(); }
    else if (e.key === "Enter") {
      e.preventDefault();
      if (cursor >= 0 && hits[cursor]) { const h = hits[cursor]; input.value = ""; pop.hidden = true; openHit(h.kind, h.id); }
      else addFromCapture();
    }
  });
  document.addEventListener("keydown", (e) => {
    const typing = e.target.closest?.("input, textarea, select, [contenteditable='true'], .ProseMirror");
    if (e.key === "/" && !typing && !document.querySelector("dialog[open]")) { e.preventDefault(); input.focus(); }
    else if (e.key === "Escape") {
      const open = document.querySelector(".zp .menu-pop:not([hidden])");
      if (open?.contains(document.activeElement)) open.parentElement.querySelector("button")?.focus();
      closeMenus();
    }
  });

  // ---------- notifications ----------
  function toggleBell() {
    const bell = byId("bellPop");
    if (!bell.hidden) { bell.hidden = true; return; }
    const overdue = A.data.tasks.filter(isOverdue);
    const now = nowKey();
    const soon = eventsOn(today()).filter((e) => e.kind === "meeting" && `${e.date}T${fromMin(e.end)}` >= now);
    bell.innerHTML = `<div class="pop-label">Overdue (${overdue.length})</div>${overdue.map((t) => `<button class="pop-item" data-action="edit-task" data-id="${esc(t.id)}">${icon("clock")} <span>${esc(t.title)}</span><small class="red-text">${ddmm(t.due)}</small></button>`).join("") || '<p class="faint" style="margin:4px 10px">Nothing overdue.</p>'}
      <div class="pop-label">Still today (${soon.length})</div>${soon.map((ev) => `<button class="pop-item" ${ev.id ? `data-action="open-meeting" data-id="${esc(ev.id)}"` : `data-action="start-event" data-id="${esc(ev.eventId)}"`}>${icon("calendar")} <span>${esc(ev.title)}</span><small>${ev.allDay ? "All day" : fromMin(ev.start)}</small></button>`).join("") || '<p class="faint" style="margin:4px 10px">No more meetings today.</p>'}`;
    bell.hidden = false;
  }

  // ---------- start ----------
  byId("menuBtn").onclick = () => A.nav(!document.querySelector(".zp-app").classList.contains("drawer"));
  addEventListener("zminutes:datachange", () => { loadPersonal().then(() => { if (A.ready && A.section === "notes" && !A.meetingId) A.render(); }); });
  addEventListener("zminutes:ready", () => { loadPersonal().then(() => A.ready && A.render()); });
  hydrateIcons();
  window.ZMPro = { render: () => A.render(), ui, parseQuick, nextFreeSlot, confirm: confirmDialog, prompt: promptDialog, toast, categories: cats, projectsIn };
})();
