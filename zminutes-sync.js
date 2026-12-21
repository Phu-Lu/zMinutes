/* Append-only Drive changes: concurrent devices never replace a shared snapshot. */
(() => {
  const A = ZM,
    S = ZMinutesStore,
    $ = A.$,
    CLIENT = "zminutes-drive-client-id",
    TOKEN_CACHE = "zminutes-drive-token-v1",
    USER_HINT = "zminutes-drive-user-hint-v1",
    AUTO_SYNC_DEBOUNCE_MS = 4000,
    AUTO_SYNC_COOLDOWN_MS = 45000,
    AUTO_SYNC_INTERVAL_MS = 180000;

  let token = "",
    tokenExpiresAt = 0,
    authorizedClient = "",
    folder = "",
    syncing = false,
    gis,
    gisLoading = false,
    syncPhase = "idle",
    topStatusTimer,
    autoSyncTimer,
    lastSyncAt = 0,
    silentAuthFailed = false;

  const getClientId = () => ($("driveClientId")?.value || "").trim();

  function saveTokenCache(accessToken, expiresAt, clientId) {
    token = accessToken;
    tokenExpiresAt = expiresAt;
    authorizedClient = clientId;
    silentAuthFailed = false;
    try {
      localStorage.setItem(
        TOKEN_CACHE,
        JSON.stringify({ token: accessToken, expiresAt, client: clientId }),
      );
    } catch {}
  }

  function clearTokenCache() {
    token = "";
    tokenExpiresAt = 0;
    authorizedClient = "";
    try {
      localStorage.removeItem(TOKEN_CACHE);
    } catch {}
  }

  function loadTokenCache() {
    const client = getClientId();
    if (!client) return false;
    if (token && authorizedClient === client && Date.now() < tokenExpiresAt - 60000) {
      return true;
    }
    try {
      const raw = JSON.parse(localStorage.getItem(TOKEN_CACHE) || "null");
      if (
        raw &&
        raw.token &&
        raw.client === client &&
        Number(raw.expiresAt) > Date.now() + 60000
      ) {
        token = raw.token;
        tokenExpiresAt = Number(raw.expiresAt);
        authorizedClient = raw.client;
        return true;
      }
    } catch {}
    return false;
  }

  function getUserHint() {
    try {
      return localStorage.getItem(USER_HINT) || "";
    } catch {
      return "";
    }
  }

  async function refreshUserHint() {
    if (!token) return;
    try {
      const res = await fetch(
        "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)",
        { headers: { Authorization: "Bearer " + token } },
      );
      if (!res.ok) return;
      const data = await res.json();
      const email = data?.user?.emailAddress?.trim();
      if (email) localStorage.setItem(USER_HINT, email);
    } catch {}
  }

  const renderSyncControls = () => {
    const reconnect = syncPhase === "auth";
    const busy = syncing || gisLoading;
    for (const button of [$("syncBtn"), $("syncSettingsBtn")]) {
      if (!button) continue;
      button.disabled = busy;
      button.setAttribute("aria-busy", String(busy));
    }
    if ($("syncBtn")) {
      $("syncBtn").title = reconnect
        ? "Reconnect Google Drive and sync"
        : "Auto-sync active · Click to sync now";
      $("syncBtn").setAttribute("aria-label", $("syncBtn").title);
      const lbl = $("syncBtn").querySelector(".action-label");
      if (lbl) lbl.textContent = reconnect ? "Reconnect & sync" : "Sync";
    }
    if ($("syncSettingsBtn")) {
      $("syncSettingsBtn").textContent = reconnect ? "Reconnect & sync" : "↻ Sync now";
    }
  };

  const status = (s, phase = "idle") => {
    syncPhase = phase;
    if ($("syncState")) $("syncState").textContent = s;
    if ($("driveStatus")) $("driveStatus").textContent = s;
    const top = $("syncTopStatus"),
      short =
        {
          loading: "Loading Google sign-in…",
          connecting: "Connecting…",
          downloading: "Checking Drive…",
          uploading: "Uploading…",
          verifying: "Verifying…",
          success: lastSyncAt ? "Synced " + new Date(lastSyncAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Synced",
          auth: "Reconnect Drive",
          error: "Sync needs attention",
          review: "Review sync conflicts",
          offline: "Offline · saved locally",
          paused: "Sync paused",
          pending: "Changes to sync",
          setup: "Set up Drive",
        }[phase] || "";
    if (top) {
      top.textContent = short;
      top.hidden = !short;
      top.dataset.state = phase;
      top.title = s;
      // The chip stays visible: it is the at-a-glance sync state. Tapping it
      // syncs now (and, after a session expiry, reconnects with a user gesture).
      clearTimeout(topStatusTimer);
      top.setAttribute("role", "button");
      top.tabIndex = 0;
    }
    renderSyncControls();
  };

  try {
    $("driveClientId").value = localStorage.getItem(CLIENT) || "";
    loadTokenCache();
  } catch {}

  async function loadGIS({ passive = false } = {}) {
    if (window.google?.accounts?.oauth2) return;
    if (gis) return gis;
    gisLoading = true;
    if (passive) renderSyncControls();
    else status("Loading Google sign-in…", "loading");
    gis = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      const timer = setTimeout(() => {
        s.remove();
        reject(new Error("Google sign-in did not load. Check your connection."));
      }, 15000);
      s.onload = () => {
        clearTimeout(timer);
        window.google?.accounts?.oauth2
          ? resolve()
          : reject(new Error("Google sign-in unavailable"));
      };
      s.onerror = () => {
        clearTimeout(timer);
        s.remove();
        reject(new Error("Could not load Google sign-in"));
      };
      document.head.append(s);
    })
      .catch((e) => {
        gis = null;
        throw e;
      })
      .finally(() => {
        gisLoading = false;
        if (syncing && syncPhase === "loading")
          status("Waiting for Google sign-in…", "connecting");
        else renderSyncControls();
      });
    return gis;
  }

  async function authorize({ silent = false } = {}) {
    const client = getClientId();
    if (!client.endsWith(".apps.googleusercontent.com")) {
      const error = new Error("Save your Google OAuth Client ID in Settings first.");
      error.code = "DRIVE_SETUP";
      throw error;
    }
    if (!window.google?.accounts?.oauth2) {
      await loadGIS({ passive: silent });
    }
    const hint = getUserHint();
    await new Promise((resolve, reject) => {
      let finished = false;
      const fail = (message, code) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        if (silent) silentAuthFailed = true;
        const error = new Error(message);
        error.code = code;
        reject(error);
      };
      const timer = setTimeout(
        () => {
          fail(
            silent
              ? "Google session expired. Tap Reconnect & sync to continue."
              : "Google sign-in timed out. Tap Reconnect & sync to retry.",
            "DRIVE_AUTH",
          );
        },
        silent ? 8000 : 60000,
      );
      try {
        const c = google.accounts.oauth2.initTokenClient({
          client_id: client,
          scope: "https://www.googleapis.com/auth/drive.file",
          ...(hint ? { hint } : {}),
          error_callback: (error) =>
            fail(
              error.type === "popup_failed_to_open"
                ? "Google sign-in popup was blocked. Allow popups, then tap Reconnect & sync."
                : "Google sign-in was closed or canceled. Tap Reconnect & sync to retry.",
              "DRIVE_AUTH",
            ),
          callback: (response) => {
            if (response.error || !response.access_token)
              return fail(
                response.error === "access_denied"
                  ? "Google access was denied. Check the company account or ask IT to allow this app."
                  : response.error_description || response.error || "Google sign-in failed.",
                response.error === "access_denied" ? "DRIVE_FORBIDDEN" : "DRIVE_AUTH",
              );
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            const expiresAt = Date.now() + (Number(response.expires_in) || 3600) * 1000;
            saveTokenCache(response.access_token, expiresAt, client);
            folder = "";
            refreshUserHint();
            resolve();
          },
        });
        c.requestAccessToken(
          silent ? { prompt: "", ...(hint ? { hint } : {}) } : hint ? { hint } : {},
        );
      } catch (error) {
        fail("Google sign-in popup could not open. Allow popups and retry.", "DRIVE_AUTH");
      }
    });
  }

  async function ensureAuthorized({ silent = false } = {}) {
    if (loadTokenCache()) return;
    clearTokenCache();
    await authorize({ silent });
  }

  async function api(path, { timeout = 45000, ...options } = {}) {
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), timeout);
    try {
      const r = await fetch("https://www.googleapis.com/" + path, {
        ...options,
        signal: controller.signal,
        headers: { ...options.headers, Authorization: "Bearer " + token },
      }).catch((e) => {
        throw controller.signal.aborted ? timedOut() : e;
      });
      if (!r.ok) {
        if (r.status === 401) {
          clearTokenCache();
          const error = new Error("Google session expired. Tap Reconnect & sync to finish syncing.");
          error.code = "DRIVE_AUTH";
          throw error;
        }
        if (r.status === 403) {
          const error = new Error(
            "Drive denied access (403). Check the company account, OAuth permission, or IT policy.",
          );
          error.code = "DRIVE_FORBIDDEN";
          throw error;
        }
        let detail = "";
        try {
          const err = await r.json();
          if (err?.error?.message) detail = " (" + err.error.message + ")";
        } catch {}
        throw new Error("Drive returned " + r.status + detail);
      }
      return await r.json().catch((e) => {
        throw controller.signal.aborted ? timedOut() : e;
      });
    } finally {
      clearTimeout(timer);
    }
  }
  function timedOut() {
    const error = new Error("Drive took too long to respond. Check the connection and sync again; what was already downloaded is kept.");
    error.code = "DRIVE_TIMEOUT";
    return error;
  }

  async function list(q) {
    const files = [];
    let page = "";
    do {
      const d = await api(
        "drive/v3/files?" +
          new URLSearchParams({
            q,
            fields: "nextPageToken,files(id,name,size,modifiedTime,appProperties)",
            pageSize: "1000",
            ...(page ? { pageToken: page } : {}),
          }),
      );
      files.push(...d.files);
      page = d.nextPageToken || "";
    } while (page);
    return files;
  }

  async function getFolder() {
    if (folder) return folder;
    const folders = await list(
      "name='zMinutes' and mimeType='application/vnd.google-apps.folder' and trashed=false",
    );
    if (folders.length)
      return (folder = folders.sort((a, b) => a.id.localeCompare(b.id))[0].id);
    return (folder = (
      await api("drive/v3/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "zMinutes",
          mimeType: "application/vnd.google-apps.folder",
        }),
      })
    ).id);
  }

  async function upload(bundle, namespace = "changes-v3", properties = {}) {
    const batch = crypto.randomUUID(),
      boundary = "zm_" + batch,
      metadata = {
        name: (namespace === SNAPSHOT_NS ? "zminutes-snapshot-" : "zminutes-changes-") + batch + ".json",
        mimeType: "application/json",
        parents: [await getFolder()],
        appProperties: { zminutes: namespace, ...properties },
      },
      body = new Blob([
        "--" + boundary + "\r\nContent-Type: application/json\r\n\r\n",
        JSON.stringify(metadata),
        "\r\n--" + boundary + "\r\nContent-Type: application/json\r\n\r\n",
        JSON.stringify(bundle),
        "\r\n--" + boundary + "--",
      ]);
    return api("upload/drive/v3/files?uploadType=multipart&fields=id", {
      method: "POST",
      headers: { "Content-Type": "multipart/related; boundary=" + boundary },
      body,
    });
  }

  // Audio is kept as an ordinary Drive file, separate from the small,
  // append-only change bundles. Resumable upload avoids keeping a long
  // recording in a base64 string and survives slow connections much better.
  async function mediaRequest(url, options = {}, timeout = 120000, allowed = []) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: { ...options.headers, Authorization: "Bearer " + token },
      });
      if (allowed.includes(response.status)) return response;
      if (response.status === 401) {
        clearTokenCache();
        const error = new Error("Google session expired while syncing audio.");
        error.code = "DRIVE_AUTH";
        throw error;
      }
      if (response.status === 403) {
        const error = new Error("Drive denied access while syncing audio.");
        error.code = "DRIVE_FORBIDDEN";
        throw error;
      }
      if (!response.ok) {
        let detail = "";
        try {
          const err = await response.json();
          if (err?.error?.message) detail = " (" + err.error.message + ")";
        } catch {}
        throw new Error("Drive audio transfer returned " + response.status + detail);
      }
      return response;
    } finally {
      clearTimeout(timer);
    }
  }

  const quote = (v) => String(v).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  async function findByProperty(key, value) {
    const matches = await list(
      "trashed=false and appProperties has { key='" + key + "' and value='" + quote(value) + "' }",
    );
    return matches[0] || null;
  }

  // Resumable upload for any binary file (audio, photos). Re-uses an existing
  // Drive copy with the same identifying property, so retries never duplicate.
  async function uploadBlob(blob, name, properties, identity) {
    const existing = await findByProperty(identity[0], identity[1]);
    if (existing?.id) return { id: existing.id, mimeType: blob.type, size: blob.size };
    const metadata = {
      name: name || "zMinutes file",
      mimeType: blob.type || "application/octet-stream",
      parents: [await getFolder()],
      appProperties: properties,
    };
    const start = await mediaRequest(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,mimeType,size",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Type": metadata.mimeType,
          "X-Upload-Content-Length": String(blob.size),
        },
        body: JSON.stringify(metadata),
      },
    );
    const location = start.headers.get("Location");
    if (!location) throw new Error("Drive did not start the upload.");
    const chunkBytes = 8 * 1024 * 1024;
    let offset = 0, complete;
    do {
      const end = Math.min(offset + chunkBytes, blob.size);
      const part = blob.slice(offset, end);
      complete = await mediaRequest(
        location,
        {
          method: "PUT",
          headers: {
            "Content-Type": metadata.mimeType,
            ...(blob.size ? { "Content-Range": "bytes " + offset + "-" + (end - 1) + "/" + blob.size } : {}),
          },
          body: part,
        },
        180000,
        [308],
      );
      offset = end;
    } while (offset < blob.size);
    const saved = await complete.json();
    if (!saved?.id) throw new Error("Drive did not confirm the upload.");
    return { id: saved.id, mimeType: saved.mimeType || metadata.mimeType, size: Number(saved.size) || blob.size };
  }

  const uploadAudio = (blob, recording) =>
    uploadBlob(
      blob,
      recording.label || "zMinutes recording.wav",
      { zminutes: "audio-v1", "zminutes-audio": recording.id },
      ["zminutes-audio", recording.id],
    );

  /* ---- Photos: uploaded once as their own Drive files, referenced by ID ---- */
  async function uploadMedia(ids) {
    const done = new Set((await S.get("meta", "drive-media-v1")) || []);
    let changed = false;
    for (const id of new Set(ids)) {
      if (!id || done.has(id)) continue;
      const item = await S.get("media", id);
      if (!item?.blob) continue; // Missing locally: the receiver keeps the reference.
      await uploadBlob(item.blob, item.name || "zMinutes photo", { zminutes: "media-v1", "zminutes-media": id }, ["zminutes-media", id]);
      done.add(id);
      changed = true;
    }
    if (changed) await S.meta("drive-media-v1", [...done]);
  }
  const photoIds = (ops) => ops.flatMap((op) => (op.value?.photos || []).map((p) => p.mediaId)).filter(Boolean);

  /* ---- Background transfers: never block or fail the record sync ---- */
  const AUDIO_PREF = "zminutes-sync-audio";
  const audioEnabled = () => {
    try {
      return localStorage.getItem(AUDIO_PREF) !== "0";
    } catch {
      return true;
    }
  };
  const failures = new Map(); // id -> next retry time
  const RETRY_MS = 10 * 60 * 1000;
  let transferring = false, transferNote = "";
  const canTry = (id) => (failures.get(id) || 0) <= Date.now();
  const failed = (id, error) => {
    console.warn("zMinutes background transfer failed", id, error);
    failures.set(id, Date.now() + RETRY_MS);
  };
  function noteTransfer(text) {
    transferNote = text;
    if ($("driveTransferStatus")) $("driveTransferStatus").textContent = text;
  }

  async function downloadMissingMedia() {
    const wanted = new Set();
    for (const kind of ["meetings", "fieldNotes"])
      for (const record of A.data[kind] || [])
        for (const p of record.photos || []) if (p.mediaId) wanted.add(p.mediaId);
    for (const row of (await S.all("personalNotes")) || [])
      for (const p of row.value?.photos || []) if (p.mediaId) wanted.add(p.mediaId);
    let fetched = 0;
    for (const id of wanted) {
      if (!canTry(id) || (await S.get("media", id))) continue;
      try {
        const file = await findByProperty("zminutes-media", id);
        if (!file) {
          failures.set(id, Date.now() + RETRY_MS);
          continue;
        }
        noteTransfer("Downloading photos…");
        const response = await mediaRequest(
          "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(file.id) + "?alt=media",
          {},
          120000,
        );
        await S.putMedia(id, await response.blob(), file.name);
        fetched++;
      } catch (e) {
        if (e.code === "DRIVE_AUTH") throw e;
        failed(id, e);
      }
    }
    if (fetched) A.loadImages?.();
    return fetched;
  }

  // Each step re-reads the *current* meeting right before saving, so notes
  // typed during a long upload are never overwritten by a stale copy.
  async function patchRecording(meetingId, recordingId, patch) {
    await A.flush();
    const current = A.data.meetings.find((m) => m.id === meetingId);
    if (!current?.recordings?.some((r) => r.id === recordingId)) return false;
    const recordings = current.recordings.map((r) => (r.id === recordingId ? { ...r, ...patch } : r));
    const withAudio = recordings.filter((r) => r.audioId);
    await A.save("meetings", {
      ...current,
      recordings,
      audioId: withAudio.length ? withAudio[withAudio.length - 1].audioId : current.audioId,
    });
    return true;
  }

  async function uploadPendingAudio() {
    for (const meeting of [...A.data.meetings])
      for (const recording of meeting.recordings || []) {
        if (A.recording || !recording.audioId || recording.driveFileId || !canTry(recording.id)) continue;
        try {
          const media = await S.get("media", recording.audioId);
          if (!media?.blob) continue;
          noteTransfer("Uploading recording " + (recording.label || "") + "…");
          const remote = await uploadAudio(media.blob, recording);
          await patchRecording(meeting.id, recording.id, {
            driveFileId: remote.id,
            driveMimeType: remote.mimeType,
            driveSize: remote.size,
          });
        } catch (e) {
          if (e.code === "DRIVE_AUTH") throw e;
          failed(recording.id, e);
        }
      }
  }

  async function downloadRemoteAudio() {
    let downloaded = 0;
    for (const meeting of [...A.data.meetings])
      for (const recording of meeting.recordings || []) {
        if (A.recording || recording.audioId || !recording.driveFileId || !canTry(recording.id)) continue;
        try {
          noteTransfer("Downloading recording " + (recording.label || "") + "…");
          const response = await mediaRequest(
            "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(recording.driveFileId) + "?alt=media",
            {},
            180000,
          );
          const audioId = await S.addMedia(await response.blob(), recording.label || "zMinutes recording.wav");
          if (await patchRecording(meeting.id, recording.id, { audioId })) downloaded++;
        } catch (e) {
          if (e.code === "DRIVE_AUTH") throw e;
          failed(recording.id, e);
        }
      }
    return downloaded;
  }

  async function backgroundTransfers() {
    if (transferring || syncing || !token || A.recording) return;
    transferring = true;
    try {
      await downloadMissingMedia();
      if (audioEnabled()) {
        await uploadPendingAudio();
        await downloadRemoteAudio();
      }
      // Recording references changed: push them with the next quiet sync.
      if ((await S.pendingV3()).length) scheduleAutoSync(AUTO_SYNC_DEBOUNCE_MS);
    } catch (e) {
      if (e.code === "DRIVE_AUTH") status("Google session expired · tap to reconnect", "auth");
      else console.warn(e);
    } finally {
      transferring = false;
      noteTransfer("");
    }
  }

  async function verifyUpload(file, payload) {
    if (!file?.id) throw new Error("Drive did not return an upload ID.");
    const remote = await api("drive/v3/files/" + file.id + "?alt=media");
    if (JSON.stringify(remote) !== JSON.stringify(payload))
      throw new Error("Drive upload verification failed. Local changes are still pending.");
  }

  /* ---- Change listing: incremental, with a full scan once a day ---- */
  const BATCH_FILES = 10, BATCH_BYTES = 20e6;
  const CHANGES_Q = "trashed=false and appProperties has { key='zminutes' and value='changes-v3' }";
  async function listChanges(seenCount) {
    const cursor = (await S.get("meta", "drive-list-v3")) || {};
    const full = !seenCount || !cursor.since || Date.now() - (cursor.full || 0) > 24 * 3600 * 1000;
    const since = new Date((cursor.since || 0) - 15 * 60 * 1000).toISOString();
    const files = await list(full ? CHANGES_Q : CHANGES_Q + " and modifiedTime > '" + since + "'");
    const newest = files.reduce((max, f) => Math.max(max, Date.parse(f.modifiedTime) || 0), cursor.since || 0);
    return { files, full, cursor: { since: newest, full: full ? Date.now() : cursor.full } };
  }

  /* ---- Snapshots: a new device starts from the latest state instead of
     downloading every change file ever written ---- */
  const SNAPSHOT_NS = "snapshot-v3", SNAPSHOT_EVERY = 40;
  const SNAPSHOT_Q = "trashed=false and appProperties has { key='zminutes' and value='" + SNAPSHOT_NS + "' }";
  const covers = (f) => Number(f.appProperties?.["zminutes-covers"]) || 0;
  const byCoverage = (a, b) => covers(b) - covers(a) || (Date.parse(b.modifiedTime) || 0) - (Date.parse(a.modifiedTime) || 0);

  // Returns how many change files the snapshot covered (0: none was used).
  // A snapshot that cannot be read is skipped and every change is
  // downloaded as before; connection and auth errors still fail the sync.
  async function loadSnapshot(seen) {
    const snap = (await list(SNAPSHOT_Q)).sort(byCoverage)[0];
    if (!snap) return 0;
    status("Downloading the latest Drive snapshot…", "downloading");
    let data;
    try {
      data = await api("drive/v3/files/" + snap.id + "?alt=media", { timeout: downloadTimeout(snap.size) });
    } catch (e) {
      if (!unreadable(e)) throw e;
      console.warn("Drive snapshot unreadable; downloading every change instead", e);
      return 0;
    }
    try {
      if (data?.app !== "zMinutes" || data.format !== SNAPSHOT_NS || !Array.isArray(data.covers) || !Array.isArray(data.ops))
        throw new Error("Invalid Drive snapshot");
      status("Merging the Drive snapshot…", "downloading");
      await A.flush();
      const result = await S.merge([{ app: "zMinutes", format: "changes-v3", ops: data.ops, media: {} }], "v3");
      data.covers.forEach((id) => seen.add(id));
      await S.meta("drive-seen-v3", [...seen]);
      await A.applyRemote(result.changed, result.merged);
      return data.covers.length;
    } catch (e) {
      console.warn("Drive snapshot skipped; downloading every change instead", e);
      return 0;
    }
  }

  // After a complete sync with nothing left to upload: once SNAPSHOT_EVERY
  // change files have piled up since the last snapshot, save a new one.
  // Photos it refers to are uploaded as files first (older ones were only
  // embedded in change files a new device will now skip). The two newest
  // snapshots are kept.
  async function maybeWriteSnapshot(seen) {
    const snaps = (await list(SNAPSHOT_Q)).sort(byCoverage);
    if (seen.size - (snaps[0] ? covers(snaps[0]) : 0) < SNAPSHOT_EVERY) return false;
    if ((await S.pendingV3()).length) return false;
    const { ops } = await S.bundle(await S.headOps("v3"), "v3", false);
    if (!ops.length) return false;
    status("Saving a Drive snapshot for new devices…", "uploading");
    await uploadMedia(photoIds(ops));
    const coverIds = [...seen];
    await upload({ app: "zMinutes", format: SNAPSHOT_NS, created: Date.now(), covers: coverIds, ops }, SNAPSHOT_NS,
      { "zminutes-covers": String(coverIds.length) });
    for (const old of snaps.slice(1))
      await api("drive/v3/files/" + old.id + "?fields=id", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trashed: true }),
      });
    return true;
  }

  // A change file that is gone or is not JSON will never become readable, so
  // it is set aside. Network, auth and server errors still fail the sync and
  // are retried.
  const unreadable = (e) => e instanceof SyntaxError || /Drive returned 404\b/.test(e?.message || "");
  // Big change files on a slow phone connection need more than the usual
  // 45 s: allow about 20 KB/s, up to 10 minutes for one file.
  const downloadTimeout = (size) => Math.min(600000, 45000 + ((+size || 0) / 20000) * 1000);
  async function downloadChange({ id, size }, bad) {
    try {
      return await api("drive/v3/files/" + id + "?alt=media", { timeout: downloadTimeout(size) });
    } catch (e) {
      if (!unreadable(e)) throw e;
      console.warn("Skipping unreadable Drive change file", id, e);
      bad.add(id);
      return null;
    }
  }

  // Merge what is valid; a malformed or incompatible file is set aside and
  // reported once instead of blocking every future sync.
  // resolve=false: an early batch of a long first download; concurrent edits
  // are merged once at the end, after the later files that may settle them.
  async function mergeBundles(entries, bad, resolve = true) {
    const valid = [];
    for (const entry of entries)
      try {
        S.validateBundle(entry.bundle, "v3");
        valid.push(entry);
      } catch (e) {
        console.warn("Skipping unreadable Drive change file", entry.id, e);
        bad.add(entry.id);
      }
    if (!valid.length) return { changed: [], merged: [], accepted: [] };
    try {
      const result = await S.merge(valid.map((e) => e.bundle), "v3", { resolve });
      return { ...result, accepted: valid.map((e) => e.id) };
    } catch (e) {
      const changed = new Set(), merged = new Set(), accepted = [];
      for (const entry of valid)
        try {
          const r = await S.merge([entry.bundle], "v3", { resolve });
          r.changed.forEach((k) => changed.add(k));
          r.merged.forEach((k) => merged.add(k));
          accepted.push(entry.id);
        } catch (err) {
          console.warn("Skipping Drive change file that conflicts with local history", entry.id, err);
          bad.add(entry.id);
        }
      return { changed: [...changed], merged: [...merged], accepted };
    }
  }

  function sync(manual = true, initialize = false) {
    clearTimeout(autoSyncTimer);
    if (syncing || !A.ready) return Promise.resolve();
    const client = getClientId();
    if (!client.endsWith(".apps.googleusercontent.com")) {
      if (manual) status("Save your Google OAuth Client ID in Settings first.", "setup");
      return Promise.resolve();
    }
    if (!manual && (syncPhase === "auth" || silentAuthFailed)) return Promise.resolve();
    if (A.recording || A.aiBusy) {
      status("Sync paused until recording / AI finishes", "paused");
      return Promise.resolve();
    }
    if (!navigator.onLine) {
      status("Offline · pending changes stay on this device", "offline");
      return Promise.resolve();
    }
    syncing = true;
    if (manual) {
      silentAuthFailed = false;
      A.feedback?.resolve("drive-sync");
    }
    status(manual ? "Connecting to Drive…" : "Auto-syncing with Drive…", "connecting");
    // Request the Google popup before the first await loses the click gesture.
    const authorization = ensureAuthorized({ silent: !manual });
    authorization.catch(() => {});
    const run = () => runSync(manual, initialize, authorization);
    // Only one window syncs at a time; another open tab simply skips its turn.
    const locked = navigator.locks
      ? navigator.locks.request("zminutes-drive-sync", { ifAvailable: true }, (lock) => {
          if (lock) return run();
          syncing = false;
          status("Another zMinutes window is syncing…", "pending");
        })
      : run();
    return Promise.resolve(locked).finally(() => {
      syncing = false;
      renderSyncControls();
    });
  }

  async function runSync(manual, initialize, authorization) {
    try {
      await authorization;
      await A.flush();
      status("Checking Drive for new changes…", "downloading");
      const notesResult = await A.personal?.sync({
        list,
        api,
        upload,
        verifyUpload,
        uploadMedia,
        photoIds,
        unreadable,
        onProgress: (phase) =>
          status(phase === "uploading" ? "Uploading Notes to Drive…" : "Checking Drive for Notes…", phase),
      });
      const seen = new Set((await S.get("meta", "drive-seen-v3")) || []),
        bad = new Set((await S.get("meta", "drive-bad-v3")) || []),
        badBefore = bad.size;
      const { files, full, cursor } = await listChanges(seen.size);
      if ($("newDriveHistory")) $("newDriveHistory").hidden = true;
      if (!files.length && !seen.size) {
        const legacyChanges = await list(
          "trashed=false and appProperties has { key='zminutes' and value='changes-v2' }",
        );
        if (legacyChanges.length && !(await S.get("meta", "drive-v3-cutover"))) {
          status("Upgrading Drive history to Notes v3…", "downloading");
          const oldBundles = [];
          for (const item of legacyChanges)
            oldBundles.push(await api("drive/v3/files/" + item.id + "?alt=media"));
          await S.merge(oldBundles, "v2");
          await S.meta("drive-v2-cutover-files", legacyChanges.map((item) => item.id));
          await A.reload();
        }
        const local = await S.snapshot();
        const hasLocalWork =
          ["meetings", "tasks", "fieldNotes"].some((kind) => local[kind].length) ||
          local.projects.some((project) => project.id !== "inbox");
        const legacy = await list("trashed=false and name='zminutes-sync.json'");
        if (!legacyChanges.length && legacy.length && !initialize) {
          if ($("newDriveHistory")) $("newDriveHistory").hidden = !hasLocalWork;
          status("Sync paused · old Drive snapshot found. Inspect it in Recovery before starting a new history.", "error");
          return;
        }
        if (!legacyChanges.length && hasLocalWork && !initialize) {
          if ($("newDriveHistory")) $("newDriveHistory").hidden = false;
          status("Sync paused · no Drive history visible. Check account and Client ID, or start a new history in Settings.", "error");
          return;
        }
      }
      if (!(await S.get("meta", "drive-v3-cutover"))) {
        await A.flush();
        await S.cutoverV3();
        await A.reload();
      }
      if (A.recording || A.aiBusy) {
        status("Sync paused until recording / AI finishes", "paused");
        return;
      }

      // 1. Download and merge other devices' changes, oldest first, a few
      // files at a time. Each batch is saved before the next one starts, so
      // on a slow connection a failed download keeps what already arrived
      // and the next sync carries on from there.
      // A new device starts from the latest snapshot, if there is one.
      if (!seen.size && files.length) await loadSnapshot(seen);
      const todo = files
        .filter((f) => !seen.has(f.id) && !bad.has(f.id))
        .sort((a, b) => (Date.parse(a.modifiedTime) || 0) - (Date.parse(b.modifiedTime) || 0));
      const mergedKeys = [];
      let downloaded = 0;
      for (let i = 0; i < todo.length; ) {
        const entries = [];
        let bytes = 0;
        while (i < todo.length && entries.length < BATCH_FILES && bytes < BATCH_BYTES) {
          const f = todo[i++];
          status(`Downloading changes from your other devices… ${i}/${todo.length}`, "downloading");
          const bundle = await downloadChange(f, bad);
          bytes += +f.size || 0;
          if (bundle) entries.push({ id: f.id, bundle });
        }
        if (entries.length) {
          downloaded += entries.length;
          status("Merging changes from your other devices…", "downloading");
          await A.flush();
          const result = await mergeBundles(entries, bad, i >= todo.length);
          await S.acknowledge(entries.filter((e) => result.accepted.includes(e.id)).flatMap((e) => e.bundle.ops.map((op) => op.id)));
          result.accepted.forEach((id) => seen.add(id));
          mergedKeys.push(...result.merged);
          await A.applyRemote(result.changed, result.merged);
        }
        for (const id of bad) seen.add(id);
        await S.meta("drive-seen-v3", [...seen]);
        await S.meta("drive-bad-v3", [...bad]);
      }
      await S.meta("drive-list-v3", cursor);
      if (bad.size > badBefore)
        A.notice(`${bad.size - badBefore} Drive change file(s) could not be read and were skipped. Other data synced normally.`, true, { source: "drive-sync" });

      // 2. Merge concurrent edits made in other tabs of this device.
      if (await S.autoResolve("v3")) await A.applyRemote(null, []);

      // 3. Upload this device's changes; photos go first as their own files.
      const pending = await S.pendingV3();
      if (!files.length && !seen.size && !downloaded && !pending.some((op) => op.kind !== "projects" || op.entityId !== "inbox")) {
        lastSyncAt = Date.now();
        if (!manual && !notesResult?.hasNotes) {
          status("Drive connected · no meetings yet", "idle");
          return;
        }
        status(
          notesResult?.hasNotes ? "Notes synced · no meeting data on Drive" : "No Drive data found. Check the Google account and Client ID before adding meetings.",
          notesResult?.hasNotes ? "success" : "error",
        );
        return;
      }
      for (let i = 0; i < pending.length; i += 50) {
        const batch = pending.slice(i, i + 50);
        await uploadMedia(photoIds(batch));
        await S.freeze(batch.map((o) => o.id));
        const payload = await S.bundle(batch, "v3", false);
        if (payload.ops.length) {
          status("Uploading local changes to Drive…", "uploading");
          const uploaded = await upload(payload);
          status("Verifying Drive upload…", "verifying");
          await verifyUpload(uploaded, payload);
          seen.add(uploaded.id);
        }
        await S.acknowledge(batch.map((o) => o.id));
        await S.meta("drive-seen-v3", [...seen]);
      }
      lastSyncAt = Date.now();
      await A.renderConflicts();
      if (!A.conflicts.length)
        try {
          await maybeWriteSnapshot(seen);
        } catch (e) {
          if (e.code === "DRIVE_AUTH") throw e;
          console.warn("Drive snapshot not saved; it will be tried after the next sync", e);
        }
      const stillPending = (await S.pendingV3()).length;
      const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      status(
        A.conflicts.length
          ? `${A.conflicts.length} item(s) need review in Settings`
          : stillPending
            ? "New changes are waiting for sync"
            : mergedKeys.length || notesResult?.merged
              ? "Synced " + time + " · merged edits from another device"
              : "Synced " + time,
        A.conflicts.length ? "review" : stillPending ? "pending" : "success",
      );
      if (stillPending) scheduleAutoSync(AUTO_SYNC_DEBOUNCE_MS);
      else setTimeout(backgroundTransfers, 500);
    } catch (e) {
      console.error(e);
      status(
        "Sync needs attention · " + e.message,
        e.code === "DRIVE_AUTH" ? "auth" : e.code === "DRIVE_SETUP" ? "setup" : "error",
      );
      if (manual) A.notice(e.message, true, { source: "drive-sync" });
      else if (e.code !== "DRIVE_AUTH" && e.code !== "DRIVE_FORBIDDEN") scheduleAutoSync(60000);
    }
  }

  function scheduleAutoSync(delayMs = AUTO_SYNC_DEBOUNCE_MS) {
    clearTimeout(autoSyncTimer);
    const client = getClientId();
    if (!client.endsWith(".apps.googleusercontent.com")) return;
    if (syncPhase === "auth" || silentAuthFailed) return;
    if (!navigator.onLine) return;
    autoSyncTimer = setTimeout(() => {
      sync(false);
    }, delayMs);
  }

  $("saveDriveClientBtn").onclick = () =>
    A.run(async () => {
      const id = getClientId();
      if (!id.endsWith(".apps.googleusercontent.com"))
        throw new Error("Use an OAuth Web Client ID, not an API key.");
      localStorage.setItem(CLIENT, id);
      clearTokenCache();
      try {
        localStorage.removeItem(USER_HINT);
      } catch {}
      silentAuthFailed = false;
      folder = "";
      if ($("newDriveHistory")) $("newDriveHistory").hidden = true;
      await loadGIS();
      status("Ready · tap Sync now", "pending");
    });

  $("syncBtn").onclick = $("syncSettingsBtn").onclick = () => sync(true);
  $("startDriveHistoryBtn").onclick = () => sync(true, true);

  // 1. Auto-sync 4s after any local edit
  window.addEventListener("zminutes:datachange", () => {
    if (syncing) return;
    if (syncPhase !== "auth") {
      status("Changes to sync", "pending");
      scheduleAutoSync(AUTO_SYNC_DEBOUNCE_MS);
    }
  });

  // 2. Auto-sync on app startup if token is cached or user previously signed in
  window.addEventListener("zminutes:ready", () => {
    A.run(async () => {
      const hasToken = loadTokenCache();
      const hasPending =
        ((await S.get("meta", "drive-v3-cutover"))
          ? (await S.pendingV3()).length
          : (await S.pending()).length) > 0;
      status(
        hasPending ? "Changes to sync" : "Saved on this device",
        hasPending ? "pending" : "idle",
      );
      if (getClientId().endsWith(".apps.googleusercontent.com") && navigator.onLine) {
        loadGIS({ passive: true }).catch(() => {});
        if (hasToken || getUserHint()) {
          scheduleAutoSync(1500);
        }
      }
    });
  });

  // 3. Auto-sync when returning to the app / switching back to this tab
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (Date.now() - lastSyncAt < AUTO_SYNC_COOLDOWN_MS && syncPhase !== "pending") return;
    scheduleAutoSync(800);
  });

  // 4. Auto-sync as soon as internet connection is restored
  window.addEventListener("online", () => {
    scheduleAutoSync(1500);
  });

  if ($("syncTopStatus")) {
    $("syncTopStatus").addEventListener("click", () => sync(true));
    $("syncTopStatus").addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        sync(true);
      }
    });
  }
  if ($("syncAudioToggle")) {
    $("syncAudioToggle").checked = audioEnabled();
    $("syncAudioToggle").onchange = () => {
      try {
        localStorage.setItem(AUDIO_PREF, $("syncAudioToggle").checked ? "1" : "0");
      } catch {}
      if ($("syncAudioToggle").checked) setTimeout(backgroundTransfers, 500);
    };
  }

  // 5. Background heartbeat every 3 minutes while open. Google access tokens
  // last one hour: push pending work shortly before it expires so a long
  // meeting is not left unsynced when silent renewal needs a tap.
  setInterval(() => {
    if (document.visibilityState !== "visible") return;
    if (token && tokenExpiresAt - Date.now() < 5 * 60 * 1000 && tokenExpiresAt > Date.now() && syncPhase === "pending") {
      scheduleAutoSync(500);
      return;
    }
    if (Date.now() - lastSyncAt < AUTO_SYNC_INTERVAL_MS && syncPhase !== "pending") return;
    scheduleAutoSync(500);
  }, 30000);

  $("backupBtn").onclick = () =>
    A.run(async () => {
      await A.flush();
      A.download(
        new Blob([JSON.stringify(await S.portable())], {
          type: "application/json",
        }),
        "zMinutes-backup-" + A.today() + ".json",
      );
    });
  $("restoreBtn").onclick = () => $("restoreInput").click();
  $("restoreInput").onchange = (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    A.run(async () => {
      if (A.recording || A.aiBusy)
        throw new Error("Finish recording and AI requests before restoring.");
      const raw = JSON.parse(await file.text());
      ZMinutesModel.validateBackup(raw);
      window.ZMinutesPersonalStore?.validate(raw);
      if (
        !(await A.confirm(
          "Current data will be downloaded first.",
          { title: "Replace this device’s data with the backup?", ok: "Replace data" },
        ))
      )
        return;
      await A.flush();
      A.download(
        new Blob([JSON.stringify(await S.portable())], {
          type: "application/json",
        }),
        "zMinutes-before-restore-" + Date.now() + ".json",
      );
      document.querySelector(".zp-app").inert = true;
      try {
        await S.restore(raw);
        await A.reload();
        A.notice("Backup restored.");
      } finally {
        document.querySelector(".zp-app").inert = false;
      }
    });
  };
  A.sync = {
    sync,
    list,
    api,
    prepareRecovery: () => ensureAuthorized({ silent: false }),
  };
})();
