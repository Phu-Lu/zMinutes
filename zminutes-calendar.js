/* All-in-One Calendar Integration: Google Calendar API + Outlook/Teams .ics Import + Follow-Up Scheduler */
(() => {
  const A = window.ZM,
    $ = A.$,
    e = A.esc,
    CAL_CACHE_KEY = "zminutes-calendar-events-v1",
    CAL_TOKEN_KEY = "zminutes-gcal-token-v1";

  function loadCachedEvents() {
    const raw = A.safeRead(CAL_CACHE_KEY, []);
    return Array.isArray(raw) ? raw : [];
  }
  function saveCachedEvents(list) {
    try {
      localStorage.setItem(CAL_CACHE_KEY, JSON.stringify(list.slice(0, 50)));
    } catch {}
  }

  // ---- Pure JS .ics (iCalendar) Parser for Outlook / Teams / Google / Apple Invites ----
  function unfoldIcs(raw) {
    return String(raw || "").replace(/\r?\n[ \t]/g, "");
  }
  function decodeIcsText(str) {
    return String(str || "")
      .replace(/\\n/gi, "\n")
      .replace(/\\,/g, ",")
      .replace(/\\;/g, ";")
      .replace(/\\\\/g, "\\")
      .trim();
  }
  function parseIcsDate(val) {
    const clean = String(val || "").replace(/^.*:/, "").trim();
    const m = clean.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
    if (!m) return { date: new Date().toISOString().slice(0, 10), time: "", iso: "" };
    const [, y, mo, d, hh, mm, ss, z] = m;
    if (!hh) return { date: `${y}-${mo}-${d}`, time: "All day", iso: `${y}-${mo}-${d}T09:00:00` };
    const dt = z
      ? new Date(Date.UTC(+y, +mo - 1, +d, +hh, +mm, +(ss || 0)))
      : new Date(+y, +mo - 1, +d, +hh, +mm, +(ss || 0));
    const yyyy = dt.getFullYear(),
      mm2 = String(dt.getMonth() + 1).padStart(2, "0"),
      dd2 = String(dt.getDate()).padStart(2, "0"),
      tStr = dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return { date: `${yyyy}-${mm2}-${dd2}`, time: tStr, iso: dt.toISOString() };
  }
  function extractJoinLink(text, location) {
    const combined = `${location || ""}\n${text || ""}`;
    const urlMatch = combined.match(/https?:\/\/(?:teams\.microsoft\.com|[\w.-]*zoom\.us|meet\.google\.com|[\w.-]*webex\.com)\/[^\s<>"]+/i);
    return urlMatch ? urlMatch[0] : (location || "").trim();
  }
  function extractAgendaLines(desc) {
    if (!desc) return [];
    const cleaned = desc
      .replace(/_{10,}[\s\S]*$/m, "") // Strip Microsoft Teams footer block
      .replace(/https?:\/\/[^\s]+/g, "")
      .split(/\r?\n/)
      .map((l) => l.replace(/^[\s•*\-\d.)]+/, "").trim())
      .filter((l) => l.length >= 4 && l.length <= 160 && !/^(join|meeting id|passcode|dial by|learn more|need help)/i.test(l));
    return [...new Set(cleaned)].slice(0, 10);
  }
  function parseIcs(icsText) {
    const unfolded = unfoldIcs(icsText);
    const blocks = unfolded.split("BEGIN:VEVENT").slice(1);
    const events = [];
    for (const rawBlock of blocks) {
      const block = rawBlock.split("END:VEVENT")[0] || "";
      const lines = block.split(/\r?\n/);
      let uid = "",
        title = "",
        desc = "",
        location = "",
        dtStartRaw = "",
        organizer = "";
      const attendees = [];
      for (const line of lines) {
        if (/^UID[;:]/i.test(line)) uid = line.replace(/^UID[^:]*:/i, "").trim();
        else if (/^SUMMARY[;:]/i.test(line)) title = decodeIcsText(line.replace(/^SUMMARY[^:]*:/i, ""));
        else if (/^DESCRIPTION[;:]/i.test(line)) desc = decodeIcsText(line.replace(/^DESCRIPTION[^:]*:/i, ""));
        else if (/^LOCATION[;:]/i.test(line)) location = decodeIcsText(line.replace(/^LOCATION[^:]*:/i, ""));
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
      const joinLink = extractJoinLink(desc, location);
      const agenda = extractAgendaLines(desc);
      if (title || dtStartRaw) {
        events.push({
          id: uid || crypto.randomUUID(),
          source: "ics",
          title: title || "Calendar Meeting",
          date: parsedDate.date,
          time: parsedDate.time,
          iso: parsedDate.iso,
          context: [joinLink ? `Link/Location: ${joinLink}` : "", desc.slice(0, 400).trim()].filter(Boolean).join("\n"),
          attendees: attendees.slice(0, 20),
          agenda,
        });
      }
    }
    return events;
  }

  // ---- Google Calendar API Fetcher ($0 Free Tier, Reuses Google Client ID) ----
  async function requestGoogleCalendarToken() {
    const clientId =
      $("googleClientId")?.value?.trim() ||
      localStorage.getItem("zminutes-google-client-id") ||
      "";
    if (!clientId) {
      throw new Error("Add your Google OAuth Client ID in Settings first, or use 'Import .ics' for instant offline import.");
    }
    if (!window.google?.accounts?.oauth2) {
      await new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "https://accounts.google.com/gsi/client";
        s.onload = resolve;
        s.onerror = () => reject(new Error("Could not load Google Sign-In script."));
        document.head.append(s);
      });
    }
    return new Promise((resolve, reject) => {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: "https://www.googleapis.com/auth/calendar.readonly",
        callback: (resp) => {
          if (resp?.error) return reject(new Error("Google Calendar auth failed: " + resp.error));
          if (resp?.access_token) {
            try {
              sessionStorage.setItem(CAL_TOKEN_KEY, resp.access_token);
            } catch {}
            resolve(resp.access_token);
          } else reject(new Error("No access token received."));
        },
      });
      client.requestAccessToken({ prompt: "" });
    });
  }

  async function syncGoogleCalendar() {
    const token = await requestGoogleCalendarToken();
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
        maxResults: "20",
      });
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      throw new Error(`Google Calendar API (${res.status}): Make sure Google Calendar API is enabled in your Google Cloud Console.`);
    }
    const data = await res.json();
    const mapped = (data.items || [])
      .filter((item) => item.status !== "cancelled")
      .map((item) => {
        const rawStart = item.start?.dateTime || item.start?.date || "";
        const dt = rawStart ? new Date(rawStart) : new Date();
        const dateStr = item.start?.date || dt.toISOString().slice(0, 10);
        const timeStr = item.start?.dateTime
          ? dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
          : "All day";
        const desc = (item.description || "").replace(/<[^>]+>/g, " ").trim();
        const joinLink = item.hangoutLink || extractJoinLink(desc, item.location || "");
        const attendees = (item.attendees || []).slice(0, 20).map((a) => ({
          name: a.displayName || (a.email || "").split("@")[0] || "Guest",
          role: a.organizer ? "Organizer" : a.email || "Participant",
        }));
        return {
          id: item.id || crypto.randomUUID(),
          source: "gcal",
          title: item.summary || "Untitled Calendar Event",
          date: dateStr,
          time: timeStr,
          iso: dt.toISOString(),
          context: [joinLink ? `Join/Location: ${joinLink}` : "", desc.slice(0, 400)].filter(Boolean).join("\n"),
          attendees,
          agenda: extractAgendaLines(desc),
        };
      });
    const existingIcs = loadCachedEvents().filter((x) => x.source === "ics");
    const merged = [...mapped, ...existingIcs];
    saveCachedEvents(merged);
    renderCalendarWidget();
    A.notice(`Synced ${mapped.length} upcoming event(s) from Google Calendar.`);
  }

  // ---- 1-Click Create & Populate Meeting Note from Calendar Event ----
  async function startMeetingFromEvent(ev) {
    const newBtn = $("newMeetingBtn") || $("homeNewMeetingBtn");
    if (!newBtn) throw new Error("New meeting button not found.");
    newBtn.click();
    await new Promise((r) => setTimeout(r, 120));

    const setField = (id, val) => {
      const el = $(id);
      if (el && val) {
        el.value = val;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
    };
    setField("mTitle", ev.title);
    setField("mDate", ev.date);
    setField("mContext", ev.context);

    // Populate Attendees into People tab
    if (Array.isArray(ev.attendees) && $("personName") && $("addPersonBtn")) {
      for (const att of ev.attendees.slice(0, 15)) {
        $("personName").value = att.name;
        if ($("personRole")) $("personRole").value = att.role || "";
        $("addPersonBtn").click();
      }
    }
    // Populate Agenda items into Agenda tab
    if (Array.isArray(ev.agenda) && $("agendaInput") && $("addAgendaBtn")) {
      for (const item of ev.agenda.slice(0, 10)) {
        $("agendaInput").value = item;
        $("addAgendaBtn").click();
      }
    }
    A.notice(`Loaded "${ev.title}" (${ev.attendees?.length || 0} people, ${ev.agenda?.length || 0} agenda items).`);
  }

  // ---- Home Screen Calendar Widget ----
  function ensureCalendarWidget() {
    const home = $("homeView");
    if (!home) return null;
    let widget = $("zmCalendarWidget");
    if (!widget) {
      widget = document.createElement("section");
      widget.id = "zmCalendarWidget";
      widget.className = "card zm-cal-widget";
      const intro = home.querySelector(".panel-intro");
      if (intro) intro.after(widget);
      else home.prepend(widget);
    }
    return widget;
  }

  function renderCalendarWidget() {
    const widget = ensureCalendarWidget();
    if (!widget) return;
    const events = loadCachedEvents();
    widget.innerHTML =
      `<div class="zm-cal-head"><div><h2>📅 Calendar & Meeting Invites</h2><p class="zm-cal-sub">Import an Outlook/Teams <code>.ics</code> invite or sync upcoming Google Calendar events into a ready-to-record meeting note.</p></div><div class="zm-cal-actions"><label class="secondary zm-cal-ics-btn" title="Import .ics calendar invite from Outlook, Teams, Gmail, or Apple Calendar">📥 Import .ics<input id="zmCalIcsInput" type="file" accept=".ics,text/calendar" hidden></label><button id="zmCalSyncBtn" type="button" class="secondary" title="Sync upcoming meetings from Google Calendar">🔄 Sync Google Calendar</button>${events.length ? `<button id="zmCalClearBtn" type="button" class="link-btn" title="Clear imported list">Clear</button>` : ""}</div></div>` +
      (events.length
        ? `<div class="zm-cal-grid">${events
            .map(
              (ev, idx) =>
                `<article class="zm-cal-card"><div class="zm-cal-card-main"><strong>${e(ev.title)}</strong><small>${e(ev.date)}${ev.time ? " · " + e(ev.time) : ""} · 👥 ${ev.attendees?.length || 0} · 📋 ${ev.agenda?.length || 0} agenda</small></div><div class="zm-cal-card-btns"><button type="button" class="primary zm-cal-start" data-cal-idx="${idx}">Start Note →</button><button type="button" class="link-btn zm-cal-remove" data-cal-rm="${idx}" title="Dismiss">×</button></div></article>`,
            )
            .join("")}</div>`
        : `<p class="zm-cal-empty">No calendar invites queued. Drop an <code>.ics</code> file from Outlook/Teams or click <strong>Sync Google Calendar</strong>.</p>`);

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
        if (parsed.length === 1) {
          await startMeetingFromEvent(parsed[0]);
        } else {
          A.notice(`Imported ${parsed.length} calendar events.`);
        }
      };
    }
    const syncBtn = $("zmCalSyncBtn");
    if (syncBtn) {
      syncBtn.onclick = () => A.run(syncGoogleCalendar);
    }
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
        if (ev) A.run(() => startMeetingFromEvent(ev));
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
  }

  // ---- Outbound Follow-Up Scheduler inside Meeting Editor ----
  function getCurrentMeetingSummary() {
    const title = $("mTitle")?.value?.trim() || "Meeting";
    const date = $("mDate")?.value || new Date().toISOString().slice(0, 10);
    const context = $("mContext")?.value?.trim() || "";
    const recapText = $("recapBox")?.innerText?.trim() || "";
    const noteText = $("noteEditor")?.innerText?.trim() || "";
    const body = [
      `Follow-up from "${title}" (${date})`,
      recapText ? `\n--- RECAP ---\n${recapText.slice(0, 1200)}` : "",
      !recapText && noteText ? `\n--- NOTES ---\n${noteText.slice(0, 1200)}` : "",
      context ? `\n--- CONTEXT ---\n${context}` : "",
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
    const exportRow = document.querySelector("#editorView .export-row, #editorView .editor-head");
    if (!exportRow || $("zmFollowUpMenu")) return;
    const menu = document.createElement("details");
    menu.id = "zmFollowUpMenu";
    menu.className = "mini-menu";
    menu.innerHTML = `<summary title="Schedule follow-up meeting or export to Calendar">📅 Calendar ▾</summary><div class="mini-menu-list"><button type="button" id="zmCalOutGoogle">📅 Google Calendar Follow-up</button><button type="button" id="zmCalOutOutlook">📧 Outlook / Teams Follow-up</button><button type="button" id="zmCalOutIcs">📥 Download Follow-up .ics</button></div>`;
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
        new URLSearchParams({ path: "/calendar/action/compose", rru: "addevent", subject: title, body });
      window.open(url, "_blank", "noopener");
    };
    $("zmCalOutIcs").onclick = () => {
      menu.open = false;
      downloadFollowUpIcs();
    };
  }

  window.addEventListener("zminutes:ready", () => {
    renderCalendarWidget();
    injectEditorFollowUpMenu();
  });
  setTimeout(() => {
    renderCalendarWidget();
    injectEditorFollowUpMenu();
  }, 300);
})();
