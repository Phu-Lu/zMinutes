// Action items from an AI recap → reviewable task suggestions, plus a clean
// text version of the recap for Teams / Zalo / email. The pure helpers are
// shared with the Node tests (tests/actions.test.js); the browser part draws
// the review sheet in Recap and the share buttons.
((root, factory) => {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ZMActions = api;
})(typeof self !== "undefined" ? self : globalThis, () => {
  const MARKER = "ACTION_ITEMS_JSON:";
  // Appended to every recap prompt (all providers, including the offline model).
  const PROMPT =
    "\nAfter the HTML, on its own line, write " + MARKER + " followed by a JSON array of the action items " +
    'agreed in the meeting: [{"title":"what to do","owner":"person or empty","due":"YYYY-MM-DD or empty"}]. ' +
    "Resolve relative dates (e.g. Friday, next week) against the meeting date. Use [] when there are none. " +
    "Keep the meeting language. Nothing after the JSON.";

  const fold = (s) =>
    String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
      .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const clean = (s, max) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  function isoDate(value) {
    const v = String(value || "").trim();
    let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (!m) {
      const d = v.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/); // dd/mm/yyyy (Vietnamese order)
      if (d) m = [0, d[3], d[2], d[1]];
    }
    if (!m) return "";
    const [y, mo, da] = [+m[1], +m[2], +m[3]];
    const date = new Date(Date.UTC(y, mo - 1, da));
    if (date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== da) return "";
    return `${y}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
  }
  function normalizeItems(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    return list
      .map((x) => (typeof x === "string" ? { title: x } : x || {}))
      .map((x) => ({
        title: clean(x.title ?? x.task ?? x.action ?? x.text, 200),
        owner: clean(x.owner ?? x.assignee ?? x.who, 80),
        due: isoDate(x.due ?? x.deadline ?? x.date),
      }))
      .filter((x) => x.title && !seen.has(fold(x.title)) && seen.add(fold(x.title)))
      .slice(0, 30);
  }
  // Finds the first balanced JSON array in text (tolerates prose and fences).
  function jsonArray(text) {
    for (let start = text.indexOf("["); start >= 0; start = text.indexOf("[", start + 1)) {
      let depth = 0, quote = false, escape = false;
      for (let i = start; i < text.length; i++) {
        const c = text[i];
        if (quote) {
          if (escape) escape = false;
          else if (c === "\\") escape = true;
          else if (c === '"') quote = false;
        } else if (c === '"') quote = true;
        else if (c === "[") depth++;
        else if (c === "]" && --depth === 0) {
          try { return JSON.parse(text.slice(start, i + 1)); } catch { break; }
        }
      }
    }
    return null;
  }
  // Splits a provider answer into the recap HTML and its action items.
  // items is null when the answer carried no machine-readable list.
  function extract(raw) {
    const text = String(raw || "");
    const at = text.toUpperCase().lastIndexOf(MARKER);
    if (at >= 0) {
      const tail = text.slice(at + MARKER.length);
      return { html: text.slice(0, at).replace(/\s*```(?:json)?\s*$/i, "").trim(), items: normalizeItems(jsonArray(tail)) };
    }
    // Some models wrap it in a fenced ```json block instead.
    const fence = text.match(/```json\s*([\s\S]*?)```\s*$/i);
    if (fence) {
      const list = jsonArray(fence[1]);
      if (list) return { html: text.slice(0, fence.index).trim(), items: normalizeItems(list) };
    }
    return { html: text.trim(), items: null };
  }
  // Fallback: the <li> under an "Action items" heading of the recap HTML.
  // "Task — Owner (by 2026-12-12)" / "Owner: task" are split when obvious.
  function fromHtml(html) {
    const section = String(html || "").match(
      /<h3[^>]*>\s*(?:Action items|Việc cần làm|Next steps|Hành động)[\s\S]*?<\/h3>([\s\S]*?)(?=<h3|$)/i,
    );
    if (!section) return [];
    const items = [...section[1].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => {
      let title = m[1].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
      let owner = "", due = "";
      const date = title.match(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})\b/);
      if (date) {
        due = isoDate(date[1]);
        title = title.replace(/\s*[(,–—-]?\s*(?:due|by|hạn|trước)?\s*:?\s*\d{4}-\d{2}-\d{2}\)?|\s*[(,–—-]?\s*(?:due|by|hạn|trước)?\s*:?\s*\d{1,2}\/\d{1,2}\/\d{4}\)?/i, "").trim();
      }
      const dash = title.match(/^(.{3,}?)\s+[—–-]\s+([^—–-]{2,40})$/);
      const lead = title.match(/^([^:]{2,30}):\s+(.{3,})$/);
      if (dash) [title, owner] = [dash[1], dash[2]];
      else if (lead) [owner, title] = [lead[1], lead[2]];
      return { title, owner, due };
    });
    return normalizeItems(items).filter((x) => !/^none( captured)?\.?$|^không có/i.test(x.title));
  }
  // Drops suggestions that already exist as tasks of this meeting.
  function fresh(items, tasks) {
    const have = (tasks || []).map((t) => fold(t.title));
    return items.filter((x) => {
      const f = fold(x.title);
      return !have.some((h) => h === f || h.startsWith(f + " ") || f.startsWith(h + " "));
    });
  }
  const taskTitle = (item) => (item.owner ? `${item.title} — ${item.owner}` : item.title);

  // Recap HTML → plain text that pastes well into Teams, Zalo or an email.
  function htmlText(html) {
    return String(html || "")
      .replace(/<\/(h[1-6])>/gi, "\n").replace(/<h[1-6][^>]*>/gi, "\n\n§")
      .replace(/<li[^>]*>/gi, "\n• ").replace(/<\/li>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<p[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .split("\n").map((l) => l.trim()).filter(Boolean)
      // one blank line before each section heading, none elsewhere
      .map((l, i) => (l.startsWith("§") ? (i ? "\n" : "") + l.slice(1).toUpperCase() : l))
      .join("\n");
  }
  function recapText({ title, when, html, tasks = [], solutions = "", sources = [] }) {
    const lines = [title, when].filter(Boolean);
    const body = htmlText(html);
    if (body) lines.push("", body);
    const open = tasks.filter((t) => t.status !== "done");
    if (open.length) {
      lines.push("", "TASKS");
      for (const t of open) lines.push("☐ " + t.title + (t.due ? " (" + t.due + ")" : ""));
    }
    const ideas = htmlText(solutions);
    if (ideas) {
      lines.push("", "SUGGESTED SOLUTIONS", ideas);
      for (const s of sources) lines.push("↗ " + (s.title && s.title !== s.url ? s.title + " · " : "") + s.url);
    }
    return lines.join("\n");
  }
  // Email addresses written in a person's name or role ("Lan <lan@x.vn>").
  function emails(people) {
    const found = new Set();
    for (const p of people || [])
      for (const m of `${p.name || ""} ${p.role || ""}`.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) found.add(m[0].toLowerCase());
    return [...found];
  }
  const api = { MARKER, PROMPT, htmlText, fold, isoDate, normalizeItems, extract, fromHtml, fresh, taskTitle, recapText, emails };
  if (typeof document === "undefined") return api;

  // ---------------------------------------------------------------- browser
  const A = window.ZM, $ = A.$;
  const pending = (m) => (m?.actionItems || []).filter((x) => x.state === "pending");
  // Saves suggestions found by a recap on the meeting (synced), so the review
  // can be done later or on another device.
  api.offer = async (meetingId, items) => {
    const m = A.data.meetings.find((x) => x.id === meetingId);
    if (!m) return 0;
    const kept = (m.actionItems || []).filter((x) => x.state !== "pending");
    const next = fresh(items, A.data.tasks.filter((t) => t.meetingId === meetingId))
      .filter((x) => !kept.some((k) => fold(k.title) === fold(x.title)))
      .map((x) => ({ id: crypto.randomUUID(), ...x, state: "pending" }));
    await A.updateMeeting(meetingId, { actionItems: [...kept, ...next] });
    return next.length;
  };
  function render() {
    const m = A.current(), box = $("actionReview");
    if (!box) return;
    const list = pending(m);
    box.hidden = !list.length;
    if (!list.length) { box.innerHTML = ""; return; }
    if (box.dataset.meeting === m.id && box.dataset.ids === list.map((x) => x.id).join()) return; // keep edits
    box.dataset.meeting = m.id;
    box.dataset.ids = list.map((x) => x.id).join();
    const e = A.esc;
    box.innerHTML =
      `<div class="action-review-head"><div><h3>Action items found</h3><p>Review before they become tasks in this meeting's project.</p></div></div>` +
      `<div class="action-review-list">` +
      list.map((x) => `<div class="action-review-row" data-action-id="${e(x.id)}">` +
        `<input type="checkbox" checked aria-label="Create this task">` +
        `<input class="ar-title" value="${e(x.title)}" aria-label="Task">` +
        `<input class="ar-owner" value="${e(x.owner)}" placeholder="Owner" aria-label="Owner">` +
        `<input class="ar-due" type="date" value="${e(x.due)}" aria-label="Due date"></div>`).join("") +
      `</div><div class="settings-actions"><button id="createActionTasksBtn" class="primary" type="button"></button>` +
      `<button id="dismissActionsBtn" class="secondary" type="button">Dismiss</button></div>`;
    const count = () => {
      const n = box.querySelectorAll('.action-review-row input[type="checkbox"]:checked').length;
      $("createActionTasksBtn").textContent = n === 1 ? "Create 1 task" : `Create ${n} tasks`;
      $("createActionTasksBtn").disabled = !n;
    };
    box.oninput = count;
    count();
    $("createActionTasksBtn").onclick = () => A.run(create);
    $("dismissActionsBtn").onclick = () => A.run(() => settle([], pending(A.current()).map((x) => x.id)));
  }
  async function settle(created, dismissed) {
    const m = A.current();
    await A.updateMeeting(m.id, {
      actionItems: (m.actionItems || []).map((x) =>
        created.includes(x.id) ? { ...x, state: "created" } : dismissed.includes(x.id) ? { ...x, state: "dismissed" } : x),
    });
  }
  async function create() {
    const m = A.current(), rows = [...$("actionReview").querySelectorAll(".action-review-row")];
    const existing = A.data.tasks.filter((t) => t.meetingId === m.id);
    const created = [], dismissed = [];
    for (const row of rows) {
      const id = row.dataset.actionId;
      const item = {
        title: clean(row.querySelector(".ar-title").value, 200),
        owner: clean(row.querySelector(".ar-owner").value, 80),
        due: isoDate(row.querySelector(".ar-due").value),
      };
      if (!row.querySelector('input[type="checkbox"]').checked || !item.title) { dismissed.push(id); continue; }
      if (!fresh([item], existing).length) { created.push(id); continue; } // already a task
      const task = { id: crypto.randomUUID(), projectId: m.projectId, meetingId: m.id, title: taskTitle(item), due: item.due, status: "in-progress" };
      await A.save("tasks", task);
      existing.push(task);
      created.push(id);
    }
    await settle(created, dismissed);
    const made = created.length;
    A.notice(made ? `${made} task${made === 1 ? "" : "s"} created. See Tasks.` : "No tasks created.");
    A.renderSection?.();
  }
  api.render = render;

  // ---- Share recap
  function current() {
    const m = A.current();
    if (!m) throw new Error("Open a meeting first.");
    // No recap yet but suggested solutions exist: share those as before.
    if (!m.summary && !m.solutions) throw new Error("Generate a recap or suggested solutions first.");
    return { m, text: recapText({
      title: m.title || "Meeting",
      when: [A.formatDate(m.date), m.location].filter(Boolean).join(" · "),
      html: m.summary ? A.formatAiText(m.summary) : "",
      tasks: A.data.tasks.filter((t) => t.meetingId === m.id),
      solutions: m.solutions ? A.formatAiText(m.solutions) : "",
      sources: m.solutionSources || [],
    }) };
  }
  async function copyRecap() {
    await A.flush();
    const { m, text } = current();
    const html = `<h2>${A.esc(m.title || "Meeting")}</h2>` + A.formatAiText(m.summary);
    // Rich HTML for Teams/Outlook/Word, plain text with bullets for Zalo.
    try {
      await navigator.clipboard.write([new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([text], { type: "text/plain" }),
      })]);
    } catch {
      await navigator.clipboard.writeText(text);
    }
    A.notice("Recap copied: paste into Teams, Zalo or an email.");
  }
  async function emailRecap() {
    await A.flush();
    const { m, text } = current();
    location.href = "mailto:" + emails(m.stakeholders).map(encodeURIComponent).join(",") +
      "?subject=" + encodeURIComponent("Recap: " + (m.title || "Meeting")) + "&body=" + encodeURIComponent(text);
  }
  $("copyRecapBtn").onclick = () => A.run(copyRecap);
  $("emailBtn").onclick = () => A.run(emailRecap);
  $("shareBtn").onclick = () => A.run(async () => {
    await A.flush();
    const { m, text } = current();
    if (navigator.share) {
      try { await navigator.share({ title: m.title, text }); }
      catch (error) { if (error.name !== "AbortError") throw error; }
    } else await copyRecap();
  });
  Object.assign(api, { copyRecap, emailRecap });
  return api;
});
