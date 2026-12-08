const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm");
const { IDBFactory, IDBKeyRange } = require("fake-indexeddb"),
  M = require("../zminutes-model");
function repository(initial = {}, db = new IDBFactory()) {
  const values = new Map(Object.entries(initial)),
    scope = {
      ZMinutesModel: M,
      indexedDB: db,
      IDBKeyRange,
      crypto: require("node:crypto").webcrypto,
      Blob,
      URL,
      fetch,
      Uint8Array,
      Event,
      console,
      navigator: {},
      localStorage: { getItem: (k) => values.get(k) || null },
      dispatchEvent() {},
      FileReader: class {
        readAsDataURL(blob) {
          blob.arrayBuffer().then((b) => {
            this.result =
              "data:" +
              blob.type +
              ";base64," +
              Buffer.from(b).toString("base64");
            this.onload();
          });
        }
      },
    };
  scope.window = scope;
  vm.runInNewContext(
    fs.readFileSync(require.resolve("../zminutes-repository.js"), "utf8"),
    scope,
  );
  return { store: scope.ZMinutesStore, db, values };
}
const change = (id, parents, title, value = true) => ({
  id,
  kind: "meetings",
  entityId: "meeting",
  parents,
  value: value ? M.normalize("meetings", { id: "meeting", title }) : null,
});
test("concurrent edits preserve both versions, order independent, retries idempotent", () => {
  const base = change("base", [], "Base"),
    a = change("a", ["base"], "PC"),
    b = change("b", ["base"], "Phone");
  const result = M.reduce([base, a, b, a]);
  assert.equal(result.conflicts.length, 1);
  assert.deepEqual(M.reduce([b, a, base]), result);
  assert.equal(
    M.reduce([base, a, b, change("resolve", ["a", "b"], "Chosen")]).conflicts
      .length,
    0,
  );
});
test("delete tombstones do not resurrect; concurrent edits remain recoverable", () => {
  const base = change("base", [], "Base"),
    deleted = change("delete", ["base"], "", false);
  assert.equal(Object.keys(M.reduce([deleted, base]).entities).length, 0);
  const r = M.reduce([deleted, base, change("edit", ["base"], "Offline edit")]);
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.entities["meetings:meeting"].value.title, "Offline edit");
});
test("migration preserves media and is idempotent; legacy action becomes one linked task", async () => {
  const { store: S, values } = repository({
    "meeting-note-data": JSON.stringify([
      {
        id: "meeting",
        title: "Tiếng Việt",
        note: "✓ ACTION ITEM: Follow up",
        audio: "data:audio/wav;base64,AAAA",
        photos: [{ id: "p", data: "data:image/png;base64,AAAA" }],
      },
    ]),
  });
  await S.init();
  const first = await S.snapshot();
  assert.equal(first.meetings[0].title, "Tiếng Việt");
  assert.ok(first.meetings[0].audioId);
  assert.equal(first.meetings[0].audio, undefined);
  assert.equal(first.tasks.length, 1);
  assert.equal((await S.all("media")).length, 2);
  assert.ok(values.has("meeting-note-data"));
  await S.init();
  assert.equal((await S.snapshot()).tasks.length, 1);
  assert.equal((await S.all("media")).length, 2);
});
test("outbox and task survive repository reopen; acknowledgement removes only uploaded changes", async () => {
  const { store: S, db } = repository();
  await S.init();
  await S.put("tasks", { id: "task", title: "Persist me" });
  const before = await S.pending();
  const { store: T } = repository({}, db);
  await T.init();
  assert.equal((await T.snapshot()).tasks[0].title, "Persist me");
  assert.equal((await T.pending()).length, before.length);
  await T.put("tasks", { id: "task", title: "Newer" });
  await T.acknowledge(before.map((o) => o.id));
  assert.equal((await T.pending()).length, 1);
});
test("remote changes retain local audio and conflict versions", async () => {
  const { store: S } = repository();
  await S.init();
  await S.put("meetings", {
    id: "meeting",
    title: "PC",
    audioId: "local-audio",
  });
  const base = (await S.all("journal")).find((o) => o.entityId === "meeting");
  await S.merge([
    {
      app: "zMinutes",
      format: "changes-v2",
      ops: [change("remote", [base.id], "Phone")],
      media: {},
    },
  ]);
  const m = (await S.snapshot()).meetings[0];
  assert.equal(m.audioId, "local-audio");
  assert.equal(m.title, "Phone");
});
test("concurrent remote change cannot silently hide this device's meeting", async () => {
  const { store: S } = repository();
  await S.init();
  await S.put("meetings", {
    id: "meeting",
    title: "Phone meeting",
    note: "Unsynced field notes",
  });
  await S.merge([
    {
      app: "zMinutes",
      format: "changes-v2",
      ops: [change("0000-remote", [], "Older PC copy")],
      media: {},
    },
  ]);
  const meeting = (await S.snapshot()).meetings[0];
  assert.equal(meeting.title, "Phone meeting");
  assert.equal(meeting.note, "Unsynced field notes");
  // Concurrent edits are merged automatically; the replaced version stays recoverable.
  assert.equal(M.reduce(await S.all("journal")).conflicts.length, 0);
  assert.equal((await S.get("meta", "conflict-copies"))[0].value.title, "Older PC copy");
});
test("legacy records mistakenly marked uploaded are queued once for v2 publishing", async () => {
  const { store: S } = repository();
  await S.init();
  await S.merge([
    {
      app: "zMinutes",
      format: "changes-v2",
      ops: [change("legacy-old-file-meeting", [], "Migrated meeting")],
      media: {},
    },
  ]);
  assert.equal(await S.republishLegacy(), 1);
  assert.equal(
    (await S.pending()).filter((op) => op.id.startsWith("legacy-")).length,
    1,
  );
  assert.equal(await S.republishLegacy(), 0);
  await S.acknowledge(["legacy-old-file-meeting"]);
  assert.equal(await S.republishLegacy(), 0);
});
test("a meeting remains visible when its project disappears", async () => {
  const { store: S } = repository();
  await S.init();
  await S.put("projects", { id: "site", name: "Site" });
  await S.put("meetings", {
    id: "meeting",
    projectId: "site",
    title: "Keep visible",
  });
  await S.remove("projects", "site");
  const snapshot = await S.snapshot();
  assert.equal(snapshot.meetings[0].projectId, "inbox");
  assert.equal(snapshot.meetings[0].title, "Keep visible");
  assert.equal(
    (await S.get("entities", "meetings:meeting")).value.projectId,
    "site",
  );
});
test("multiple recordings survive backup/restore; missing-only recovery does not overwrite", async () => {
  const { store: S } = repository();
  await S.init();
  const first = await S.addMedia(
    new Blob(["first"], { type: "audio/wav" }),
    "first.wav",
  );
  const second = await S.addMedia(
    new Blob(["second"], { type: "audio/wav" }),
    "second.wav",
  );
  await S.put("meetings", {
    id: "meeting",
    title: "Current",
    audioId: second,
    recordings: [
      { id: "clip-1", audioId: first, label: "First" },
      { id: "clip-2", audioId: second, label: "Second" },
    ],
    transcriptSegments: [
      { id: "segment-2", recordingId: "clip-2", text: "Second words" },
      { id: "segment-1", recordingId: "clip-1", text: "First words" },
    ],
  });
  const backup = await S.portable();
  assert.equal(backup.meetings[0].recordings.length, 2);
  assert.ok(
    backup.meetings[0].recordings.every((r) =>
      r.data?.startsWith("data:audio/"),
    ),
  );
  assert.match(
    M.fullTranscript(backup.meetings[0]),
    /First words[\s\S]*Second words/,
  );
  const { store: T } = repository();
  await T.init();
  await T.restore(backup);
  assert.equal((await T.snapshot()).meetings[0].recordings.length, 2);
  assert.equal((await T.all("media")).length, 2);
  await T.put("meetings", {
    ...(await T.snapshot()).meetings[0],
    title: "Keep current",
  });
  assert.equal(await T.importMissing(backup), 0);
  assert.equal((await T.snapshot()).meetings[0].title, "Keep current");
  assert.equal(
    await T.importMissing({
      ...backup,
      meetings: [...backup.meetings, { id: "lost", title: "Recovered" }],
    }),
    1,
  );
  assert.equal(
    (await T.snapshot()).meetings.find((m) => m.id === "lost").title,
    "Recovered",
  );
});
test("deleted audio stays gone without removing or reordering transcript", async () => {
  const { store: S } = repository();
  await S.init();
  const first = await S.addMedia(
      new Blob(["first"], { type: "audio/wav" }),
      "first.wav",
    ),
    second = await S.addMedia(
      new Blob(["second"], { type: "audio/wav" }),
      "second.wav",
    );
  await S.put("meetings", {
    id: "meeting",
    audioId: second,
    recordings: [
      { id: "clip-1", audioId: first, label: "First" },
      { id: "clip-2", audioId: second, label: "Second" },
    ],
    transcriptSegments: [
      { id: "segment-2", recordingId: "clip-2", text: "Second words" },
      { id: "segment-1", recordingId: "clip-1", text: "First words" },
    ],
  });
  assert.equal(await S.removeMediaIfUnreferenced(first), false);
  const before = (await S.snapshot()).meetings[0],
    order = new Map(M.orderedSegments(before).map((s, i) => [s.id, i]));
  await S.put("meetings", {
    ...before,
    recordings: before.recordings.slice(1),
    audioId: second,
    transcriptSegments: before.transcriptSegments.map((s) => ({
      ...s,
      order: order.get(s.id),
    })),
  });
  assert.equal(await S.removeMediaIfUnreferenced(first), true);
  assert.equal(await S.get("media", first), undefined);
  const remaining = (await S.snapshot()).meetings[0];
  assert.match(M.fullTranscript(remaining), /First words[\s\S]*Second words/);
  await S.put("meetings", { ...remaining, recordings: [], audioId: "" });
  assert.equal(await S.removeMediaIfUnreferenced(second), true);
  assert.equal((await S.snapshot()).meetings[0].recordings.length, 0);
  assert.equal((await S.snapshot()).meetings[0].audioId, "");
});
test("invalid restore leaves all records unchanged", async () => {
  const { store: S } = repository();
  await S.init();
  await S.put("tasks", { id: "t", title: "Keep" });
  const before = JSON.stringify(await S.snapshot());
  await assert.rejects(() =>
    S.restore({ app: "zMinutes", meetings: [], projects: [null] }),
  );
  assert.equal(JSON.stringify(await S.snapshot()), before);
});
test("restore rolls back if an IndexedDB write fails mid-transaction", async () => {
  const { store: S } = repository();
  await S.init();
  await S.put("tasks", { id: "t", title: "Keep" });
  const before = JSON.stringify(await S.snapshot()),
    db = await S.open(),
    original = db.transaction.bind(db);
  db.transaction = (names, mode) => {
    const tx = original(names, mode);
    if (mode === "readwrite" && names.includes("journal")) {
      const store = tx.objectStore("journal");
      store.put = () => {
        throw new Error("Simulated quota failure");
      };
    }
    return tx;
  };
  await assert.rejects(() =>
    S.restore({
      app: "zMinutes",
      meetings: [],
      projects: [M.inbox()],
      tasks: [{ id: "other", title: "Replace" }],
    }),
  );
  db.transaction = original;
  assert.equal(JSON.stringify(await S.snapshot()), before);
});
test("recording checkpoints survive reload and can be removed after save", async () => {
  const { store: S, db } = repository();
  await S.init();
  await S.checkpoint(
    { id: "recording", meetingId: "m" },
    0,
    new Uint8Array([1, 2]),
  );
  const { store: T } = repository({}, db);
  assert.equal((await T.all("chunks"))[0].bytes.length, 2);
  await T.discardSession("recording");
  assert.equal((await T.all("chunks")).length, 0);
});
test("a stale tab write preserves unseen conflict heads", async () => {
  const { store: S } = repository();
  await S.init();
  await S.put("meetings", { id: "m", title: "Base" });
  const base = (await S.get("entities", "meetings:m")).heads;
  await S.put("meetings", { id: "m", title: "Tab A" }, base);
  await S.put("meetings", { id: "m", title: "Tab B" }, base);
  assert.equal((await S.get("entities", "meetings:m")).heads.length, 2);
  assert.equal(M.reduce(await S.all("journal")).conflicts.length, 1);
});
test("malformed remote values cannot become silent deletions", async () => {
  const { store: S } = repository();
  await S.init();
  await S.put("meetings", { id: "meeting", title: "Keep" });
  await assert.rejects(() =>
    S.merge([
      {
        app: "zMinutes",
        format: "changes-v2",
        ops: [
          { id: "bad", kind: "meetings", entityId: "meeting", parents: [] },
        ],
      },
    ]),
  );
  assert.equal((await S.snapshot()).meetings[0].title, "Keep");
});
test("rich Notes migration saves original first, is idempotent, and survives backup", async () => {
  const { store: S } = repository();
  await S.init();
  await S.put("meetings", { id: "rich", title: "Original", note: "**Bold**\n✓ ACTION ITEM: Call back" });
  const doc = { type: "doc", content: [
    { type: "paragraph", content: [{ type: "text", text: "Bold", marks: [{ type: "bold" }] }] },
    { type: "noteCallout", attrs: { kind: "task" }, content: [{ type: "text", text: "Call back" }] },
  ] };
  const first = await S.migrateNote("rich", doc);
  assert.equal(first.value.noteOriginalMarkdown, "**Bold**\n✓ ACTION ITEM: Call back");
  assert.match(first.value.note, /✓ ACTION ITEM: Call back/);
  assert.equal((await S.noteMigrationBackups()).length, 1);
  assert.equal(JSON.stringify((await S.migrateNote("rich", doc)).heads), JSON.stringify(first.heads));
  assert.equal((await S.noteMigrationBackups()).length, 1);
  const backup = await S.portable();
  assert.equal(backup.version, 3);
  const { store: T } = repository();
  await T.init();
  await T.restore(backup);
  const restored = (await T.snapshot()).meetings.find((item) => item.id === "rich");
  assert.equal(restored.noteDoc.content[1].attrs.kind, "task");
  assert.equal(restored.noteOriginalMarkdown, first.value.noteOriginalMarkdown);
});
test("v3 cutover isolates old journal and preserves independent rich Notes conflicts", async () => {
  const { store: S } = repository();
  await S.init();
  await S.put("meetings", { id: "m", title: "Local", note: "Old", updated: 2000 });
  await S.cutoverV3();
  const before = await S.pendingV3();
  assert.ok(before.some((op) => op.kind === "meetings"));
  assert.equal((await S.bundle(before, "v3")).format, "changes-v3");
  const original = (await S.snapshot()).meetings.find((m) => m.id === "m");
  await S.merge([{ app: "zMinutes", format: "changes-v3", ops: [{
    id: "remote-v3", kind: "meetings", entityId: "m", parents: [],
    value: M.publicValue("meetings", { ...original, title: "Remote", updated: 1000 }),
  }] }], "v3");
  const conflicts = M.reduce((await S.all("journal")).filter((op) => op.protocol === "v3")).conflicts;
  assert.equal(conflicts.length, 0);
  assert.equal((await S.snapshot()).meetings.find((m) => m.id === "m").title, "Local");
  assert.ok((await S.get("meta", "conflict-copies")).some((c) => c.value.title === "Remote"));
  await assert.rejects(() => S.merge([{ app: "zMinutes", format: "changes-v2", ops: [] }], "v3"));
});
test("inline Notes photo keeps stable photo ID through backup and restore", async () => {
  const { store: S } = repository();
  await S.init();
  const mediaId = await S.addMedia(new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }), "test.png");
  const doc = { type: "doc", content: [{ type: "paragraph", content: [
    { type: "text", text: "Site photo " }, { type: "meetingImage", attrs: { photoId: "photo-1" } },
  ] }] };
  await S.put("meetings", { id: "with-photo", title: "Site", noteDoc: doc,
    photos: [{ id: "photo-1", mediaId, note: "Entrance" }] });
  const backup = await S.portable();
  assert.equal(backup.meetings[0].photos[0].id, "photo-1");
  assert.equal(backup.meetings[0].noteDoc.content[0].content[1].attrs.photoId, "photo-1");
  const { store: T } = repository();
  await T.init();
  await T.restore(backup);
  const meeting = (await T.snapshot()).meetings.find((m) => m.id === "with-photo");
  assert.ok(meeting.photos[0].mediaId);
  assert.equal(meeting.noteDoc.content[0].content[1].attrs.photoId, meeting.photos[0].id);
  assert.ok(await T.get("media", meeting.photos[0].mediaId));
});

test("field-level merge keeps both devices' edits and is identical on every device", () => {
  const meeting = (extra) => M.normalize("meetings", { id: "m", title: "Base", location: "HQ", agenda: [{ id: "a1", text: "One" }], ...extra });
  const base = { id: "base", kind: "meetings", entityId: "m", parents: [], value: M.publicValue("meetings", meeting({ updated: 1 })) };
  const pc = { id: "pc", kind: "meetings", entityId: "m", parents: ["base"], value: M.publicValue("meetings", meeting({ title: "PC title", updated: 5,
    agenda: [{ id: "a1", text: "One" }, { id: "a2", text: "From PC" }] })) };
  const phone = { id: "phone", kind: "meetings", entityId: "m", parents: ["base"], value: M.publicValue("meetings", meeting({ location: "Site B", updated: 3,
    agenda: [{ id: "a1", text: "One", done: true }, { id: "a3", text: "From phone" }], recordings: [{ id: "r1", label: "Clip", driveFileId: "drive-1" }] })) };
  const [r] = M.resolveConflicts([base, pc, phone]);
  assert.equal(r.value.title, "PC title");
  assert.equal(r.value.location, "Site B");
  assert.deepEqual(r.value.agenda.map((a) => a.id).sort(), ["a1", "a2", "a3"]);
  assert.equal(r.value.agenda.find((a) => a.id === "a1").done, true);
  assert.equal(r.value.recordings[0].driveFileId, "drive-1");
  assert.equal(r.losers.length, 0);
  const [again] = M.resolveConflicts([phone, base, pc]);
  assert.deepEqual(again.value, r.value);
  // Two devices writing their own merge change still converge without a new conflict.
  const m1 = { id: "m1", kind: "meetings", entityId: "m", parents: ["pc", "phone"], value: r.value };
  const m2 = { id: "m2", kind: "meetings", entityId: "m", parents: ["pc", "phone"], value: again.value };
  assert.equal(M.reduce([base, pc, phone, m1, m2]).conflicts.length, 0);
});
test("same field edited on both devices: newest wins, the other is returned for recovery; edit beats delete", () => {
  const doc = (text) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
  const v = (id, parents, text, updated) => ({ id, kind: "meetings", entityId: "m", parents,
    value: M.publicValue("meetings", { id: "m", title: "T", noteDoc: doc(text), updated }) });
  const [r] = M.resolveConflicts([v("b", [], "base", 1), v("x", ["b"], "older", 2), v("y", ["b"], "newer", 3)]);
  assert.equal(r.value.note, "newer");
  assert.deepEqual(r.fields, ["noteDoc"]);
  assert.equal(r.losers[0].value.note, "older");
  const del = { id: "d", kind: "meetings", entityId: "m", parents: ["b"], value: null };
  const [kept] = M.resolveConflicts([v("b", [], "base", 1), del, v("e", ["b"], "edited", 4)]);
  assert.equal(kept.value.note, "edited");
  const [gone] = M.resolveConflicts([v("b", [], "base", 1), del, { ...v("u", ["b"], "base", 1), id: "u" }]);
  assert.equal(gone.value, null);
});
test("typing amends one unsent change; frozen changes and stale tabs are never overwritten", async () => {
  const { store: S } = repository();
  await S.init();
  await S.put("tasks", { id: "t", title: "a" });
  let heads = (await S.get("entities", "tasks:t")).heads;
  for (const title of ["ab", "abc", "abcd"]) {
    await S.put("tasks", { id: "t", title }, heads);
    heads = (await S.get("entities", "tasks:t")).heads;
  }
  const mine = async () => (await S.pending()).filter((o) => o.entityId === "t");
  assert.equal((await mine()).length, 1);
  assert.equal((await mine())[0].value.title, "abcd");
  assert.equal(M.reduce(await S.all("journal")).conflicts.length, 0);
  await S.freeze(heads);
  await S.put("tasks", { id: "t", title: "after upload" }, heads);
  assert.equal((await mine()).length, 2);
  const stale = heads;
  const now = (await S.get("entities", "tasks:t")).heads;
  await S.put("tasks", { id: "t", title: "tab A" }, now);
  await S.put("tasks", { id: "t", title: "tab B (stale)" }, stale);
  assert.equal((await S.get("entities", "tasks:t")).heads.length, 2);
  assert.ok(!(await S.bundle(await S.pending(), "v2")).ops.some((o) => "frozen" in o || "base" in o));
});
test("a remote recording reference is received without losing this device's audio", async () => {
  const { store: S } = repository();
  await S.init();
  await S.put("meetings", { id: "m", title: "Meet", recordings: [{ id: "r1", audioId: "local-1", label: "Mine" }] });
  const mine = (await S.pending()).find((o) => o.entityId === "m");
  await S.freeze([mine.id]);
  await S.merge([{ app: "zMinutes", format: "changes-v2", media: {}, ops: [{
    id: "remote", kind: "meetings", entityId: "m", parents: [mine.id],
    value: M.publicValue("meetings", { id: "m", title: "Meet", recordings: [
      { id: "r1", label: "Mine", driveFileId: "drive-r1" }, { id: "r2", label: "Phone clip", driveFileId: "drive-r2" }] }) }] }]);
  const m = (await S.snapshot()).meetings[0];
  assert.equal(m.recordings.length, 2);
  assert.equal(m.recordings[0].audioId, "local-1");
  assert.equal(m.recordings[1].driveFileId, "drive-r2");
  assert.equal(m.audioId, "local-1");
});
