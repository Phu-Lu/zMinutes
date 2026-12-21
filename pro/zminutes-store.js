/* zMinutes Pro — prototype data store.
 * One flat store (categories, projects, meetings, tasks) kept in localStorage
 * for this preview. Every change goes through store.add / update / remove and
 * notifies subscribers, so every screen re-renders from the same data.
 * When this moves into the real app, these calls map onto the existing
 * Drive-synced repository (ZM.save / ZM.data) instead of localStorage. */
(() => {
  const KEY = "zminutes-pro-preview-v2";
  const KINDS = ["categories", "projects", "meetings", "tasks"];
  const listeners = new Set();
  let state = null;

  // ---------- dates ----------
  const pad = (n) => String(n).padStart(2, "0");
  const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => dayKey(new Date());
  const addDays = (key, n) => {
    const d = new Date(key + "T12:00:00");
    d.setDate(d.getDate() + n);
    return dayKey(d);
  };
  const uid = (p) => p + "-" + Math.random().toString(36).slice(2, 9);
  // Monday of the week that holds `key`.
  const weekStart = (key) => {
    const d = new Date(key + "T12:00:00");
    return addDays(key, -((d.getDay() + 6) % 7));
  };

  // ---------- mock data (dates are relative to this week, so the demo stays current) ----------
  function seed() {
    const t = today(), mon = weekStart(t), w = (n) => addDays(mon, n), d = (n) => addDays(t, n);
    const categories = [
      { id: "zebra", name: "Zebra", fullName: "Zebra Work", color: "#10b981", icon: "🏢" },
      { id: "wash", name: "Nguyễn's Wash", fullName: "Nguyễn's Wash", color: "#f59e0b", icon: "🧼" },
      { id: "personal", name: "Personal", fullName: "Personal & Family", color: "#f472b6", icon: "🏠" },
    ];
    const projects = [
      { id: "p-poc", categoryId: "zebra", icon: "🚀", name: "Customer PoC – RFID Devices", status: "active", priority: "high", updated: Date.now() - 2 * 36e5 },
      { id: "p-training", categoryId: "zebra", icon: "📚", name: "Technical Training Q4 / 2026", status: "active", priority: "normal", updated: Date.now() - 864e5 },
      { id: "p-pallet", categoryId: "zebra", icon: "📦", name: "Pallet Warehouse Rollout", status: "survey", priority: "normal", updated: Date.now() - 3 * 864e5 },
      { id: "p-research", categoryId: "zebra", icon: "⏳", name: "New RFID Devices Research 2027", status: "waiting", priority: "low", updated: Date.now() - 7 * 864e5 },
      { id: "p-ops", categoryId: "wash", icon: "🧺", name: "Shop Operations & Stock", status: "active", priority: "high", updated: Date.now() - 5 * 36e5 },
      { id: "p-branch", categoryId: "wash", icon: "🏗️", name: "Thu Duc Branch Opening", status: "survey", priority: "normal", updated: Date.now() - 4 * 864e5 },
      { id: "p-course", categoryId: "personal", icon: "🎓", name: "Coursera AI Course", status: "active", priority: "normal", updated: Date.now() - 864e5 },
      { id: "p-house", categoryId: "personal", icon: "🛠️", name: "Year-end Home Repairs", status: "active", priority: "low", updated: Date.now() - 2 * 864e5 },
      { id: "p-lease", categoryId: "personal", icon: "📄", name: "House Lease Contract", status: "waiting", priority: "normal", updated: Date.now() - 6 * 864e5 },
    ];
    const M = (o) => ({ type: "meeting", source: "gcal", participants: [], location: "", tags: [], rawNotes: "", aiSummary: "", meetUrl: "", ...o });
    const meetings = [
      M({ id: "m-poc-kickoff", projectId: "p-poc", title: "Kickoff – Customer RFID PoC", date: d(-3) + "T14:00", end: "15:00",
        participants: ["Son (Tech)", "Kenny (Customer)", "Hai"], location: "Customer office", tags: ["PoC", "RFID"],
        rawNotes: "Agree PoC scope: read range on wooden and plastic pallets.\n- Order antenna parts for the test\n- Customer shares current warehouse layout",
        aiSummary: "Kickoff agreed the PoC scope: measure RFID read range on wooden and plastic pallets.\nAntenna parts to be ordered for the test.\nThe customer will share the current warehouse layout." }),
      M({ id: "m-poc-test", projectId: "p-poc", title: "Customer PoC – Pallet Test & RFID Setup", date: t + "T07:30", end: "08:30",
        participants: ["Son (Tech)", "Kenny (Customer)", "Hai"], location: "Meeting room 2 / Google Meet", tags: ["PoC", "RFID"], meetUrl: "https://meet.google.com/",
        rawNotes: "- Son tested the antenna, best sensitivity at a 60° angle.\n- Re-check the demo device stock in the tech cabinet.\n- Customer will email the sample warehouse layout file.",
        aiSummary: "The customer wants the maximum read range (8–10 m) of RFID tags on wooden and plastic pallets checked.\nThey need a formal quote for 4 fixed readers and 2,000 sample RFID tags before the 24th.\nOn-site demo at the warehouse agreed for Wednesday at 14:00." }),
      M({ id: "m-apac", projectId: "p-training", title: "APAC Team Sync – RFID Project", date: t + "T09:00", end: "10:00",
        participants: ["APAC SE team"], location: "Google Meet", tags: ["RFID"], meetUrl: "https://meet.google.com/",
        rawNotes: "New firmware for the antenna devices.\nPrepare technical demo documents.", aiSummary: "" }),
      M({ id: "m-demo", projectId: "p-poc", title: "Device Demo for Customer", date: t + "T14:00", end: "15:30",
        participants: ["Son (Tech)", "Kenny (Customer)"], location: "Customer site", tags: ["PoC"], meetUrl: "https://meet.google.com/" }),
      M({ id: "m-evening", projectId: "p-ops", title: "Evening Shift Operations Check", date: t + "T16:30", end: "17:15",
        participants: ["Shift lead"], location: "Shop", tags: ["NguyenWash"] }),
      M({ id: "m-onsite", projectId: "p-poc", title: "On-site Demo & Pallet Test", date: w(2) + "T15:00", end: "16:30",
        participants: ["Son (Tech)", "Hai", "Kenny (Customer)"], location: "Customer warehouse", tags: ["PoC", "RFID"] }),
      M({ id: "m-pallet-kickoff", projectId: "p-pallet", title: "Kickoff – Pallet Warehouse Project", date: d(-3) + "T09:00", end: "10:00",
        participants: ["Hai", "Warehouse team"], location: "Warehouse", tags: ["RFID", "Process"],
        rawNotes: "Agree the RFID tagging process, survey the warehouse floor.", aiSummary: "" }),
      M({ id: "n-wash", projectId: "p-ops", type: "quick", source: "manual", title: "Operations & stock check – Nguyễn's Wash", date: d(-2) + "T20:10",
        tags: ["NguyenWash"], rawNotes: "Check dryer #4, restock receipt paper, survey preventive maintenance.", aiSummary: "" }),
      M({ id: "n-idea", projectId: "p-course", type: "quick", source: "manual", title: "Quick note – zMinutes improvement ideas", date: d(-6) + "T22:00",
        tags: ["Process"], rawNotes: "Add a synced to-do module and a quick-capture shortcut.", aiSummary: "" }),
    ];
    const T = (o) => ({ status: "todo", priority: "normal", dueDate: null, scheduledDate: null, scheduledTime: null, meetingId: null, assignee: "", waitingNote: "", note: "", tags: [], completedAt: null, draft: false, ...o, id: o.id || uid("t") });
    const tasks = [
      // to do
      T({ title: "Send RFID quote to customer", priority: "high", dueDate: t, projectId: "p-poc", categoryId: "zebra", meetingId: "m-poc-test", assignee: "Me", note: "Based on 4 readers + 2,000 sample tags", scheduledDate: w(1), scheduledTime: "14:00-15:00" }),
      T({ title: "Prepare the demo kit for the warehouse pallet test", dueDate: w(2), projectId: "p-poc", categoryId: "zebra", meetingId: "m-poc-test", assignee: "Son + Hai" }),
      T({ title: "Send the RFID pallet test file", priority: "high", dueDate: d(-1), projectId: "p-poc", categoryId: "zebra" }),
      T({ title: "Check evening shift & receipt paper stock", priority: "high", dueDate: t, projectId: "p-ops", categoryId: "wash", tags: ["Operations"], scheduledDate: w(3), scheduledTime: "14:00-15:00" }),
      T({ title: "Review RFID PoC documents", dueDate: w(2), projectId: "p-poc", categoryId: "zebra", scheduledDate: w(2), scheduledTime: "10:00-11:30" }),
      T({ title: "Weekly wrap-up", dueDate: w(4), projectId: "p-training", categoryId: "zebra", scheduledDate: w(4), scheduledTime: "16:00-17:00" }),
      T({ title: "Draft training slides", dueDate: w(4), projectId: "p-training", categoryId: "zebra" }),
      T({ title: "Record a demo video", dueDate: w(4), projectId: "p-training", categoryId: "zebra" }),
      T({ title: "Survey the warehouse floor", dueDate: w(3), projectId: "p-pallet", categoryId: "zebra" }),
      T({ title: "Finalize the layout plan", projectId: "p-pallet", categoryId: "zebra" }),
      T({ title: "Test new firmware", projectId: "p-research", categoryId: "zebra" }),
      T({ title: "Write the technical report", projectId: "p-research", categoryId: "zebra" }),
      T({ title: "Check receipt paper stock", dueDate: d(1), projectId: "p-ops", categoryId: "wash" }),
      T({ title: "Schedule dryer maintenance", dueDate: d(4), projectId: "p-ops", categoryId: "wash" }),
      T({ title: "Ask for pressure washer quotes", dueDate: d(5), projectId: "p-branch", categoryId: "wash" }),
      T({ title: "Buy shop supplies", dueDate: w(3), projectId: "p-house", categoryId: "personal" }),
      T({ title: "Week 3: prompt engineering", dueDate: d(2), projectId: "p-course", categoryId: "personal" }),
      T({ title: "Call the painter for a quote", priority: "low", dueDate: d(6), projectId: "p-house", categoryId: "personal" }),
      // waiting
      T({ title: "Customer approves the PoC", status: "waiting", dueDate: d(1), projectId: "p-poc", categoryId: "zebra", assignee: "Kenny", waitingNote: "Awaiting reply", note: "Pallet test file sent on the 18th" }),
      T({ title: "Customer sends the sample warehouse layout", status: "waiting", dueDate: d(1), projectId: "p-poc", categoryId: "zebra", meetingId: "m-poc-test", assignee: "Kenny", waitingNote: "Awaiting file" }),
      T({ title: "Washer & dryer maintenance quote", status: "waiting", dueDate: d(-1), projectId: "p-ops", categoryId: "wash", assignee: "Supplier", waitingNote: "Awaiting quote" }),
      T({ title: "Confirm the on-site demo date", status: "waiting", dueDate: d(2), projectId: "p-poc", categoryId: "zebra", assignee: "Customer", waitingNote: "Awaiting confirmation" }),
      T({ title: "Feedback on the contract file", status: "waiting", projectId: "p-lease", categoryId: "personal", assignee: "Lawyer", waitingNote: "Awaiting lawyer" }),
      T({ title: "Spec sheets for the new devices", status: "waiting", projectId: "p-research", categoryId: "zebra", assignee: "Vendor", waitingNote: "Awaiting documents" }),
      // done
      T({ title: "Lock the RFID antenna setup for the pallet test", status: "done", dueDate: t, completedAt: t, projectId: "p-poc", categoryId: "zebra", meetingId: "m-poc-test", assignee: "Son" }),
      T({ title: "Kickoff meeting for the new project", status: "done", completedAt: d(-3), projectId: "p-pallet", categoryId: "zebra" }),
      T({ title: "Pay the electricity bill – Nguyễn's Wash", status: "done", completedAt: d(-6), projectId: "p-ops", categoryId: "wash" }),
      T({ title: "Order antenna test parts", status: "done", completedAt: d(-4), projectId: "p-poc", categoryId: "zebra", meetingId: "m-poc-kickoff" }),
      T({ title: "First test report", status: "done", completedAt: d(-2), projectId: "p-poc", categoryId: "zebra" }),
      T({ title: "Configure the demo handheld", status: "done", completedAt: d(-2), projectId: "p-poc", categoryId: "zebra" }),
      T({ title: "Update the demo checklist", status: "done", completedAt: d(-5), projectId: "p-training", categoryId: "zebra" }),
      T({ title: "Week 2 quiz", status: "done", completedAt: d(-1), projectId: "p-course", categoryId: "personal" }),
    ];
    return { version: 2, categories, projects, meetings, tasks };
  }

  // ---------- persistence ----------
  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (saved && KINDS.every((k) => Array.isArray(saved[k]))) return saved;
    } catch {}
    return seed();
  }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
  }
  function emit(change) {
    persist();
    for (const fn of listeners) fn(change);
  }

  // ---------- CRUD ----------
  const store = {
    get state() { return state; },
    all: (kind) => state[kind],
    find: (kind, id) => state[kind].find((x) => x.id === id),
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    add(kind, value) {
      const item = { ...value, id: value.id || uid(kind[0]) };
      state[kind].push(item);
      store.touch(item);
      emit({ kind, id: item.id, type: "add" });
      return item;
    },
    update(kind, id, patch) {
      const item = store.find(kind, id);
      if (!item) return null;
      Object.assign(item, typeof patch === "function" ? patch(item) : patch);
      store.touch(item);
      emit({ kind, id, type: "update" });
      return item;
    },
    remove(kind, id) {
      state[kind] = state[kind].filter((x) => x.id !== id);
      emit({ kind, id, type: "remove" });
    },
    // A change to a task or note marks its project as just updated.
    touch(item) {
      const project = item.projectId && state.projects.find((p) => p.id === item.projectId);
      if (project) project.updated = Date.now();
      if (state.projects.includes(item)) item.updated = Date.now();
    },
    reset() { state = seed(); emit({ type: "reset" }); },

    // ---------- derived data ----------
    // Tasks still being reviewed after extraction ("draft") stay out of the global to-do list.
    tasks: () => state.tasks.filter((t) => !t.draft),
    category: (id) => state.categories.find((c) => c.id === id),
    project: (id) => state.projects.find((p) => p.id === id),
    meeting: (id) => state.meetings.find((m) => m.id === id),
    categoryOf(item) {
      const p = item.projectId && store.project(item.projectId);
      return store.category(item.categoryId || p?.categoryId);
    },
    setTaskStatus(id, status) {
      return store.update("tasks", id, { status, completedAt: status === "done" ? today() : null });
    },
    projectStats(projectId) {
      const ts = store.tasks().filter((t) => t.projectId === projectId);
      const done = ts.filter((t) => t.status === "done").length;
      return { total: ts.length, done, open: ts.length - done, progress: ts.length ? Math.round((done / ts.length) * 100) : 0 };
    },
    categoryStats(categoryId) {
      const projects = state.projects.filter((p) => p.categoryId === categoryId);
      const ids = new Set(projects.map((p) => p.id));
      const ts = store.tasks().filter((t) => ids.has(t.projectId) || t.categoryId === categoryId);
      const done = ts.filter((t) => t.status === "done").length;
      const mon = weekStart(today()), sun = addDays(mon, 7);
      const meetingsThisWeek = state.meetings.filter((m) => m.type === "meeting" && ids.has(m.projectId) && m.date.slice(0, 10) >= mon && m.date.slice(0, 10) < sun).length;
      return { projects: projects.length, active: projects.filter((p) => p.status === "active").length, open: ts.length - done, done, total: ts.length, meetingsThisWeek, progress: ts.length ? Math.round((done / ts.length) * 100) : 0 };
    },
    isOverdue: (t) => t.status !== "done" && !!t.dueDate && t.dueDate < today(),
    isToday: (t) => t.status !== "done" && !!t.dueDate && t.dueDate <= today(),
    isUrgent: (t) => t.status === "todo" && ((!!t.dueDate && t.dueDate <= today()) || t.priority === "high"),

    // ---------- Quick Capture ----------
    // "Send RFID quote @Zebra #urgent tomorrow" → { title, categoryId: "zebra", priority: "high", dueDate: tomorrow }
    parseQuick(text) {
      const fold = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]/g, "");
      let title = " " + String(text || "").trim() + " ";
      let categoryId = null, projectId = null, priority = "normal", dueDate = null;
      const tags = [];
      title = title.replace(/\s@([^\s#@]+)/g, (all, name) => {
        const key = fold(name);
        // "@Zebra", "@NguyenWash", "@Nguyen", "@Personal" all find their category.
        const cat = state.categories.find((c) => [c.name, c.fullName].some((label) => { const n = fold(label); return n.startsWith(key) || key.startsWith(n) || (key.length >= 4 && n.slice(0, 4) === key.slice(0, 4)); }));
        if (cat) { categoryId = cat.id; return " "; }
        const project = state.projects.find((p) => fold(p.name).includes(key));
        if (project) { projectId = project.id; categoryId = project.categoryId; return " "; }
        return all;
      });
      title = title.replace(/\s#([^\s#@]+)/g, (all, tag) => {
        const key = fold(tag);
        if (["urgent", "high", "asap", "gap"].includes(key)) priority = "high";
        else if (["low", "later"].includes(key)) priority = "low";
        else tags.push(tag);
        return " ";
      });
      const dates = [[/\s(today|hôm nay|hom nay)(?=\s)/i, 0], [/\s(tomorrow|tmr|ngày mai|ngay mai|mai)(?=\s)/i, 1]];
      for (const [re, n] of dates) if (re.test(title)) { dueDate = addDays(today(), n); title = title.replace(re, " "); break; }
      if (!projectId && categoryId) projectId = state.projects.find((p) => p.categoryId === categoryId && p.status !== "done")?.id || null;
      return { title: title.replace(/\s+/g, " ").trim(), categoryId, projectId, priority, dueDate, tags };
    },
    addTask(value) {
      return store.add("tasks", { status: "todo", priority: "normal", dueDate: null, scheduledDate: null, scheduledTime: null, meetingId: null, assignee: "", waitingNote: "", note: "", tags: [], completedAt: null, draft: false, ...value });
    },
    addQuickTask(text, defaults = {}) {
      const parsed = store.parseQuick(text);
      if (!parsed.title) return null;
      const fields = Object.fromEntries(Object.entries(parsed).filter(([, v]) => v !== null && !(Array.isArray(v) && !v.length)));
      const value = { ...defaults, ...fields };
      if (!value.categoryId) value.categoryId = store.project(value.projectId)?.categoryId || "personal";
      return store.addTask(value);
    },

    // ---------- "AI" for the preview ----------
    // Stand-ins so the flows can be clicked through. The real app sends these
    // to the AI provider chosen in Settings → AI (Gemini / OpenAI / offline).
    demoSummary(meeting) {
      const lines = String(meeting.rawNotes || "").split(/\n+/).map((l) => l.replace(/^[-•*]\s*/, "").trim()).filter(Boolean);
      return lines.slice(0, 4).join("\n");
    },
    demoExtract(meeting) {
      const verbs = /\b(send|prepare|check|re-check|confirm|order|call|share|email|update|review|draft|schedule|buy|wait)/i;
      return String(meeting.rawNotes || "").split(/\n+/)
        .map((l) => l.replace(/^\s*[-•*]\s*/, "").trim())
        .filter((l) => l && verbs.test(l))
        .filter((title) => !state.tasks.some((t) => t.meetingId === meeting.id && t.title === title))
        .map((title) => {
          const who = title.match(/^(\w+)\s+(will|to|tested|sends?|prepares?)\b/i)?.[1] || "";
          return { title, assignee: /^(customer|son|hai|kenny)$/i.test(who) ? who : "", status: /^(customer|kenny)\b.*\b(will|send)/i.test(title) ? "waiting" : "todo" };
        });
    },
    today, addDays, dayKey, weekStart,
  };

  state = load();
  window.ZMStore = store;
})();
