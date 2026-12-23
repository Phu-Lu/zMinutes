/* Global search and the Ctrl+K command palette.
   Core (fold / tokens / rank / snippet) is pure and unit-tested in Node;
   the palette UI only runs in the browser. Matching ignores case and
   Vietnamese diacritics: "hop" finds "họp", "dang" finds "Đặng". */
(function (root) {
  const MARKS = /[̀-ͯ]/g;
  const foldChar = (c) => c.normalize("NFD").replace(MARKS, "").toLowerCase().replace(/đ/g, "d");
  // Folded text plus, for each folded character, the index of the source character.
  const foldMap = (text) => {
    let folded = "";
    const map = [];
    for (let i = 0; i < text.length; i++) {
      const f = foldChar(text[i]);
      for (const ch of f) { folded += ch; map.push(i); }
    }
    return { folded, map };
  };
  const fold = (text) => foldMap(String(text || "")).folded;
  const tokens = (query) => fold(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const stripHtml = (html) => String(html || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

  const WEIGHTS = { title: 10, meta: 4, body: 2 };
  const wordStart = (hay, needle) => { const i = hay.indexOf(needle); return i === 0 || (i > 0 && !/[\p{L}\p{N}]/u.test(hay[i - 1])); };
  /** items: {id, kind, title, meta, body, updated}. Returns ranked items with score. */
  function rank(items, query, { now = Date.now(), limit = 30 } = {}) {
    const terms = tokens(query);
    if (!terms.length) return [];
    const out = [];
    for (const item of items) {
      const fields = item._folded || (item._folded = { title: fold(item.title), meta: fold(item.meta), body: fold(item.body) });
      let score = 0;
      let ok = true;
      for (const term of terms) {
        let best = 0;
        for (const field of ["title", "meta", "body"]) {
          const hay = fields[field];
          if (!hay || !hay.includes(term)) continue;
          let s = WEIGHTS[field];
          if (field === "title" && hay.startsWith(term)) s += 5;
          else if (wordStart(hay, term)) s += 2;
          best = Math.max(best, s);
        }
        if (!best) { ok = false; break; }
        score += best;
      }
      if (!ok) continue;
      if (fields.title === terms.join(" ")) score += 8;
      const ageDays = item.updated ? Math.max(0, (now - item.updated) / 86400000) : 365;
      score += Math.max(0, 3 - ageDays / 30); // up to +3 for things touched this month
      out.push({ ...item, score });
    }
    return out.sort((a, b) => b.score - a.score || (b.updated || 0) - (a.updated || 0)).slice(0, limit);
  }
  /** A short excerpt of `text` around the first match, split into plain/marked parts. */
  function snippet(text, query, radius = 48) {
    const source = String(text || "");
    const terms = tokens(query);
    if (!source || !terms.length) return [];
    const { folded, map } = foldMap(source);
    let first = -1;
    for (const term of terms) { const i = folded.indexOf(term); if (i >= 0 && (first < 0 || i < first)) first = i; }
    if (first < 0) return [];
    const startSrc = Math.max(0, map[first] - radius);
    const endSrc = Math.min(source.length, map[first] + radius * 2);
    // Mark every term occurrence inside the window (source coordinates).
    const marks = [];
    for (const term of terms) {
      let i = folded.indexOf(term);
      while (i >= 0) {
        const a = map[i], b = map[i + term.length - 1] + 1;
        if (a >= startSrc && b <= endSrc) marks.push([a, b]);
        i = folded.indexOf(term, i + term.length);
      }
    }
    marks.sort((x, y) => x[0] - y[0]);
    const parts = [];
    let at = startSrc;
    if (startSrc > 0) parts.push({ text: "…" });
    for (const [a, b] of marks) {
      if (a < at) continue;
      if (a > at) parts.push({ text: source.slice(at, a) });
      parts.push({ text: source.slice(a, b), mark: true });
      at = b;
    }
    if (at < endSrc) parts.push({ text: source.slice(at, endSrc) });
    if (endSrc < source.length) parts.push({ text: "…" });
    return parts;
  }
  const core = { fold, foldMap, tokens, rank, snippet, stripHtml };
  if (typeof module !== "undefined" && module.exports) { module.exports = core; return; }
  root.ZMSearchCore = core;

  /* ───────────────────────── Browser: index + palette ───────────────────────── */
  const A = root.ZM;
  if (!A || !root.document) return;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const M = root.ZMinutesModel;
  const KIND = { meeting: "Meeting", note: "Note", task: "Task", field: "Field note", project: "Project", command: "Command" };
  const KIND_ICON = { meeting: "meetings", note: "notebook", task: "tasks", field: "field", project: "folder", command: "more" };

  let index = null;
  let building = null;
  window.addEventListener("zminutes:datachange", () => { index = null; });
  window.addEventListener("zminutes:externalchange", () => { index = null; });
  const projectName = (id) => A.data.projects.find((p) => p.id === id)?.name || (id === "inbox" ? "Inbox" : "");
  const time = (v) => (typeof v === "number" ? v : Date.parse(v || "")) || 0;
  async function build() {
    const items = [];
    for (const p of A.data.projects) items.push({ id: p.id, kind: "project", title: p.name, meta: "", body: p.description || "", updated: time(p.updated) });
    for (const m of A.data.meetings) {
      const transcript = M?.fullTranscript ? M.fullTranscript(m) : "";
      items.push({
        id: m.id, kind: "meeting", title: m.title || "Untitled meeting",
        meta: [projectName(m.projectId), m.location, (m.stakeholders || []).map((p) => p.name).join(" ")].filter(Boolean).join(" · "),
        body: [m.note, stripHtml(m.summary), (m.agenda || []).map((a) => `${a.text} ${a.note}`).join("\n"), transcript].filter(Boolean).join("\n"),
        updated: time(m.updated) || time(m.date), date: m.date,
      });
    }
    for (const t of A.data.tasks) items.push({ id: t.id, kind: "task", title: t.title, meta: [projectName(t.projectId), t.due].filter(Boolean).join(" · "), body: t.notes || t.note || "", updated: time(t.updated), meetingId: t.meetingId, projectId: t.projectId });
    for (const f of A.data.fieldNotes || []) items.push({ id: f.id, kind: "field", title: f.title || f.location || "Field note", meta: [projectName(f.projectId), f.location].filter(Boolean).join(" · "), body: f.text || "", updated: time(f.updated), meetingId: f.meetingId, projectId: f.projectId });
    try {
      const rows = (await root.ZMinutesPersonalStore?.all?.()) || [];
      for (const row of rows) {
        const n = row.value;
        if (!n || n.trashed) continue;
        let body = "";
        try { body = n.noteDoc && M?.noteText ? M.noteText(n.noteDoc) : n.text || ""; } catch {}
        items.push({ id: row.id || n.id, kind: "note", title: n.title || "Untitled note", meta: (n.labels || []).join(" "), body, updated: time(n.updated) });
      }
    } catch {}
    return items;
  }
  async function getIndex() {
    if (index) return index;
    building ||= build().then((items) => { index = items; building = null; return items; });
    return building;
  }

  const go = (fn) => () => A.run(fn);
  const commands = () => [
    { id: "new-meeting", title: "New meeting", hint: "Create", run: go(() => A.newDialog()) },
    { id: "sync", title: "Sync now", hint: "Google Drive", run: () => $("syncBtn")?.click() },
    { id: "home", title: "Go to Home", run: go(() => A.navigate("home")) },
    { id: "notes", title: "Go to Notes", hint: "Meeting and personal notes", run: go(() => A.navigate("notes")) },
    { id: "personal", title: "Personal notes", run: go(() => A.navigate("personal")) },
    { id: "categories", title: "Go to Categories", run: go(() => A.navigate("categories")) },
    { id: "calendar", title: "Go to Calendar", run: go(() => A.navigate("calendar")) },
    { id: "tasks", title: "Go to Tasks", run: go(() => A.navigate("tasks")) },
    { id: "timeline", title: "Go to Timeline", hint: "Projects and tasks on a Gantt chart", run: go(() => A.navigate("timeline")) },
    { id: "settings", title: "Open Settings", run: go(() => A.navigate("settings")) },
    { id: "settings-ai", title: "AI settings", hint: "Settings → AI", run: go(async () => { await A.navigate("settings"); A.settingsTab?.("ai"); }) },
    { id: "settings-sync", title: "Sync settings", hint: "Settings → Sync", run: go(async () => { await A.navigate("settings"); A.settingsTab?.("sync"); }) },
    { id: "backup", title: "Download backup", run: () => $("backupBtn")?.click() },
    ...(root.ZMTheme ? root.ZMTheme.list().map((name) => ({ id: "theme-" + name, title: "Theme: " + root.ZMTheme.label(name), hint: root.ZMTheme.get() === name ? "Current" : "Switch theme", run: () => root.ZMTheme.set(name) })) : []),
  ];

  // Scroll to and briefly flash the first visible text that contains the query.
  function flash(query, scope) {
    const terms = tokens(query);
    if (!terms.length) return;
    const host = scope || document.querySelector(".view:not(.hidden)") || document.body;
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!el || !el.getClientRects().length || el.closest("#commandPalette")) continue;
      const f = fold(node.data);
      if (!terms.some((t) => f.includes(t))) continue;
      const target = el.closest("p, li, h1, h2, h3, h4, td, article, .task-card, .field-card, label, strong") || el;
      target.scrollIntoView({ block: "center", behavior: "smooth" });
      target.classList.remove("zm-search-hit");
      void target.offsetWidth;
      target.classList.add("zm-search-hit");
      setTimeout(() => target.classList.remove("zm-search-hit"), 2400);
      return target;
    }
  }
  const settle = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 60)));
  async function openItem(item, query) {
    if (item.kind === "meeting") { await A.open(item.id, "note"); await settle(); flash(query); return; }
    if (item.kind === "note") { await A.navigate("personal"); await A.personal?.open(item.id); await settle(); flash(query, $("personalView")); return; }
    if (item.kind === "project") { await A.navigate("project", item.id); return; }
    if (item.kind === "task") {
      if (item.meetingId && A.data.meetings.some((m) => m.id === item.meetingId)) { await A.open(item.meetingId, "note"); await settle(); flash(item.title); return; }
      A.taskFilter = "all";
      await A.navigate("tasks"); await settle(); flash(item.title); return;
    }
    if (item.kind === "field") {
      if (item.meetingId && A.data.meetings.some((m) => m.id === item.meetingId)) await A.open(item.meetingId, "field");
      else await A.navigate("field", item.projectId || A.project);
      await settle(); flash(query); return;
    }
  }

  /* Palette */
  const dialog = document.createElement("dialog");
  dialog.id = "commandPalette";
  dialog.className = "command-palette";
  dialog.setAttribute("aria-label", "Search and commands");
  dialog.innerHTML = `<div class="cp-box"><div class="cp-input-row"><span class="cp-glyph" data-ui-icon="search"></span><input id="commandPaletteInput" type="search" autocomplete="off" spellcheck="false" placeholder="Search meetings, notes, tasks… or type a command" role="combobox" aria-expanded="true" aria-controls="commandPaletteList" aria-autocomplete="list"><kbd>Esc</kbd></div><div id="commandPaletteList" class="cp-list" role="listbox" aria-label="Results"></div><div class="cp-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Ctrl</kbd><kbd>K</kbd> toggle</span></div></div>`;
  document.body.append(dialog);
  const input = dialog.querySelector("input");
  const list = dialog.querySelector(".cp-list");
  let rows = [];
  let active = 0;
  let seq = 0;
  const iconHtml = (name) => root.ZMIcons?.icon(name) || "";
  dialog.querySelector(".cp-glyph").innerHTML = iconHtml("search");

  function renderRows(groups, query) {
    rows = [];
    let html = "";
    for (const [label, items] of groups) {
      if (!items.length) continue;
      html += `<div class="cp-group" role="presentation">${esc(label)}</div>`;
      for (const item of items) {
        const i = rows.push(item) - 1;
        const parts = item.kind === "command" ? [] : snippet(item.body, query).length ? snippet(item.body, query) : [];
        const sub = item.kind === "command" ? esc(item.hint || "") : parts.length ? parts.map((p) => (p.mark ? `<mark>${esc(p.text)}</mark>` : esc(p.text))).join("") : esc(item.meta || KIND[item.kind]);
        const titleParts = query && item.kind !== "command" ? snippet(item.title, query, 200) : [];
        const title = titleParts.length ? titleParts.map((p) => (p.mark ? `<mark>${esc(p.text)}</mark>` : esc(p.text))).join("") : esc(item.title);
        html += `<div class="cp-row" role="option" id="cp-row-${i}" data-row="${i}" aria-selected="false"><span class="cp-icon">${iconHtml(KIND_ICON[item.kind])}</span><span class="cp-text"><strong>${title}</strong><small>${sub}</small></span><span class="cp-kind">${esc(KIND[item.kind])}</span></div>`;
      }
    }
    list.innerHTML = html || `<p class="cp-empty">No results. Try fewer words.</p>`;
    setActive(0);
  }
  function setActive(i) {
    if (!rows.length) { input.removeAttribute("aria-activedescendant"); return; }
    active = (i + rows.length) % rows.length;
    list.querySelectorAll(".cp-row").forEach((row) => row.setAttribute("aria-selected", String(Number(row.dataset.row) === active)));
    const row = $("cp-row-" + active);
    input.setAttribute("aria-activedescendant", row.id);
    row.scrollIntoView({ block: "nearest" });
  }
  async function update() {
    const query = input.value.trim();
    const mine = ++seq;
    const cmds = commands().map((c) => ({ ...c, kind: "command", body: "", meta: "" }));
    if (!query) {
      const items = await getIndex();
      if (mine !== seq) return;
      const recent = items.filter((x) => x.kind === "meeting" || x.kind === "note").sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 6);
      return renderRows([["Recent", recent], ["Commands", cmds]], "");
    }
    const items = await getIndex();
    if (mine !== seq) return;
    const found = rank(items, query, { limit: 30 });
    const cmdHits = rank(cmds.map((c) => ({ ...c, title: c.title, meta: c.hint || "" })), query, { limit: 5 });
    renderRows([["Commands", cmdHits], ["Results", found]], query);
  }
  async function choose(i) {
    const item = rows[i];
    if (!item) return;
    const query = input.value.trim();
    close();
    if (item.kind === "command") return item.run();
    await A.run(() => openItem(item, query));
  }
  function open(initial = "") {
    if (dialog.open) { input.select(); return; }
    // Close the More menu or any other floating menu first.
    document.querySelectorAll("details[open].top-more, .mini-menu[open]").forEach((d) => (d.open = false));
    dialog.querySelector(".cp-glyph").innerHTML = iconHtml("search");
    dialog.showModal();
    input.value = initial;
    update();
    input.focus();
  }
  function close() { if (dialog.open) dialog.close(); }
  input.addEventListener("input", update);
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") { event.preventDefault(); setActive(active + 1); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive(active - 1); }
    else if (event.key === "Enter") { event.preventDefault(); choose(active); }
  });
  list.addEventListener("pointermove", (event) => { const row = event.target.closest(".cp-row"); if (row && Number(row.dataset.row) !== active) setActive(Number(row.dataset.row)); });
  list.addEventListener("click", (event) => { const row = event.target.closest(".cp-row"); if (row) choose(Number(row.dataset.row)); });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) close(); });
  document.addEventListener("keydown", (event) => {
    const mod = event.ctrlKey || event.metaKey;
    if (!mod || event.altKey || (event.key || "").toLowerCase() !== "k") return;
    // Inside the editor Ctrl+K inserts a link; Ctrl+Shift+K opens the palette everywhere.
    if (!event.shiftKey && event.target.closest?.(".ProseMirror")) return;
    event.preventDefault();
    if (dialog.open) close(); else open();
  });
  $("searchBtn")?.addEventListener("click", () => open());
  A.search = { open, close, rank: (q) => getIndex().then((items) => rank(items, q)), refresh: () => { index = null; } };
})(globalThis);
