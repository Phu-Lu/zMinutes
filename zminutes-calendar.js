/* zMinutes Calendar Integration Module
- Features:
- - Google Calendar OAuth 2.0 Live Sync (upcoming 7 days)
- - Offline .ics (iCalendar) file parser for Outlook, Microsoft Teams, Google, and Apple Calendar
- - Direct 1-click Join button for Microsoft Teams, Zoom, Google Meet, and Webex
- - Automatic Project matching by meeting title keywords
- - Real-time countdown badges & 10-minute / 1-minute in-app + system notifications
- - In-meeting Calendar menu: Add current meeting or schedule follow-up to Google Calendar, Outlook, or .ics
 */
(() => {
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

  let isRenderingWidget = false;
  let showAllEvents = false;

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
  };

  function loadCachedEvents() {
    try {
      const raw = JSON.parse(localStorage.getItem(CAL_CACHE_KEY) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  function saveCachedEvents(list) {
    try {
      const sorted = [...(list || [])].sort((a, b) =>
        String(a.datetimeLocal || a.date || "").localeCompare(String(b.datetimeLocal || b.date || "")),
      );
      localStorage.setItem(CAL_CACHE_KEY, JSON.stringify(sorted.slice(0, 50)));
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

  // ---- Audio Chime for Upcoming Meeting Reminders ----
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

  // ---- Video Call URL & Provider Detection (Teams / Zoom / Meet / Webex) ----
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

  // ---- iCalendar (.ics) Parser ----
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

  // ---- Google Calendar API Sync ----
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

  function clearCachedGoogleToken() {
    try {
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

  async function requestGoogleCalendarToken(forceConsent = false) {
    if (!forceConsent) {
      const cached = getCachedGoogleToken();
      if (cached) return cached;
    }

    const clientId = findGoogleClientId();
    if (!clientId) {
      throw new Error(
        "Chưa có Google OAuth Client ID. Vào Settings → Device & sync để nhập Client ID trước, hoặc dùng nút 'Import .ics'.",
      );
    }

    if (!window.google?.accounts?.oauth2) {
      preloadGoogleGis();
      throw new Error("Đang tải Google Sign-In, bấm Sync lại sau 1 giây.");
    }

    return new Promise((resolve, reject) => {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: "https://www.googleapis.com/auth/calendar.readonly",
        callback: (resp) => {
          if (resp?.error) {
            return reject(new Error("Google Calendar auth failed: " + resp.error));
          }
          if (resp?.access_token) {
            try {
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
                ? "Bạn đã đóng cửa sổ đăng nhập Google."
                : "Trình duyệt chặn popup Google Sign-In. Hãy cho phép popup và thử lại.",
            ),
          );
        },
      });
      client.requestAccessToken({ prompt: forceConsent ? "consent" : "select_account" });
    });
  }

  async function fetchCalendarEventsWithToken(token) {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const nextWeek = new Date(now.getTime() + 7 * 86400000).toISOString();
    const url =
      "https://www.googleapis.com/calendar/v3/calendars/primary/events?" +
      new URLSearchParams({
        timeMin: startOfDay,
        timeMax: nextWeek,
        singleEvents: "true",
        orderBy: "startTime",
        maxResults: "25",
      });
    return fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  }

  async function syncGoogleCalendar() {
    let token = await requestGoogleCalendarToken(false);
    let res = await fetchCalendarEventsWithToken(token);

    if (res.status === 401) {
      clearCachedGoogleToken();
      token = await requestGoogleCalendarToken(true);
      res = await fetchCalendarEventsWithToken(token);
    }

    if (!res.ok) {
      if (res.status === 403) {
        throw new Error(
          "Google Calendar API (403): Hãy bật 'Google Calendar API' trong Google Cloud Console và thêm email của bạn vào Test Users.",
        );
      }
      throw new Error(`Google Calendar API (${res.status}): Không thể tải danh sách sự kiện.`);
    }

    const data = await res.json();
    const mapped = (data.items || [])
      .filter((item) => item.status !== "cancelled")
      .map((item) => {
        const rawStart = item.start?.dateTime || item.start?.date || "";
        const dt = rawStart ? new Date(rawStart) : new Date();
        const yyyy = dt.getFullYear();
        const mm2 = String(dt.getMonth() + 1).padStart(2, "0");
        const dd2 = String(dt.getDate()).padStart(2, "0");
        const hh2 = String(dt.getHours()).padStart(2, "0");
        const min2 = String(dt.getMinutes()).padStart(2, "0");
        const dateStr = item.start?.date || `${yyyy}-${mm2}-${dd2}`;
        const datetimeLocal = item.start?.dateTime
          ? `${yyyy}-${mm2}-${dd2}T${hh2}:${min2}`
          : `${dateStr}T09:00`;
        const timeStr = item.start?.dateTime
          ? dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
          : "All day";
        const desc = (item.description || "").replace(/<[^>]+>/g, " ").trim();
        const join = detectJoinInfo(desc, item.location || "", item.hangoutLink || "");
        const attendees = (item.attendees || []).slice(0, 20).map((a) => ({
          name: a.displayName || (a.email || "").split("@")[0] || "Guest",
          role: a.organizer ? "Organizer" : a.email || "Participant",
        }));
        return {
          id: item.id || crypto.randomUUID(),
          source: "gcal",
          title: item.summary || "Untitled Calendar Event",
          date: dateStr,
          datetimeLocal,
          time: timeStr,
          iso: item.start?.dateTime ? dt.toISOString() : "",
          joinUrl: join.url,
          joinLabel: join.label,
          location: join.url || item.location || "",
          context: [
            join.url
              ? `Meeting Link: ${join.url}`
              : item.location
                ? `Location: ${item.location}`
                : "",
            desc.slice(0, 400),
          ]
            .filter(Boolean)
            .join("\n"),
          attendees,
          agenda: extractAgendaLines(desc),
        };
      });

    const existingIcs = loadCachedEvents().filter((x) => x.source === "ics");
    const merged = [...mapped, ...existingIcs];
    saveCachedEvents(merged);
    window.ZMCalendar?.refresh?.();
    renderCalendarWidget();
    checkUpcomingReminders();
    A.notice(`Synced ${mapped.length} upcoming event(s) from Google Calendar.`);
  }

  // Public, read-only bridge for the global month view. The app data itself
  // remains owned by window.ZM and Google events stay in the existing cache.
  window.ZMCalendar = {
    events: loadCachedEvents,
    refresh: () => window.ZM?.section === "calendar" && window.ZM.renderSection?.(),
    start: (id, join = false) => {
      const event = loadCachedEvents().find((item) => item.id === id);
      if (event) return startMeetingFromEvent(event, join);
    },
  };
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-calendar-event]");
    if (button) A.run(() => window.ZMCalendar.start(button.dataset.calendarEvent));
  });

  // ---- Create & Populate Meeting Note from Calendar Event (Atomic Save) ----
  async function startMeetingFromEvent(ev, openCallToo = false) {
    if (openCallToo && ev.joinUrl) {
      window.open(ev.joinUrl, "_blank", "noopener");
    }

    const zm = window.ZM;
    const model = window.ZMinutesModel;
    if (!zm || !model) {
      throw new Error("Workspace chưa sẵn sàng, thử lại sau giây lát.");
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
      date: ev.datetimeLocal || (ev.date ? `${ev.date}T09:00` : ""),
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

  // ---- Smart Date & Status Formatting ----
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
    const events = loadCachedEvents();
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

  // ---- Mount Calendar Widget below KPI cards inside #appHomeView ----
  function ensureCalendarWidget() {
    if (!document.getElementById("zmCalSelfStyles")) {
      const st = document.createElement("style");
      st.id = "zmCalSelfStyles";
      st.textContent = [
        /* Clean Topbar Polish */
        ".app .topbar{height:52px!important;padding:0 4px!important;background:transparent!important;border-bottom:1px solid rgba(15,23,42,0.06);margin-bottom:8px}",
        ".shell.zm-is-home .topbar #crumbs,.shell.zm-is-home .topbar #newMeetingBtn,.shell:has(#appHomeView:not(.hidden)) .topbar #crumbs,.shell:has(#appHomeView:not(.hidden)) .topbar #newMeetingBtn{display:none!important}",
        ".topbar .crumbs{font-size:13px;color:#64748b}",
        ".topbar .top-actions{display:inline-flex!important;align-items:center!important;gap:6px!important;margin-left:auto}",
        ".topbar #syncBtn{height:32px;padding:0 10px;border-radius:8px;font-size:12.5px;font-weight:600;color:#475569;display:inline-flex;align-items:center;gap:6px}",
        ".topbar #syncBtn:hover{background:rgba(15,23,42,0.05);color:#0f172a}",
        ".topbar #syncTopStatus:not([hidden]){display:inline-flex!important;align-items:center;gap:6px;height:26px;padding:0 10px;border-radius:999px;background:#fef3c7;color:#92400e;font-size:11.5px;font-weight:600;letter-spacing:0}",
        ".topbar #syncTopStatus:not([hidden])::before{content:'';width:6px;height:6px;border-radius:50%;background:#f59e0b}",
        ".topbar #newMeetingBtn{height:32px;padding:0 12px;border-radius:8px;font-size:12.5px;box-shadow:none;display:inline-flex;align-items:center;gap:5px}",
        ".topbar .top-more>summary{list-style:none;width:32px;height:32px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;color:#475569;cursor:pointer}",
        ".topbar .top-more>summary:hover{background:rgba(15,23,42,0.05);color:#0f172a}",

        /* Sleek Linear/Notion Agenda Widget */
        "#zmCalendarWidget.zm-cal-widget{width:100%;box-sizing:border-box;margin:20px 0 24px;padding:0;border-radius:14px;background:#fff;border:1px solid #e2e8f0;box-shadow:0 1px 3px rgba(15,23,42,0.03);overflow:hidden}",
        "#zmCalendarWidget .zm-cal-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 16px;background:#fafbfc;border-bottom:1px solid #e2e8f0}",
        "#zmCalendarWidget .zm-cal-title-wrap{display:inline-flex;align-items:center;gap:8px;color:#0f172a}",
        "#zmCalendarWidget .zm-cal-title-wrap svg{color:#64748b;flex-shrink:0}",
        "#zmCalendarWidget .zm-cal-head h2{margin:0;font-size:14.5px;font-weight:700;letter-spacing:-0.01em;color:#0f172a}",
        "#zmCalendarWidget .zm-cal-count{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:#eef2ff;color:#4f46e5;font-size:11.5px;font-weight:700}",
        "#zmCalendarWidget .zm-cal-actions{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}",
        "#zmCalendarWidget .zm-cal-tool-btn{height:30px;padding:0 10px;border-radius:8px;border:1px solid #e2e8f0;background:#fff;color:#334155;font-size:12.5px;font-weight:600;display:inline-flex;align-items:center;gap:6px;cursor:pointer;transition:background .15s,border-color .15s}",
        "#zmCalendarWidget .zm-cal-tool-btn:hover{background:#f1f5f9;border-color:#cbd5e1;color:#0f172a}",
        "#zmCalendarWidget .zm-cal-tool-btn.is-alert-on{color:#15803d;background:#f0fdf4;border-color:#bbf7d0}",
        "#zmCalendarWidget .zm-cal-clear-btn{height:30px;padding:0 8px;font-size:12px;color:#64748b}",
        "#zmCalendarWidget .zm-cal-clear-btn:hover{color:#dc2626}",

        /* Single-Row Agenda List */
        "#zmCalendarWidget .zm-cal-list{display:flex;flex-direction:column}",
        "#zmCalendarWidget .zm-cal-row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:10px 16px;border-bottom:1px solid #f1f5f9;transition:background .12s;flex-wrap:wrap}",
        "#zmCalendarWidget .zm-cal-row:last-child{border-bottom:none}",
        "#zmCalendarWidget .zm-cal-row:hover{background:#f8fafc}",
        "#zmCalendarWidget .zm-cal-row.is-urgent{background:#fafaff}",
        "#zmCalendarWidget .zm-cal-row-left{display:flex;align-items:center;gap:14px;min-width:0;flex:1;flex-wrap:wrap}",
        "#zmCalendarWidget .zm-cal-when{min-width:136px;font-size:12.5px;font-weight:600;color:#475569;font-variant-numeric:tabular-nums;white-space:nowrap}",
        "#zmCalendarWidget .zm-cal-when.is-today{color:#4f46e5}",
        "#zmCalendarWidget .zm-cal-info{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap}",
        "#zmCalendarWidget .zm-cal-ev-title{font-size:13.5px;font-weight:650;color:#0f172a}",
        "#zmCalendarWidget .zm-cal-meta{font-size:12px;color:#94a3b8;white-space:nowrap}",
        "#zmCalendarWidget .zm-cal-row-btns{display:inline-flex;align-items:center;gap:6px;flex-shrink:0;margin-left:auto}",
        "#zmCalendarWidget .zm-cal-join-btn{height:30px;padding:0 10px;border-radius:8px;background:#eef2ff;color:#4f46e5;font-size:12px;font-weight:600;text-decoration:none;display:inline-flex;align-items:center;gap:5px}",
        "#zmCalendarWidget .zm-cal-join-btn:hover{background:#e0e7ff}",
        "#zmCalendarWidget .zm-cal-start{height:30px;padding:0 11px;border-radius:8px;font-size:12px;font-weight:600;box-shadow:none}",
        "#zmCalendarWidget .zm-cal-remove{width:26px;height:26px;border-radius:6px;display:inline-flex;align-items:center;justify-content:center;color:#94a3b8;opacity:0.35;text-decoration:none;font-size:16px;line-height:1;transition:opacity .15s,background .15s,color .15s}",
        "#zmCalendarWidget .zm-cal-row:hover .zm-cal-remove{opacity:1}",
        "#zmCalendarWidget .zm-cal-remove:hover{background:#fee2e2;color:#dc2626}",
        "#zmCalendarWidget .zm-cal-more-bar{padding:8px 16px;background:#fafbfc;border-top:1px solid #f1f5f9;text-align:center}",
        "#zmCalendarWidget .zm-cal-more-btn{font-size:12px;font-weight:600;color:#4f46e5;background:none;border:0;cursor:pointer;padding:2px 8px}",
        "#zmCalendarWidget .zm-cal-more-btn:hover{text-decoration:underline}",
        "#zmCalendarWidget .zm-cal-empty{margin:0;padding:16px;font-size:13px;color:#64748b}",

        /* Status Badges */
        ".zm-cal-badge{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;background:#eef2ff;color:#4f46e5}",
        ".zm-cal-badge.live{background:#dcfce7;color:#15803d}",
        ".zm-live-dot{width:6px;height:6px;border-radius:50%;background:#16a34a;display:inline-block}",
        ".zm-cal-badge.soon{background:#fee2e2;color:#b91c1c}",
        ".zm-cal-badge.upcoming{background:#fef3c7;color:#b45309}",
        ".zm-cal-badge.past{background:#f1f5f9;color:#64748b}",

        /* In-Meeting Header Calendar Dropdown (opens downward cleanly) */
        "#zmFollowUpMenu{position:relative;display:inline-block}",
        "#zmFollowUpMenu>summary{list-style:none;cursor:pointer;user-select:none}",
        "#zmFollowUpMenu>summary::-webkit-details-marker{display:none}",
        "#zmFollowUpMenu .zm-cal-drop{position:absolute;right:0;top:calc(100% + 6px);min-width:225px;padding:6px;border-radius:12px;background:#fff;border:1px solid #e2e8f0;box-shadow:0 10px 28px rgba(15,23,42,0.14);z-index:1200;display:grid;gap:2px}",
        "#zmFollowUpMenu:not([open]) .zm-cal-drop{display:none}",
        "#zmFollowUpMenu .zm-cal-drop-label{padding:4px 10px 2px;font-size:10.5px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#94a3b8}",
        "#zmFollowUpMenu .zm-cal-drop button{width:100%;text-align:left;justify-content:flex-start;padding:7px 10px;border-radius:8px;font-size:12.5px;font-weight:500;color:#1e293b}",
        "#zmFollowUpMenu .zm-cal-drop button:hover{background:#f1f5f9;color:#0f172a}",
        "#zmFollowUpMenu .zm-cal-drop hr{border:0;border-top:1px solid #f1f5f9;margin:4px 0}",

        /* Bottom-Right Reminder Toast */
        ".zm-cal-reminder-banner{position:fixed;right:18px;bottom:18px;z-index:9999;max-width:420px;padding:14px 16px;border-radius:14px;background:#0f172a;color:#fff;box-shadow:0 14px 34px rgba(15,23,42,0.28);display:flex;flex-direction:column;gap:10px}",
        ".zm-cal-reminder-banner[hidden]{display:none}",
        ".zm-rem-text{display:grid;gap:3px;font-size:13.5px}",
        ".zm-rem-text span{font-size:12px;color:#94a3b8}",
        ".zm-rem-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}",
        ".zm-rem-join{display:inline-flex;align-items:center;gap:5px}",
      ].join("");
      document.head.append(st);
    }

    const home = document.getElementById("appHomeView");
    const shell = document.querySelector("main.shell");
    const visible = isViewVisible(home);
    if (shell) shell.classList.toggle("zm-is-home", visible);
    if (!home) return null;

    let widget = document.getElementById("zmCalendarWidget");
    if (!widget) {
      widget = document.createElement("section");
      widget.id = "zmCalendarWidget";
      widget.className = "zm-cal-widget";
    }

    // Đặt ngay dưới hàng 4 thẻ KPI trong #appHomeView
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
      const allEvents = loadCachedEvents();
      const visibleEvents = showAllEvents ? allEvents : allEvents.slice(0, 4);
      const isAlertOn = alertsEnabled();

      widget.innerHTML =
        `<div class="zm-cal-head">` +
        `<div class="zm-cal-title-wrap">${ICONS.calendar}<h2>Upcoming schedule</h2>${allEvents.length ? `<span class="zm-cal-count">${allEvents.length}</span>` : ""}</div>` +
        `<div class="zm-cal-actions">` +
        `<button id="zmCalAlertBtn" type="button" class="zm-cal-tool-btn ${isAlertOn ? "is-alert-on" : ""}" title="Toggle 10-minute and 1-minute meeting reminders">${isAlertOn ? ICONS.bell + " Alerts on" : ICONS.bellOff + " Alerts off"}</button>` +
        `<label class="zm-cal-tool-btn" title="Import .ics calendar invite from Outlook, Teams, Gmail, or Apple Calendar">${ICONS.upload} Import .ics<input id="zmCalIcsInput" type="file" accept=".ics,text/calendar" hidden></label>` +
        `<button id="zmCalSyncBtn" type="button" class="zm-cal-tool-btn" title="Sync upcoming meetings from Google Calendar">${ICONS.sync} Sync</button>` +
        `${allEvents.length ? `<button id="zmCalClearBtn" type="button" class="link-btn zm-cal-clear-btn" title="Clear schedule list">Clear</button>` : ""}` +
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
                  `<button type="button" class="${urgent ? "primary" : "secondary"} zm-cal-start" data-cal-idx="${idx}">Start Note →</button>` +
                  `<button type="button" class="link-btn zm-cal-remove" data-cal-rm="${idx}" title="Dismiss">×</button>` +
                  `</div></div>`
                );
              })
              .join("")}</div>` +
            (allEvents.length > 4
              ? `<div class="zm-cal-more-bar"><button type="button" id="zmCalExpandBtn" class="zm-cal-more-btn">${showAllEvents ? "Show less" : `Show all ${allEvents.length} events`}</button></div>`
              : "")
          : `<p class="zm-cal-empty">No upcoming invites queued. Import an <code>.ics</code> file or click <strong>Sync</strong> to pull from Google Calendar.</p>`);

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

      widget.querySelectorAll("[data-cal-idx]").forEach((btn) => {
        btn.onclick = () => {
          const ev = loadCachedEvents()[Number(btn.dataset.calIdx)];
          if (ev) A.run(() => startMeetingFromEvent(ev, false));
        };
      });

      widget.querySelectorAll("[data-cal-rm]").forEach((btn) => {
        btn.onclick = () => {
          const list = loadCachedEvents();
          list.splice(Number(btn.dataset.calRm), 1);
          saveCachedEvents(list);
          renderCalendarWidget();
        };
      });
    } finally {
      isRenderingWidget = false;
    }
  }

  // ---- In-Meeting Calendar Export & Follow-Up Scheduler ----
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
    const end = new Date(start.getTime() + 3600000);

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
    headerStatus.append(menu);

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

  function watchViewsAndMount() {
    const home = $("appHomeView");
    if (home && !home.dataset.calAttrWatched) {
      home.dataset.calAttrWatched = "1";
      const attrObs = new MutationObserver(() => {
        if (isRenderingWidget) return;
        const w = ensureCalendarWidget();
        if (w && !w.firstChild) renderCalendarWidget();
      });
      attrObs.observe(home, {
        attributes: true,
        attributeFilter: ["class", "hidden", "style"],
        childList: true,
      });
    }

    const shell = document.querySelector("main.shell");
    if (shell && !shell.dataset.calShellWatched) {
      shell.dataset.calShellWatched = "1";
      const shellObs = new MutationObserver(() => {
        if (!isRenderingWidget) {
          const w = ensureCalendarWidget();
          if (w && !w.firstChild) renderCalendarWidget();
          injectEditorFollowUpMenu();
        }
      });
      shellObs.observe(shell, { childList: true });
    }
  }

  function bootCalendarModule() {
    preloadGoogleGis();
    watchViewsAndMount();
    renderCalendarWidget();
    injectEditorFollowUpMenu();
    checkUpcomingReminders();
  }

  $("appHomeNav")?.addEventListener("click", () => setTimeout(bootCalendarModule, 50));
  $("backBtn")?.addEventListener("click", () => setTimeout(bootCalendarModule, 50));
  window.addEventListener("hashchange", () => setTimeout(bootCalendarModule, 50));
  window.addEventListener("zminutes:ready", bootCalendarModule);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootCalendarModule, { once: true });
  } else {
    bootCalendarModule();
  }

  setTimeout(bootCalendarModule, 400);

  const bootPoll = setInterval(() => {
    bootCalendarModule();
    if (window.ZM?.ready && $("zmCalendarWidget")?.firstChild) {
      clearInterval(bootPoll);
    }
  }, 300);

  setInterval(() => {
    const w = ensureCalendarWidget();
    if (w && !w.firstChild) renderCalendarWidget();
    injectEditorFollowUpMenu();
  }, 1000);

  setInterval(checkUpcomingReminders, 30000);
})();
// ---- Copy/Paste Website Links & 1-Click Hover Copy Button in Notes ----
  (function installNoteLinkCopyTools() {
    if (window.__zmNoteLinkToolsInstalled) return;
    window.__zmNoteLinkToolsInstalled = true;

    if (!document.getElementById("zmLinkFixStyle")) {
      const style = document.createElement("style");
      style.id = "zmLinkFixStyle";
      style.textContent = `
        [contenteditable="true"],
        [contenteditable="true"] *,
        #noteEditor,
        #noteEditor *,
        #summaryOutput,
        #summaryOutput * {
          -webkit-user-select: text !important;
          user-select: text !important;
        }
        [contenteditable="true"] a,
        #noteEditor a,
        #summaryOutput a {
          color: #4f46e5;
          text-decoration: underline;
          cursor: pointer;
        }
        #zmQuickCopyLinkBtn {
          position: fixed;
          z-index: 10000;
          height: 24px;
          padding: 0 8px;
          border-radius: 6px;
          border: 1px solid #cbd5e1;
          background: #0f172a;
          color: #ffffff;
          font-size: 11.5px;
          font-weight: 600;
          line-height: 22px;
          box-shadow: 0 4px 12px rgba(15, 23, 42, 0.18);
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          transition: opacity 0.12s ease, transform 0.12s ease;
        }
        #zmQuickCopyLinkBtn[hidden] {
          display: none;
        }
        #zmQuickCopyLinkBtn:hover {
          background: #312e81;
          border-color: #4f46e5;
        }
      `;
      document.head.append(style);
    }

    // 1. Giữ nguyên định dạng thẻ <a> khi dán URL vào Note
    document.addEventListener(
      "paste",
      (ev) => {
        const target = ev.target?.closest?.('[contenteditable="true"]');
        if (!target) return;

        const text = (ev.clipboardData || window.clipboardData)?.getData("text/plain") || "";
        const trimmed = text.trim();
        if (!/^https?:\/\/[^\s]+$/i.test(trimmed)) return;

        ev.preventDefault();
        ev.stopImmediatePropagation();

        const sel = window.getSelection();
        if (!sel || !sel.rangeCount) return;
        const range = sel.getRangeAt(0);
        range.deleteContents();

        const link = document.createElement("a");
        link.href = trimmed;
        link.textContent = trimmed;
        link.target = "_blank";
        link.rel = "noopener noreferrer";

        const space = document.createTextNode("\u00A0");
        range.insertNode(space);
        range.insertNode(link);

        range.setStartAfter(space);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);

        target.dispatchEvent(new Event("input", { bubbles: true }));
      },
      true,
    );

    // 2. Nút Copy nổi bên cạnh link khi di chuột vào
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
      A.notice("Copied link to clipboard.");
      setTimeout(() => {
        copyBtn.hidden = true;
      }, 900);
    });

    // 3. Giữ Ctrl / Cmd + Click vào link để mở tab mới
    document.addEventListener("click", (ev) => {
      const a = ev.target?.closest?.('[contenteditable="true"] a, #noteEditor a');
      if (a && (ev.ctrlKey || ev.metaKey)) {
        ev.preventDefault();
        window.open(a.href, "_blank", "noopener,noreferrer");
      }
    });
  })();
