/* Standalone Notes: no meeting surrogate, independent editor and transcription owner. */
(() => {
  const A = ZM,
    S = ZMinutesStore,
    P = ZMinutesPersonalStore,
    M = ZMinutesModel,
    $ = A.$,
    e = A.esc,
    GROUPS_KEY = "zminutes-personal-groups-v1";
  const view = document.createElement("section");
  view.id = "personalView";
  view.className = "hidden";
  const emptyDetail =
    '<div class="pn-empty"><h2>Pick a note</h2><p>Select a note on the left, or start a new one.</p><button id="pnEmptyNew" class="primary">+ New note</button></div>';
  view.innerHTML = `<div class="panel-intro split"><div><h1>Notes</h1><p>Organize your personal notes by topic groups, checklists, and voice memos.</p></div><div class="pn-header-actions"><button id="pnNewGroupBtn" class="secondary" type="button">+ New group</button><button id="pnNew" class="primary" aria-label="New note" title="New note">+ New note</button></div></div>
  <div class="personal-workspace"><aside class="personal-list"><div class="pn-top"><input id="pnSearch" aria-label="Search notes" placeholder="Search notes…"><div class="pn-filters"><select id="pnFilter" aria-label="Filter notes"><option>All</option><option>Pinned</option><option>Archived</option><option>Trash</option></select><input id="pnLabelFilter" aria-label="Filter by label" placeholder="Filter by group / label…"></div></div><div id="pnGroupTabs" class="pn-group-tabs" role="tablist" aria-label="Note topic groups"></div><div id="pnList"></div></aside>
  <section id="pnDetail" class="personal-detail">${emptyDetail}</section></div>`;
  view.addEventListener("click", (ev) => {
    if (ev.target.closest("#pnEmptyNew")) view.querySelector("#pnNew").click();
  });
  document.getElementById("main").append(view);

  // Sidebar sub-navigation container for Note Groups
  const sbNotesGroups = document.createElement("nav");
  sbNotesGroups.id = "sbNotesGroups";
  sbNotesGroups.className = "proj-nav sb-notes-groups hidden";
  sbNotesGroups.setAttribute("aria-label", "Note groups");
  $("personalNotesNav").after(sbNotesGroups);

  let rows = [],
    current = null,
    editor = null,
    dirty = false,
    timer,
    saveTail = Promise.resolve(),
    filter = "All",
    query = "",
    labelFilter = "",
    collapsedGroups = new Set(),
    sbGroupsCollapsed = false,
    job = null,
    capture = null,
    checkpointTail = Promise.resolve(),
    recordTimer,
    anchor = null,
    loadVersion = 0;

  function savedGroups() {
    const raw = A.safeRead(GROUPS_KEY, []);
    return Array.isArray(raw)
      ? [...new Set(raw.map((x) => String(x || "").trim()).filter(Boolean))]
      : [];
  }
  function saveGroups(list) {
    try {
      localStorage.setItem(
        GROUPS_KEY,
        JSON.stringify([...new Set(list.map((x) => String(x || "").trim()).filter(Boolean))]),
      );
    } catch {}
  }
  function allGroups() {
    const set = new Set(savedGroups());
    for (const r of rows) {
      if (r.value && !r.value.trashed) {
        const g = r.value.labels?.[0]?.trim();
        if (g) set.add(g);
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }
  async function promptNewGroup() {
    const name = await A.prompt("New topic group", { label: "Group name", placeholder: "RFID Solutions, Customer POC, Ideas…", ok: "Add group" });
    const clean = String(name || "").trim().replace(/,/g, " ");
    if (!clean) return "";
    saveGroups([...savedGroups(), clean]);
    renderList();
    return clean;
  }
  async function renameGroup(oldName) {
    if (!oldName) return;
    const next = await A.prompt("Rename topic group", { label: "Group name", value: oldName, ok: "Rename" });
    const clean = String(next || "").trim().replace(/,/g, " ");
    if (!clean || clean === oldName) return;
    await flush();
    const updatedGroups = savedGroups().map((g) =>
      g.toLocaleLowerCase() === oldName.toLocaleLowerCase() ? clean : g,
    );
    if (!updatedGroups.some((g) => g.toLocaleLowerCase() === clean.toLocaleLowerCase()))
      updatedGroups.push(clean);
    saveGroups(updatedGroups);
    if (collapsedGroups.has(oldName)) {
      collapsedGroups.delete(oldName);
      collapsedGroups.add(clean);
    }
    if (labelFilter.toLocaleLowerCase() === oldName.toLocaleLowerCase()) {
      labelFilter = clean;
      $("pnLabelFilter").value = clean;
    }
    for (const r of rows) {
      if (!r.value) continue;
      const hasOld = r.value.labels.some(
        (l) => l.toLocaleLowerCase() === oldName.toLocaleLowerCase(),
      );
      if (hasOld) {
        const nextLabels = r.value.labels.map((l) =>
          l.toLocaleLowerCase() === oldName.toLocaleLowerCase() ? clean : l,
        );
        const saved = await P.save(
          { ...r.value, labels: nextLabels, updated: Date.now() },
          r.heads,
        );
        if (current?.id === r.id) current = saved;
      }
    }
    rows = await P.all();
    renderList();
    A.notice(`Renamed group to "${clean}".`);
  }
  async function deleteGroup(groupName) {
    if (!groupName) return;
    if (
      !(await A.confirm(
        "Notes inside are kept and moved to Uncategorized.",
        { title: `Remove group “${groupName}”?`, ok: "Remove group" },
      ))
    )
      return;
    await flush();
    saveGroups(
      savedGroups().filter(
        (g) => g.toLocaleLowerCase() !== groupName.toLocaleLowerCase(),
      ),
    );
    collapsedGroups.delete(groupName);
    if (labelFilter.toLocaleLowerCase() === groupName.toLocaleLowerCase()) {
      labelFilter = "";
      $("pnLabelFilter").value = "";
    }
    for (const r of rows) {
      if (!r.value) continue;
      const hasGroup = r.value.labels.some(
        (l) => l.toLocaleLowerCase() === groupName.toLocaleLowerCase(),
      );
      if (hasGroup) {
        const nextLabels = r.value.labels.filter(
          (l) => l.toLocaleLowerCase() !== groupName.toLocaleLowerCase(),
        );
        const saved = await P.save(
          { ...r.value, labels: nextLabels, updated: Date.now() },
          r.heads,
        );
        if (current?.id === r.id) current = saved;
      }
    }
    rows = await P.all();
    renderList();
    A.notice(`Group "${groupName}" removed. Notes were kept.`);
  }

  const status = (text, error = false, busy = false) =>
    A.feedback.show("personal", text, { target: "pnStatus", error, busy });
  const run = (fn) =>
    A.run(async () => {
      try {
        await fn();
      } catch (err) {
        if ($("pnStatus")) status(err.message, true);
        throw err;
      }
    });
  function updateToolbarState() {
    if (!editor) return;
    const activeMap = {
      heading: () => editor.isActive("heading", { level: 2 }),
      bold: () => editor.isActive("bold"),
      italic: () => editor.isActive("italic"),
      underline: () => editor.isActive("underline"),
      strike: () => editor.isActive("strike"),
      bulletList: () => editor.isActive("bulletList"),
      orderedList: () => editor.isActive("orderedList"),
      taskList: () => editor.isActive("taskList"),
    };
    view.querySelectorAll("[data-pn-command]").forEach((btn) => {
      const fn = activeMap[btn.dataset.pnCommand];
      if (fn) {
        const active = !!fn();
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
      }
    });
  }
  function checkSlashShortcut() {
    if (!editor?.isEditable) return;
    const { $from, empty } = editor.state.selection;
    if (!empty || $from.parent.type.name !== "paragraph") return;
    const text = $from.parent.textContent;
    const match = text.match(/^(\/(h|h2|t|task|todo)|\[\])\s$/i);
    if (!match) return;
    const cmd = (match[2] || "t").toLowerCase();
    const from = $from.start();
    const to = $from.end();
    if (cmd === "h" || cmd === "h2") {
      editor.chain().focus().deleteRange({ from, to }).toggleHeading({ level: 2 }).run();
    } else {
      editor.chain().focus().deleteRange({ from, to }).toggleTaskList().run();
    }
  }
  function changed() {
    checkSlashShortcut();
    updateToolbarState();
    dirty = true;
    $("pnSave").textContent = "Unsaved changes";
    clearTimeout(timer);
    timer = setTimeout(() => run(flush), 800);
  }
  async function flush() {
    clearTimeout(timer);
    await saveTail.catch(() => {});
    if (!dirty || !current || !editor) return saveTail;
    const recordings =
      review?.noteId === current.id
        ? current.value.recordings.map((r) =>
            r.id === review.recordingId
              ? { ...r, transcript: review.text, inserted: review.inserted }
              : r,
          )
        : current.value.recordings;
    const value = M.normalize("notes", {
      ...current.value,
      recordings,
      title: $("pnTitle").value,
      labels: $("pnLabels").value.split(","),
      noteDoc: editor.getJSON(),
      updated: Date.now(),
    });
    const id = current.id,
      parents = [...current.heads];
    dirty = false;
    current.value = value;
    const task = saveTail
      .catch(() => {})
      .then(async () => {
        try {
          const saved = await P.save(value, parents);
          if (current?.id === id) {
            current.heads = saved.heads;
            if (!dirty) $("pnSave").textContent = "Saved on this device";
          }
          rows = await P.all();
          renderList();
          A.feedback.resolve("personal-save");
        } catch (err) {
          if (current?.id === id) dirty = true;
          A.notice("Notes could not be saved: " + err.message, true, {
            source: "personal-save",
            critical: true,
            label: "Unsaved note",
            action: () => A.navigate("personal"),
          });
          throw err;
        }
      });
    saveTail = task;
    return task;
  }
  async function patch(values) {
    await flush();
    const id = current.id;
    current = await P.save(
      { ...current.value, ...values, updated: Date.now() },
      current.heads,
    );
    rows = await P.all();
    renderList();
    return id;
  }
  function noteDate(ms) {
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return "";
    const opts = d.getFullYear() === new Date().getFullYear() ? { month: "short", day: "numeric" } : { year: "numeric", month: "short", day: "numeric" };
    return d.toLocaleDateString(undefined, opts);
  }
  function renderNoteRow(n) {
    const primaryGroup = n.labels[0] || "";
    const extraLabels = n.labels.slice(1).filter(Boolean);
    return `<button class="personal-item ${current?.id === n.id ? "selected" : ""}" data-note="${e(n.id)}"><div class="pn-item-main"><strong>${n.pinned ? "★ " : ""}${e(n.title || "Untitled note")}</strong><span class="pn-preview">${e(n.note.replace(/\s+/g, " ").trim().slice(0, 160) || "Empty note")}</span></div><small class="pn-card-meta">${primaryGroup ? `<i class="pn-group-badge">📁 ${e(primaryGroup)}</i>` : ""}${extraLabels.map((l) => `<i>${e(l)}</i>`).join("")}<time>${e(noteDate(n.updated))}</time></small></button>`;
  }
  function renderSidebarGroups(groups, activeNotes) {
    const inPersonal = A.section === "personal" && !A.meetingId;
    const showGroups = inPersonal && !sbGroupsCollapsed;
    sbNotesGroups.classList.toggle("hidden", !showGroups);
    $("personalNotesNav").setAttribute("aria-expanded", String(showGroups));
    if (!showGroups) return;
    const uncatCount = activeNotes.filter((n) => !n.labels.length).length;
    sbNotesGroups.innerHTML =
      `<button class="nav-item sb-group-item ${!labelFilter ? "active" : ""}" data-sb-group=""><span class="nav-label">All notes (${activeNotes.length})</span></button>` +
      groups
        .map((g) => {
          const count = activeNotes.filter(
            (n) => n.labels.some((l) => l.toLocaleLowerCase() === g.toLocaleLowerCase()),
          ).length;
          const isActive = labelFilter.toLocaleLowerCase() === g.toLocaleLowerCase();
          return `<button class="nav-item sb-group-item ${isActive ? "active" : ""}" data-sb-group="${e(g)}" title="${e(g)}"><span class="nav-label">📁 ${e(g)} (${count})</span></button>`;
        })
        .join("") +
      (uncatCount && groups.length
        ? `<button class="nav-item sb-group-item ${labelFilter === "__uncategorized__" ? "active" : ""}" data-sb-group="__uncategorized__"><span class="nav-label">📄 Uncategorized (${uncatCount})</span></button>`
        : "") +
      `<button class="nav-item sb-group-item sb-group-add" data-sb-new-group="true"><span class="nav-label">+ New group</span></button>`;
  }
  function renderList() {
    const allValid = rows.filter((r) => r.value).map((r) => r.value);
    const baseNotes = allValid.filter((n) =>
      filter === "Trash"
        ? n.trashed
        : !n.trashed &&
          (filter === "Archived"
            ? n.archived
            : !n.archived && (filter !== "Pinned" || n.pinned)),
    );
    const groups = allGroups();
    renderSidebarGroups(groups, baseNotes);

    if ($("pnGroupTabs")) {
      const uncatCount = baseNotes.filter((n) => !n.labels.length).length;
      $("pnGroupTabs").innerHTML =
        `<button type="button" class="pn-group-tab ${!labelFilter ? "active" : ""}" data-group-tab="">All <span>${baseNotes.length}</span></button>` +
        groups
          .map((g) => {
            const c = baseNotes.filter((n) =>
              n.labels.some((l) => l.toLocaleLowerCase() === g.toLocaleLowerCase()),
            ).length;
            const active = labelFilter.toLocaleLowerCase() === g.toLocaleLowerCase();
            return `<button type="button" class="pn-group-tab ${active ? "active" : ""}" data-group-tab="${e(g)}">📁 ${e(g)} <span>${c}</span></button>`;
          })
          .join("") +
        (uncatCount && groups.length
          ? `<button type="button" class="pn-group-tab ${labelFilter === "__uncategorized__" ? "active" : ""}" data-group-tab="__uncategorized__">Uncategorized <span>${uncatCount}</span></button>`
          : "");
    }

    const notes = baseNotes
      .filter(
        (n) =>
          (n.title + " " + n.note + " " + n.labels.join(" "))
            .toLocaleLowerCase()
            .includes(query.toLocaleLowerCase()) &&
          (!labelFilter ||
            (labelFilter === "__uncategorized__"
              ? n.labels.length === 0
              : n.labels.some(
                  (l) => l.toLocaleLowerCase() === labelFilter.toLocaleLowerCase(),
                ))),
      )
      .sort(
        (a, b) => Number(b.pinned) - Number(a.pinned) || b.updated - a.updated,
      );

    if (!notes.length && (!groups.length || (labelFilter && !groups.some((g) => g.toLocaleLowerCase() === labelFilter.toLocaleLowerCase())) || query || filter !== "All")) {
      $("pnList").innerHTML = '<p class="pn-empty-list">No notes here.</p>';
      return;
    }

    const activeGroupObj =
      labelFilter &&
      labelFilter !== "__uncategorized__" &&
      groups.find((g) => g.toLocaleLowerCase() === labelFilter.toLocaleLowerCase());
    if (activeGroupObj && filter === "All" && !query) {
      $("pnList").innerHTML =
        `<section class="pn-group-section"><header class="pn-group-header"><div class="pn-group-toggle"><strong>📁 ${e(activeGroupObj)}</strong><span class="badge">${notes.length}</span></div><div class="pn-group-actions"><button type="button" class="link-btn pn-group-act" data-rename-group="${e(activeGroupObj)}" title="Rename group">Rename</button><button type="button" class="link-btn pn-group-act pn-group-del" data-delete-group="${e(activeGroupObj)}" title="Remove group">Delete group</button><button type="button" class="link-btn pn-group-add-note" data-new-in-group="${e(activeGroupObj)}">+ Add note</button></div></header><div class="pn-group-items">${notes.length ? notes.map(renderNoteRow).join("") : `<p class="pn-group-empty">No notes in ${e(activeGroupObj)} yet.</p>`}</div></section>`;
      return;
    }

    if (!labelFilter && groups.length > 0 && filter === "All" && !query) {
      const sections = [];
      for (const g of groups) {
        const gNotes = notes.filter(
          (n) => (n.labels[0] || "").toLocaleLowerCase() === g.toLocaleLowerCase(),
        );
        const isCollapsed = collapsedGroups.has(g);
        sections.push(
          `<section class="pn-group-section ${isCollapsed ? "collapsed" : ""}"><header class="pn-group-header"><button type="button" class="pn-group-toggle" data-toggle-group="${e(g)}" aria-expanded="${!isCollapsed}"><span class="pn-group-chev">${isCollapsed ? "▸" : "▾"}</span><strong>📁 ${e(g)}</strong><span class="badge">${gNotes.length}</span></button><div class="pn-group-actions"><button type="button" class="link-btn pn-group-act" data-rename-group="${e(g)}" title="Rename group">Rename</button><button type="button" class="link-btn pn-group-act pn-group-del" data-delete-group="${e(g)}" title="Remove group" aria-label="Remove group ${e(g)}">×</button><button type="button" class="link-btn pn-group-add-note" data-new-in-group="${e(g)}">+ Add note</button></div></header><div class="pn-group-items" ${isCollapsed ? "hidden" : ""}>${gNotes.length ? gNotes.map(renderNoteRow).join("") : `<p class="pn-group-empty">No notes in ${e(g)} yet.</p>`}</div></section>`,
        );
      }
      const uncategorized = notes.filter(
        (n) =>
          !n.labels[0] ||
          !groups.some((g) => g.toLocaleLowerCase() === n.labels[0].toLocaleLowerCase()),
      );
      if (uncategorized.length) {
        const gKey = "__uncat__";
        const isCollapsed = collapsedGroups.has(gKey);
        sections.push(
          `<section class="pn-group-section ${isCollapsed ? "collapsed" : ""}"><header class="pn-group-header"><button type="button" class="pn-group-toggle" data-toggle-group="${gKey}" aria-expanded="${!isCollapsed}"><span class="pn-group-chev">${isCollapsed ? "▸" : "▾"}</span><strong>📄 Uncategorized</strong><span class="badge">${uncategorized.length}</span></button><div class="pn-group-actions"><button type="button" class="link-btn pn-group-add-note" data-new-in-group="">+ Add note</button></div></header><div class="pn-group-items" ${isCollapsed ? "hidden" : ""}>${uncategorized.map(renderNoteRow).join("")}</div></section>`,
        );
      }
      $("pnList").innerHTML = sections.join("");
      return;
    }

    $("pnList").innerHTML = notes.map(renderNoteRow).join("") || "<p>No notes here.</p>";
  }
  async function render() {
    rows = await P.all();
    renderList();
    if (current && !dirty && !job && !capture) {
      const row = rows.find((r) => r.id === current.id);
      if (!row?.value) {
        current = null;
        editor?.destroy();
        editor = null;
        $("pnDetail").innerHTML = emptyDetail;
      } else if (JSON.stringify(row.heads) !== JSON.stringify(current.heads))
        await open(row.id);
    }
    await conflicts();
  }
  // After a background sync: update the list, and update the open note in
  // place (keeping the cursor) instead of rebuilding the editor.
  async function refreshAfterSync() {
    rows = await P.all();
    if (A.section !== "personal") {
      if (A.section === "home" || A.section === "notes") await A.renderHome?.();
      return;
    }
    renderList();
    if (current && !job && !capture) {
      const row = rows.find((r) => r.id === current.id);
      if (!row?.value) {
        if (!dirty) await render();
      } else if (JSON.stringify(row.heads) !== JSON.stringify(current.heads) && !dirty) {
        current = row;
        if (editor && JSON.stringify(editor.getJSON()) !== JSON.stringify(row.value.noteDoc || ZMinutesTiptap.empty())) {
          const { from, to } = editor.state.selection;
          editor.commands.setContent(row.value.noteDoc || ZMinutesTiptap.empty(), { emitUpdate: false });
          const max = editor.state.doc.content.size;
          try {
            editor.commands.setTextSelection({ from: Math.min(from, max), to: Math.min(to, max) });
          } catch {}
        }
        if (document.activeElement !== $("pnTitle")) $("pnTitle").value = row.value.title;
        if (document.activeElement !== $("pnLabels")) $("pnLabels").value = row.value.labels.join(", ");
      }
    }
    await conflicts();
  }
  async function createNoteInGroup(groupName = "") {
    if (A.recording || job) throw new Error("Finish audio work first.");
    await flush();
    const initialGroup =
      groupName ||
      (labelFilter && labelFilter !== "__uncategorized__" ? labelFilter : "");
    const row = await P.save({
      id: crypto.randomUUID(),
      title: "",
      labels: initialGroup ? [initialGroup] : [],
      noteDoc: ZMinutesTiptap.empty(),
      updated: Date.now(),
    });
    rows = await P.all();
    await open(row.id);
    $("pnTitle").focus();
  }
  async function open(id) {
    if (A.recording || job)
      throw new Error(
        "Stop recording or cancel transcription before changing notes.",
      );
    await flush();
    const token = ++loadVersion;
    const row = await S.get("personalNotes", id);
    if (token !== loadVersion || !row?.value) return;
    editor?.destroy();
    current = row;
    dirty = false;
    anchor = null;
    review = null;
    view.classList.add("personal-open");
    const n = row.value;
    const groups = allGroups();
    const currentGroup = n.labels[0] || "";
    $("pnDetail").innerHTML =
      `<div class="pn-top-meta"><button id="pnBack" class="link-btn">← All notes</button><label class="pn-group-picker-label" title="Assign note to a topic group"><span>📁 Group:</span><select id="pnGroupSelect" aria-label="Note group"><option value="">Uncategorized</option>${groups.map((g) => `<option value="${e(g)}" ${currentGroup.toLocaleLowerCase() === g.toLocaleLowerCase() ? "selected" : ""}>${e(g)}</option>`).join("")}<option value="__new__">+ New group…</option></select></label><input id="pnLabels" aria-label="Labels" placeholder="Labels: Personal, Ideas, …"><span id="pnSave" role="status">Saved on this device</span><button id="pnPin" class="pn-icon-action"></button><details class="mini-menu"><summary aria-label="More note actions" title="More note actions">⋯</summary><div class="mini-menu-list"><button id="pnArchive"></button><button id="pnTrash"></button>${row.value.trashed ? '<button id="pnDelete">Delete forever</button>' : ""}<button id="pnCopy">Copy text</button><button id="pnPdf">Save as PDF</button><button id="pnWord">Download Word</button></div></details></div>
      <div class="pn-head"><input id="pnTitle" aria-label="Note title" placeholder="Untitled note"></div>
      <p id="pnStatus" role="status" hidden></p>
      <section id="pnReview" hidden><div class="pn-review-head"><h2>Review transcript</h2><button id="pnCancel" type="button">Cancel transcription</button></div><progress id="pnProgress" value="0" max="1"></progress><textarea id="pnTranscript" aria-label="Review transcript"></textarea><div class="personal-actions"><button id="pnInsert" class="primary">Insert into note</button><button id="pnAppend">Append to note</button></div><p id="pnInsertHint"></p></section>
      <div class="pn-compose">
        <div id="pnFormat" aria-label="Note formatting"></div>
        <div class="personal-tools" role="group" aria-label="Note audio"><input id="pnImage" type="file" accept="image/*" hidden><span class="note-toolbar-spacer"></span><div class="pn-audiobar"><button id="pnRecord" class="pn-record-pill" type="button">Record</button><span id="pnTimer">00:00</span><label class="pn-auto-cloud" title="After you stop recording, sends the audio to your selected AI provider and shows the transcript for review"><input id="pnConsent" type="checkbox"> Auto-transcribe</label></div></div>
        <div id="pnEditor"></div>
      </div>
      <section id="pnAudioSection" class="personal-audio"><div class="pn-audio-head"><h2>Voice recordings</h2><span class="pn-note">Stored locally on this device</span></div><div id="pnRecordings"></div><details id="pnRecoveryDrawer" class="pn-sub-drawer"><summary>Interrupted recordings</summary><div id="pnRecovery"></div></details></section>
      <details id="pnPhotosDrawer" class="pn-sub-drawer"><summary id="pnPhotosSummary">Pictures</summary><div id="pnPhotos"></div></details>`;
    $("pnTitle").value = n.title;
    $("pnLabels").value = n.labels.join(", ");
    $("pnConsent").checked = n.cloudAudioAllowed;
    $("pnPin").textContent = n.pinned ? "Unpin" : "Pin";
    $("pnArchive").textContent = n.archived ? "Unarchive" : "Archive";
    $("pnTrash").textContent = n.trashed ? "Restore" : "Move to Trash";
    editor = ZMinutesTiptap.create($("pnEditor"), changed, {
      personal: true,
      resolvePhoto: (id) => current?.value.photos.find((p) => p.id === id),
    });
    editor.commands.setContent(n.noteDoc || ZMinutesTiptap.empty(), {
      emitUpdate: false,
      errorOnInvalidContent: true,
    });
    editor.setEditable(!n.trashed, false);
    ZMinutesToolbar.attach($("pnFormat"), { onImage: () => $("pnImage").click() }).bind(editor);
    editor.on("selectionUpdate", () => {
      updateToolbarState();
      if (editor.isFocused)
        anchor = {
          id: current.id,
          pos: editor.state.selection.from,
          revision: editor.state.doc,
        };
    });
    updateToolbarState();
    $("pnTitle").oninput = $("pnLabels").oninput = changed;
    $("pnGroupSelect").onchange = () =>
      run(async () => {
        let val = $("pnGroupSelect").value;
        if (val === "__new__") {
          val = await promptNewGroup();
          if (!val) {
            $("pnGroupSelect").value = current.value.labels[0] || "";
            return;
          }
        }
        const existing = $("pnLabels")
          .value.split(",")
          .map((x) => x.trim())
          .filter(Boolean);
        const oldPrimary = current.value.labels[0] || "";
        const rest = existing.filter(
          (x) =>
            x.toLocaleLowerCase() !== oldPrimary.toLocaleLowerCase() &&
            x.toLocaleLowerCase() !== val.toLocaleLowerCase(),
        );
        const nextLabels = val ? [val, ...rest] : rest;
        $("pnLabels").value = nextLabels.join(", ");
        await patch({ labels: nextLabels });
        await open(id);
      });
    $("pnBack").onclick = () =>
      run(async () => {
        await flush();
        view.classList.remove("personal-open");
        renderList();
      });
    $("pnPin").onclick = () =>
      run(async () => {
        await patch({ pinned: !current.value.pinned });
        await open(id);
      });
    $("pnArchive").onclick = () =>
      run(async () => {
        await patch({ archived: !current.value.archived });
        await open(id);
      });
    $("pnTrash").onclick = () =>
      run(async () => {
        if (capture || job) throw new Error("Finish audio work first.");
        await patch({ trashed: !current.value.trashed });
        await open(id);
      });
    if ($("pnDelete"))
      $("pnDelete").onclick = () =>
        run(async () => {
          if (
            await A.confirm(
              "Synced devices will also remove it.",
              { title: "Permanently delete this note?", ok: "Delete note" },
            )
          ) {
            await flush();
            await P.remove(id);
            view.classList.remove("personal-open");
            await render();
          }
        });
    $("pnConsent").onchange = () =>
      run(async () => {
        if (!$("pnConsent").checked) job?.controller.abort();
        await patch({ cloudAudioAllowed: $("pnConsent").checked });
      });
    if (!$("pnEditor").dataset.images) {
      $("pnEditor").dataset.images = "1";
      ZMinutesToolbar.acceptImages($("pnEditor"), (file) => run(() => addImage(file)));
    }
    $("pnImage").onchange = (event) => {
      const file = event.target.files[0];
      event.target.value = "";
      if (file) run(() => addImage(file));
    };
    $("pnRecord").onclick = () => run(record);
    $("pnCopy").onclick = () =>
      run(async () => {
        await flush();
        await navigator.clipboard.writeText(current.value.note);
        status("Copied.");
      });
    $("pnPdf").onclick = () => run(() => exportNote("pdf"));
    $("pnWord").onclick = () => run(() => exportNote("word"));
    $("pnCancel").onclick = () => job?.controller.abort();
    $("pnInsert").onclick = () => run(() => insertTranscript(false));
    $("pnAppend").onclick = () => run(() => insertTranscript(true));
    $("pnTranscript").oninput = () => {
      if (review) {
        review.text = $("pnTranscript").value;
        changed();
      }
    };
    await renderMedia();
    renderList();
  }
  view.addEventListener("pointerdown", (event) => {
    if (event.target.closest("[data-pn-command]")) event.preventDefault();
  });
  view.addEventListener("click", (event) => {
    const b = event.target.closest("[data-pn-command]");
    if (!b || !editor?.isEditable) return;
    const cmd = b.dataset.pnCommand;
    const chain = editor.chain().focus();
    if (cmd === "heading") {
      chain.toggleHeading({ level: 2 }).run();
      updateToolbarState();
      return;
    }
    const map = {
      bold: "toggleBold",
      italic: "toggleItalic",
      underline: "toggleUnderline",
      strike: "toggleStrike",
      bulletList: "toggleBulletList",
      orderedList: "toggleOrderedList",
      taskList: "toggleTaskList",
      undo: "undo",
      redo: "redo",
    };
    chain[map[cmd]]().run();
    updateToolbarState();
  });
  async function addImage(file) {
    if (current.value.trashed) throw new Error("Restore this note first.");
    await flush();
    const id = current.id,
      photo = {
        id: crypto.randomUUID(),
        mediaId: await S.addMedia(file, file.name),
      };
    if (current.id !== id)
      throw new Error("Note changed; select the image again.");
    await patch({ photos: [...current.value.photos, photo] });
    editor
      .chain()
      .insertContent({ type: "meetingImage", attrs: { photoId: photo.id } })
      .run();
    await flush();
    await renderMedia();
  }
  async function renderMedia() {
    const id = current.id,
      n = current.value;
    if ($("pnPhotosDrawer")) {
      $("pnPhotosDrawer").hidden = !n.photos.length;
    }
    if ($("pnPhotosSummary")) {
      $("pnPhotosSummary").textContent = n.photos.length
        ? `Attached pictures (${n.photos.length})`
        : "Pictures";
    }
    $("pnPhotos").innerHTML = n.photos
      .map(
        (p) =>
          `<button data-pn-remove-photo="${e(p.id)}">Delete picture ${e(p.id.slice(0, 6))}</button>`,
      )
      .join("");
    $("pnPhotos").onclick = (event) =>
      run(async () => {
        const pid = event.target.dataset.pnRemovePhoto;
        if (!pid) return;
        if (M.notePhotoIds(current.value.noteDoc).has(pid)) {
          status(
            "Picture is used in this note. Remove it from the editor first.",
            true,
          );
          $("pnEditor").scrollIntoView({ block: "center" });
          return;
        }
        const photo = current.value.photos.find((p) => p.id === pid);
        await patch({
          photos: current.value.photos.filter((p) => p.id !== pid),
        });
        await S.removeMediaIfUnreferenced(photo.mediaId);
        await renderMedia();
      });
    const entries = await Promise.all(
      n.recordings.map(async (r) => ({ r, url: await S.mediaURL(r.audioId) })),
    );
    if (current?.id !== id) return;
    $("pnRecordings").innerHTML = entries
      .map(
        ({ r, url }) =>
          `<article class="personal-recording"><div class="pn-rec-top"><strong>${e(r.label || "Recording")}</strong><div class="personal-actions"><button data-pn-transcribe="${e(r.id)}" ${url ? "" : "disabled"}>Transcribe</button>${r.transcript ? `<button data-pn-review="${e(r.id)}">Review transcript</button>` : ""}${url ? `<a class="pn-download-link" download="recording.wav" href="${e(url)}">Download</a>` : ""}<button data-pn-delete-audio="${e(r.id)}" ${url ? "" : "disabled"}>Delete audio</button></div></div>${url ? `<audio controls src="${e(url)}"></audio>` : '<p class="pn-note">Audio available on the recording device</p>'}</article>`,
      )
      .join("");
    $("pnRecordings").onclick = (event) =>
      run(async () => {
        const b = event.target.closest("button");
        if (!b) return;
        const rid =
          b.dataset.pnTranscribe ||
          b.dataset.pnReview ||
          b.dataset.pnDeleteAudio;
        const r = current.value.recordings.find((x) => x.id === rid);
        if (b.dataset.pnTranscribe) return transcribe(r);
        if (b.dataset.pnReview) return showReview(r);
        if (capture || job) throw new Error("Finish audio work first.");
        if (
          await A.confirm(
            "The transcript and note text are kept.",
            { title: "Delete this audio from this device?", ok: "Delete audio" },
          )
        ) {
          await patch({
            recordings: current.value.recordings.map((x) =>
              x.id === rid ? { ...x, audioId: "" } : x,
            ),
          });
          await S.removeMediaIfUnreferenced(r.audioId);
          await renderMedia();
        }
      });
    const sessions = (await S.all("sessions")).filter(
      (s) => s.noteId === id && s.id !== capture?.session.id,
    );
    const interrupted = (await S.all("sessions")).filter(
      (s) => s.noteId && s.id !== capture?.session.id,
    );
    if (!interrupted.length) A.feedback.resolve("personal-audio");
    if ($("pnRecoveryDrawer")) {
      $("pnRecoveryDrawer").hidden = !sessions.length;
    }
    if ($("pnAudioSection")) {
      $("pnAudioSection").hidden = !entries.length && !sessions.length;
    }
    $("pnRecovery").innerHTML =
      sessions
        .map(
          (s) =>
            `<button data-pn-recover="${e(s.id)}">Recover ${e(s.title || "recording")}</button>`,
        )
        .join("") || "No interrupted recordings.";
    $("pnRecovery").onclick = (event) =>
      run(async () => {
        const sid = event.target.dataset.pnRecover;
        if (!sid) return;
        const s = sessions.find((s) => s.id === sid);
        const chunks = (await S.all("chunks"))
          .filter((c) => c.sessionId === sid)
          .sort((a, b) => a.index - b.index);
        if (!chunks.length) throw new Error("No audio samples were saved.");
        await saveAudio(s, ZMinutesCapture.wav(chunks.map((c) => c.bytes)));
        await renderMedia();
      });
  }
  async function saveAudio(session, blob) {
    const row = await S.get("personalNotes", session.noteId);
    if (!row?.value || row.value.trashed)
      throw new Error("Restore the note before recovering audio.");
    if (!row.value.recordings.some((r) => r.id === session.id)) {
      const audioId = await S.addMedia(blob, "Note recording.wav");
      const saved = await P.save(
        {
          ...row.value,
          updated: Date.now(),
          recordings: [
            ...row.value.recordings,
            {
              id: session.id,
              audioId,
              createdAt: session.created,
              label: "Recording " + (row.value.recordings.length + 1),
            },
          ],
        },
        row.heads,
      );
      if (current?.id === row.id) current = saved;
    }
    await S.discardSession(session.id);
  }
  async function record() {
    if (capture) {
      const c = capture;
      let autoId = null;
      try {
        await c.engine.stop();
        await checkpointTail;
        const chunks = (await S.all("chunks"))
          .filter((x) => x.sessionId === c.session.id)
          .sort((a, b) => a.index - b.index);
        await flush();
        await saveAudio(
          c.session,
          ZMinutesCapture.wav(chunks.map((x) => x.bytes)),
        );
        status("Recording saved.");
        autoId = c.session.id;
        A.feedback.resolve("personal-audio");
      } catch (err) {
        A.notice("Recording needs recovery: " + err.message, true, {
          source: "personal-audio",
          critical: true,
          label: "Interrupted note audio",
          action: () => A.navigate("personal"),
        });
        throw err;
      } finally {
        capture = null;
        A.recording = false;
        clearInterval(recordTimer);
        $("pnRecord").textContent = "Record";
        $("pnRecord").classList.remove("is-recording");
        await renderMedia();
      }
      if (autoId && current?.value && !current.value.trashed && current.value.cloudAudioAllowed) {
        const saved = current.value.recordings.find((x) => x.id === autoId);
        if (saved) run(() => transcribe(saved));
      }
      return;
    }
    if (A.recording || A.aiBusy || job || current.value.trashed)
      throw new Error("Finish the current task or restore this note first.");
    const context = new AudioContext(),
      resumed = context.resume();
    let stream, engine;
    const session = {
      id: crypto.randomUUID(),
      noteId: current.id,
      title: current.value.title,
      created: Date.now(),
      rate: 16000,
    };
    A.recording = true;
    $("pnRecord").disabled = true;
    status("Connecting to microphone…", false, true);
    try {
      const request = navigator.mediaDevices.getUserMedia({ audio: true });
      let expired = false;
      request.then(
        (s) => {
          if (expired) s.getTracks().forEach((t) => t.stop());
        },
        () => {},
      );
      try {
        stream = await ZMinutesCapture.bounded(
          request,
          15000,
          "Microphone did not respond. Check permissions and input device.",
        );
      } catch (err) {
        expired = true;
        throw err;
      }
      let index = 0;
      await S.checkpoint(session, 0, null);
      checkpointTail = Promise.resolve();
      engine = new ZMinutesCapture.Capture(stream, context, (bytes) => {
        const i = index++;
        checkpointTail = checkpointTail.then(() =>
          S.checkpoint(session, i, bytes),
        );
        checkpointTail.catch((err) => {
          engine.abort();
          status("Audio storage failed: " + err.message, true);
        });
      });
      await engine.start(resumed);
      capture = { engine, session };
      $("pnRecord").textContent = "Stop";
      $("pnRecord").classList.add("is-recording");
      status("Recording…", false, true);
      stream.getAudioTracks().forEach(
        (track) =>
          (track.onended = () => {
            if (capture?.session.id === session.id) run(record);
          }),
      );
      recordTimer = setInterval(() => {
        $("pnTimer").textContent = new Date(Date.now() - session.created)
          .toISOString()
          .slice(14, 19);
      }, 1000);
    } catch (err) {
      engine?.abort();
      stream?.getTracks().forEach((t) => t.stop());
      context.close().catch(() => {});
      A.recording = false;
      status(err.message, true);
      throw err;
    } finally {
      $("pnRecord").disabled = false;
    }
  }
  let review = null;
  function showReview(r) {
    review = {
      noteId: current.id,
      recordingId: r.id,
      text: r.transcript || "",
      inserted: r.inserted,
    };
    $("pnReview").hidden = false;
    $("pnReview").scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    $("pnTranscript").value = review.text;
    $("pnCancel").hidden = !job;
    $("pnInsert").disabled = $("pnAppend").disabled = !!r.inserted || !!job;
    $("pnInsertHint").textContent = r.inserted
      ? "Already inserted. Use Undo in the editor if needed."
      : "Review, then insert at your marked position or append.";
  }
  async function saveReview() {
    if (!review || current?.id !== review.noteId) return;
    clearTimeout(review.timer);
    await patch({
      recordings: current.value.recordings.map((r) =>
        r.id === review.recordingId ? { ...r, transcript: review.text } : r,
      ),
    });
  }
  async function transcribe(r) {
    if (job || A.aiBusy || A.recording)
      throw new Error("Finish the current recording or AI request first.");
    if (!current.value.cloudAudioAllowed)
      throw new Error("Allow cloud transcription for this note first.");
    const config = A.ai.transcriptionConfig(),
      item = await S.get("media", r.audioId);
    if (!item)
      throw new Error("Audio is only available on the recording device.");
    await flush();
    job = { noteId: current.id, controller: new AbortController() };
    A.aiBusy = true;
    showReview(r);
    status("Decoding audio…", false, true);
    const completed = [];
    try {
      const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(
          await item.blob.arrayBuffer(),
        ),
        total = Math.round((audio.length * 16000) / audio.sampleRate),
        hop = 90 * 16000;
      $("pnProgress").max = Math.max(1, Math.ceil(total / hop));
      $("pnProgress").value = 0;
      for (let start = 0; start < total; start += hop) {
        if (job.controller.signal.aborted)
          throw new DOMException("Canceled", "AbortError");
        status(
          `Transcribing ${completed.length + 1} / ${Math.ceil(total / hop)}…`,
          false,
          true,
        );
        const result = await A.ai.transcribePart(
          A.ai.pcmSegment(audio, start, Math.min(hop, total - start)),
          config,
          job.controller.signal,
        );
        if (job.controller.signal.aborted)
          throw new DOMException("Canceled", "AbortError");
        completed.push(result);
        review.text = completed.join("\n\n");
        $("pnTranscript").value = review.text;
        $("pnProgress").value = completed.length;
        await saveReview();
      }
      status("Transcript ready. Review before inserting.");
    } catch (err) {
      status(
        err.name === "AbortError"
          ? "Transcription canceled. Saved text and audio kept."
          : "Transcription failed: " + err.message,
        true,
      );
    } finally {
      job = null;
      A.aiBusy = false;
      $("pnCancel").hidden = true;
      $("pnInsert").disabled = $("pnAppend").disabled = !!review.inserted;
      await renderMedia();
    }
  }
  async function insertTranscript(append) {
    if (!review || review.noteId !== current?.id || review.inserted || job)
      return;
    const text = $("pnTranscript").value.trim();
    if (!text) throw new Error("Transcript is empty.");
    if (
      !append &&
      (!anchor ||
        anchor.id !== current.id ||
        anchor.revision !== editor.state.doc)
    )
      throw new Error("Choose a position in the note, or use Append to note.");
    const pos = append ? editor.state.doc.content.size : anchor.pos;
    editor.commands.insertContentAt(
      pos,
      ZMinutesTiptap.plainDocument(text).content,
    );
    review.inserted = true;
    $("pnInsert").disabled = $("pnAppend").disabled = true;
    await patch({
      recordings: current.value.recordings.map((r) =>
        r.id === review.recordingId
          ? { ...r, transcript: text, inserted: true }
          : r,
      ),
    });
    status("Transcript inserted and saved.");
  }
  async function conflicts() {
    let box = $("pnConflicts");
    if (!box) {
      box = document.createElement("details");
      box.id = "pnConflicts";
      view.prepend(box);
    }
    let list = await P.conflicts();
    // Smart auto-resolve for identical, empty-draft, or prefix (in-progress typing) conflicts
    let autoResolved = false;
    for (const c of list) {
      const live = c.versions.filter((v) => v.value);
      if (live.length >= 2) {
        const sorted = [...live].sort((a, b) => (b.value.updated || 0) - (a.value.updated || 0));
        const newest = sorted[0].value;
        const newestText = ((newest.title || "") + "\n" + (newest.note || "")).trim();
        const canAutoMerge = sorted.slice(1).every((older) => {
          const v = older.value;
          const oldText = ((v.title || "") + "\n" + (v.note || "")).trim();
          if (!oldText) return true;
          if (oldText === newestText) return true;
          if (newestText.includes(oldText) && (newest.updated || 0) >= (v.updated || 0)) return true;
          return false;
        });
        if (canAutoMerge) {
          const mergedLabels = [...new Set(sorted.flatMap((x) => x.value.labels || []))];
          await P.save(
            {
              ...newest,
              labels: mergedLabels.length ? mergedLabels : newest.labels,
              updated: Math.max(...sorted.map((x) => x.value.updated || 0)),
            },
            c.versions.map((v) => v.id),
          );
          autoResolved = true;
        }
      }
    }
    if (autoResolved) {
      rows = await P.all();
      renderList();
      list = await P.conflicts();
    }
    const wasOpen = box.open;
    box.hidden = !list.length;
    if (!list.length) {
      box.innerHTML = "";
      return;
    }
    const fmt = (ms) => {
      const d = new Date(ms || 0);
      return Number.isNaN(d.getTime()) || !ms
        ? ""
        : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    };
    box.innerHTML =
      `<summary class="pn-conf-summary"><span>⚠️ Notes sync conflicts · ${list.length}</span><button type="button" class="primary pn-resolve-all" data-pn-resolve-all="true">✨ Keep newest for all</button></summary><div class="pn-conf-body">` +
      list
        .map((c) => {
          const sorted = [...c.versions].sort((a, b) => (b.value?.updated || 0) - (a.value?.updated || 0));
          const newestId = sorted[0]?.id;
          return (
            `<section class="pn-conf-card"><h3>${e(sorted.find((v) => v.value)?.value.title || "Untitled note")}</h3><div class="pn-conf-versions">` +
            sorted
              .map((v, i) => {
                const isNew = v.id === newestId,
                  chars = (v.value?.note || "").trim().length;
                return `<details ${isNew ? "open" : ""}><summary><strong>Version ${i + 1}</strong> ${isNew ? '<span class="badge">★ Newest</span>' : ""} <small>${v.value ? fmt(v.value.updated) + " · " + chars + " chars" : "Deleted"}</small></summary><pre>${e(v.value?.note || "Deleted note")}</pre><button type="button" class="${isNew ? "primary" : "secondary"}" data-pn-conflict="${e(c.id)}" data-version="${e(v.id)}">Keep this version</button></details>`;
              })
              .join("") +
            `</div></section>`
          );
        })
        .join("") +
      `</div>`;
    box.open = wasOpen;
    box.onclick = (event) => {
      if (event.target.closest("[data-pn-resolve-all]")) {
        event.preventDefault();
        return run(async () => {
          await flush();
          for (const c of list) {
            const s = [...c.versions].sort((a, b) => (b.value?.updated || 0) - (a.value?.updated || 0)),
              best = s.find((v) => v.value) || s[0];
            if (best?.value) await P.save(best.value, c.versions.map((v) => v.id));
            else await P.remove(c.id);
          }
          await render();
          A.notice("Resolved all note conflicts using newest versions.");
        });
      }
      const b = event.target.closest("[data-pn-conflict]");
      if (!b) return;
      run(async () => {
        await flush();
        const c = list.find((c) => c.id === b.dataset.pnConflict),
          v = c.versions.find((v) => v.id === b.dataset.version);
        if (v.value)
          await P.save(
            v.value,
            c.versions.map((v) => v.id),
          );
        else await P.remove(c.id);
        await render();
      });
    };
  }
  // Runs in the background while the user keeps typing: no app freeze, and
  // the open note is refreshed only if it has no unsaved edits.
  async function sync(drive) {
    await flush();
    drive.onProgress?.("downloading");
    const seen = new Set((await S.get("meta", "personal-seen-v1")) || []),
      bad = new Set((await S.get("meta", "personal-bad-v1")) || []),
      files = await drive.list(
        "trashed=false and appProperties has { key='zminutes' and value='notes-v1' }",
      );
    const entries = [];
    for (const f of files)
      if (!seen.has(f.id) && !bad.has(f.id))
        try {
          entries.push({ id: f.id, bundle: await drive.api("drive/v3/files/" + f.id + "?alt=media") });
        } catch (e) {
          if (!drive.unreadable?.(e)) throw e;
          console.warn("Skipping unreadable Notes change file", f.id, e);
          bad.add(f.id);
        }
    const valid = entries.filter((entry) => {
      try {
        P.validateBundle(entry.bundle);
        return true;
      } catch (e) {
        console.warn("Skipping unreadable Notes change file", entry.id, e);
        bad.add(entry.id);
        return false;
      }
    });
    const before = JSON.stringify((await P.all()).map((r) => [r.id, r.heads]));
    const copiesBefore = ((await S.get("meta", "conflict-copies")) || []).length;
    if (valid.length) {
      try {
        await P.merge(valid.map((e) => e.bundle));
      } catch {
        for (const entry of valid)
          try {
            await P.merge([entry.bundle]);
          } catch (err) {
            console.warn("Skipping Notes change file", entry.id, err);
            bad.add(entry.id);
          }
      }
    }
    entries.forEach((e) => seen.add(e.id));
    await S.meta("personal-seen-v1", [...seen]);
    await S.meta("personal-bad-v1", [...bad]);
    await P.autoResolve();
    const pending = await P.pending();
    for (let i = 0; i < pending.length; i += 200) {
      drive.onProgress?.("uploading");
      const batch = pending.slice(i, i + 200);
      if (drive.uploadMedia) await drive.uploadMedia(drive.photoIds(batch));
      await S.freeze(batch.map((o) => o.id), "personalJournal");
      const payload = await P.bundle(batch, !drive.uploadMedia),
        file = await drive.upload(payload, "notes-v1");
      await drive.verifyUpload(file, payload);
      await P.acknowledge(batch.map((o) => o.id));
      seen.add(file.id);
      await S.meta("personal-seen-v1", [...seen]);
    }
    const changed = before !== JSON.stringify((await P.all()).map((r) => [r.id, r.heads]));
    if (changed) await refreshAfterSync();
    return {
      hasNotes: (await P.all()).some((r) => r.value),
      conflicts: (await P.conflicts()).length,
      merged: ((await S.get("meta", "conflict-copies")) || []).length > copiesBefore,
    };
  }
  async function exportNote(type) {
    await flush();
    if (!current) return;
    const n = current.value;
    if (type === "word") return A.personalWord(n);
    const container = document.createElement("div");
    container.innerHTML = editor.getHTML();
    for (const img of container.querySelectorAll("img[data-photo-id]")) {
      const p = n.photos.find((p) => p.id === img.dataset.photoId),
        m = p && (await S.get("media", p.mediaId));
      if (m) img.src = await S.toDataURL(m.blob);
    }
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${e(n.title || "Untitled note")}</title><style>body{font:12pt Arial;line-height:1.6;padding:24px}img{max-width:100%;height:auto}ul[data-type=taskList]{list-style:none}input{vertical-align:middle}</style></head><body><h1>${e(n.title || "Untitled note")}</h1>${container.innerHTML}</body></html>`;
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;width:1px;height:1px;left:-9999px";
    document.body.append(frame);
    frame.srcdoc = html;
    await new Promise((resolve) => (frame.onload = resolve));
    await Promise.all(
      [...frame.contentDocument.images].map((img) =>
        img.decode().catch(() => {}),
      ),
    );
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 60000);
  }
  $("personalNotesNav").onclick = () =>
    run(async () => {
      await flush();
      view.classList.remove("personal-open");
      if (A.section === "personal" && !A.meetingId) {
        sbGroupsCollapsed = !sbGroupsCollapsed;
        renderList();
        return;
      }
      sbGroupsCollapsed = false;
      await A.navigate("personal");
    });
  $("pnNew").onclick = () => run(() => createNoteInGroup());
  $("pnNewGroupBtn").onclick = () => run(() => promptNewGroup());
  $("pnGroupTabs").onclick = (event) => {
    const b = event.target.closest("[data-group-tab]");
    if (!b) return;
    labelFilter = b.dataset.groupTab;
    $("pnLabelFilter").value =
      labelFilter === "__uncategorized__" ? "" : labelFilter;
    renderList();
  };
  sbNotesGroups.onclick = (event) => {
    const addBtn = event.target.closest("[data-sb-new-group]");
    if (addBtn) {
      run(() => promptNewGroup());
      return;
    }
    const b = event.target.closest("[data-sb-group]");
    if (!b) return;
    run(async () => {
      await flush();
      labelFilter = b.dataset.sbGroup;
      $("pnLabelFilter").value =
        labelFilter === "__uncategorized__" ? "" : labelFilter;
      view.classList.remove("personal-open");
      if (A.section !== "personal") await A.navigate("personal");
      else renderList();
    });
  };
  $("pnList").onclick = (event) => {
    const renameBtn = event.target.closest("[data-rename-group]");
    if (renameBtn) {
      run(() => renameGroup(renameBtn.dataset.renameGroup));
      return;
    }
    const delBtn = event.target.closest("[data-delete-group]");
    if (delBtn) {
      run(() => deleteGroup(delBtn.dataset.deleteGroup));
      return;
    }
    const toggle = event.target.closest("[data-toggle-group]");
    if (toggle) {
      const g = toggle.dataset.toggleGroup;
      if (collapsedGroups.has(g)) collapsedGroups.delete(g);
      else collapsedGroups.add(g);
      renderList();
      return;
    }
    const addInGroup = event.target.closest("[data-new-in-group]");
    if (addInGroup) {
      run(() => createNoteInGroup(addInGroup.dataset.newInGroup));
      return;
    }
    const b = event.target.closest("[data-note]");
    if (b) run(() => open(b.dataset.note));
  };
  $("pnSearch").oninput = () => {
    query = $("pnSearch").value;
    renderList();
  };
  $("pnFilter").onchange = () => {
    filter = $("pnFilter").value;
    renderList();
  };
  $("pnLabelFilter").oninput = () => {
    labelFilter = $("pnLabelFilter").value;
    renderList();
  };
  A.personal = {
    flush,
    render,
    open,
    sync,
    isDirty: () => dirty,
    busy: () => !!capture || !!job || (A.recording && A.section === "personal"),
  };
  window.addEventListener("zminutes:ready", () =>
    run(async () => {
      rows = await P.all();
      renderSidebarGroups(allGroups(), rows.filter((r) => r.value && !r.value.trashed && !r.value.archived).map((r) => r.value));
      const interrupted = (await S.all("sessions")).filter((s) => s.noteId);
      if (interrupted.length)
        A.notice("Interrupted note audio is available on this device.", true, {
          source: "personal-audio",
          critical: true,
          label: "Interrupted note audio · " + interrupted.length,
          action: async () => {
            await A.navigate("personal");
            await open(interrupted[0].noteId);
          },
        });
    }),
  );
  window.addEventListener("beforeunload", (event) => {
    if (dirty || capture || job) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
})();
