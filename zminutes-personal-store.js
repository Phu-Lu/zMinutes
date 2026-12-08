/* Personal Notes use separate entity/journal stores and a separate Drive namespace. */
(() => {
  const S = ZMinutesStore,
    M = ZMinutesModel;
  const key = (id) => M.key("notes", id);
  const normalize = (value) => M.normalize("notes", value);
  const all = () => S.all("personalNotes");
  const journal = () => S.all("personalJournal");
  async function save(value, parents) {
    return S.serial(async () => {
      value = value && normalize(value);
      const id = value.id,
        old = await S.get("personalNotes", id);
      const head = await S.amendable(old, parents, "", "personalJournal");
      if (head) {
        const { op, retired } = S.amendOp(head, M.publicValue("notes", value));
        const row = { id, value, heads: [op.id] };
        await S.transaction(["personalNotes", "personalJournal"], (tx) => {
          tx.objectStore("personalNotes").put(row, id);
          tx.objectStore("personalJournal").put(retired, retired.id);
          tx.objectStore("personalJournal").put(op, op.id);
        });
        window.dispatchEvent(new Event("zminutes:datachange"));
        return row;
      }
      const op = {
        id: crypto.randomUUID(),
        kind: "notes",
        entityId: id,
        parents: parents || old?.heads || [],
        value: M.publicValue("notes", value),
        uploaded: false,
      };
      const row = {
        id,
        value,
        heads: [
          ...(old?.heads || []).filter((h) => !op.parents.includes(h)),
          op.id,
        ],
      };
      await S.transaction(["personalNotes", "personalJournal"], (tx) => {
        tx.objectStore("personalNotes").put(row, id);
        tx.objectStore("personalJournal").put(op, op.id);
      });
      window.dispatchEvent(new Event("zminutes:datachange"));
      return row;
    });
  }
  async function remove(id) {
    return S.serial(async () => {
      const old = await S.get("personalNotes", id);
      const op = {
        id: crypto.randomUUID(),
        kind: "notes",
        entityId: id,
        parents: old?.heads || [],
        value: null,
        uploaded: false,
      };
      await S.transaction(["personalNotes", "personalJournal"], (tx) => {
        tx.objectStore("personalNotes").put(
          { id, value: null, heads: [op.id] },
          id,
        );
        tx.objectStore("personalJournal").put(op, op.id);
      });
      window.dispatchEvent(new Event("zminutes:datachange"));
    });
  }
  // Concurrent edits from another device are merged field by field; the
  // replaced text stays recoverable in the journal and in conflict copies.
  function resolutionRows(journalOps, oldRows) {
    const rows = [], ops = [], copies = [];
    for (const r of M.resolveConflicts(journalOps)) {
      const op = { id: crypto.randomUUID(), kind: "notes", entityId: r.entityId, parents: r.heads, value: r.value, uploaded: false };
      const prior = oldRows.find((x) => x.id === r.entityId)?.value;
      ops.push(op);
      rows.push({ id: r.entityId, value: r.value ? keepAudio(r.value, prior) : null, heads: [op.id] });
      for (const loser of r.losers)
        copies.push({ key: r.key, kind: "notes", id: r.entityId, fields: r.fields, title: loser.value?.title || "",
          versionId: loser.id, value: loser.value, savedAt: Date.now() });
    }
    return { rows, ops, copies };
  }
  function keepAudio(value, prior) {
    return normalize({
      ...value,
      recordings: (value.recordings || []).map((r) => ({
        ...r,
        audioId: prior?.recordings?.find((a) => a.id === r.id)?.audioId || "",
      })),
    });
  }
  async function writeCopies(tx, copies, prior) {
    if (!copies.length) return;
    const known = new Set((prior || []).map((c) => c.versionId));
    tx.objectStore("meta").put([...copies.filter((c) => !known.has(c.versionId)), ...(prior || [])].slice(0, 60), "conflict-copies");
  }
  function validateBundle(b) {
    if (b?.app !== "zMinutes" || b.format !== "notes-v1" || !Array.isArray(b.ops) || b.ops.some((o) => o.kind !== "notes"))
      throw new Error("Invalid Notes sync bundle");
    M.reduce(b.ops);
    for (const item of Object.values(b.media || {}))
      if (!item?.data?.startsWith("data:image/")) throw new Error("Notes sync accepts images only");
  }
  async function merge(bundles) {
    const media = [];
    for (const b of bundles) {
      validateBundle(b);
      for (const [id, item] of Object.entries(b.media || {}))
        media.push({ id, name: item.name, blob: await (await fetch(item.data)).blob() });
    }
    return S.serial(async () => {
      const known = await journal(),
        byId = new Map(known.map((o) => [o.id, o]));
      M.reduce([...known, ...bundles.flatMap((b) => b.ops)]);
      const incoming = [];
      for (const b of bundles)
        for (const op of b.ops)
          if (!byId.has(op.id)) {
            const stored = { ...op, uploaded: true };
            byId.set(op.id, stored);
            incoming.push(stored);
          }
      const all_ = [...byId.values()],
        reduced = M.reduce(all_),
        old = await all(),
        resolution = resolutionRows(all_, old),
        resolved = new Set(resolution.rows.map((r) => r.id)),
        priorCopies = await S.get("meta", "conflict-copies");
      const touched = new Set(incoming.map((o) => o.entityId));
      await S.transaction(["personalNotes", "personalJournal", "media", "meta"], (tx) => {
        for (const item of media) tx.objectStore("media").put(item, item.id);
        for (const op of incoming) tx.objectStore("personalJournal").put(op, op.id);
        for (const [k, heads] of Object.entries(reduced.heads)) {
          const id = byId.get(heads[0]).entityId;
          if (!touched.has(id) || resolved.has(id)) continue;
          const prior = old.find((r) => r.id === id);
          const value = reduced.entities[k]?.value ? keepAudio(reduced.entities[k].value, prior?.value) : null;
          tx.objectStore("personalNotes").put({ id, value, heads }, id);
        }
        for (const op of resolution.ops) tx.objectStore("personalJournal").put(op, op.id);
        for (const row of resolution.rows) tx.objectStore("personalNotes").put(row, row.id);
        writeCopies(tx, resolution.copies, priorCopies);
      });
      return [];
    });
  }
  async function autoResolve() {
    return S.serial(async () => {
      const resolution = resolutionRows(await journal(), await all());
      if (!resolution.ops.length) return 0;
      const prior = await S.get("meta", "conflict-copies");
      await S.transaction(["personalNotes", "personalJournal", "meta"], (tx) => {
        for (const op of resolution.ops) tx.objectStore("personalJournal").put(op, op.id);
        for (const row of resolution.rows) tx.objectStore("personalNotes").put(row, row.id);
        writeCopies(tx, resolution.copies, prior);
      });
      return resolution.ops.length;
    });
  }
  async function bundle(ops, embedMedia = true) {
    const media = {};
    if (embedMedia) for (const op of ops)
      for (const p of op.value?.photos || []) {
        const item = await S.get("media", p.mediaId);
        if (item)
          media[p.mediaId] = {
            name: item.name,
            data: await S.toDataURL(item.blob),
          };
        else
          throw new Error(
            "A Notes image is missing locally. Restore it before syncing.",
          );
      }
    return {
      app: "zMinutes",
      format: "notes-v1",
      ops: ops.map(({ uploaded, frozen, base, localOnly, ...op }) => op),
      media,
    };
  }
  async function acknowledge(ids) {
    await S.serial(async () => {
      const ops = await journal();
      await S.transaction(["personalJournal"], (tx) => {
        for (const op of ops)
          if (ids.includes(op.id))
            tx.objectStore("personalJournal").put(
              { ...op, uploaded: true },
              op.id,
            );
      });
    });
  }
  async function portable() {
    const notes = (await all())
      .filter((r) => r.value)
      .map((r) => normalize(r.value));
    for (const n of notes) {
      for (const p of n.photos) {
        const m = await S.get("media", p.mediaId);
        if (m) p.data = await S.toDataURL(m.blob);
        delete p.mediaId;
      }
      for (const r of n.recordings) {
        const m = await S.get("media", r.audioId);
        if (m) r.data = await S.toDataURL(m.blob);
        delete r.audioId;
      }
    }
    return notes;
  }
  function validate(raw) {
    if (raw.notes === undefined) return null;
    if (raw.version !== 4 || !Array.isArray(raw.notes))
      throw new Error("Unsupported Notes backup");
    const notes = raw.notes.map(normalize);
    if (new Set(notes.map((n) => n.id)).size !== notes.length)
      throw new Error("Duplicate Notes IDs");
    for (const n of notes) {
      for (const p of n.photos)
        if (!p.data?.startsWith("data:image/"))
          throw new Error("Backup is missing a Notes image");
      for (const r of n.recordings)
        if (r.data && !r.data.startsWith("data:audio/"))
          throw new Error("Invalid Notes audio");
    }
    return notes;
  }
  async function prepareRestore(raw) {
    const notes = validate(raw);
    if (notes === null) return null;
    const media = [];
    for (let i = 0; i < notes.length; i++)
      notes[i] = await S.convert("notes", notes[i], media);
    return { notes, media };
  }
  async function restoreRows(prepared) {
    if (!prepared) return [];
    const old = await all(),
      incoming = new Map(prepared.notes.map((n) => [n.id, n]));
    for (const r of old) if (!incoming.has(r.id)) incoming.set(r.id, null);
    return [...incoming].map(([id, value]) => {
      const op = {
        id: crypto.randomUUID(),
        kind: "notes",
        entityId: id,
        parents: old.find((r) => r.id === id)?.heads || [],
        value: M.publicValue("notes", value),
        uploaded: false,
      };
      return { row: { id, value, heads: [op.id] }, op };
    });
  }
  window.ZMinutesPersonalStore = {
    all,
    journal,
    save,
    remove,
    merge,
    autoResolve,
    validateBundle,
    bundle,
    acknowledge,
    portable,
    validate,
    prepareRestore,
    restoreRows,
    pending: async () => (await journal()).filter((o) => !o.uploaded),
    conflicts: async () => M.reduce(await journal()).conflicts,
  };
})();
