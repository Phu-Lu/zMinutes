/* Entity writes and durable outbox changes commit in the same transaction. */
(() => {
  const M = ZMinutesModel;
  let opening,
    tail = Promise.resolve();
  const urls = new Map();
  const req = (r) =>
    new Promise((resolve, reject) => {
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  const done = (tx) =>
    new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () =>
        reject(tx.error || new Error("Local storage transaction failed"));
    });
  function open() {
    if (opening) return opening;
    opening = new Promise((resolve, reject) => {
      const r = indexedDB.open("zminutes-local", 3);
      r.onupgradeneeded = () => {
        for (const name of [
          "records",
          "entities",
          "journal",
          "media",
          "meta",
          "sessions",
          "chunks",
          "personalNotes",
          "personalJournal",
        ])
          if (!r.result.objectStoreNames.contains(name))
            r.result.createObjectStore(name);
      };
      r.onsuccess = () => {
        r.result.onversionchange = () => {
          r.result.close();
          opening = null;
        };
        resolve(r.result);
      };
      r.onerror = () => {
        opening = null;
        reject(r.error);
      };
      r.onblocked = () => {
        opening = null;
        reject(new Error("Close other zMinutes tabs and retry the update."));
      };
    });
    return opening;
  }
  async function get(store, key) {
    const db = await open();
    return req(db.transaction(store).objectStore(store).get(key));
  }
  async function all(store) {
    const db = await open();
    return req(db.transaction(store).objectStore(store).getAll());
  }
  function serial(fn) {
    const run = () =>
      navigator.locks ? navigator.locks.request("zminutes-storage", fn) : fn();
    const next = tail.then(run, run);
    tail = next.catch(() => {});
    return next;
  }
  const channel =
    typeof BroadcastChannel !== "undefined"
      ? new BroadcastChannel("zminutes-data-v2")
      : null;
  function notify() {
    window.dispatchEvent(new Event("zminutes:datachange"));
    channel?.postMessage("changed");
  }
  if (channel)
    channel.onmessage = () =>
      window.dispatchEvent(new Event("zminutes:externalchange"));
  async function transaction(stores, write) {
    const db = await open(),
      tx = db.transaction(stores, "readwrite"),
      finished = done(tx);
    try {
      write(tx);
    } catch (e) {
      tx.abort();
      await finished.catch(() => {});
      throw e;
    }
    await finished;
  }
  const toDataURL = (blob) =>
    new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  const mediaRecord = (blob, name = "Attachment") => ({
    id: crypto.randomUUID(),
    blob,
    name,
    type: blob.type,
    created: Date.now(),
  });
  async function convert(kind, raw, media) {
    const value = M.normalize(kind, raw);
    if (value.audio?.startsWith("data:audio/")) {
      const item = mediaRecord(
        await (await fetch(value.audio)).blob(),
        "Recording",
      );
      media.push(item);
      value.audioId = item.id;
    }
    delete value.audio;
    for (const recording of value.recordings || []) {
      if (recording.data?.startsWith("data:audio/")) {
        const item = mediaRecord(
          await (await fetch(recording.data)).blob(),
          recording.label,
        );
        media.push(item);
        recording.audioId = item.id;
      } else if (!recording.audioId && value.audioId) {
        recording.audioId = value.audioId;
      }
      delete recording.data;
    }
    if (value.recordings?.length)
      value.audioId = value.recordings[value.recordings.length - 1].audioId;
    for (const p of value.photos || []) {
      if (p.data?.startsWith("data:image/")) {
        const item = mediaRecord(
          await (await fetch(p.data)).blob(),
          "Field photo",
        );
        media.push(item);
        p.mediaId = item.id;
      }
      delete p.data;
    }
    return value;
  }
  async function init() {
    await open();
    return serial(async () => {
      if (await get("meta", "migrated-v2")) return;
      const oldKeys = {
          meetings: "meeting-note-data",
          projects: "zminutes-projects-v1",
          tasks: "zminutes-tasks-v1",
          fieldNotes: "zminutes-field-notes-v1",
          files: "zminutes-files-v1",
        },
        data = { app: "zMinutes" },
        media = [];
      for (const kind of M.kinds) {
        const stored = await get("records", kind);
        let legacy = [];
        try {
          legacy = JSON.parse(localStorage.getItem(oldKeys[kind]) || "[]");
        } catch {}
        data[kind] = Array.isArray(stored)
          ? stored
          : Array.isArray(legacy)
            ? legacy
            : [];
        data[kind] = data[kind]
          .filter((r) => r && typeof r === "object")
          .map((r) => ({ ...r, id: r.id || crypto.randomUUID() }));
      }
      const normalized = M.validateBackup(data);
      normalized.tasks = M.legacyTasks(normalized.meetings, normalized.tasks);
      const converted = [];
      for (const kind of M.kinds)
        for (const r of normalized[kind])
          converted.push({ kind, value: await convert(kind, r, media) });
      await transaction(["entities", "journal", "meta", "media"], (tx) => {
        for (const item of media) tx.objectStore("media").put(item, item.id);
        for (const { kind, value } of converted) {
          const id = crypto.randomUUID(),
            key = M.key(kind, value.id);
          tx.objectStore("entities").put(
            { kind, id: value.id, value, heads: [id] },
            key,
          );
          tx.objectStore("journal").put(
            {
              id,
              kind,
              entityId: value.id,
              parents: [],
              value: M.publicValue(kind, value),
              uploaded: false,
            },
            id,
          );
        }
        tx.objectStore("meta").put(true, "migrated-v2");
      });
    });
  }
  async function snapshot() {
    const data = Object.fromEntries(M.kinds.map((k) => [k, []]));
    for (const r of await all("entities"))
      if (r.value) data[r.kind].push(r.value);
    if (!data.projects.some((p) => p.id === "inbox"))
      data.projects.unshift(M.inbox());
    const projectIds = new Set(data.projects.map((p) => p.id));
    for (const kind of M.kinds.filter((item) => item !== "projects"))
      for (const record of data[kind])
        if (!projectIds.has(record.projectId)) record.projectId = "inbox";
    return data;
  }
  // An unsent local change may be amended in place: nobody else has seen it,
  // so typing produces one outbox change per entity instead of hundreds.
  // Changes handed to an upload are frozen first and are never amended.
  async function amendable(old, parents, protocol, journalStore = "journal") {
    if (!old?.value || old.heads?.length !== 1) return null;
    if (parents && !(parents.length === 1 && parents[0] === old.heads[0])) return null;
    const head = await get(journalStore, old.heads[0]);
    if (!head || head.uploaded || head.frozen || head.value === null) return null;
    if (journalStore === "journal" && (head.protocol || "v2") !== protocol) return null;
    return head;
  }
  // The replacement gets a fresh ID (a stale tab still writing against the old
  // head keeps producing a visible conflict). The retired change stays in the
  // local journal for ancestry, is never uploaded, and the replacement names
  // it as a parent so it is superseded everywhere.
  function amendOp(head, value) {
    const base = head.base || head.parents;
    return {
      retired: { ...head, uploaded: true, localOnly: true },
      op: { ...head, id: crypto.randomUUID(), parents: [...base, head.id], base, value },
    };
  }
  async function put(kind, value, parents) {
    return serial(async () => {
      value = M.normalize(kind, value);
      const protocol = (await get("meta", "drive-v3-cutover")) ? "v3" : "v2";
      const key = M.key(kind, value.id),
        old = await get("entities", key),
        head = await amendable(old, parents, protocol);
      if (head) {
        const { op, retired } = amendOp(head, M.publicValue(kind, value));
        await transaction(["entities", "journal"], (tx) => {
          tx.objectStore("entities").put({ kind, id: value.id, value, heads: [op.id] }, key);
          tx.objectStore("journal").put(retired, retired.id);
          tx.objectStore("journal").put(op, op.id);
        });
        notify();
        return value;
      }
      const id = crypto.randomUUID(),
        op = {
          id,
          kind,
          entityId: value.id,
          parents: parents || old?.heads || [],
          value: M.publicValue(kind, value),
          uploaded: false,
          protocol,
        };
      const heads = [
        ...(old?.heads || []).filter((h) => !op.parents.includes(h)),
        id,
      ];
      await transaction(["entities", "journal"], (tx) => {
        tx.objectStore("entities").put(
          { kind, id: value.id, value, heads },
          key,
        );
        tx.objectStore("journal").put(op, id);
      });
      notify();
      return value;
    });
  }
  async function migrateNote(id, doc) {
    return serial(async () => {
      const key = M.key("meetings", id), old = await get("entities", key);
      if (!old?.value) throw new Error("Meeting no longer exists");
      if (old.value.noteDoc) return { value: old.value, heads: old.heads };
      const original = String(old.value.note || "");
      const backupKey = "note-migration-v1:" + id;
      const priorBackup = await get("meta", backupKey);
      if (!priorBackup)
        await transaction(["meta"], (tx) => tx.objectStore("meta").put({
          meetingId: id, title: old.value.title, markdown: original,
          savedAt: Date.now(),
        }, backupKey));
      const value = M.normalize("meetings", {
        ...old.value,
        noteDoc: M.noteDoc(doc),
        noteOriginalMarkdown: original,
        updated: Date.now(),
      });
      const op = { id: crypto.randomUUID(), kind: "meetings", entityId: id,
        parents: old.heads || [], value: M.publicValue("meetings", value), uploaded: false,
        protocol: (await get("meta", "drive-v3-cutover")) ? "v3" : "v2" };
      const heads = [op.id];
      await transaction(["entities", "journal"], (tx) => {
        tx.objectStore("entities").put({ kind: "meetings", id, value, heads }, key);
        tx.objectStore("journal").put(op, op.id);
      });
      notify();
      return { value, heads };
    });
  }
  async function noteMigrationBackups() {
    return (await all("meta")).filter((value) =>
      value && typeof value.meetingId === "string" &&
      typeof value.markdown === "string" && Number.isFinite(value.savedAt));
  }
  async function remove(kind, id) {
    return serial(async () => {
      if (kind === "projects" && id === "inbox")
        throw new Error("Personal Workspace cannot be deleted");
      const old = await get("entities", M.key(kind, id)),
        protocol = (await get("meta", "drive-v3-cutover")) ? "v3" : "v2",
        op = {
          id: crypto.randomUUID(),
          kind,
          entityId: id,
          parents: old?.heads || [],
          value: null,
          uploaded: false,
          protocol,
        };
      await transaction(["entities", "journal"], (tx) => {
        tx.objectStore("entities").put(
          { kind, id, value: null, heads: [op.id] },
          M.key(kind, id),
        );
        tx.objectStore("journal").put(op, op.id);
      });
      notify();
    });
  }
  async function addMedia(blob, name) {
    const item = mediaRecord(blob, name);
    await transaction(["media"], (tx) =>
      tx.objectStore("media").put(item, item.id),
    );
    return item.id;
  }
  async function removeMediaIfUnreferenced(id) {
    if (!id) return false;
    return serial(async () => {
      const linked = [...await all("entities"), ...await all("personalNotes"), ...await all("personalJournal")].some(({ value }) => {
        if (!value) return false;
        if (value.audioId === id || value.mediaId === id) return true;
        if (value.recordings?.some((r) => r.audioId === id)) return true;
        return value.photos?.some((p) => p.mediaId === id) || false;
      });
      if (linked) return false;
      await transaction(["media"], (tx) => tx.objectStore("media").delete(id));
      if (urls.has(id)) {
        URL.revokeObjectURL(urls.get(id));
        urls.delete(id);
      }
      return true;
    });
  }
  async function mediaURL(id) {
    if (!id) return "";
    if (urls.has(id)) return urls.get(id);
    const item = await get("media", id);
    if (!item) return "";
    const url = URL.createObjectURL(item.blob);
    urls.set(id, url);
    return url;
  }
  async function portable(includeAudio = true) {
    const data = await snapshot();
    for (const m of data.meetings) {
      if (includeAudio && m.audioId && !m.recordings.length) {
        const a = await get("media", m.audioId);
        if (a) m.audio = await toDataURL(a.blob);
      }
      delete m.audioId;
      for (const recording of m.recordings) {
        const a = includeAudio && (await get("media", recording.audioId));
        if (a) recording.data = await toDataURL(a.blob);
        delete recording.audioId;
      }
    }
    for (const kind of ["meetings", "fieldNotes"])
      for (const r of data[kind])
        for (const p of r.photos || []) {
          const a = await get("media", p.mediaId);
          if (a) p.data = await toDataURL(a.blob);
          delete p.mediaId;
        }
    for (const f of data.files) {
      const a = await get("media", f.mediaId);
      if (a) f.data = await toDataURL(a.blob);
    }
    const notes = window.ZMinutesPersonalStore ? await ZMinutesPersonalStore.portable() : undefined;
    return { app: "zMinutes", version: notes ? 4 : 3, ...data, ...(notes ? {notes} : {}) };
  }
  async function restore(raw) {
    const personal = window.ZMinutesPersonalStore ? await ZMinutesPersonalStore.prepareRestore(raw) : null;
    const data = M.validateBackup(raw),
      media = [];
    for (const kind of M.kinds)
      for (let i = 0; i < data[kind].length; i++) {
        data[kind][i] = await convert(kind, data[kind][i], media);
        if (kind === "files" && raw.files?.[i]?.data) {
          const item = mediaRecord(
            await (await fetch(raw.files[i].data)).blob(),
            data[kind][i].title,
          );
          media.push(item);
          data[kind][i].mediaId = item.id;
        }
      }
    return serial(async () => {
      const protocol = (await get("meta", "drive-v3-cutover")) ? "v3" : "v2";
      const old = await all("entities"),
        ops = [],
        rows = [];
      for (const kind of M.kinds) {
        const incoming = new Map(data[kind].map((r) => [r.id, r]));
        for (const row of old.filter((r) => r.kind === kind))
          if (!incoming.has(row.id)) incoming.set(row.id, null);
        for (const [id, value] of incoming) {
          const prior = old.find((r) => r.kind === kind && r.id === id),
            op = {
              id: crypto.randomUUID(),
              kind,
              entityId: id,
              parents: prior?.heads || [],
              value: M.publicValue(kind, value),
              uploaded: false,
              protocol,
            };
          ops.push(op);
          rows.push({ kind, id, value, heads: [op.id] });
        }
      }
      const personalRows = personal ? await ZMinutesPersonalStore.restoreRows(personal) : [];
      await transaction(["entities", "journal", "media", "personalNotes", "personalJournal"], (tx) => {
        for (const {row,op} of personalRows) {
          tx.objectStore("personalNotes").put(row,row.id);
          tx.objectStore("personalJournal").put(op,op.id);
        }
        for (const item of personal?.media || []) tx.objectStore("media").put(item,item.id);
        for (const item of media) tx.objectStore("media").put(item, item.id);
        for (const r of rows)
          tx.objectStore("entities").put(r, M.key(r.kind, r.id));
        for (const op of ops) tx.objectStore("journal").put(op, op.id);
      });
      notify();
    });
  }
  async function importMissing(raw) {
    const data = M.validateBackup(raw);
    return serial(async () => {
      const protocol = (await get("meta", "drive-v3-cutover")) ? "v3" : "v2";
      const existing = new Map(
          (await all("entities")).map((row) => [M.key(row.kind, row.id), row]),
        ),
        media = [],
        rows = [],
        ops = [];
      for (const kind of M.kinds) {
        if (kind === "files") continue;
        for (const record of data[kind]) {
          const k = M.key(kind, record.id),
            prior = existing.get(k);
          if (prior?.value) continue;
          const value = await convert(kind, record, media),
            id = crypto.randomUUID();
          rows.push({ kind, id: value.id, value, heads: [id] });
          ops.push({
            id,
            kind,
            entityId: value.id,
            parents: prior?.heads || [],
            value: M.publicValue(kind, value),
            uploaded: false,
            protocol,
          });
        }
      }
      if (!rows.length) return 0;
      await transaction(["entities", "journal", "media"], (tx) => {
        for (const item of media) tx.objectStore("media").put(item, item.id);
        for (const row of rows)
          tx.objectStore("entities").put(row, M.key(row.kind, row.id));
        for (const op of ops) tx.objectStore("journal").put(op, op.id);
      });
      notify();
      return rows.filter((row) => row.kind !== "projects").length;
    });
  }
  async function pending() {
    return (await all("journal")).filter((o) => !o.uploaded);
  }
  // The newest change of every entity (all heads, if edits are concurrent):
  // the contents of a Drive snapshot.
  async function headOps(protocol = "v3") {
    const journal = (await all("journal")).filter((o) => (o.protocol || "v2") === protocol && o.kind !== "files");
    const wanted = new Set(Object.values(M.reduce(journal).heads).flat());
    return journal.filter((o) => wanted.has(o.id));
  }
  async function pendingV3() {
    return (await pending()).filter((o) => o.protocol === "v3");
  }
  async function cutoverV3() {
    return serial(async () => {
      if (await get("meta", "drive-v3-cutover")) return;
      const rows = await all("entities");
      const ops = rows.map((row) => ({ id: crypto.randomUUID(), kind: row.kind,
        entityId: row.id, parents: [], value: M.publicValue(row.kind, row.value),
        uploaded: false, protocol: "v3" }));
      await transaction(["entities", "journal", "meta"], (tx) => {
        rows.forEach((row, i) => tx.objectStore("entities").put({ ...row, heads: [ops[i].id] }, M.key(row.kind, row.id)));
        ops.forEach((op) => tx.objectStore("journal").put(op, op.id));
        tx.objectStore("meta").put(true, "drive-v3-cutover");
      });
      notify();
    });
  }
  // embedMedia=false: photos travel as separate Drive files (see zminutes-sync).
  async function bundle(ops, protocol = "v2", embedMedia = true) {
    const media = {},
      ids = new Set();
    if (embedMedia) for (const op of ops)
      for (const p of op.value?.photos || []) if (p.mediaId) ids.add(p.mediaId);
    for (const id of ids) {
      const item = await get("media", id);
      if (item)
        media[id] = { name: item.name, data: await toDataURL(item.blob) };
    }
    return {
      app: "zMinutes",
      format: "changes-" + protocol,
      ops: ops.filter((o) => o.kind !== "files").map(wireOp),
      media,
    };
  }
  const wireOp = ({ uploaded, frozen, base, localOnly, ...o }) => o;
  // Mark changes as handed to an upload so they are never amended afterwards,
  // even if the upload's outcome is unknown.
  async function freeze(ids, journalStore = "journal") {
    return serial(async () => {
      const wanted = new Set(ids), ops = (await all(journalStore)).filter((o) => wanted.has(o.id) && !o.frozen);
      if (!ops.length) return;
      await transaction([journalStore], (tx) => {
        for (const op of ops) tx.objectStore(journalStore).put({ ...op, frozen: true }, op.id);
      });
    });
  }
  async function putMedia(id, blob, name) {
    await transaction(["media"], (tx) =>
      tx.objectStore("media").put({ id, blob, name: name || "Attachment", type: blob.type, created: Date.now() }, id),
    );
  }
  // Keep each synced recording's local audio and accept remote Drive references.
  function withLocalAudio(value, prior) {
    if (!value || !Array.isArray(value.recordings)) return value;
    const local = new Map((prior?.recordings || []).map((r) => [r.id, r]));
    value.recordings = value.recordings.map((r) => {
      const mine = local.get(r.id);
      return {
        ...r,
        audioId: mine?.audioId || r.audioId || "",
        driveFileId: r.driveFileId || mine?.driveFileId || "",
        driveMimeType: r.driveMimeType || mine?.driveMimeType || "",
        driveSize: r.driveSize || mine?.driveSize || 0,
      };
    });
    const withAudio = value.recordings.filter((r) => r.audioId);
    if ("audioId" in value)
      value.audioId = withAudio.length ? withAudio[withAudio.length - 1].audioId : value.recordings.length ? "" : prior?.audioId || "";
    return value;
  }
  function validateBundle(b, protocol) {
    if (b?.app !== "zMinutes" || b.format !== "changes-" + protocol || !Array.isArray(b.ops))
      throw new Error("Invalid Drive changes");
    M.reduce(b.ops);
    if (b.ops.some((o) => o.kind === "notes")) throw new Error("Personal Notes require their separate sync journal");
    if (b.ops.some((o) => o.kind === "files")) throw new Error("File records are local");
    for (const m of Object.values(b.media || {}))
      if (!m?.data?.startsWith("data:image/")) throw new Error("Unsupported synced attachment");
  }
  // Turns every concurrent edit into one merged change (inside serial()).
  async function resolveInside(protocol, extraOps = []) {
    const journal = [...(await all("journal")).filter((o) => (o.protocol || "v2") === protocol), ...extraOps];
    const resolutions = M.resolveConflicts(journal);
    if (!resolutions.length) return { ops: [], rows: [], copies: [] };
    const entities = new Map((await all("entities")).map((r) => [M.key(r.kind, r.id), r]));
    const ops = [], rows = [], copies = [];
    for (const r of resolutions) {
      const op = { id: crypto.randomUUID(), kind: r.kind, entityId: r.entityId, parents: r.heads,
        value: r.value, uploaded: false, protocol };
      const prior = entities.get(r.key)?.value;
      const value = r.value ? withLocalAudio(M.normalize(r.kind, r.value), prior) : null;
      ops.push(op);
      rows.push({ kind: r.kind, id: r.entityId, value, heads: [op.id] });
      for (const loser of r.losers)
        copies.push({ key: r.key, kind: r.kind, id: r.entityId, fields: r.fields,
          title: loser.value?.title || loser.value?.name || "", versionId: loser.id,
          value: loser.value, savedAt: Date.now() });
    }
    return { ops, rows, copies };
  }
  function writeResolution(tx, { ops, rows, copies }, priorCopies) {
    for (const op of ops) tx.objectStore("journal").put(op, op.id);
    for (const row of rows) tx.objectStore("entities").put(row, M.key(row.kind, row.id));
    if (copies.length) {
      const known = new Set((priorCopies || []).map((c) => c.versionId));
      const merged = [...copies.filter((c) => !known.has(c.versionId)), ...(priorCopies || [])].slice(0, 60);
      tx.objectStore("meta").put(merged, "conflict-copies");
    }
  }
  async function autoResolve(protocol = "v3") {
    return serial(async () => {
      const result = await resolveInside(protocol);
      if (!result.ops.length) return 0;
      const prior = await get("meta", "conflict-copies");
      await transaction(["entities", "journal", "meta"], (tx) => writeResolution(tx, result, prior));
      notify();
      return result.ops.length;
    });
  }
  async function acknowledge(ids) {
    return serial(async () => {
      const ops = await all("journal");
      await transaction(["journal"], (tx) => {
        for (const op of ops)
          if (ids.includes(op.id))
            tx.objectStore("journal").put({ ...op, uploaded: true }, op.id);
      });
    });
  }
  async function republishLegacy() {
    return serial(async () => {
      if (await get("meta", "legacy-republished-v2")) return 0;
      const legacy = (await all("journal")).filter(
        (op) => op.id.startsWith("legacy-") && op.uploaded,
      );
      await transaction(["journal", "meta"], (tx) => {
        for (const op of legacy)
          tx.objectStore("journal").put({ ...op, uploaded: false }, op.id);
        tx.objectStore("meta").put(true, "legacy-republished-v2");
      });
      return legacy.length;
    });
  }
  // Applies remote changes, then merges any concurrent edits field by field.
  // Returns the entity keys whose visible value changed. resolve=false leaves
  // concurrent edits for a later merge or autoResolve().
  async function merge(bundles, protocol = "v2", { resolve = true } = {}) {
    const media = [];
    for (const b of bundles) {
      validateBundle(b, protocol);
      for (const [id, m] of Object.entries(b.media || {}))
        media.push({ id, name: m.name, blob: await (await fetch(m.data)).blob() });
    }
    return serial(async () => {
      const known = (await all("journal")).filter((o) => (o.protocol || "v2") === protocol),
        old = new Map((await all("entities")).map((r) => [M.key(r.kind, r.id), r])),
        byId = new Map(known.map((o) => [o.id, o])),
        incoming = [];
      for (const b of bundles)
        for (const o of b.ops) {
          if (byId.has(o.id)) {
            M.reduce([byId.get(o.id), o]);
            continue;
          }
          const op = { ...o, value: M.publicValue(o.kind, o.value), uploaded: true, protocol };
          byId.set(o.id, op);
          incoming.push(op);
        }
      const reduced = M.reduce([...byId.values()]);
      const touched = new Set(incoming.map((o) => M.key(o.kind, o.entityId)));
      const rows = [];
      for (const key of touched) {
        const heads = reduced.heads[key];
        if (!heads) continue;
        const prior = old.get(key), sample = byId.get(heads[0]), entry = reduced.entities[key];
        if (same(prior?.heads, heads)) continue;
        const value = entry ? withLocalAudio(M.normalize(sample.kind, entry.value), prior?.value) : null;
        rows.push({ kind: sample.kind, id: sample.entityId, value, heads });
      }
      const resolution = resolve ? await resolveInside(protocol, incoming) : { ops: [], rows: [], copies: [] };
      const resolvedKeys = new Set(resolution.rows.map((r) => M.key(r.kind, r.id)));
      const priorCopies = await get("meta", "conflict-copies");
      await transaction(["entities", "journal", "media", "meta"], (tx) => {
        for (const item of media) tx.objectStore("media").put(item, item.id);
        for (const op of incoming) tx.objectStore("journal").put(op, op.id);
        for (const row of rows)
          if (!resolvedKeys.has(M.key(row.kind, row.id)))
            tx.objectStore("entities").put(row, M.key(row.kind, row.id));
        writeResolution(tx, resolution, priorCopies);
      });
      const changed = [...new Set([...rows.map((r) => M.key(r.kind, r.id)), ...resolvedKeys])].filter((key) => {
        const next = resolution.rows.find((r) => M.key(r.kind, r.id) === key) || rows.find((r) => M.key(r.kind, r.id) === key);
        return !same(old.get(key)?.value ?? null, next?.value ?? null);
      });
      if (incoming.length || resolution.ops.length) notify();
      return { changed, merged: resolution.copies.length ? [...new Set(resolution.copies.map((c) => c.key))] : [], conflicts: [] };
    });
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  async function checkpoint(session, index, bytes) {
    await transaction(["sessions", "chunks"], (tx) => {
      tx.objectStore("sessions").put(session, session.id);
      if (bytes)
        tx.objectStore("chunks").put({ sessionId: session.id, index, bytes }, [
          session.id,
          index,
        ]);
    });
  }
  async function discardSession(id) {
    await transaction(["sessions", "chunks"], (tx) => {
      tx.objectStore("sessions").delete(id);
      tx.objectStore("chunks").delete(
        IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]),
      );
    });
  }
  window.ZMinutesStore = {
    transaction, serial, convert,
    open,
    init,
    snapshot,
    put,
    migrateNote,
    noteMigrationBackups,
    remove,
    addMedia,
    removeMediaIfUnreferenced,
    mediaURL,
    portable,
    restore,
    importMissing,
    pending,
    pendingV3,
    headOps,
    cutoverV3,
    bundle,
    acknowledge,
    republishLegacy,
    merge,
    autoResolve,
    validateBundle,
    freeze,
    putMedia,
    amendable,
    amendOp,
    withLocalAudio,
    get,
    all,
    toDataURL,
    convert,
    checkpoint,
    discardSession,
    flush: () => tail,
    meta: async (k, v) =>
      transaction(["meta"], (tx) => tx.objectStore("meta").put(v, k)),
  };
})();
