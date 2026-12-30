/* Shared contract and order-independent immutable change reducer. */
(function (root) {
  const kinds = ["projects", "meetings", "tasks", "fieldNotes", "files"];
  const projectStatuses = ["active", "waiting", "survey", "done"];
  const timeRange = /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/;
  const dayKey = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
  const text = (v) => (typeof v === "string" ? v : "");
  const list = (v) =>
    Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : [];
  const inbox = () => ({
    id: "inbox",
    name: "Personal Workspace",
    color: "#0078d4",
  });
  function noteDoc(value) {
    if (value == null) return null;
    if (!value || value.type !== "doc" || !Array.isArray(value.content))
      throw new Error("Invalid rich Notes document");
    let count = 0;
    const visit = (node, depth) => {
      if (!node || typeof node !== "object" || Array.isArray(node) || depth > 40 || ++count > 50000 || typeof node.type !== "string")
        throw new Error("Invalid rich Notes node");
      if (node.type === "meetingImage" && !text(node.attrs?.photoId))
        throw new Error("Notes image has no photo ID");
      if (node.content !== undefined) {
        if (!Array.isArray(node.content)) throw new Error("Invalid rich Notes content");
        node.content.forEach((child) => visit(child, depth + 1));
      }
      if (node.text !== undefined && typeof node.text !== "string")
        throw new Error("Invalid rich Notes text");
    };
    visit(value, 0);
    return JSON.parse(JSON.stringify(value));
  }
  function noteText(doc) {
    if (!doc) return "";
    const lines = [];
    const walk = (node) => {
      if (node.type === "text") return node.text || "";
      if (node.type === "hardBreak") return "\n";
      if (node.type === "meetingImage") return "[Photo]";
      if (node.type === "horizontalRule") return "———";
      if (node.type === "table") return (node.content || []).map(walk).join("\n");
      if (node.type === "tableRow") return "| " + (node.content || []).map(walk).join(" | ") + " |";
      if (node.type === "tableCell" || node.type === "tableHeader")
        return (node.content || []).map(walk).join(" ").replace(/\n/g, " ");
      if (node.type === "taskList")
        return (node.content || []).map((child) => (child.attrs?.checked ? "[x] " : "[ ] ") + walk(child)).join("\n");
      if (node.type === "taskItem") return (node.content || []).map(walk).join("\n");
      const body = (node.content || []).map(walk).join(["doc", "sourceBlock", "listItem", "blockquote"].includes(node.type) ? "\n" : "");
      if (node.type === "noteCallout") {
        const marker = { decision: "◇ DECISION: ", task: "✓ ACTION ITEM: ", important: "! IMPORTANT: " }[node.attrs?.kind] || "";
        return marker + body;
      }
      if (node.type === "bulletList" || node.type === "orderedList")
        return (node.content || []).map((child, i) => (node.type === "bulletList" ? "- " : `${i + 1}. `) + walk(child)).join("\n");
      if (node.type === "paragraph" || node.type === "heading" || node.type === "listItem" || node.type === "sourceBlock") return body;
      return body;
    };
    return walk(doc);
  }
  function notePhotoIds(doc) {
    const ids = new Set();
    const walk = (node) => {
      if (node?.type === "meetingImage" && node.attrs?.photoId) ids.add(node.attrs.photoId);
      (node?.content || []).forEach(walk);
    };
    if (doc) walk(doc);
    return ids;
  }
  function normalize(kind, raw) {
    if (
      (!kinds.includes(kind) && kind !== "notes") ||
      !raw ||
      typeof raw !== "object" ||
      !text(raw.id)
    )
      throw new Error("Invalid " + kind + " record");
    const r = { id: raw.id };
    if (kind === "notes") return {
      ...r, title: text(raw.title), updated: Number(raw.updated) || 0,
      noteDoc: noteDoc(raw.noteDoc), note: noteText(raw.noteDoc),
      labels: [...new Set((Array.isArray(raw.labels) ? raw.labels : []).filter(x => typeof x === "string").map(x => x.trim()).filter(Boolean))],
      pinned: !!raw.pinned, archived: !!raw.archived, trashed: !!raw.trashed,
      cloudAudioAllowed: !!raw.cloudAudioAllowed,
      photos: list(raw.photos).map(p => ({ id: text(p.id), mediaId: text(p.mediaId), ...(p.data ? {data: text(p.data)} : {}) })),
      recordings: list(raw.recordings).map(a => ({ id: text(a.id), audioId: text(a.audioId), label: text(a.label), createdAt: Number(a.createdAt) || 0, transcript: text(a.transcript), inserted: !!a.inserted, ...(a.data ? {data: text(a.data)} : {}) })),
    };
    if (kind === "projects")
      return {
        ...r,
        name: text(raw.name).trim() || "Untitled project",
        color: /^#[a-f0-9]{6}$/i.test(raw.color) ? raw.color : "#0078d4",
        // A category is stored as a project record so older builds keep syncing.
        type: raw.type === "category" && raw.id !== "inbox" ? "category" : "",
        categoryId: raw.type === "category" ? "" : text(raw.categoryId),
        icon: [...text(raw.icon).trim()].slice(0, 12).join(""),
        status: projectStatuses.includes(raw.status) ? raw.status : "active",
        description: text(raw.description),
        // Planned dates for the Timeline; a start after the target date is moved to it.
        startDate: dayKey(raw.startDate) && dayKey(raw.dueDate) && raw.startDate > raw.dueDate ? raw.dueDate : dayKey(raw.startDate),
        dueDate: dayKey(raw.dueDate),
      };
    Object.assign(r, {
      projectId: text(raw.projectId) || "inbox",
      title: text(raw.title),
      updated: Number(raw.updated) || 0,
    });
    if (kind === "meetings")
      Object.assign(r, {
        date: text(raw.date),
        // Planned length in minutes; 0 means not set (shown as one hour).
        durationMin: Number.isInteger(raw.durationMin) && raw.durationMin >= 5 && raw.durationMin <= 1440 ? raw.durationMin : 0,
        externalCalendarUid: text(raw.externalCalendarUid),
        // Google Calendar / Home-imported event this meeting was started from.
        calendarEventId: text(raw.calendarEventId),
        calendarSource: text(raw.calendarSource),
        location: text(raw.location),
        noteDoc: noteDoc(raw.noteDoc),
        noteSchemaVersion: raw.noteDoc ? 1 : 0,
        noteOriginalMarkdown: text(raw.noteOriginalMarkdown),
        note: raw.noteDoc ? noteText(raw.noteDoc) : text(raw.note),
        transcript: text(raw.transcript),
        transcriptSegments: list(raw.transcriptSegments).map((s, i) => ({
          id: text(s.id) || r.id + "-segment-" + i,
          recordingId: text(s.recordingId),
          createdAt: Number(s.createdAt) || 0,
          text: text(s.text),
          ...(Number.isFinite(s.order) ? { order: s.order } : {}),
        })),
        summary: text(raw.summary),
        summaryType: text(raw.summaryType) || (raw.summary ? "existing" : ""),
        summaryEngine: text(raw.summaryEngine),
        actionItems: list(raw.actionItems).map((x, i) => ({
          id: text(x.id) || r.id + "-action-" + i,
          title: text(x.title),
          owner: text(x.owner),
          due: /^\d{4}-\d{2}-\d{2}$/.test(x.due) ? x.due : "",
          state: ["created", "dismissed"].includes(x.state) ? x.state : "pending",
        })).filter((x) => x.title),
        summaryPrompt: text(raw.summaryPrompt),
        solutions: text(raw.solutions),
        solutionPrompt: text(raw.solutionPrompt),
        solutionSources: list(raw.solutionSources).map((s) => ({
          title: text(s.title),
          url: text(s.url),
        })),
        solutionGrounding: raw.solutionGrounding !== false,
        cloudAudioAllowed: !!raw.cloudAudioAllowed,
        agenda: list(raw.agenda).map((a, i) => ({
          id: text(a.id) || r.id + "-agenda-" + i,
          text: text(a.text),
          note: text(a.note),
          done: !!a.done,
        })),
        stakeholders: list(raw.stakeholders).map((p, i) => ({
          id: text(p.id) || r.id + "-person-" + i,
          name: text(p.name),
          role: text(p.role),
          status: ["attended", "not-attended"].includes(p.status)
            ? p.status
            : "invited",
        })),
        photos: list(raw.photos).map((p, i) => ({
          id: text(p.id) || r.id + "-photo-" + i,
          mediaId: text(p.mediaId),
          note: text(p.note),
          ...(p.data ? { data: text(p.data) } : {}),
        })),
        audioId: text(raw.audioId),
        recordings: list(raw.recordings).length
          ? list(raw.recordings).map((a, i) => ({
              id: text(a.id) || r.id + "-recording-" + i,
              audioId: text(a.audioId),
              driveFileId: text(a.driveFileId),
              driveMimeType: text(a.driveMimeType),
              driveSize: Number(a.driveSize) || 0,
              createdAt: Number(a.createdAt) || 0,
              label: text(a.label) || "Recording " + (i + 1),
              ...(a.data ? { data: text(a.data) } : {}),
            }))
          : raw.audioId || raw.audio
            ? [
                {
                  id: r.id + "-earlier-recording",
                  audioId: text(raw.audioId),
                  createdAt: Number(raw.updated) || 0,
                  label: "Earlier recording",
                },
              ]
            : [],
        ...(raw.audio ? { audio: text(raw.audio) } : {}),
      });
    if (kind === "tasks")
      Object.assign(r, {
        meetingId: text(raw.meetingId),
        due: /^\d{4}-\d{2}-\d{2}$/.test(raw.due) ? raw.due : "",
        remindAt: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw.remindAt)
          ? raw.remindAt
          : "",
        status: raw.status === "done" || raw.status === "waiting" ? raw.status : "in-progress",
        waitingOn: text(raw.waitingOn),
        startDate: dayKey(raw.startDate) && dayKey(raw.due) && raw.startDate > raw.due ? raw.due : dayKey(raw.startDate),
        // The task that has to be finished before this one starts.
        afterId: text(raw.afterId) === raw.id ? "" : text(raw.afterId),
        owner: text(raw.owner),
        scheduledDate: /^\d{4}-\d{2}-\d{2}$/.test(raw.scheduledDate) ? raw.scheduledDate : "",
        // "HH:MM-HH:MM" on scheduledDate; kept only when the range is valid.
        scheduledTime: /^\d{4}-\d{2}-\d{2}$/.test(raw.scheduledDate) && timeRange.test(raw.scheduledTime) && raw.scheduledTime.slice(0, 5) < raw.scheduledTime.slice(6) ? raw.scheduledTime : "",
        tags: [...new Set((Array.isArray(raw.tags) ? raw.tags : []).filter((x) => typeof x === "string").map((x) => x.trim().replace(/^#/, "")).filter(Boolean))].slice(0, 20),
        priority: ["high", "medium", "low"].includes(raw.priority) ? raw.priority : "medium",
        recurrence: ["weekly", "biweekly"].includes(raw.recurrence) ? raw.recurrence : "",
        parentId: text(raw.parentId),
      });
    if (kind === "fieldNotes")
      Object.assign(r, {
        location: text(raw.location),
        text: text(raw.text),
        photos: (Array.isArray(raw.photos) ? raw.photos : []).map((p, i) =>
          typeof p === "string"
            ? { id: r.id + "-photo-" + i, data: p, mediaId: "", note: "" }
            : {
                id: text(p.id) || r.id + "-photo-" + i,
                mediaId: text(p.mediaId),
                note: text(p.note),
                ...(p.data ? { data: text(p.data) } : {}),
              },
        ),
      });
    if (kind === "files")
      Object.assign(r, {
        meetingId: text(raw.meetingId),
        mediaId: text(raw.mediaId),
        type: text(raw.type),
      });
    return r;
  }
  function publicValue(kind, value) {
    if (!value) return null;
    const copy = normalize(kind, value);
    delete copy.audio;
    delete copy.audioId;
    if (kind === "notes" || kind === "meetings")
      copy.recordings = copy.recordings.map(({ audioId, data, ...r }) => r);
    else delete copy.recordings;
    return copy;
  }
  const key = (kind, id) => kind + ":" + id;
  const orderedSegments = (meeting) =>
    list(meeting.transcriptSegments)
      .slice()
      .sort((a, b) => {
        if (Number.isFinite(a.order) || Number.isFinite(b.order))
          return (
            (Number.isFinite(a.order) ? a.order : Infinity) -
              (Number.isFinite(b.order) ? b.order : Infinity) ||
            (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0)
          );
        const recordings = list(meeting.recordings);
        const ai = recordings.findIndex((item) => item.id === a.recordingId);
        const bi = recordings.findIndex((item) => item.id === b.recordingId);
        return (
          (ai < 0 ? Infinity : ai) - (bi < 0 ? Infinity : bi) ||
          (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0)
        );
      });
  // compact: for the on-screen window, without the blank lines inside a recording.
  const fullTranscript = (meeting, { compact = false } = {}) => {
    const tidy = (value) => (compact ? text(value).trim().replace(/\n\s*\n/g, "\n") : text(value));
    return [
      tidy(meeting.transcript),
      ...orderedSegments(meeting).map((segment, i) => {
        const recording = list(meeting.recordings).find(
          (item) => item.id === segment.recordingId,
        );
        return `${recording?.label || "Recording " + (i + 1)}:\n${tidy(segment.text)}`;
      }),
    ]
      .filter(Boolean)
      .join("\n\n");
  };
  function reduce(operations) {
    const byId = new Map();
    for (const op of operations) {
      if (
        !op ||
        !text(op.id) ||
        (!kinds.includes(op.kind) && op.kind !== "notes") ||
        !text(op.entityId) ||
        !Array.isArray(op.parents) ||
        op.parents.some((p) => typeof p !== "string" || p === op.id)
      )
        throw new Error("Invalid sync change");
      if (op.value !== null && op.value?.id !== op.entityId)
        throw new Error("Sync identity mismatch");
      const canonical = {
        id: op.id,
        kind: op.kind,
        entityId: op.entityId,
        parents: [...op.parents].sort(),
        value: op.value === null ? null : publicValue(op.kind, op.value),
      };
      if (
        byId.has(op.id) &&
        JSON.stringify(byId.get(op.id)) !== JSON.stringify(canonical)
      )
        throw new Error("Conflicting sync change ID");
      byId.set(op.id, canonical);
    }
    const superseded = new Set();
    for (const op of byId.values())
      for (const p of op.parents) {
        const parent = byId.get(p);
        if (
          parent &&
          (parent.kind !== op.kind || parent.entityId !== op.entityId)
        )
          throw new Error("Invalid sync ancestry");
        superseded.add(p);
      }
    const groups = {};
    for (const op of byId.values())
      if (!superseded.has(op.id))
        (groups[key(op.kind, op.entityId)] ??= []).push(op);
    const result = { entities: {}, heads: {}, conflicts: [] };
    for (const [k, heads] of Object.entries(groups)) {
      heads.sort((a, b) => a.id.localeCompare(b.id));
      result.heads[k] = heads.map((h) => h.id);
      if (new Set(heads.map((h) => JSON.stringify(h.value))).size > 1)
        result.conflicts.push({
          key: k,
          kind: heads[0].kind,
          id: heads[0].entityId,
          versions: heads,
        });
      const chosen = heads.find((h) => h.value !== null) || heads[0];
      if (chosen.value)
        result.entities[k] = {
          kind: chosen.kind,
          id: chosen.entityId,
          value: chosen.value,
        };
    }
    return result;
  }
  /* ---- Automatic, deterministic conflict resolution ----
     Every device that sees the same concurrent heads computes the same merged
     value, so independent merge changes never create a new conflict. */
  const ID_ARRAYS = new Set(["agenda", "stakeholders", "photos", "recordings", "transcriptSegments"]);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function ancestry(byId, id) {
    const seen = new Set(), queue = [id];
    while (queue.length) {
      const next = queue.pop();
      if (seen.has(next)) continue;
      seen.add(next);
      for (const p of byId.get(next)?.parents || []) queue.push(p);
    }
    return seen;
  }
  // Latest op that is an ancestor of every head; undefined if histories never met.
  function commonBase(byId, heads) {
    const sets = heads.map((h) => ancestry(byId, h));
    const common = [...sets[0]].filter((id) => byId.has(id) && sets.every((s) => s.has(id)));
    if (!common.length) return undefined;
    const latest = common.filter((id) => !common.some((other) => other !== id && ancestry(byId, other).has(id)));
    latest.sort();
    return byId.get(latest[0]);
  }
  function mergeField(base, older, newer, lost, field) {
    if (same(older, newer)) return newer;
    if (base !== undefined && same(older, base)) return newer;
    if (base !== undefined && same(newer, base)) return older;
    if (lost && field) lost.push(field);
    return newer;
  }
  function mergeItems(base, older, newer) {
    const idOf = (item, i) => (item && typeof item === "object" && item.id ? item.id : "#" + i);
    const b = new Map((base || []).map((x, i) => [idOf(x, i), x]));
    const o = new Map((older || []).map((x, i) => [idOf(x, i), x]));
    const n = new Map((newer || []).map((x, i) => [idOf(x, i), x]));
    const keep = (id) => {
      const inO = o.has(id), inN = n.has(id), inB = b.has(id);
      if (inO && inN) return true;
      if (inN) return !(inB && same(b.get(id), n.get(id))); // removed by older side
      if (inO) return !(inB && same(b.get(id), o.get(id))); // removed by newer side
      return false;
    };
    const order = [...n.keys()];
    let anchor = -1;
    for (const id of o.keys()) {
      const at = order.indexOf(id);
      if (at >= 0) anchor = at;
      else order.splice(++anchor, 0, id);
    }
    return order.filter(keep).map((id) => {
      if (o.has(id) && n.has(id)) {
        const ov = o.get(id), nv = n.get(id), bv = b.get(id);
        if (!ov || typeof ov !== "object" || !nv || typeof nv !== "object") return mergeField(bv, ov, nv);
        const out = {};
        for (const k of new Set([...Object.keys(ov), ...Object.keys(nv)]))
          out[k] = mergeField(bv?.[k], ov[k], nv[k]);
        return out;
      }
      return n.has(id) ? n.get(id) : o.get(id);
    });
  }
  function mergeTwo(kind, base, older, newer, lost) {
    const baseValue = base ? base.value : undefined;
    if (!older.value || !newer.value) {
      const alive = older.value ? older : newer.value ? newer : null;
      if (!alive) return null;
      // An edit made after the common version wins over a deletion.
      if (baseValue && same(publicValue(kind, baseValue), publicValue(kind, alive.value))) return null;
      return alive.value;
    }
    const out = {};
    const keys = new Set([...Object.keys(older.value), ...Object.keys(newer.value)]);
    for (const k of keys) {
      if (k === "id") continue;
      if (k === "updated") continue;
      const bv = baseValue ? baseValue[k] : undefined;
      if (ID_ARRAYS.has(k) && Array.isArray(older.value[k]) && Array.isArray(newer.value[k]))
        out[k] = mergeItems(bv, older.value[k], newer.value[k]);
      else if (k === "note" && (older.value.noteDoc || newer.value.noteDoc)) continue;
      else out[k] = mergeField(bv, older.value[k], newer.value[k], lost, k);
    }
    out.id = newer.value.id;
    out.updated = Math.max(Number(older.value.updated) || 0, Number(newer.value.updated) || 0);
    return publicValue(kind, out);
  }
  const versionOrder = (a, b) =>
    (Number(a.value?.updated) || 0) - (Number(b.value?.updated) || 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  // Returns one resolution per conflicting entity: the merged value plus any
  // losing versions (both sides changed the same field) for later recovery.
  function resolveConflicts(operations) {
    const reduced = reduce(operations);
    if (!reduced.conflicts.length) return [];
    const byId = new Map();
    for (const op of operations) if (op?.id) byId.set(op.id, op);
    return reduced.conflicts.map((c) => {
      const versions = [...c.versions].sort(versionOrder);
      const base = commonBase(byId, versions.map((v) => v.id));
      const lost = [];
      let acc = versions[0];
      for (const next of versions.slice(1)) {
        const value = mergeTwo(c.kind, base, acc, next, lost);
        acc = { id: next.id, value };
      }
      const losers = lost.length
        ? versions.filter((v) => v.value && !same(v.value, acc.value))
        : [];
      return {
        key: c.key,
        kind: c.kind,
        entityId: c.id,
        heads: c.versions.map((v) => v.id).sort(),
        value: acc.value,
        fields: [...new Set(lost)],
        losers,
      };
    });
  }
  function validateBackup(data) {
    if (
      data?.app !== "zMinutes" ||
      !Array.isArray(data.meetings) ||
      !Array.isArray(data.projects)
    )
      throw new Error("Invalid zMinutes backup");
    const out = {};
    for (const kind of kinds) {
      if (data[kind] && !Array.isArray(data[kind]))
        throw new Error("Invalid " + kind + " list");
      out[kind] = (data[kind] || []).map((r) => normalize(kind, r));
      if (new Set(out[kind].map((r) => r.id)).size !== out[kind].length)
        throw new Error("Duplicate record IDs");
    }
    if (!out.projects.some((p) => p.id === "inbox"))
      out.projects.unshift(inbox());
    for (const kind of kinds.filter((k) => k !== "projects"))
      for (const r of out[kind])
        if (!out.projects.some((p) => p.id === r.projectId))
          r.projectId = "inbox";
    return out;
  }
  function legacyTasks(meetings, tasks) {
    const out = [...tasks];
    for (const m of meetings)
      String(m.note || "")
        .split("\n")
        .forEach((line, i) => {
          const match = line.match(
              /^\s*(?:✓\s*)?ACTION ITEM\s*:\s*(\[x\]\s*)?(.*)$/i,
            ),
            id = "legacy-task-" + m.id + "-" + i;
          if (match?.[2].trim() && !out.some((t) => t.id === id))
            out.push(
              normalize("tasks", {
                id,
                projectId: m.projectId,
                meetingId: m.id,
                title: match[2].trim(),
                status: match[1] ? "done" : "in-progress",
              }),
            );
        });
    return out;
  }
  const api = {
    kinds,
    inbox,
    normalize,
    publicValue,
    key,
    orderedSegments,
    fullTranscript,
    reduce,
    resolveConflicts,
    validateBackup,
    legacyTasks,
    noteDoc,
    noteText,
    notePhotoIds,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.ZMinutesModel = api;
})(globalThis);
