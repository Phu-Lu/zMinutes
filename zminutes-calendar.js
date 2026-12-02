/* zMinutes Calendar Integration Module
 * Features:
 * - Google Calendar OAuth 2.0 Live Sync (upcoming 7 days)
 * - Offline .ics (iCalendar) file parser for Outlook, Microsoft Teams, Google, and Apple Calendar
 * - Direct 1-click Join button for Microsoft Teams, Zoom, Google Meet, and Webex
 * - Automatic Project matching by meeting title keywords
 * - Real-time countdown badges & 10-minute / 1-minute in-app + system notifications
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
      await new Promise((resolve, reject) => {
        const existing = document.querySelector('script[src*="accounts.google.com/gsi/client"]');
        if (existing) {
          existing.addEventListener("load", resolve, { once: true });
          existing.addEventListener("error", () => reject(new Error("Could not load Google Sign-In script.")), { once: true });
          return;
        }
        const s = document.createElement("script");
        s.src = "https://accounts.google.com/gsi/client";
        s.async = true;
        s.onload = resolve;
        s.onerror = () => reject(new Error("Could not load Google Sign-In script."));
        document.head.append(s);
      });
    }

    const runTokenRequest = (promptMode) =>
      new Promise((resolve, reject) => {
        const client = google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: "https://www.googleapis.com/auth/calendar.readonly",
          callback: (resp) => {
            if (resp?.error) {
              const err = new Error("Google Calendar auth failed: " + resp.error);
              err.oauthCode = resp.error;
              return reject(err);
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
        client.requestAccessToken({ prompt: promptMode });
      });

    if (forceConsent) {
      return runTokenRequest("consent");
    }

    try {
      return await runTokenRequest("");
    } catch (err) {
      if (
        err?.oauthCode === "consent_required" ||
        err?.oauthCode === "interaction_required" ||
        err?.oauthCode === "login_required"
      ) {
        return runTokenRequest("consent");
      }
      throw err;
    }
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
    renderCalendarWidget();
    checkUpcomingReminders();
    A.notice(`Synced ${mapped.length} upcoming event(s) from Google Calendar.`);
  }

  // ---- Create & Populate Meeting Note from Calendar Event ----
  async function startMeetingFromEvent(ev, openCallToo = false) {
    if (openCallToo && ev.joinUrl) {
      window.open(ev.joinUrl, "_blank", "noopener");
    }
    const titleLower = String(ev.title || "").toLocaleLowerCase();
    const projBtns = [...document.querySelectorAll("#projectList [data-project-id]")];
    const matchedProj = projBtns.find((btn) => {
      const pid = btn.dataset.projectId;
      const name = btn.textContent?.trim().toLocaleLowerCase() || "";
      return pid && pid !== "inbox" && name.length >= 3 && titleLower.includes(name);
    });
    if (matchedProj) {
      matchedProj.click();
      await new Promise((r) => setTimeout(r, 80));
    }

    const newBtn = $("newMeetingBtn") || $("heroNewBtn");
    if (newBtn) {
      newBtn.click();
      await new Promise((r) => setTimeout(r, 80));
    }
    const dialog = $("newMeetingDialog");
    const newTitle = $("newTitle");
    const newDate = $("newDate");
    const newForm = $("newMeetingForm");
    if (newTitle && newForm && (dialog?.open || !$("titleInput")?.offsetParent)) {
      newTitle.value = ev.title || "Calendar Meeting";
      if (newDate && (ev.datetimeLocal || ev.date)) {
        newDate.value = ev.datetimeLocal || `${ev.date}T09:00`;
      }
      if (newForm.requestSubmit) newForm.requestSubmit();
      else newForm.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
      await new Promise((r) => setTimeout(r, 180));
    }

    const setField = (id, val) => {
      const el = $(id);
      if (el && val) {
        el.value = val;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
    };
    setField("titleInput", ev.title);
    setField("dateInput", ev.datetimeLocal || (ev.date ? `${ev.date}T09:00` : ""));
    setField("locationInput", ev.joinUrl || ev.location || "");

    const sForm = $("stakeholderForm");
    const sName = $("stakeholderName");
    const sRole = $("stakeholderRole");
    if (Array.isArray(ev.attendees) && sForm && sName) {
      for (const att of ev.attendees.slice(0, 15)) {
        sName.value = att.name;
        if (sRole) sRole.value = att.role || "";
        sForm.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
      }
    }

    const aForm = $("agendaForm");
    const aInput = $("agendaInput");
    if (Array.isArray(ev.agenda) && aForm && aInput) {
      for (const item of ev.agenda.slice(0, 10)) {
        aInput.value = item;
        aForm.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
      }
    }

    A.notice(
      `Loaded "${ev.title}" (${ev.attendees?.length || 0} people, ${ev.agenda?.length || 0} agenda items).`,
    );
  }

  // ---- Countdown Badges & Reminders ----
  function getCountdownBadge(ev) {
    if (!ev.iso) return "";
    const startMs = new Date(ev.iso).getTime();
    if (Number.isNaN(startMs)) return "";
    const diffMin = Math.round((startMs - Date.now()) / 60000);
    if (diffMin < -60) return '<span class="zm-cal-badge past">Ended</span>';
    if (diffMin <= 0 && diffMin >= -60) {
      return '<span class="zm-cal-badge live">🟢 Live now</span>';
    }
    if (diffMin <= 15) {
      return `<span class="zm-cal-badge soon">🔴 In ${diffMin}m</span>`;
    }
    if (diffMin <= 180) {
      const h = Math.floor(diffMin / 60);
      const m = diffMin % 60;
      return `<span class="zm-cal-badge upcoming">⏳ In ${h ? h + "h " : ""}${m}m</span>`;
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
    const label = diffMin <= 1 ? "Starting now!" : `Starting in ${diffMin} min`;
    const joinInfo = ev.joinUrl
      ? { url: ev.joinUrl, label: ev.joinLabel || "Join Call" }
      : detectJoinInfo(ev.context, ev.location || "", "");
    banner.innerHTML =
      `<div class="zm-rem-text"><strong>🔔 ${e(label)}: ${e(ev.title)}</strong><span>${e(ev.time || "")} · 👥 ${ev.attendees?.length || 0} attendees</span></div>` +
      `<div class="zm-rem-actions">${joinInfo.url ? `<button type="button" class="secondary zm-rem-join" id="zmRemJoinStartBtn">📹 ${e(joinInfo.label)} & Note</button>` : ""}<button type="button" class="primary" id="zmRemStartBtn">Start Note →</button><button type="button" class="link-btn" id="zmRemDismissBtn">Dismiss</button></div>`;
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
            ? `🟢 Meeting starting now: ${ev.title}`
            : `⏰ Meeting in ${diffMin} min: ${ev.title}`,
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

  // ---- Mount Calendar Widget above #appHomeView ----
  function ensureCalendarWidget() {
    if (!document.getElementById("zmCalSelfStyles")) {
      const st = document.createElement("style");
      st.id = "zmCalSelfStyles";
      st.textContent = [
        ".zm-cal-widget{width:min(100%,var(--content-max,1120px));box-sizing:border-box;margin:16px auto;padding:18px 22px;border-radius:16px;background:#fff;border:1px solid rgba(115,96,242,0.18);box-shadow:0 6px 20px rgba(15,23,42,0.04)}",
        ".zm-cal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:12px}",
        ".zm-cal-head h2{margin:0;font-size:18px;font-weight:750;color:#0f172a}",
        ".zm-cal-sub{margin:4px 0 0;font-size:13px;color:#64748b}",
        ".zm-cal-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}",
        ".zm-cal-ics-btn{cursor:pointer;display:inline-flex;align-items:center}",
        ".zm-cal-grid{display:grid;gap:10px;margin-top:10px}",
        ".zm-cal-card{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;flex-wrap:wrap}",
        ".zm-cal-card-main{display:grid;gap:4px;min-width:0}",
        ".zm-cal-card-main small{color:#64748b}",
        ".zm-cal-title-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}",
        ".zm-cal-card-btns{display:flex;align-items:center;gap:8px;flex-shrink:0}",
        ".zm-cal-join-btn{text-decoration:none;display:inline-flex;align-items:center}",
        ".zm-cal-empty{margin:4px 0 0;font-size:13.5px;color:#64748b}",
        ".zm-cal-badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:600;background:#eef2ff;color:#4f46e5}",
        ".zm-cal-badge.live{background:#dcfce7;color:#15803d}",
        ".zm-cal-badge.soon{background:#fee2e2;color:#b91c1c}",
        ".zm-cal-badge.upcoming{background:#fef3c7;color:#b45309}",
        ".zm-cal-badge.past{background:#f1f5f9;color:#64748b}",
        ".zm-cal-reminder-banner{position:fixed;right:18px;bottom:18px;z-index:9999;max-width:440px;padding:14px 16px;border-radius:14px;background:#0f172a;color:#fff;box-shadow:0 14px 34px rgba(15,23,42,0.28);display:flex;flex-direction:column;gap:10px}",
        ".zm-cal-reminder-banner[hidden]{display:none}",
        ".zm-rem-text{display:grid;gap:3px;font-size:13.5px}",
        ".zm-rem-text span{font-size:12.5px;color:#cbd5e1}",
        ".zm-rem-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}",
      ].join("");
      document.head.append(st);
    }

    const home = document.getElementById("appHomeView");
    if (!home) return null;

    let widget = document.getElementById("zmCalendarWidget");
    if (!widget) {
      widget = document.createElement("section");
      widget.id = "zmCalendarWidget";
      widget.className = "card zm-cal-widget";
    }

    if (widget.nextElementSibling !== home) {
      home.before(widget);
    }

    const visible = isViewVisible(home);
    widget.hidden = !visible;
    widget.style.display = visible ? "" : "none";
    return widget;
  }

  function renderCalendarWidget() {
    if (isRenderingWidget) return;
    isRenderingWidget = true;
    try {
      const widget = ensureCalendarWidget();
      if (!widget) return;
      const events = loadCachedEvents();
      const isAlertOn = alertsEnabled();
      widget.innerHTML =
        `<div class="zm-cal-head"><div><h2>📅 Calendar & Meeting Invites</h2><p class="zm-cal-sub">Import an Outlook/Teams <code>.ics</code> invite or sync upcoming Google Calendar events with 1-click Join & Note.</p></div><div class="zm-cal-actions"><button id="zmCalAlertBtn" type="button" class="secondary ${isAlertOn ? "is-alert-on" : ""}" title="Toggle 10-minute and 1-minute meeting reminders with sound & desktop notifications">${isAlertOn ? "🔔 Alerts: On" : "🔕 Alerts: Off"}</button><label class="secondary zm-cal-ics-btn" title="Import .ics calendar invite from Outlook, Teams, Gmail, or Apple Calendar">📥 Import .ics<input id="zmCalIcsInput" type="file" accept=".ics,text/calendar" hidden></label><button id="zmCalSyncBtn" type="button" class="secondary" title="Sync upcoming meetings from Google Calendar">🔄 Sync Google Calendar</button>${events.length ? `<button id="zmCalClearBtn" type="button" class="link-btn" title="Clear imported list">Clear</button>` : ""}</div></div>` +
        (events.length
          ? `<div class="zm-cal-grid">${events
              .map((ev, idx) => {
                const joinInfo = ev.joinUrl
                  ? { url: ev.joinUrl, label: ev.joinLabel || "Join Call" }
                  : detectJoinInfo(ev.context, ev.location || "", "");
                return `<article class="zm-cal-card"><div class="zm-cal-card-main"><div class="zm-cal-title-row"><strong>${e(ev.title)}</strong>${getCountdownBadge(ev)}</div><small>${e(ev.date)}${ev.time ? " · " + e(ev.time) : ""} · 👥 ${ev.attendees?.length || 0} · 📋 ${ev.agenda?.length || 0} agenda</small></div><div class="zm-cal-card-btns">${joinInfo.url ? `<a class="secondary zm-cal-join-btn" href="${e(joinInfo.url)}" target="_blank" rel="noopener" title="Open ${e(joinInfo.label)} in a new tab">📹 ${e(joinInfo.label)}</a>` : ""}<button type="button" class="primary zm-cal-start" data-cal-idx="${idx}">Start Note →</button><button type="button" class="link-btn zm-cal-remove" data-cal-rm="${idx}" title="Dismiss">×</button></div></article>`;
              })
              .join("")}</div>`
          : `<p class="zm-cal-empty">No calendar invites queued. Drop an <code>.ics</code> file from Outlook/Teams or click <strong>Sync Google Calendar</strong>.</p>`);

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
          saveCachedEvents([]);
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

  // ---- Outbound Follow-Up Scheduler inside Meeting Editor ----
  function getCurrentMeetingSummary() {
    const title = $("titleInput")?.value?.trim() || "Meeting";
    const date = ($("dateInput")?.value || new Date().toISOString()).slice(0, 10);
    const location = $("locationInput")?.value?.trim() || "";
    const recapText = $("summaryOutput")?.innerText?.trim() || "";
    const noteText = $("noteEditor")?.innerText?.trim() || "";
    const body = [
      `Follow-up from "${title}" (${date})`,
      location ? `Location/Link: ${location}` : "",
      recapText && !recapText.includes("No recap yet")
        ? `\n--- RECAP ---\n${recapText.slice(0, 1200)}`
        : "",
      noteText ? `\n--- NOTES ---\n${noteText.slice(0, 1200)}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    return { title: `Follow-up: ${title}`, date, body };
  }

  function downloadFollowUpIcs() {
    const { title, body } = getCurrentMeetingSummary();
    const start = new Date(Date.now() + 86400000);
    start.setHours(10, 0, 0, 0);
    const end = new Date(start.getTime() + 3600000);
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
      `DESCRIPTION:${body.replace(/\r?\n/g, "\\n")}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${title.replace(/[^a-z0-9-_]+/gi, "_")}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  function injectEditorFollowUpMenu() {
    const exportRow = document.querySelector(
      "#editorView .export-row, #editorView .meeting-header .status",
    );
    if (!exportRow || $("zmFollowUpMenu")) return;
    const menu = document.createElement("details");
    menu.id = "zmFollowUpMenu";
    menu.className = "mini-menu menu-up";
    menu.innerHTML = `<summary class="secondary" title="Schedule follow-up meeting or export to Calendar">📅 Calendar ▾</summary><div class="mini-menu-list"><button type="button" class="ghost" id="zmCalOutGoogle">📅 Google Calendar Follow-up</button><button type="button" class="ghost" id="zmCalOutOutlook">📧 Outlook / Teams Follow-up</button><button type="button" class="ghost" id="zmCalOutIcs">📥 Download Follow-up .ics</button></div>`;
    exportRow.append(menu);

    $("zmCalOutGoogle").onclick = () => {
      menu.open = false;
      const { title, body } = getCurrentMeetingSummary();
      const url =
        "https://calendar.google.com/calendar/render?" +
        new URLSearchParams({ action: "TEMPLATE", text: title, details: body });
      window.open(url, "_blank", "noopener");
    };
    $("zmCalOutOutlook").onclick = () => {
      menu.open = false;
      const { title, body } = getCurrentMeetingSummary();
      const url =
        "https://outlook.office.com/calendar/0/deeplink/compose?" +
        new URLSearchParams({
          path: "/calendar/action/compose",
          rru: "addevent",
          subject: title,
          body,
        });
      window.open(url, "_blank", "noopener");
    };
    $("zmCalOutIcs").onclick = () => {
      menu.open = false;
      downloadFollowUpIcs();
    };
  }

  function watchViewsAndMount() {
    const home = $("appHomeView");
    if (home && !home.dataset.calAttrWatched) {
      home.dataset.calAttrWatched = "1";
      const attrObs = new MutationObserver(() => {
        const w = ensureCalendarWidget();
        if (w && !w.firstChild) renderCalendarWidget();
      });
      attrObs.observe(home, { attributes: true, attributeFilter: ["class", "hidden", "style"] });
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
