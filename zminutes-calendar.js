/* zMinutes Calendar Integration, Collapsible Workspace & MS Word Toolbar Module
- Features:
- - Auto-loads zminutes-polish.css stylesheet cleanly
- - MS Word-style Ribbon Toolbar for BOTH Meeting Notes AND Personal Notes (MutationObserver auto-attach)
- - Styles dropdown (Normal/H1/H2/H3/Quote/Code), Text Color, Highlight, Clear Formatting, Align Left/Center/Right, Indent/Outdent, Interactive Table Grid Picker (+ Table mini-bar), Insert Link, Horizontal Rule, and Crisp Photo Icon
- - Collapsible panels (Upcoming Schedule, Meeting Meta, Audio, Transcript, Recap, Solutions) with persistent state
- - Floating Back-to-Top quick jump button
- - Google Calendar OAuth 2.0 Live Sync & offline .ics parser
- - Direct 1-click Join button for Microsoft Teams, Zoom, Google Meet, and Webex
- - Real-time countdown badges & 10-minute / 1-minute reminders
- - In-meeting Calendar dropdown & 1-click Note Link Copy tool
 */
(() => {
  if (!document.querySelector('link[href*="zminutes-polish.css"]')) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "zminutes-polish.css?v=197";
    document.head.append(link);
  }

  const $ = (id) => document.getElementById(id);
  const e = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  const A = {
    notice: (msg, isErr = false) => {
      if (typeof window.ZM?.notice === "function") return window.ZM.notice(msg, isErr);
      const box = document.getElementById("appNotice");
      if (box) {
        box.textContent = msg;
        box.hidden = false;
        setTimeout(() => {
          box.hidden = true;
        }, 4500);
      }
    },
    run: async (fn) => {
      try {
        await fn();
      } catch (err) {
        A.notice(err?.message || String(err), true);
      }
    },
  };

  const CAL_CACHE_KEY = "zminutes-calendar-events-v1";
  const CAL_TOKEN_KEY = "zminutes-gcal-token-v1";
  const CAL_TOKEN_EXP_KEY = "zminutes-gcal-token-exp-v1";
  const CAL_ALERTS_KEY = "zminutes-cal-alerts-v1";
  const CAL_NOTIFIED_KEY = "zminutes-cal-notified-v1";
  const COLLAPSE_STATE_KEY = "zminutes-collapse-state-v1";

  let isRenderingWidget = false;
  let showAllEvents = false;
  let enhanceScheduled = false;

  const ICONS = {
    calendar:
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    bell:
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
    bellOff:
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><line x1="1" y1="1" x2="23" y2="23"/></svg>',
    upload:
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
    sync:
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>',
    video:
      '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>',
    chevronDown:
      '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>',
    image:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>',
    alignLeft:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="15" y2="12"/><line x1="3" y1="18" x2="18" y2="18"/></svg>',
    alignCenter:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="6" y1="12" x2="18" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>',
    alignRight:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="9" y1="12" x2="21" y2="12"/><line x1="6" y1="18" x2="21" y2="18"/></svg>',
    outdent:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="7 8 3 12 7 16"/><line x1="21" y1="6" x2="11" y2="6"/><line x1="21" y1="12" x2="11" y2="12"/><line x1="21" y1="18" x2="11" y2="18"/></svg>',
    indent:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 8 7 12 3 16"/><line x1="21" y1="6" x2="11" y2="6"/><line x1="21" y1="12" x2="11" y2="12"/><line x1="21" y1="18" x2="11" y2="18"/></svg>',
    table:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/><line x1="15" y1="3" x2="15" y2="21"/></svg>',
    link:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
    hr:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="12" x2="21" y2="12"/></svg>',
  };

  /* The former execCommand "Word ribbon" was removed: it edited the editor's DOM
     behind Tiptap's back, so ProseMirror discarded most of its formatting.
     The toolbar now lives in index.html and uses real Tiptap commands
     (zminutes-rich-notes.js / zminutes-format-toolbar.js). */

  /* ------------------------------------------------------------------------
     Collapsible Sections & Scroll-to-Top Helper
     ------------------------------------------------------------------------ */
  function loadCollapseState() {
    try {
      const raw = JSON.parse(localStorage.getItem(COLLAPSE_STATE_KEY) || "{}");
      return raw && typeof raw === "object" ? raw : {};
    } catch {
      return {};
    }
  }

  function isSectionCollapsed(key) {
    return !!loadCollapseState()[key];
  }

  function setSectionCollapsed(key, collapsed) {
    try {
      const state = loadCollapseState();
      state[key] = !!collapsed;
      localStorage.setItem(COLLAPSE_STATE_KEY, JSON.stringify(state));
    } catch {}
  }

  function makeFoldButton(key, label) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "zm-fold-btn";
    btn.dataset.zmFoldKey = key;
    const collapsed = isSectionCollapsed(key);
    btn.setAttribute("aria-expanded", String(!collapsed));
    btn.setAttribute("aria-label", collapsed ? `Expand ${label}` : `Collapse ${label}`);
    btn.title = collapsed ? `Expand ${label}` : `Collapse ${label}`;
    btn.innerHTML = ICONS.chevronDown;
    return btn;
  }

  function bindCollapsibleCard({ key, label, container, headerEl, insertTarget, collapsedClass = "is-collapsed" }) {
    if (!container || !headerEl) return;

    const applyState = () => {
      const collapsed = isSectionCollapsed(key);
      container.classList.toggle(collapsedClass, collapsed);
      const btn = headerEl.querySelector(`.zm-fold-btn[data-zm-fold-key="${key}"]`);
      if (btn) {
        btn.setAttribute("aria-expanded", String(!collapsed));
        btn.setAttribute("aria-label", collapsed ? `Expand ${label}` : `Collapse ${label}`);
        btn.title = collapsed ? `Expand ${label}` : `Collapse ${label}`;
      }
    };

    if (!headerEl.querySelector(`.zm-fold-btn[data-zm-fold-key="${key}"]`)) {
      const btn = makeFoldButton(key, label);
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        setSectionCollapsed(key, !isSectionCollapsed(key));
        applyState();
      });

      if (insertTarget && insertTarget.parentElement === headerEl) {
        headerEl.insertBefore(btn, insertTarget);
      } else {
        headerEl.append(btn);
      }

      if (!headerEl.dataset.zmFoldHeaderBound) {
        headerEl.dataset.zmFoldHeaderBound = "1";
        headerEl.classList.add("zm-fold-header-clickable");
        headerEl.addEventListener("click", (ev) => {
          if (ev.target.closest("button, a, input, select, textarea, summary, label, details")) return;
          setSectionCollapsed(key, !isSectionCollapsed(key));
          applyState();
        });
      }
    }

    applyState();
  }

  function applyWorkspaceCollapsibles() {
    const meetingHeader = document.querySelector("#editorView .meeting-header");
    const statusArea = meetingHeader?.querySelector(".status");
    const moreBtn = $("moreBtn");
    if (meetingHeader && statusArea) {
      bindCollapsibleCard({
        key: "meetingMeta",
        label: "meeting details",
        container: meetingHeader,
        headerEl: statusArea,
        insertTarget: moreBtn,
      });
    }

    const audioSection = document.querySelector("#notePanel .notes-audio");
    const audioHead = audioSection?.querySelector(".notes-side-head");
    if (audioSection && audioHead) {
      bindCollapsibleCard({
        key: "audio",
        label: "Audio panel",
        container: audioSection,
        headerEl: audioHead,
      });
    }

    const transcriptCard = document.querySelector("#notePanel .transcript-card");
    const transcriptHead = transcriptCard?.querySelector(".card-title");
    if (transcriptCard && transcriptHead) {
      bindCollapsibleCard({
        key: "transcript",
        label: "Meeting transcript",
        container: transcriptCard,
        headerEl: transcriptHead,
      });
    }

    const summaryPanel = $("summaryPanel");
    const recapHead = summaryPanel?.querySelector(":scope > .panel-intro.split");
    const genSummaryBtn = $("generateSummaryBtn");
    if (summaryPanel && recapHead && genSummaryBtn) {
      let actionsWrap = recapHead.querySelector(".zm-recap-head-actions");
      if (!actionsWrap) {
        actionsWrap = document.createElement("div");
        actionsWrap.className = "zm-recap-head-actions";
        recapHead.append(actionsWrap);
        actionsWrap.append(genSummaryBtn);
      }
      bindCollapsibleCard({
        key: "recap",
        label: "Meeting recap",
        container: summaryPanel,
        headerEl: actionsWrap,
        collapsedClass: "is-recap-collapsed",
      });
    }

    const solutionPanel = summaryPanel?.querySelector(".solution-panel");
    const solutionHead = solutionPanel?.querySelector(":scope > .panel-intro.split");
    const genSolBtn = $("generateSolutionsBtn");
    if (solutionPanel && solutionHead && genSolBtn) {
      let actionsWrap = solutionHead.querySelector(".zm-recap-head-actions");
      if (!actionsWrap) {
        actionsWrap = document.createElement("div");
        actionsWrap.className = "zm-recap-head-actions";
        solutionHead.append(actionsWrap);
        actionsWrap.append(genSolBtn);
      }
      bindCollapsibleCard({
        key: "solutions",
        label: "Suggested solutions",
        container: solutionPanel,
        headerEl: actionsWrap,
      });
    }
  }

  function installScrollTopButton() {
    if ($("zmScrollTopBtn")) return;
    const btn = document.createElement("button");
    btn.id = "zmScrollTopBtn";
    btn.type = "button";
    btn.hidden = true;
    btn.title = "Back to top";
    btn.innerHTML = "↑ Top";
    document.body.append(btn);

    const shell = document.getElementById("main");
    const getScrollY = () => Math.max(window.scrollY || 0, shell?.scrollTop || 0);

    const updateVisibility = () => {
      btn.hidden = getScrollY() < 260;
    };

    window.addEventListener("scroll", updateVisibility, { passive: true });
    if (shell) shell.addEventListener("scroll", updateVisibility, { passive: true });

    btn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
      if (shell && typeof shell.scrollTo === "function") {
        shell.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
  }

  /* ------------------------------------------------------------------------
     Calendar Storage & Alerts
     ------------------------------------------------------------------------ */
  const localDay = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  // Monday of this week: the Calendar page shows the whole week, not only what is left of it.
  function weekStartDay() {
    const d = new Date();
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return localDay(d);
  }
  function loadCachedEvents() {
    try {
      const raw = JSON.parse(localStorage.getItem(CAL_CACHE_KEY) || "[]");
      const from = weekStartDay();
      return Array.isArray(raw) ? raw.filter((ev) => String(ev?.endDate || ev?.date || "") >= from)
        .map((ev) => (ev.taskId && !ev.own ? { ...ev, own: "block:" + ev.taskId } : ev)) : [];
    } catch {
      return [];
    }
  }

  // The meeting already started from this event, if any. Meetings started
  // before the link was saved are found by the title and time they were
  // created with.
  function linkedMeeting(ev) {
    const meetings = (window.ZM?.data?.meetings || []).filter((m) => !m.trashed);
    return (
      // Same id and same day: occurrences of a repeating .ics event share one UID.
      // Google gives every occurrence its own id, which stays when it moves to another day.
      meetings.find((m) => m.calendarEventId && m.calendarEventId === ev.id &&
        (ev.source === "gcal" || !ev.date || String(m.date || "").slice(0, 10) === ev.date)) ||
      // Of several such copies (each old click made one), the fullest.
      meetings
        .filter((m) => !m.calendarEventId && m.title === (ev.title || "Calendar Meeting") &&
          m.date === (ev.datetimeLocal || (ev.date ? ev.date + "T09:00" : "")))
        .sort((x, y) => JSON.stringify(y).length - JSON.stringify(x).length)[0]
    );
  }

  // Keeps today's and future events only, so the list shows what is coming
  // instead of filling up with past invites (and dropping new ones at 50).
  // The Home schedule: Google / Home-imported events plus meetings imported
  // from a company calendar (.ics in the Calendar view), soonest first.
  function scheduleItems(from = localDay(new Date())) {
    const meetings = (window.ZM?.data?.meetings || [])
      .filter((m) => m.externalCalendarUid && !m.trashed && String(m.date || "").slice(0, 10) >= from)
      .map((m) => {
        const day = m.date.slice(0, 10),
          timed = /T\d{2}:\d{2}/.test(m.date),
          dt = timed ? new Date(m.date) : null,
          valid = dt && !Number.isNaN(dt.getTime()),
          join = detectJoinInfo(m.location, m.location, "");
        return {
          id: "meeting:" + m.id,
          meetingId: m.id,
          source: "meeting",
          title: m.title || "Untitled meeting",
          date: day,
          datetimeLocal: timed ? m.date.slice(0, 16) : day + "T09:00",
          time: valid ? dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "All day",
          iso: valid ? dt.toISOString() : "",
          joinUrl: join.url,
          joinLabel: join.label,
          location: m.location || "",
          context: m.location || "",
          attendees: m.stakeholders || [],
          agenda: m.agenda || [],
        };
      });
    // The same invite may arrive from Google and from the company .ics.
    const key = (ev) => String(ev.title || "").trim().toLowerCase() + "|" + ev.datetimeLocal;
    const taken = new Set(meetings.map(key));
    // Events made from a task or project stand for it; the calendar already lists those.
    const events = loadCachedEvents()
      .filter((ev) => (ev.endDate || ev.date) >= from && !taken.has(key(ev)) && !(ev.own && record(ev.own)))
      .map((ev) => {
        const linked = linkedMeeting(ev);
        return linked ? { ...ev, meetingId: linked.id } : ev;
      });
    return [...meetings, ...events].sort((a, b) =>
      String(a.datetimeLocal || a.date || "").localeCompare(String(b.datetimeLocal || b.date || "")),
    );
  }

  function saveCachedEvents(list) {
    try {
      const from = weekStartDay();
      const seen = new Set();
      // Occurrences of a repeating .ics event share one id: keep each day.
      const key = (ev) => (ev.source === "ics" ? ev.id + "|" + ev.date : ev.id);
      const sorted = [...(list || [])]
        .filter((ev) => String(ev.endDate || ev.date || "") >= from)
        .filter((ev) => (seen.has(key(ev)) ? false : seen.add(key(ev))))
        .sort((a, b) =>
        String(a.datetimeLocal || a.date || "").localeCompare(String(b.datetimeLocal || b.date || "")),
      );
      localStorage.setItem(CAL_CACHE_KEY, JSON.stringify(sorted.slice(0, 500)));
    } catch {}
  }

  function alertsEnabled() {
    try {
      return localStorage.getItem(CAL_ALERTS_KEY) !== "off";
    } catch {
      return true;
    }
  }

  function setAlertsEnabled(on) {
    try {
      localStorage.setItem(CAL_ALERTS_KEY, on ? "on" : "off");
    } catch {}
  }

  function loadNotifiedMap() {
    try {
      const raw = JSON.parse(localStorage.getItem(CAL_NOTIFIED_KEY) || "{}");
      return raw && typeof raw === "object" ? raw : {};
    } catch {
      return {};
    }
  }

  function markNotified(key) {
    try {
      const map = loadNotifiedMap();
      map[key] = Date.now();
      const keys = Object.keys(map);
      if (keys.length > 100) delete map[keys[0]];
      localStorage.setItem(CAL_NOTIFIED_KEY, JSON.stringify(map));
    } catch {}
  }

  function playReminderChime() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        const start = ctx.currentTime + i * 0.12;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.08, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.48);
      });
      setTimeout(() => ctx.close().catch(() => {}), 1200);
    } catch {}
  }

  function detectJoinInfo(text, location, hangoutLink) {
    if (hangoutLink) return { url: hangoutLink, label: "Join Meet" };
    const combined = `${location || ""}\n${text || ""}`;
    const m = combined.match(
      /https?:\/\/(?:teams\.microsoft\.com\/l\/meetup-join\/[^\s<>"]+|teams\.live\.com\/meet\/[^\s<>"]+|[\w.-]*zoom\.us\/(?:j|my|w)\/[^\s<>"]+|meet\.google\.com\/[a-z0-9-]+|[\w.-]*webex\.com\/[^\s<>"]+)/i,
    );
    if (m) {
      const url = m[0];
      const lower = url.toLowerCase();
      const label = lower.includes("teams.")
        ? "Join Teams"
        : lower.includes("zoom.us")
          ? "Join Zoom"
          : lower.includes("meet.google")
            ? "Join Meet"
            : "Join Call";
      return { url, label };
    }
    const locUrl = String(location || "").match(/^https?:\/\/[^\s<>"]+/i);
    if (locUrl) return { url: locUrl[0], label: "Join Link" };
    return { url: "", label: "" };
  }

  function unfoldIcs(raw) {
    return String(raw || "").replace(/\r?\n[ \t]/g, "");
  }

  function decodeQuotedPrintable(str) {
    try {
      const cleaned = str.replace(/=\r?\n/g, "");
      const bytes = [];
      for (let i = 0; i < cleaned.length; i++) {
        if (cleaned[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(cleaned.slice(i + 1, i + 3))) {
          bytes.push(parseInt(cleaned.slice(i + 1, i + 3), 16));
          i += 2;
        } else {
          bytes.push(cleaned.charCodeAt(i));
        }
      }
      return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
    } catch {
      return str;
    }
  }

  function decodeIcsText(str, isQuotedPrintable = false) {
    const base = isQuotedPrintable ? decodeQuotedPrintable(str) : String(str || "");
    return base
      .replace(/\\n/gi, "\n")
      .replace(/\\,/g, ",")
      .replace(/\\;/g, ";")
      .replace(/\\\\/g, "\\")
      .trim();
  }

  function parseIcsDate(val) {
    const clean = String(val || "").replace(/^.*:/, "").trim();
    const m = clean.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
    if (!m) {
      const now = new Date();
      return {
        date: now.toISOString().slice(0, 10),
        datetimeLocal: now.toISOString().slice(0, 16),
        time: "",
        iso: "",
      };
    }
    const [, y, mo, d, hh, mm, ss, z] = m;
    if (!hh) {
      return {
        date: `${y}-${mo}-${d}`,
        datetimeLocal: `${y}-${mo}-${d}T09:00`,
        time: "All day",
        iso: "",
      };
    }
    const dt = z
      ? new Date(Date.UTC(+y, +mo - 1, +d, +hh, +mm, +(ss || 0)))
      : new Date(+y, +mo - 1, +d, +hh, +mm, +(ss || 0));
    const yyyy = dt.getFullYear();
    const mm2 = String(dt.getMonth() + 1).padStart(2, "0");
    const dd2 = String(dt.getDate()).padStart(2, "0");
    const hh2 = String(dt.getHours()).padStart(2, "0");
    const min2 = String(dt.getMinutes()).padStart(2, "0");
    const tStr = dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return {
      date: `${yyyy}-${mm2}-${dd2}`,
      datetimeLocal: `${yyyy}-${mm2}-${dd2}T${hh2}:${min2}`,
      time: tStr,
      iso: dt.toISOString(),
    };
  }

  function extractAgendaLines(desc) {
    if (!desc) return [];
    const cleaned = desc
      .replace(/_{10,}[\s\S]*$/m, "")
      .replace(/https?:\/\/[^\s]+/g, "")
      .split(/\r?\n/)
      .map((l) => l.replace(/^[\s•*\-\d.)]+/, "").trim())
      .filter(
        (l) =>
          l.length >= 4 &&
          l.length <= 160 &&
          !/^(join|meeting id|passcode|dial by|learn more|need help)/i.test(l),
      );
    return [...new Set(cleaned)].slice(0, 10);
  }

  function parseIcs(icsText) {
    const unfolded = unfoldIcs(icsText);
    const blocks = unfolded.split("BEGIN:VEVENT").slice(1);
    const events = [];
    for (const rawBlock of blocks) {
      const block = rawBlock.split("END:VEVENT")[0] || "";
      const lines = block.split(/\r?\n/);
      let uid = "";
      let title = "";
      let desc = "";
      let location = "";
      let dtStartRaw = "";
      let organizer = "";
      const attendees = [];
      for (const line of lines) {
        const isQP = /ENCODING=QUOTED-PRINTABLE/i.test(line.split(":")[0] || "");
        if (/^UID[;:]/i.test(line)) uid = line.replace(/^UID[^:]*:/i, "").trim();
        else if (/^SUMMARY[;:]/i.test(line))
          title = decodeIcsText(line.replace(/^SUMMARY[^:]*:/i, ""), isQP);
        else if (/^DESCRIPTION[;:]/i.test(line))
          desc = decodeIcsText(line.replace(/^DESCRIPTION[^:]*:/i, ""), isQP);
        else if (/^LOCATION[;:]/i.test(line))
          location = decodeIcsText(line.replace(/^LOCATION[^:]*:/i, ""), isQP);
        else if (/^DTSTART[;:]/i.test(line)) dtStartRaw = line;
        else if (/^ORGANIZER[;:]/i.test(line)) {
          const cn = line.match(/CN=([^;:]+)/i)?.[1]?.replace(/^"|"$/g, "") || "";
          const mail = line.match(/mailto:([^\s;]+)/i)?.[1] || "";
          organizer = cn || mail;
        } else if (/^ATTENDEE[;:]/i.test(line)) {
          const cn = line.match(/CN=([^;:]+)/i)?.[1]?.replace(/^"|"$/g, "") || "";
          const mail = line.match(/mailto:([^\s;]+)/i)?.[1] || "";
          const name = (cn || mail.split("@")[0] || "").trim();
          if (name && !attendees.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
            attendees.push({ name, role: mail && mail !== name ? mail : "Participant" });
          }
        }
      }
      if (organizer && !attendees.some((a) => a.name.toLowerCase() === organizer.toLowerCase())) {
        attendees.unshift({ name: organizer, role: "Organizer" });
      }
      const parsedDate = parseIcsDate(dtStartRaw);
      const join = detectJoinInfo(desc, location, "");
      const agenda = extractAgendaLines(desc);
      if (title || dtStartRaw) {
        events.push({
          id: uid || crypto.randomUUID(),
          source: "ics",
          title: title || "Calendar Meeting",
          date: parsedDate.date,
          datetimeLocal: parsedDate.datetimeLocal,
          time: parsedDate.time,
          iso: parsedDate.iso,
          joinUrl: join.url,
          joinLabel: join.label,
          location: join.url || location || "",
          context: [
            join.url ? `Meeting Link: ${join.url}` : location ? `Location: ${location}` : "",
            desc.slice(0, 400).trim(),
          ]
            .filter(Boolean)
            .join("\n"),
          attendees: attendees.slice(0, 20),
          agenda,
        });
      }
    }
    return events;
  }

  function findGoogleClientId() {
    const fromInput = $("driveClientId")?.value?.trim() || $("googleClientId")?.value?.trim();
    if (fromInput && fromInput.includes(".apps.googleusercontent.com")) return fromInput;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        const v = localStorage.getItem(k) || "";
        const m = v.match(/[\w-]+\.apps\.googleusercontent\.com/);
        if (m) return m[0];
      }
    } catch {}
    return "";
  }

  function getCachedGoogleToken() {
    try {
      const token = sessionStorage.getItem(CAL_TOKEN_KEY) || "";
      const exp = Number(sessionStorage.getItem(CAL_TOKEN_EXP_KEY) || "0");
      if (token && Date.now() < exp - 30000) return token;
    } catch {}
    return "";
  }

  // Read and change events (not calendars or their sharing settings).
  const CAL_SCOPE = "https://www.googleapis.com/auth/calendar.events";
  const CAL_SCOPE_KEY = "zminutes-gcal-scope-v1";
  // A sign-in made by an older build could only read.
  function tokenCanWrite() {
    try { return (sessionStorage.getItem(CAL_SCOPE_KEY) || "").split(" ").includes(CAL_SCOPE); } catch { return false; }
  }

  function clearCachedGoogleToken() {
    try {
      sessionStorage.removeItem(CAL_SCOPE_KEY);
      sessionStorage.removeItem(CAL_TOKEN_KEY);
      sessionStorage.removeItem(CAL_TOKEN_EXP_KEY);
    } catch {}
  }

  function preloadGoogleGis() {
    if (window.google?.accounts?.oauth2) return;
    if (document.querySelector('script[src*="accounts.google.com/gsi/client"]')) return;
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    document.head.append(s);
  }

  async function requestGoogleCalendarToken(forceConsent = false, write = false) {
    if (!forceConsent) {
      const cached = !write || tokenCanWrite() ? getCachedGoogleToken() : "";
      if (cached) return cached;
    }

    const clientId = findGoogleClientId();
    if (!clientId) {
      throw new Error(
        "No Google OAuth Client ID yet. Enter it in Settings → Sync, or import an .ics file on the Calendar page.",
      );
    }

    if (!window.google?.accounts?.oauth2) {
      preloadGoogleGis();
      throw new Error("Google sign-in is still loading. Press Sync again in a second.");
    }

    return new Promise((resolve, reject) => {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: CAL_SCOPE,
        callback: (resp) => {
          if (resp?.error) {
            return reject(new Error("Google Calendar auth failed: " + resp.error));
          }
          if (resp?.access_token) {
            if (resp.scope && !resp.scope.split(" ").includes(CAL_SCOPE))
              return reject(new Error("Google Calendar access was not allowed. Try again and tick the calendar permission."));
            try {
              sessionStorage.setItem(CAL_SCOPE_KEY, resp.scope || CAL_SCOPE);
              const expiresInSec = Number(resp.expires_in || 3500);
              sessionStorage.setItem(CAL_TOKEN_KEY, resp.access_token);
              sessionStorage.setItem(CAL_TOKEN_EXP_KEY, String(Date.now() + expiresInSec * 1000));
            } catch {}
            resolve(resp.access_token);
          } else {
            reject(new Error("No access token received from Google."));
          }
        },
        error_callback: (err) => {
          reject(
            new Error(
              err?.type === "popup_closed"
                ? "The Google sign-in window was closed."
                : "The browser blocked the Google sign-in popup. Allow popups for this site, then try again.",
            ),
          );
        },
      });
      client.requestAccessToken({ prompt: forceConsent ? "consent" : "" });
    });
  }

  const CAL_API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
  const SYNC_DAYS = 60;
  async function googleApi(token, method, path = "", { params, body } = {}) {
    let res;
    try {
      res = await fetch(CAL_API + path + (params ? "?" + new URLSearchParams(params) : ""), {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new Error("Could not reach Google Calendar. Check the connection and try again.");
    }
    if (res.ok) return res.status === 204 ? null : res.json();
    if (res.status === 401) clearCachedGoogleToken();
    const error = new Error(
      res.status === 401 ? "The Google sign-in expired. Press Sync Google, then try again."
        : res.status === 403 && method === "GET" ? "Google Calendar API (403): turn on 'Google Calendar API' in Google Cloud Console and add your email to Test Users."
        : res.status === 403 ? "Google did not allow this change (403). You may not have permission to edit this event."
        : res.status === 404 || res.status === 410 ? "This event is no longer in Google Calendar. Press Sync Google."
        : `Google Calendar API (${res.status}): the request failed.`,
    );
    error.status = res.status;
    throw error;
  }
  // One Google job at a time, so a sync never works from a list older than a change just made.
  let googleTail = Promise.resolve();
  const inTurn = (job) => {
    const result = googleTail.then(job);
    googleTail = result.catch(() => {});
    return result;
  };

  const hhmm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const eventMinutes = (ev) => {
    const n = ev.iso && ev.endIso ? Math.round((new Date(ev.endIso) - new Date(ev.iso)) / 60000) : 0;
    return n >= 5 && n <= 1440 ? n : 0;
  };
  function mapGoogleEvent(item) {
    const timed = !!item.start?.dateTime;
    const dt = timed ? new Date(item.start.dateTime) : null;
    const date = timed ? localDay(dt) : item.start?.date || localDay(new Date());
    const desc = (item.description || "").replace(/<[^>]+>/g, " ").trim();
    const join = detectJoinInfo(desc, item.location || "", item.hangoutLink || "");
    return {
      id: item.id || crypto.randomUUID(),
      source: "gcal",
      title: item.summary || "Untitled Calendar Event",
      date,
      datetimeLocal: timed ? `${date}T${hhmm(dt)}` : `${date}T09:00`,
      time: timed ? dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "All day",
      iso: timed ? dt.toISOString() : "",
      endIso: timed && item.end?.dateTime ? new Date(item.end.dateTime).toISOString() : "",
      allDay: !timed,
      canEdit: !["birthday", "fromGmail"].includes(item.eventType) && (!item.organizer || !!item.organizer.self || !!item.guestsCanModify),
      guests: (item.attendees || []).filter((a) => !a.self && !a.resource).length,
      recurring: !!item.recurringEventId,
      // The zMinutes record this event stands for ("block:", "task:" or "project:" + id).
      own: item.extendedProperties?.private?.zminutesItem || (item.extendedProperties?.private?.zminutesTask ? "block:" + item.extendedProperties.private.zminutesTask : ""),
      // Last day of an all-day event (Google gives the day after it).
      endDate: !timed && item.end?.date > date ? nextDay(item.end.date, -1) : date,
      place: item.location || "",
      joinUrl: join.url,
      joinLabel: join.label,
      location: join.url || item.location || "",
      context: [
        join.url ? `Meeting Link: ${join.url}` : item.location ? `Location: ${item.location}` : "",
        desc.slice(0, 400),
      ].filter(Boolean).join("\n"),
      attendees: (item.attendees || []).slice(0, 20).map((a) => ({
        name: a.displayName || (a.email || "").split("@")[0] || "Guest",
        role: a.organizer ? "Organizer" : a.email || "Participant",
      })),
      agenda: extractAgendaLines(desc),
    };
  }
  const dropCached = (id) => saveCachedEvents(loadCachedEvents().filter((ev) => ev.source !== "gcal" || ev.id !== id));
  function keepCached(item) {
    const ev = mapGoogleEvent(item);
    saveCachedEvents([ev, ...loadCachedEvents().filter((x) => x.source !== "gcal" || x.id !== ev.id)]);
    return ev;
  }

  // ---- Changes made in zMinutes ----
  // slot: { date: "YYYY-MM-DD", start, end } in minutes from midnight, local time.
  function googleTimes({ date, start, end }) {
    const [y, m, d] = date.split("-").map(Number);
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const at = (min) => ({ dateTime: new Date(y, m - 1, d, 0, min).toISOString(), timeZone });
    return { start: at(start), end: at(end) };
  }
  // The event as last synced, or from Google; null when it is not there any more.
  async function findEvent(id) {
    const cached = loadCachedEvents().find((ev) => ev.source === "gcal" && ev.id === id);
    if (cached) return cached;
    const token = await requestGoogleCalendarToken(false, true);
    try {
      const item = await googleApi(token, "GET", "/" + encodeURIComponent(id));
      return item.status === "cancelled" ? null : mapGoogleEvent(item);
    } catch (error) {
      if (error.status === 404 || error.status === 410 || error.status === 400) return null;
      throw error;
    }
  }
  async function createEvent({ title, location, ...slot }) {
    const token = await requestGoogleCalendarToken(false, true);
    return inTurn(async () => keepCached(await googleApi(token, "POST", "", { body: { summary: title, location: location || "", ...googleTimes(slot) } })));
  }
  async function updateEvent(id, { title, location, ...slot }, notify = "none") {
    const token = await requestGoogleCalendarToken(false, true);
    const body = { ...googleTimes(slot), ...(title !== undefined ? { summary: title } : {}), ...(location !== undefined ? { location } : {}) };
    return inTurn(async () => keepCached(await googleApi(token, "PATCH", "/" + encodeURIComponent(id), { params: { sendUpdates: notify }, body })));
  }
  async function deleteEvent(id, notify = "none") {
    const token = await requestGoogleCalendarToken(false, true);
    return inTurn(() => removeFromGoogle(token, id, notify));
  }
  async function removeFromGoogle(token, id, notify = "none") {
    try {
      await googleApi(token, "DELETE", "/" + encodeURIComponent(id), { params: { sendUpdates: notify } });
    } catch (error) {
      if (error.status !== 404 && error.status !== 410) throw error; // already gone
    }
    dropCached(id);
  }

  // ---- Tasks and projects in Google Calendar (each part is off until turned on) ----
  // "block:<task>"   a scheduled task as a private busy block
  // "task:<task>"    a task from its start to its due date, as an all-day event
  // "project:<id>"   a project from its start to its target date, as an all-day event
  const PARTS = {
    blocks: { store: "zminutes-gcal-task-blocks-v1", kinds: ["block"] },
    timeline: { store: "zminutes-gcal-timeline-v1", kinds: ["task", "project"] },
  };
  const partOn = (name) => localStorage.getItem(PARTS[name].store) === "1" && !!findGoogleClientId();
  const keyKind = (key) => key.slice(0, key.indexOf(":"));
  const keyId = (key) => key.slice(key.indexOf(":") + 1);
  const kindOn = (kind) => partOn(kind === "block" ? "blocks" : "timeline");
  // Every device derives the same event id from a record, so an event is never made twice.
  const eventId = (key) => ({ block: "t", task: "s", project: "p" })[keyKind(key)] + [...new TextEncoder().encode(keyId(key))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const record = (key) => (window.ZM?.data?.[keyKind(key) === "project" ? "projects" : "tasks"] || []).find((r) => r.id === keyId(key));
  const isDone = (r) => r.status === "done";
  // What was last written, to know an event that is not in the synced list (far ahead, or
  // deleted in Google) from one that was never made.
  const SENT_KEY = "zminutes-gcal-sent-v1";
  const readSent = () => { try { return JSON.parse(localStorage.getItem(SENT_KEY) || "{}") || {}; } catch { return {}; } };
  function setSent(key, slot) {
    const sent = readSent();
    if (slot) sent[key] = slot; else delete sent[key];
    localStorage.setItem(SENT_KEY, JSON.stringify(sent));
  }
  // The dates as one comparable text; "" when the record has none.
  function mySlot(key, r = record(key)) {
    if (!r) return "";
    if (keyKind(key) === "block") return r.scheduledDate && r.scheduledTime ? `${r.scheduledDate}T${r.scheduledTime}` : "";
    const end = keyKind(key) === "project" ? r.dueDate : r.due || r.startDate;
    return end ? `${r.startDate || end}/${end}` : "";
  }
  // "" when there is no event; null when its times do not fit (all day or over midnight for a
  // block, given a time of day for the others).
  function eventSlot(key, ev) {
    if (!ev) return "";
    if (keyKind(key) !== "block") return ev.allDay ? `${ev.date}/${ev.endDate || ev.date}` : null;
    if (ev.allDay || !ev.endIso) return null;
    const end = new Date(ev.endIso);
    return localDay(end) === ev.date && hhmm(end) > ev.datetimeLocal.slice(11) ? `${ev.datetimeLocal}-${hhmm(end)}` : null;
  }
  const slotEnd = (slot) => (slot.includes("/") ? slot.slice(11) : slot.slice(0, 10));
  function myTitle(key, r) {
    const name = keyKind(key) === "project" ? `${r.icon || "📁"} ${r.name}` : r.title;
    return keyKind(key) !== "block" && isDone(r) ? "✓ " + name : name;
  }
  const saveSlot = (key, slot) => {
    const r = record(key);
    if (keyKind(key) === "block") return window.ZM.save("tasks", { ...r, scheduledDate: slot.slice(0, 10), scheduledTime: slot.slice(11) });
    const [start, end] = slot.split("/");
    const startDate = start === end && !r.startDate ? "" : start;
    return keyKind(key) === "project" ? window.ZM.save("projects", { ...r, startDate, dueDate: end }) : window.ZM.save("tasks", { ...r, startDate, due: end });
  };
  const nextDay = (day, n = 1) => { const [y, m, d] = day.split("-").map(Number); return localDay(new Date(y, m - 1, d + n)); };
  async function writeOwn(token, key) {
    const r = record(key), slot = mySlot(key, r), id = eventId(key);
    const min = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
    const body = {
      ...(keyKind(key) === "block"
        ? { ...googleTimes({ date: slot.slice(0, 10), start: min(slot.slice(11)), end: min(slot.slice(17)) }), transparency: "opaque" }
        // All-day events end on the day after their last day; they do not mark you busy.
        : { start: { date: slot.slice(0, 10) }, end: { date: nextDay(slot.slice(11)) }, transparency: "transparent" }),
      summary: myTitle(key, r), status: "confirmed", visibility: "private", reminders: { useDefault: false },
      extendedProperties: { private: keyKind(key) === "block" ? { zminutesTask: r.id } : { zminutesItem: key } },
    };
    let item;
    try {
      item = await googleApi(token, "POST", "", { body: { id, ...body } });
    } catch (error) {
      // The id exists: the event is there, or was deleted and comes back.
      if (error.status !== 409) throw error;
      const change = body.start.date ? { ...body, start: { ...body.start, dateTime: null, timeZone: null }, end: { ...body.end, dateTime: null, timeZone: null } } : body;
      item = await googleApi(token, "PATCH", "/" + id, { body: change });
    }
    setSent(key, slot);
    keepCached(item);
  }
  async function removeOwn(token, key) {
    await removeFromGoogle(token, eventId(key));
    setSent(key, "");
  }
  // After a record was changed or deleted here.
  async function pushKeys(keys) {
    const known = (key) => !!readSent()[key] || loadCachedEvents().some((ev) => ev.own === key);
    const wanted = (key) => {
      const r = record(key), slot = mySlot(key, r);
      return !!slot && (known(key) || (!isDone(r) && slotEnd(slot) >= localDay(new Date())));
    };
    keys = keys.filter((key) => kindOn(keyKind(key)) && (wanted(key) || known(key)));
    if (!keys.length) return;
    const token = await requestGoogleCalendarToken(false, true);
    await inTurn(async () => {
      for (const key of keys) {
        if (wanted(key)) await writeOwn(token, key);
        else if (known(key)) await removeOwn(token, key);
      }
    });
  }
  // Three-way: `base` is the event at the last sync. The side that changed since then wins;
  // if both did, Google does.
  async function syncOwn(token, before, now, until) {
    const today = localDay(new Date());
    const byKey = (list) => new Map(list.filter((ev) => ev.own && kindOn(keyKind(ev.own))).map((ev) => [ev.own, ev]));
    const old = byKey(before), current = byKey(now), data = window.ZM.data;
    const all = [
      ...(partOn("blocks") ? data.tasks.map((t) => "block:" + t.id) : []),
      ...(partOn("timeline") ? [...data.tasks.map((t) => "task:" + t.id), ...data.projects.filter((p) => p.type !== "category").map((p) => "project:" + p.id)] : []),
    ].filter((key) => { const r = record(key), slot = mySlot(key, r); return slot && !isDone(r) && slotEnd(slot) >= today && (keyKind(key) !== "block" || slotEnd(slot) <= until); });
    for (const key of new Set([...old.keys(), ...current.keys(), ...all])) {
      const r = record(key);
      // Deleted here, or not received from the other device yet: leave its event alone.
      if (!r) continue;
      const mine = mySlot(key, r), ev = current.get(key), theirs = eventSlot(key, ev);
      // An event that was too far ahead to be in the last list: compare with what was sent.
      const base = eventSlot(key, old.get(key)) || (theirs ? readSent()[key] || "" : "");
      if (theirs === null) continue;
      if (mine === theirs) {
        if (mine) setSent(key, mine);
        if (ev && ev.title !== myTitle(key, r) && old.get(key)?.title === ev.title) await writeOwn(token, key);
      } else if (theirs && (mine === base || theirs !== base)) {
        await saveSlot(key, theirs);
        setSent(key, theirs);
      } else if (!theirs && base && mine === base) {
        // Not in the list: deleted in Google, moved far ahead, or another Google account.
        const item = await googleApi(token, "GET", "/" + eventId(key)).catch((error) => {
          if (error.status === 404 || error.status === 410) return null;
          throw error;
        });
        const moved = item && item.status !== "cancelled" ? eventSlot(key, mapGoogleEvent(item)) : "";
        // A deleted block frees the time. A deleted all-day event never erases a deadline;
        // it only stays out of Google until the dates change.
        if (item?.status === "cancelled") { if (keyKind(key) === "block") { await saveSlot(key, ""); setSent(key, ""); } }
        else if (moved && moved !== mine) { await saveSlot(key, moved); setSent(key, moved); }
      } else if (!theirs && !base && readSent()[key] === mine) continue; // written before, see SENT_KEY
      else if (mine) await writeOwn(token, key);
      else await removeOwn(token, key);
    }
  }
  async function setPart(name, on) {
    const token = await requestGoogleCalendarToken(false, true);
    const mineOf = (key) => PARTS[name].kinds.includes(keyKind(key));
    if (on) {
      // Start clean: what this device saw while it was off says nothing about who changed what.
      saveCachedEvents(loadCachedEvents().filter((ev) => !ev.own || !mineOf(ev.own)));
      for (const key of Object.keys(readSent()).filter(mineOf)) setSent(key, "");
      localStorage.setItem(PARTS[name].store, "1");
      return syncGoogleCalendar();
    }
    await inTurn(async () => {
      const today = localDay(new Date());
      const cached = loadCachedEvents().filter((ev) => ev.own && mineOf(ev.own) && (ev.endDate || ev.date) >= today).map((ev) => ev.own);
      const sent = Object.entries(readSent()).filter(([key, slot]) => mineOf(key) && slotEnd(slot) >= today).map(([key]) => key);
      for (const key of new Set([...cached, ...sent])) await removeOwn(token, key);
      localStorage.removeItem(PARTS[name].store);
    });
  }

  async function fetchCalendarEvents(token) {
    const [y, m, d] = weekStartDay().split("-").map(Number);
    const params = {
      timeMin: new Date(y, m - 1, d).toISOString(),
      timeMax: new Date(Date.now() + SYNC_DAYS * 86400000).toISOString(),
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "250",
    };
    const items = [];
    for (let page = 0; page < 4; page++) {
      const data = await googleApi(token, "GET", "", { params });
      items.push(...(data.items || []));
      if (!data.nextPageToken) break;
      params.pageToken = data.nextPageToken;
    }
    return items.filter((item) => item.status !== "cancelled").map(mapGoogleEvent);
  }

  let lastCalendarSync = Number(localStorage.getItem("zminutes-gcal-synced") || 0);
  async function syncGoogleCalendar(quiet = false) {
    let token = await requestGoogleCalendarToken(false);
    let problem = null;
    const count = await inTurn(async () => {
      let events;
      try {
        events = await fetchCalendarEvents(token);
      } catch (error) {
        if (error.status !== 401) throw error;
        if (quiet) return -1; // never open a sign-in popup by itself
        token = await requestGoogleCalendarToken(true);
        events = await fetchCalendarEvents(token);
      }
      const before = loadCachedEvents();
      saveCachedEvents([...events, ...before.filter((x) => x.source === "ics")]);
      lastCalendarSync = Date.now();
      try { localStorage.setItem("zminutes-gcal-synced", String(lastCalendarSync)); } catch {}
      const last = localDay(new Date(Date.now() + (SYNC_DAYS - 1) * 86400000));
      try {
        // An event moved in Google moves the meeting notes linked to it.
        const old = new Map(before.filter((ev) => ev.source === "gcal").map((ev) => [ev.id, ev]));
        for (const ev of events) {
          const was = old.get(ev.id);
          if (!was || ev.allDay || was.datetimeLocal === ev.datetimeLocal) continue;
          const linked = (window.ZM?.data?.meetings || []).find((x) => x.calendarEventId === ev.id && x.date === was.datetimeLocal);
          if (linked) await window.ZM.updateMeeting(linked.id, { date: ev.datetimeLocal, durationMin: eventMinutes(ev) });
        }
        if ((partOn("blocks") || partOn("timeline")) && tokenCanWrite() && window.ZM?.data) await syncOwn(token, before.filter((ev) => ev.source === "gcal"), events, last);
      } catch (error) {
        problem = error;
      }
      const today = localDay(new Date());
      return events.filter((ev) => ev.date >= today && !ev.own).length;
    });
    if (count < 0) return;
    window.ZMCalendar?.refresh?.();
    renderCalendarWidget();
    checkUpcomingReminders();
    if (problem) throw new Error("Events were loaded, but not every change was synced: " + problem.message);
    if (!quiet) A.notice(`Synced ${count} upcoming event(s) from Google Calendar.`);
  }


  window.ZMCalendar = {
    events: loadCachedEvents,
    // Google / .ics events and imported company meetings, this week onward.
    items: () => scheduleItems(weekStartDay()),
    // Meetings the Home schedule already lists (so Upcoming meetings can skip them).
    scheduledMeetingIds: () => new Set(scheduleItems().map((ev) => ev.meetingId).filter(Boolean)),
    sync: () => syncGoogleCalendar(),
    connected: () => !!findGoogleClientId(),
    authorize: () => requestGoogleCalendarToken(false, true),
    event: (id) => findEvent(id),
    create: (fields) => createEvent(fields),
    update: (id, fields, notify) => updateEvent(id, fields, notify),
    remove: (id, notify) => deleteEvent(id, notify),
    taskBlocks: () => partOn("blocks"),
    setTaskBlocks: (on) => setPart("blocks", on),
    timeline: () => partOn("timeline"),
    setTimeline: (on) => setPart("timeline", on),
    // Tasks (their blocks too) and projects, after a change on the Timeline or in a dialog.
    pushPlan: ({ tasks = [], projects = [] }) => pushKeys([...tasks.flatMap((id) => ["block:" + id, "task:" + id]), ...projects.map((id) => "project:" + id)]),
    lastSync: () => lastCalendarSync,
    alerts: () => alertsEnabled(),
    toggleAlerts: () => toggleAlertsPermission(),
    renderWidget: renderCalendarWidget,
    // Redraw the screen with new events (not while a meeting is open: its editor may be in use).
    refresh: () => window.ZM?.ready && !window.ZM.meetingId && window.ZM.section !== "settings" && window.ZM.render?.(),
    start: (id, join = false) => {
      const event = loadCachedEvents().find((item) => item.id === id);
      if (event) return startMeetingFromEvent(event, join);
    },
  };

  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-calendar-event]");
    if (button) A.run(() => window.ZMCalendar.start(button.dataset.calendarEvent));
  });

  async function startMeetingFromEvent(ev, openCallToo = false) {
    if (openCallToo && ev.joinUrl) {
      window.open(ev.joinUrl, "_blank", "noopener");
    }

    const zm = window.ZM;
    const model = window.ZMinutesModel;
    if (!zm || !model) {
      throw new Error("The workspace is still loading. Try again in a second.");
    }
    // Imported company-calendar meetings already exist, and so does a
    // meeting started from this event before: open it, don't duplicate.
    const existing =
      (ev.meetingId && zm.data.meetings.find((m) => m.id === ev.meetingId && !m.trashed)) ||
      (ev.source !== "meeting" && linkedMeeting(ev));
    if (existing) {
      // Save the link, so renaming or moving the meeting keeps it.
      if (ev.source !== "meeting" && !existing.calendarEventId)
        await zm.save("meetings", { ...existing, calendarEventId: ev.id });
      await zm.open(existing.id, "note");
      return;
    }

    const titleLower = String(ev.title || "").toLocaleLowerCase();
    const matchedProj = (zm.data?.projects || []).find(
      (p) =>
        p.id &&
        p.id !== "inbox" &&
        p.name?.trim().length >= 3 &&
        titleLower.includes(p.name.trim().toLocaleLowerCase()),
    );
    const projectId = matchedProj?.id || zm.project || "inbox";

    const stakeholders = (Array.isArray(ev.attendees) ? ev.attendees : [])
      .slice(0, 15)
      .map((att) => ({
        id: crypto.randomUUID(),
        name: String(att.name || "").trim(),
        role: String(att.role || "").trim(),
        status: "invited",
      }))
      .filter((s) => s.name);

    const agenda = (Array.isArray(ev.agenda) ? ev.agenda : [])
      .slice(0, 10)
      .map((text) => ({
        id: crypto.randomUUID(),
        text: String(text || "").trim(),
        note: "",
        done: false,
      }))
      .filter((a) => a.text);

    const cfg = zm.safeRead ? zm.safeRead("zminutes-ai-settings-v1") : {};
    const id = crypto.randomUUID();
    const meeting = model.normalize("meetings", {
      id,
      projectId,
      title: ev.title || "Calendar Meeting",
      calendarEventId: ev.id,
      date: ev.datetimeLocal || (ev.date ? `${ev.date}T09:00` : ""),
      durationMin: ev.allDay ? 0 : eventMinutes(ev),
      location: ev.joinUrl || ev.location || "",
      cloudAudioAllowed: !!cfg.cloudAudio,
      stakeholders,
      agenda,
    });

    await zm.save("meetings", meeting);
    await zm.open(id, "note");

    A.notice(
      `Loaded "${meeting.title}" (${stakeholders.length} people, ${agenda.length} agenda items).`,
    );
  }

  function formatSmartDate(dateStr) {
    if (!dateStr) return "";
    const parts = String(dateStr).split("-").map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
    const target = new Date(parts[0], parts[1] - 1, parts[2]);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((target - today) / 86400000);
    if (diffDays === 0) return "Today";
    if (diffDays === 1) return "Tomorrow";
    if (diffDays === -1) return "Yesterday";
    return target.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  }

  function isUrgentEvent(ev) {
    if (!ev.iso) return false;
    const startMs = new Date(ev.iso).getTime();
    if (Number.isNaN(startMs)) return false;
    const diffMin = Math.round((startMs - Date.now()) / 60000);
    return diffMin <= 15 && diffMin >= -60;
  }

  function getCountdownBadge(ev) {
    if (!ev.iso) return "";
    const startMs = new Date(ev.iso).getTime();
    if (Number.isNaN(startMs)) return "";
    const diffMin = Math.round((startMs - Date.now()) / 60000);
    if (diffMin < -60) return '<span class="zm-cal-badge past">Ended</span>';
    if (diffMin <= 0 && diffMin >= -60) {
      return '<span class="zm-cal-badge live"><span class="zm-live-dot"></span>Live now</span>';
    }
    if (diffMin <= 15) {
      return `<span class="zm-cal-badge soon">In ${diffMin}m</span>`;
    }
    if (diffMin <= 180) {
      const h = Math.floor(diffMin / 60);
      const m = diffMin % 60;
      return `<span class="zm-cal-badge upcoming">In ${h ? h + "h " : ""}${m}m</span>`;
    }
    return "";
  }

  function showInAppReminderBanner(ev, diffMin) {
    let banner = $("zmCalReminderBanner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "zmCalReminderBanner";
      banner.className = "zm-cal-reminder-banner";
      document.body.append(banner);
    }
    const label = diffMin <= 1 ? "Starting now" : `Starting in ${diffMin} min`;
    const joinInfo = ev.joinUrl
      ? { url: ev.joinUrl, label: ev.joinLabel || "Join Call" }
      : detectJoinInfo(ev.context, ev.location || "", "");
    banner.innerHTML =
      `<div class="zm-rem-text"><strong>${e(label)}: ${e(ev.title)}</strong><span>${e(ev.time || "")} · ${ev.attendees?.length || 0} attendees</span></div>` +
      `<div class="zm-rem-actions">${joinInfo.url ? `<button type="button" class="secondary zm-rem-join" id="zmRemJoinStartBtn">${ICONS.video} ${e(joinInfo.label)} & Note</button>` : ""}<button type="button" class="primary" id="zmRemStartBtn">Start Note →</button><button type="button" class="link-btn" id="zmRemDismissBtn">Dismiss</button></div>`;
    banner.hidden = false;
    if ($("zmRemJoinStartBtn")) {
      $("zmRemJoinStartBtn").onclick = () => {
        banner.hidden = true;
        A.run(() => startMeetingFromEvent({ ...ev, joinUrl: joinInfo.url }, true));
      };
    }
    $("zmRemStartBtn").onclick = () => {
      banner.hidden = true;
      A.run(() => startMeetingFromEvent(ev, false));
    };
    $("zmRemDismissBtn").onclick = () => {
      banner.hidden = true;
    };
  }

  function triggerMeetingAlert(ev, stage, diffMin) {
    const key = `${ev.id}_${ev.iso}_${stage}`;
    const notified = loadNotifiedMap();
    if (notified[key]) return;
    markNotified(key);
    playReminderChime();
    showInAppReminderBanner(ev, diffMin);

    if ("Notification" in window && Notification.permission === "granted") {
      try {
        const n = new Notification(
          diffMin <= 1
            ? `Meeting starting now: ${ev.title}`
            : `Meeting in ${diffMin} min: ${ev.title}`,
          {
            body: `Click to open zMinutes and start your meeting notes (${ev.attendees?.length || 0} attendees).`,
            tag: key,
          },
        );
        n.onclick = () => {
          window.focus();
          A.run(() => startMeetingFromEvent(ev, false));
          n.close();
        };
      } catch {}
    }
  }

  function checkUpcomingReminders() {
    if (!alertsEnabled()) return;
    const events = scheduleItems();
    const now = Date.now();
    for (const ev of events) {
      if (!ev.iso) continue;
      const startMs = new Date(ev.iso).getTime();
      if (Number.isNaN(startMs)) continue;
      const diffMin = Math.round((startMs - now) / 60000);
      if (diffMin <= 10 && diffMin >= 2) {
        triggerMeetingAlert(ev, "10m", diffMin);
      } else if (diffMin <= 1 && diffMin >= -2) {
        triggerMeetingAlert(ev, "1m", Math.max(0, diffMin));
      }
    }
    if ($("zmCalendarWidget")) {
      renderCalendarWidget();
    }
  }

  async function toggleAlertsPermission() {
    const currentlyOn = alertsEnabled();
    if (currentlyOn) {
      setAlertsEnabled(false);
      renderCalendarWidget();
      A.notice("Meeting reminders paused.");
      return;
    }
    setAlertsEnabled(true);
    if ("Notification" in window && Notification.permission === "default") {
      try {
        await Notification.requestPermission();
      } catch {}
    }
    playReminderChime();
    renderCalendarWidget();
    checkUpcomingReminders();
    A.notice("Meeting reminders enabled (10m & 1m before start).");
  }

  function isViewVisible(el) {
    if (!el) return false;
    if (el.hidden || el.classList.contains("hidden")) return false;
    if (el.style.display === "none") return false;
    return true;
  }

  function ensureCalendarWidget() {
    const home = document.getElementById("appHomeView");
    const shell = document.getElementById("main");
    const visible = isViewVisible(home);
    if (shell) shell.classList.toggle("zm-is-home", visible);
    if (!home) return null;

    let widget = document.getElementById("zmCalendarWidget");
    if (!widget) {
      widget = document.createElement("section");
      widget.id = "zmCalendarWidget";
      widget.className = "zm-cal-widget";
    }

    const kpiRow =
      home.children[1] && home.children[1].id !== "zmCalendarWidget"
        ? home.children[1]
        : home.children[0] && home.children[0].id !== "zmCalendarWidget"
          ? home.children[0]
          : null;

    if (kpiRow) {
      if (kpiRow.nextElementSibling !== widget) {
        kpiRow.after(widget);
      }
    } else if (widget.parentElement !== home) {
      home.append(widget);
    }

    return widget;
  }

  function renderCalendarWidget() {
    if (isRenderingWidget) return;
    isRenderingWidget = true;
    try {
      const widget = ensureCalendarWidget();
      if (!widget) return;
      const allEvents = scheduleItems();
      const visibleEvents = showAllEvents ? allEvents : allEvents.slice(0, 4);
      const isAlertOn = alertsEnabled();
      const isScheduleCollapsed = isSectionCollapsed("schedule");

      widget.classList.toggle("is-collapsed", isScheduleCollapsed);

      const html =
        `<div class="zm-cal-head zm-fold-header-clickable">` +
        `<div class="zm-cal-title-wrap">${ICONS.calendar}<h2>Upcoming schedule</h2>${allEvents.length ? `<span class="zm-cal-count">${allEvents.length}</span>` : ""}</div>` +
        `<div class="zm-cal-actions">` +
        `<button id="zmCalAlertBtn" type="button" class="zm-cal-tool-btn ${isAlertOn ? "is-alert-on" : ""}" title="Toggle 10-minute and 1-minute meeting reminders">${isAlertOn ? ICONS.bell + " Alerts on" : ICONS.bellOff + " Alerts off"}</button>` +
        `<label class="zm-cal-tool-btn" title="Import .ics calendar invite from Outlook, Teams, Gmail, or Apple Calendar">${ICONS.upload} Import .ics<input id="zmCalIcsInput" type="file" accept=".ics,text/calendar" hidden></label>` +
        `<button id="zmCalSyncBtn" type="button" class="zm-cal-tool-btn" title="Sync upcoming meetings from Google Calendar">${ICONS.sync} Sync</button>` +
        `${allEvents.length ? `<button id="zmCalClearBtn" type="button" class="link-btn zm-cal-clear-btn" title="Clear schedule list">Clear</button>` : ""}` +
        `<button id="zmCalFoldBtn" type="button" class="zm-fold-btn" aria-expanded="${!isScheduleCollapsed}" title="${isScheduleCollapsed ? "Expand schedule" : "Collapse schedule"}">${ICONS.chevronDown}</button>` +
        `</div></div>` +
        (allEvents.length
          ? `<div class="zm-cal-list">${visibleEvents
              .map((ev, idx) => {
                const joinInfo = ev.joinUrl
                  ? { url: ev.joinUrl, label: ev.joinLabel || "Join Call" }
                  : detectJoinInfo(ev.context, ev.location || "", "");
                const smartDate = formatSmartDate(ev.date);
                const urgent = isUrgentEvent(ev);
                const metaParts = [
                  `${ev.attendees?.length || 0} people`,
                  `${ev.agenda?.length || 0} agenda`,
                ];
                return (
                  `<div class="zm-cal-row ${urgent ? "is-urgent" : ""}">` +
                  `<div class="zm-cal-row-left">` +
                  `<span class="zm-cal-when ${smartDate === "Today" ? "is-today" : ""}">${e(smartDate)}${ev.time ? " · " + e(ev.time) : ""}</span>` +
                  `<div class="zm-cal-info"><span class="zm-cal-ev-title">${e(ev.title)}</span>${getCountdownBadge(ev)}<span class="zm-cal-meta">${e(metaParts.join(" · "))}</span></div>` +
                  `</div>` +
                  `<div class="zm-cal-row-btns">` +
                  `${joinInfo.url ? `<a class="zm-cal-join-btn" href="${e(joinInfo.url)}" target="_blank" rel="noopener">${ICONS.video} ${e(joinInfo.label)}</a>` : ""}` +
                  `<button type="button" class="${urgent ? "primary" : "secondary"} zm-cal-start" data-cal-id="${e(ev.id)}">${ev.meetingId ? "Open Note →" : "Start Note →"}</button>` +
                  (ev.meetingId
                    ? ""
                    : `<button type="button" class="link-btn zm-cal-remove" data-cal-rm="${e(ev.id)}" title="Dismiss">×</button>`) +
                  `</div></div>`
                );
              })
              .join("")}</div>` +
            (allEvents.length > 4
              ? `<div class="zm-cal-more-bar"><button type="button" id="zmCalExpandBtn" class="zm-cal-more-btn">${showAllEvents ? "Show less" : `Show all ${allEvents.length} events`}</button></div>`
              : "")
          : `<p class="zm-cal-empty">No upcoming invites queued. Import an <code>.ics</code> file or click <strong>Sync</strong> to pull from Google Calendar.</p>`);

      // Rewriting identical HTML replaced the buttons on every animation frame
      // (the DOM observer re-ran this render), so clicks never landed.
      if (widget.__zmHtml === html) return;
      widget.innerHTML = html;
      widget.__zmHtml = html;

      const toggleScheduleFold = () => {
        setSectionCollapsed("schedule", !isSectionCollapsed("schedule"));
        renderCalendarWidget();
      };

      const calHead = widget.querySelector(".zm-cal-head");
      if (calHead) {
        calHead.onclick = (ev) => {
          if (ev.target.closest("button, a, input, label")) return;
          toggleScheduleFold();
        };
      }

      const foldBtn = $("zmCalFoldBtn");
      if (foldBtn) {
        foldBtn.onclick = (ev) => {
          ev.stopPropagation();
          toggleScheduleFold();
        };
      }

      const alertBtn = $("zmCalAlertBtn");
      if (alertBtn) alertBtn.onclick = () => A.run(toggleAlertsPermission);

      const icsInput = $("zmCalIcsInput");
      if (icsInput) {
        icsInput.onchange = async (ev) => {
          const file = ev.target.files?.[0];
          ev.target.value = "";
          if (!file) return;
          const text = await file.text();
          const parsed = parseIcs(text);
          if (!parsed.length) {
            A.notice("No valid VEVENT found in that .ics file.", true);
            return;
          }
          const merged = [...parsed, ...loadCachedEvents()];
          saveCachedEvents(merged);
          setSectionCollapsed("schedule", false);
          renderCalendarWidget();
          checkUpcomingReminders();
          if (parsed.length === 1) {
            await startMeetingFromEvent(parsed[0], false);
          } else {
            A.notice(`Imported ${parsed.length} calendar events.`);
          }
        };
      }

      const syncBtn = $("zmCalSyncBtn");
      if (syncBtn) syncBtn.onclick = () => A.run(syncGoogleCalendar);

      const clearBtn = $("zmCalClearBtn");
      if (clearBtn) {
        clearBtn.onclick = () => {
          showAllEvents = false;
          saveCachedEvents([]);
          renderCalendarWidget();
        };
      }

      const expandBtn = $("zmCalExpandBtn");
      if (expandBtn) {
        expandBtn.onclick = () => {
          showAllEvents = !showAllEvents;
          renderCalendarWidget();
        };
      }

      widget.querySelectorAll("[data-cal-id]").forEach((btn) => {
        btn.onclick = () => {
          const ev = scheduleItems().find((item) => item.id === btn.dataset.calId);
          if (ev) A.run(() => startMeetingFromEvent(ev, false));
        };
      });

      widget.querySelectorAll("[data-cal-rm]").forEach((btn) => {
        btn.onclick = () => {
          saveCachedEvents(loadCachedEvents().filter((item) => item.id !== btn.dataset.calRm));
          renderCalendarWidget();
        };
      });
    } finally {
      isRenderingWidget = false;
    }
  }

  function getMeetingCalendarPayload(isFollowUp = false) {
    const rawTitle = $("titleInput")?.value?.trim() || "Meeting";
    const title = isFollowUp ? `Follow-up: ${rawTitle}` : rawTitle;
    const rawDateVal = $("dateInput")?.value?.trim() || "";
    const location = $("locationInput")?.value?.trim() || "";
    const recapText = $("summaryOutput")?.innerText?.trim() || "";
    const noteText = $("noteEditor")?.innerText?.trim() || "";

    let start = rawDateVal ? new Date(rawDateVal) : new Date();
    if (Number.isNaN(start.getTime())) start = new Date();
    if (isFollowUp) {
      start = new Date(Date.now() + 86400000);
      start.setHours(10, 0, 0, 0);
    }
    const end = new Date(start.getTime() + ((!isFollowUp && window.ZM?.current?.()?.durationMin) || 60) * 60000);

    const dateLabel = start.toISOString().slice(0, 10);
    const body = [
      isFollowUp ? `Follow-up from "${rawTitle}"` : `Meeting: "${rawTitle}" (${dateLabel})`,
      location ? `Location / Link: ${location}` : "",
      recapText && !recapText.includes("No recap yet")
        ? `\n--- RECAP ---\n${recapText.slice(0, 1200)}`
        : "",
      noteText ? `\n--- NOTES ---\n${noteText.slice(0, 1200)}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const fmtCompact = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    return {
      title,
      location,
      body,
      start,
      end,
      datesParam: `${fmtCompact(start)}/${fmtCompact(end)}`,
      startIso: start.toISOString(),
      endIso: end.toISOString(),
    };
  }

  function downloadMeetingIcs(isFollowUp = false) {
    const { title, location, body, start, end } = getMeetingCalendarPayload(isFollowUp);
    const fmtIcs = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//zMinutes//Calendar Pack//EN",
      "BEGIN:VEVENT",
      `UID:${crypto.randomUUID()}@zminutes`,
      `DTSTAMP:${fmtIcs(new Date())}`,
      `DTSTART:${fmtIcs(start)}`,
      `DTEND:${fmtIcs(end)}`,
      `SUMMARY:${title.replace(/\r?\n/g, " ")}`,
      location ? `LOCATION:${location.replace(/\r?\n/g, " ")}` : "",
      `DESCRIPTION:${body.replace(/\r?\n/g, "\\n")}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .filter(Boolean)
      .join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${title.replace(/[^a-z0-9-_]+/gi, "_")}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    A.notice(`Downloaded ${a.download}`);
  }

  function openGoogleCalendarTemplate(isFollowUp = false) {
    const { title, location, body, datesParam } = getMeetingCalendarPayload(isFollowUp);
    const params = new URLSearchParams({
      action: "TEMPLATE",
      text: title,
      dates: datesParam,
      details: body,
    });
    if (location) params.set("location", location);
    window.open(`https://calendar.google.com/calendar/render?${params.toString()}`, "_blank", "noopener");
  }

  function openOutlookCalendarTemplate(isFollowUp = false) {
    const { title, location, body, startIso, endIso } = getMeetingCalendarPayload(isFollowUp);
    const params = new URLSearchParams({
      path: "/calendar/action/compose",
      rru: "addevent",
      subject: title,
      startdt: startIso,
      enddt: endIso,
      body,
    });
    if (location) params.set("location", location);
    window.open(`https://outlook.office.com/calendar/0/deeplink/compose?${params.toString()}`, "_blank", "noopener");
  }

  function injectEditorFollowUpMenu() {
    const headerStatus = document.querySelector("#editorView .meeting-header .status");
    if (!headerStatus || $("zmFollowUpMenu")) return;

    const menu = document.createElement("details");
    menu.id = "zmFollowUpMenu";
    menu.innerHTML =
      `<summary class="secondary" title="Add this meeting or schedule follow-up in Calendar">Calendar ▾</summary>` +
      `<div class="zm-cal-drop" role="menu">` +
      `<span class="zm-cal-drop-label">This meeting</span>` +
      `<button type="button" class="ghost" id="zmCalCurGoogle">Add to Google Calendar</button>` +
      `<button type="button" class="ghost" id="zmCalCurOutlook">Add to Outlook / Teams</button>` +
      `<button type="button" class="ghost" id="zmCalCurIcs">Download .ics invite</button>` +
      `<hr>` +
      `<span class="zm-cal-drop-label">Follow-up</span>` +
      `<button type="button" class="ghost" id="zmCalOutGoogle">Google Calendar Follow-up</button>` +
      `<button type="button" class="ghost" id="zmCalOutOutlook">Outlook / Teams Follow-up</button>` +
      `<button type="button" class="ghost" id="zmCalOutIcs">Download Follow-up .ics</button>` +
      `</div>`;

    const moreBtn = $("moreBtn");
    if (moreBtn && moreBtn.parentElement === headerStatus) {
      headerStatus.insertBefore(menu, moreBtn);
    } else {
      headerStatus.append(menu);
    }

    $("zmCalCurGoogle").onclick = () => {
      menu.open = false;
      openGoogleCalendarTemplate(false);
    };
    $("zmCalCurOutlook").onclick = () => {
      menu.open = false;
      openOutlookCalendarTemplate(false);
    };
    $("zmCalCurIcs").onclick = () => {
      menu.open = false;
      downloadMeetingIcs(false);
    };
    $("zmCalOutGoogle").onclick = () => {
      menu.open = false;
      openGoogleCalendarTemplate(true);
    };
    $("zmCalOutOutlook").onclick = () => {
      menu.open = false;
      openOutlookCalendarTemplate(true);
    };
    $("zmCalOutIcs").onclick = () => {
      menu.open = false;
      downloadMeetingIcs(true);
    };

    if (!document.body.dataset.zmCalMenuOutsideBound) {
      document.body.dataset.zmCalMenuOutsideBound = "1";
      document.addEventListener("click", (ev) => {
        const m = $("zmFollowUpMenu");
        if (m && m.open && !m.contains(ev.target)) {
          m.open = false;
        }
      });
    }
  }

  function applyAllEnhancements() {
    renderCalendarWidget();
    injectEditorFollowUpMenu();
    applyWorkspaceCollapsibles();
  }

  function scheduleEnhancements() {
    if (enhanceScheduled) return;
    enhanceScheduled = true;
    requestAnimationFrame(() => {
      enhanceScheduled = false;
      applyAllEnhancements();
    });
  }

  function installDomObserver() {
    if (window.__zmDomObserverInstalled) return;
    window.__zmDomObserverInstalled = true;
    const target = document.getElementById("main") || document.body;
    const obs = new MutationObserver((mutations) => {
      for (const m of mutations) {
        // Typing inside an editor adds nodes on every keystroke: ignore those.
        const at = m.target.nodeType === 1 ? m.target : m.target.parentElement;
        if (at?.closest?.('[contenteditable="true"], #zmCalendarWidget')) continue;
        if (m.addedNodes && m.addedNodes.length > 0) {
          scheduleEnhancements();
          break;
        }
      }
    });
    obs.observe(target, { childList: true, subtree: true });
  }

  function bindZmRenderHook() {
    const zm = window.ZM;
    if (!zm || typeof zm.render !== "function" || zm.render.__zmCalWrapped) return;
    const origRender = zm.render;
    const wrapped = function (...args) {
      const res = origRender.apply(this, args);
      scheduleEnhancements();
      return res;
    };
    wrapped.__zmCalWrapped = true;
    zm.render = wrapped;
  }

  // While the Google sign-in from this session is still valid, keep events fresh
  // without asking: on start, then every 15 minutes. Never opens a popup.
  let quietSyncing = false;
  function quietCalendarSync() {
    if (!window.ZM?.ready || quietSyncing || !getCachedGoogleToken() || Date.now() - lastCalendarSync < 14 * 60000) return;
    quietSyncing = true;
    syncGoogleCalendar(true).then(() => window.ZMCalendar?.refresh?.(), () => {}).finally(() => { quietSyncing = false; });
  }
  let quietSyncTimer = 0;
  function bootCalendarModule() {
    preloadGoogleGis();
    quietCalendarSync();
    if (!quietSyncTimer) quietSyncTimer = setInterval(quietCalendarSync, 15 * 60000);
    bindZmRenderHook();
    installDomObserver();
    applyAllEnhancements();
    installScrollTopButton();
    checkUpcomingReminders();
  }

  window.addEventListener("zminutes:ready", bootCalendarModule);
  document.addEventListener("click", () => {
    scheduleEnhancements();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootCalendarModule, { once: true });
  } else {
    bootCalendarModule();
  }

  setInterval(checkUpcomingReminders, 30000);
})();

// ---- Copy/Paste Website Links & 1-Click Hover Copy Button in Notes ----
(function installNoteLinkCopyTools() {
  if (window.__zmNoteLinkToolsInstalled) return;
  window.__zmNoteLinkToolsInstalled = true;

  // Pasted URLs become links through Tiptap's Link extension (linkOnPaste);
  // editing the editor DOM directly here bypassed Tiptap and its undo history.

  const copyBtn = document.createElement("button");
  copyBtn.id = "zmQuickCopyLinkBtn";
  copyBtn.type = "button";
  copyBtn.hidden = true;
  copyBtn.textContent = "Copy";
  document.body.append(copyBtn);

  let hoveredHref = "";
  let hideTimer = null;

  function positionCopyBtn(anchor) {
    const rect = anchor.getBoundingClientRect();
    copyBtn.hidden = false;
    const btnWidth = copyBtn.offsetWidth || 54;
    const left = Math.min(window.innerWidth - btnWidth - 8, rect.right + 6);
    const top = Math.max(8, rect.top + (rect.height - 24) / 2);
    copyBtn.style.left = `${Math.max(8, left)}px`;
    copyBtn.style.top = `${top}px`;
  }

  document.addEventListener("mouseover", (ev) => {
    const anchor = ev.target?.closest?.('[contenteditable="true"] a, #noteEditor a, #summaryOutput a');
    if (!anchor || !anchor.href) return;
    clearTimeout(hideTimer);
    hoveredHref = anchor.href;
    copyBtn.textContent = "Copy";
    positionCopyBtn(anchor);
  });

  document.addEventListener("mouseout", (ev) => {
    const anchor = ev.target?.closest?.('[contenteditable="true"] a, #noteEditor a, #summaryOutput a');
    if (!anchor) return;
    if (ev.relatedTarget === copyBtn || copyBtn.contains(ev.relatedTarget)) return;
    hideTimer = setTimeout(() => {
      copyBtn.hidden = true;
    }, 220);
  });

  copyBtn.addEventListener("mouseenter", () => {
    clearTimeout(hideTimer);
  });

  copyBtn.addEventListener("mouseleave", () => {
    hideTimer = setTimeout(() => {
      copyBtn.hidden = true;
    }, 180);
  });

  copyBtn.addEventListener("click", async (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (!hoveredHref) return;
    try {
      await navigator.clipboard.writeText(hoveredHref);
    } catch {
      const tmp = document.createElement("textarea");
      tmp.value = hoveredHref;
      document.body.append(tmp);
      tmp.select();
      document.execCommand("copy");
      tmp.remove();
    }
    copyBtn.textContent = "Copied ✓";
    if (typeof window.ZM?.notice === "function") window.ZM.notice("Copied link to clipboard.");
    setTimeout(() => {
      copyBtn.hidden = true;
    }, 900);
  });

  document.addEventListener("click", (ev) => {
    const a = ev.target?.closest?.('[contenteditable="true"] a, #noteEditor a');
    if (a && (ev.ctrlKey || ev.metaKey)) {
      ev.preventDefault();
      window.open(a.href, "_blank", "noopener,noreferrer");
    }
  });
})();
