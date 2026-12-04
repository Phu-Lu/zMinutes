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
          success: "Synced",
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
      clearTimeout(topStatusTimer);
      if (phase === "success" || phase === "error" || phase === "review")
        topStatusTimer = setTimeout(() => {
          if (syncPhase === phase) top.hidden = true;
        }, phase === "success" ? 4000 : 8000);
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

  async function api(path, options = {}) {
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 45000);
    try {
      const r = await fetch("https://www.googleapis.com/" + path, {
        ...options,
        signal: controller.signal,
        headers: { ...options.headers, Authorization: "Bearer " + token },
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
      return await r.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async function list(q) {
    const files = [];
    let page = "";
    do {
      const d = await api(
        "drive/v3/files?" +
          new URLSearchParams({
            q,
            fields: "nextPageToken,files(id,name,modifiedTime,appProperties)",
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

  async function upload(bundle, namespace = "changes-v3") {
    const batch = crypto.randomUUID(),
      boundary = "zm_" + batch,
      metadata = {
        name: "zminutes-changes-" + batch + ".json",
        mimeType: "application/json",
        parents: [await getFolder()],
        appProperties: { zminutes: namespace },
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

  async function existingAudioFile(recording) {
    const matches = await list(
      "trashed=false and appProperties has { key='zminutes-audio' and value='" +
        String(recording.id).replace(/\\/g, "\\\\").replace(/'/g, "\\'") +
        "' }",
    );
    return matches[0] || null;
  }

  async function uploadAudio(blob, recording) {
    const existing = await existingAudioFile(recording);
    if (existing?.id) return { id: existing.id, mimeType: blob.type, size: blob.size };
    const metadata = {
      name: recording.label || "zMinutes recording.wav",
      mimeType: blob.type || "audio/wav",
      parents: [await getFolder()],
      appProperties: { zminutes: "audio-v1", "zminutes-audio": recording.id },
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
    if (!location) throw new Error("Drive did not start the audio upload.");
    const chunkBytes = 8 * 1024 * 1024;
    let offset = 0, complete;
    while (offset < blob.size) {
      const end = Math.min(offset + chunkBytes, blob.size);
      const part = blob.slice(offset, end);
      complete = await mediaRequest(
        location,
        {
          method: "PUT",
          headers: {
            "Content-Type": metadata.mimeType,
            "Content-Length": String(part.size),
            "Content-Range": "bytes " + offset + "-" + (end - 1) + "/" + blob.size,
          },
          body: part,
        },
        180000,
        [308],
      );
      offset = end;
    }
    const saved = await complete.json();
    if (!saved?.id) throw new Error("Drive did not confirm the audio upload.");
    return { id: saved.id, mimeType: saved.mimeType || metadata.mimeType, size: Number(saved.size) || blob.size };
  }

  async function uploadPendingAudio() {
    for (const meeting of [...A.data.meetings]) {
      for (const recording of meeting.recordings || []) {
        if (!recording.audioId || recording.driveFileId) continue;
        const media = await S.get("media", recording.audioId);
        if (!media?.blob) continue;
        status("Uploading recording " + (recording.label || "") + "…", "uploading");
        const remote = await uploadAudio(media.blob, recording);
        await A.save("meetings", {
          ...meeting,
          recordings: meeting.recordings.map((item) =>
            item.id === recording.id
              ? { ...item, driveFileId: remote.id, driveMimeType: remote.mimeType, driveSize: remote.size }
              : item,
          ),
        });
      }
    }
  }

  async function downloadRemoteAudio() {
    let downloaded = 0;
    for (const meeting of [...A.data.meetings]) {
      for (const recording of meeting.recordings || []) {
        if (recording.audioId || !recording.driveFileId) continue;
        status("Downloading recording " + (recording.label || "") + "…", "downloading");
        const response = await mediaRequest(
          "https://www.googleapis.com/drive/v3/files/" +
            encodeURIComponent(recording.driveFileId) + "?alt=media",
          {},
          180000,
        );
        const audioId = await S.addMedia(
          await response.blob(),
          recording.label || "zMinutes recording.wav",
        );
        const current = A.data.meetings.find((item) => item.id === meeting.id);
        if (!current) continue;
        await A.save("meetings", {
          ...current,
          audioId,
          recordings: current.recordings.map((item) =>
            item.id === recording.id ? { ...item, audioId } : item,
          ),
        });
        downloaded++;
      }
    }
    return downloaded;
  }

  async function verifyUpload(file, payload) {
    if (!file?.id) throw new Error("Drive did not return an upload ID.");
    const remote = await api("drive/v3/files/" + file.id + "?alt=media");
    if (JSON.stringify(remote) !== JSON.stringify(payload))
      throw new Error(
        "Drive upload verification failed. Local changes are still pending.",
      );
    // Reading the uploaded file by ID is the authoritative confirmation.
    // Listing the entire append-only Drive history again here made every
    // upload slower as the workspace accumulated more changes.
  }

  async function sync(manual = true, initialize = false) {
    clearTimeout(autoSyncTimer);
    if (syncing) return;
    if (!A.ready) return;
    const client = getClientId();
    if (!client.endsWith(".apps.googleusercontent.com")) {
      if (manual) status("Save your Google OAuth Client ID in Settings first.", "setup");
      return;
    }
    if (!manual && (syncPhase === "auth" || silentAuthFailed)) {
      return;
    }
    if (A.recording || A.aiBusy) {
      status("Sync paused until recording / AI finishes", "paused");
      return;
    }
    if (!navigator.onLine) {
      status("Offline · pending changes stay on this device", "offline");
      return;
    }
    syncing = true;
    if (manual) {
      silentAuthFailed = false;
      A.feedback?.resolve("drive-sync");
    }
    status(manual ? "Connecting to Drive…" : "Auto-syncing with Drive…", "connecting");
    try {
      // Request the Google popup before the first await loses the click gesture.
      const authorization = ensureAuthorized({ silent: !manual });
      await authorization;
      await A.flush();
      await uploadPendingAudio();
      await A.flush();
      status("Checking Drive for new changes…", "downloading");
      const notesResult = await A.personal?.sync({
        list,
        api,
        upload,
        verifyUpload,
        onProgress: (phase) =>
          status(
            phase === "uploading" ? "Uploading Notes to Drive…" : "Checking Drive for Notes…",
            phase,
          ),
      });
      const seen = new Set((await S.get("meta", "drive-seen-v3")) || []),
        bundles = [],
        received = [];
      const files = await list(
        "trashed=false and appProperties has { key='zminutes' and value='changes-v3' }",
      );
      if ($("newDriveHistory")) $("newDriveHistory").hidden = true;
      for (const f of files)
        if (!seen.has(f.id)) {
          bundles.push(await api("drive/v3/files/" + f.id + "?alt=media"));
          received.push(f.id);
        }
      if (!files.length) {
        const legacyChanges = await list(
          "trashed=false and appProperties has { key='zminutes' and value='changes-v2' }",
        );
        if (legacyChanges.length && !(await S.get("meta", "drive-v3-cutover"))) {
          status("Upgrading Drive history to Notes v3…", "downloading");
          const oldBundles = [];
          for (const item of legacyChanges)
            oldBundles.push(await api("drive/v3/files/" + item.id + "?alt=media"));
          await S.merge(oldBundles, "v2");
          await S.meta(
            "drive-v2-cutover-files",
            legacyChanges.map((item) => item.id),
          );
          await A.reload();
        }
        const local = await S.snapshot();
        const hasLocalWork =
          ["meetings", "tasks", "fieldNotes"].some(
            (kind) => local[kind].length,
          ) || local.projects.some((project) => project.id !== "inbox");
        const legacy = await list(
          "trashed=false and name='zminutes-sync.json'",
        );
        if (!legacyChanges.length && legacy.length && !initialize) {
          if ($("newDriveHistory")) $("newDriveHistory").hidden = !hasLocalWork;
          status(
            "Sync paused · old Drive snapshot found. Inspect it in Recovery before starting a new history.",
            "error",
          );
          return;
        }
        if (!legacyChanges.length && hasLocalWork && !initialize) {
          if ($("newDriveHistory")) $("newDriveHistory").hidden = false;
          status(
            "Sync paused · no Drive history visible. Check account and Client ID, or start a new history in Settings.",
            "error",
          );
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
      if (bundles.length) {
        await A.flush();
        document.querySelector(".app").inert = true;
        try {
          await S.merge(bundles, "v3");
          await S.acknowledge(
            bundles.flatMap((bundle) => bundle.ops.map((op) => op.id)),
          );
          await A.reload();
          await downloadRemoteAudio();
          received.forEach((id) => seen.add(id));
          await S.meta("drive-seen-v3", [...seen]);
        } finally {
          document.querySelector(".app").inert = false;
        }
      }
      const pending = await S.pendingV3();
      if (
        !files.length &&
        !bundles.length &&
        !pending.some((op) => op.kind !== "projects" || op.entityId !== "inbox")
      ) {
        lastSyncAt = Date.now();
        if (!manual && !notesResult?.hasNotes) {
          status("Drive connected · no meetings yet", "idle");
          return;
        }
        status(
          notesResult?.hasNotes
            ? notesResult.conflicts
              ? "Notes synced · review Notes conflicts"
              : "Notes synced · no meeting data on Drive"
            : "No Drive data found. Check the Google account and Client ID before adding meetings.",
          notesResult?.hasNotes ? "success" : "error",
        );
        return;
      }
      for (let i = 0; i < pending.length; i += 30) {
        const batch = pending.slice(i, i + 30),
          payload = await S.bundle(batch, "v3");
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
      const stillPending = (await S.pendingV3()).length;
      status(
        notesResult?.conflicts
          ? "Notes sync conflicts · review Personal Notes"
          : A.conflicts.length
            ? `${A.conflicts.length} sync conflict(s) · review Settings before editing those items`
            : stillPending
              ? "New changes are waiting for sync"
              : "Synced · " + new Date().toLocaleTimeString(),
        notesResult?.conflicts || A.conflicts.length
          ? "review"
          : stillPending
            ? "pending"
            : "success",
      );
      if (stillPending) scheduleAutoSync(AUTO_SYNC_DEBOUNCE_MS);
    } catch (e) {
      console.error(e);
      status(
        "Sync needs attention · " + e.message,
        e.code === "DRIVE_AUTH" ? "auth" : e.code === "DRIVE_SETUP" ? "setup" : "error",
      );
      if (manual) A.notice(e.message, true, { source: "drive-sync" });
    } finally {
      syncing = false;
      renderSyncControls();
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

  // 5. Background heartbeat every 3 minutes while open
  setInterval(() => {
    if (document.visibilityState !== "visible") return;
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
        !confirm(
          "Replace this device’s data with the backup? Current data will be downloaded first.",
        )
      )
        return;
      await A.flush();
      A.download(
        new Blob([JSON.stringify(await S.portable())], {
          type: "application/json",
        }),
        "zMinutes-before-restore-" + Date.now() + ".json",
      );
      document.querySelector(".app").inert = true;
      try {
        await S.restore(raw);
        await A.reload();
        A.notice("Backup restored.");
      } finally {
        document.querySelector(".app").inert = false;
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
