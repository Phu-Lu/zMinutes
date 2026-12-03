/* Live draft: sequential chunk transcription via A.ai.transcribePart, RMS VAD + ~0.7s pause chunking (3-5s), Stereo Me/Remote role split, docked above Meeting Notes, and Settings default toggle. */
(() => {
  const A = ZM,
    $ = A.$;

  const CaptureMod =
    typeof ZMinutesCapture !== "undefined" ? ZMinutesCapture : null;
  const Capture = CaptureMod?.Capture || null;
  const encodeWav = CaptureMod?.wav || ((parts) => new Blob(parts));
  const encodeWavStereo = CaptureMod?.wavStereo || encodeWav;

  const AI_SETTINGS_KEY = "zminutes-ai-settings-v1";
  const LIVE_DEFAULT_KEY = "zminutes-live-default-v1";

  // Option 1 VAD & sentence-pause chunking parameters (3-5s window, ~0.7s pause cutoff)
  const VAD_SPEECH_RMS = 0.0085;
  const VAD_NOISE_FLOOR_MAX = 0.006;
  const PAUSE_CUTOFF_MS = 700;
  const MIN_UTTERANCE_BYTES = 16000 * 2 * 1; // 1.0s minimum utterance
  const TARGET_WINDOW_BYTES = 16000 * 2 * 4; // 4.0s target window
  const MAX_WINDOW_BYTES = 16000 * 2 * 5; // 5.0s hard cap for live speech
  const PREROLL_FRAMES = 4; // ~340ms pre-roll
  const MAX_PENDING_CHUNKS = 3;

  let active = null;
  let originalPanelAnchor = null;

  function storageGet(key) {
    try {
      return typeof localStorage !== "undefined"
        ? localStorage.getItem(key)
        : null;
    } catch {
      return null;
    }
  }

  function storageSet(key, val) {
    try {
      if (typeof localStorage !== "undefined") localStorage.setItem(key, val);
    } catch {}
  }

  function readAiSettings() {
    try {
      return JSON.parse(storageGet(AI_SETTINGS_KEY) || "{}") || {};
    } catch {
      return {};
    }
  }

  function writeAiSettings(patch) {
    const cur = readAiSettings();
    storageSet(AI_SETTINGS_KEY, JSON.stringify({ ...cur, ...patch }));
  }

  function getLiveDefault() {
    return storageGet(LIVE_DEFAULT_KEY) === "1";
  }

  function setLiveDefault(enabled) {
    storageSet(LIVE_DEFAULT_KEY, enabled ? "1" : "0");
    if (enabled) {
      writeAiSettings({ cloudAudio: true });
      const cloudBox = $("cloudAudioEnabled");
      if (cloudBox && !cloudBox.checked) cloudBox.checked = true;
    }
    applyLiveDefaultToCurrentMeeting();
  }

  function applyLiveDefaultToCurrentMeeting() {
    const liveBox = $("liveDraftEnabled");
    if (!liveBox || liveBox.disabled || !getLiveDefault()) return;
    const m = A.current?.();
    if (m && !m.cloudAudioAllowed) {
      A.updateMeeting?.(m.id, { cloudAudioAllowed: true });
    }
    liveBox.checked = true;
  }

  function injectLiveDefaultSetting() {
    if (typeof document === "undefined" || !document.createElement) return;
    const cloudBox = $("cloudAudioEnabled");
    if (!cloudBox || $("liveDraftDefaultEnabled")) return;
    const hostLabel = cloudBox.closest?.("label");
    if (!hostLabel || !hostLabel.parentElement) return;

    const label = document.createElement("label");
    label.className = "ai-consent settings-consent";
    label.style.marginTop = "10px";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.id = "liveDraftDefaultEnabled";
    cb.checked = getLiveDefault();
    cb.onchange = () => {
      setLiveDefault(cb.checked);
      A.notice?.(
        cb.checked
          ? "Live draft & cloud transcription enabled by default for meetings."
          : "Live draft default turned off.",
      );
    };

    label.append(
      cb,
      " Default to Live draft when recording (auto-enables cloud transcription)",
    );
    hostLabel.insertAdjacentElement("afterend", label);
  }

  function injectLivePanelStyles() {
    if (typeof document === "undefined" || !document.head) return;
    if ($("zminutes-live-dock-style")) return;
    const style = document.createElement("style");
    style.id = "zminutes-live-dock-style";
    style.textContent = `
      #liveDraftPanel.live-docked-notes {
        margin: 10px 0 14px 0;
        padding: 10px 14px;
        border-radius: 12px;
        border: 1px solid rgba(99, 102, 241, 0.24);
        background: linear-gradient(180deg, rgba(99, 102, 241, 0.045) 0%, rgba(255, 255, 255, 0.96) 100%);
        box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
      }
      #liveDraftPanel.live-docked-notes #liveDraftText {
        max-height: 165px;
        overflow-y: auto;
        margin-top: 8px;
        padding-top: 8px;
        border-top: 1px dashed rgba(148, 163, 184, 0.35);
        font-size: 13.5px;
        line-height: 1.5;
        white-space: pre-wrap;
      }
      #liveDraftPanel.live-docked-notes #liveDraftStatus {
        font-size: 12.5px;
        font-weight: 600;
      }
    `;
    document.head.appendChild(style);
  }

  function dockLivePanelAboveNotes() {
    if (typeof document === "undefined" || !document.querySelector) return;
    const panel = $("liveDraftPanel");
    if (!panel) return;

    injectLivePanelStyles();

    if (!originalPanelAnchor && panel.parentElement) {
      originalPanelAnchor = {
        parent: panel.parentElement,
        nextSibling: panel.nextSibling,
      };
    }

    const noteEditor =
      $("noteEditor") ||
      document.querySelector("#noteEditor, .note-editor, [data-panel='notes']");
    const detailScope =
      noteEditor?.closest("section, article, .detail-view, .meeting-detail, main") ||
      document;

    // Locate the Notes / Agenda / People tab bar right above the meeting notes area
    let tabBar = null;
    const candidateBars = detailScope.querySelectorAll(
      "[role='tablist'], .tabs, .tab-bar, .detail-tabs, .subtabs, nav",
    );
    for (const bar of candidateBars) {
      const txt = (bar.textContent || "").trim();
      if (/\bNotes\b/i.test(txt) && /\bAgenda\b/i.test(txt)) {
        tabBar = bar;
        break;
      }
    }

    const targetAnchor =
      tabBar ||
      noteEditor?.closest(".notes-wrap, .editor-wrap, .tab-panel") ||
      noteEditor;

    if (
      targetAnchor &&
      targetAnchor.parentElement &&
      targetAnchor.offsetParent !== null
    ) {
      if (panel.nextElementSibling !== targetAnchor) {
        targetAnchor.parentElement.insertBefore(panel, targetAnchor);
      }
      panel.classList.add("live-docked-notes");
    } else if (originalPanelAnchor?.parent) {
      // Fallback to top anchor if user switches away from meeting detail view
      if (panel.parentElement !== originalPanelAnchor.parent) {
        originalPanelAnchor.parent.insertBefore(
          panel,
          originalPanelAnchor.nextSibling,
        );
      }
      panel.classList.remove("live-docked-notes");
    }
  }

  function setStatus(text, isError = false) {
    const el = $("liveDraftStatus");
    if (!el) return;
    el.textContent = text;
    el.classList?.toggle?.("error", Boolean(isError));
  }

  function renderPanel(state) {
    const panel = $("liveDraftPanel");
    const box = $("liveDraftText");
    if (!panel || !box) return;
    dockLivePanelAboveNotes();
    panel.hidden = false;

    const blocks = state.entries.map((item) => {
      const parts = [item.original];
      if (item.translation) {
        parts.push(`→ ${item.translation}`);
      } else if (item.translationError) {
        parts.push(`Translation unavailable: ${item.translationError}`);
      }
      return parts.join("\n");
    });
    box.textContent =
      blocks.join("\n\n") ||
      (state.stopped
        ? "Live draft ended."
        : "Listening (VAD active · skips silence, cuts on ~0.7s pause)…");
    if (typeof box.scrollHeight === "number") {
      box.scrollTop = box.scrollHeight;
    }
  }

  function updateStatus(state) {
    if (!state || state.stopped) return;
    const savedPct =
      state.totalCapturedMs > 1000
        ? Math.max(
            0,
            Math.round((1 - state.sentAudioMs / state.totalCapturedMs) * 100),
          )
        : 0;
    const mode = state.hasStereo ? "Stereo Me/Remote" : "VAD";
    const pendingText =
      state.pending > 0 ? ` · transcribing (${state.pending})` : " · listening";
    const savedText = savedPct > 5 ? ` · ~${savedPct}% silence skipped` : "";
    setStatus(`Live (${mode})${pendingText}${savedText}`, false);
  }

  function hasConsent(state) {
    const meeting = A.data?.meetings?.find((m) => m.id === state.meetingId);
    if (!meeting) return true;
    return Boolean(meeting.cloudAudioAllowed);
  }

  function classifySpeakerRole(utt) {
    if (!utt.hasStereo) return "";
    const l = utt.leftEnergy;
    const r = utt.rightEnergy;
    if (l <= 0 && r <= 0) return "";
    if (l > r * 1.45 && l > 0.00004) return "Me";
    if (r > l * 1.45 && r > 0.00004) return "Remote";
    return "Me / Remote";
  }

  async function persistTranscript(state) {
    if (!A.updateMeeting || !A.data?.meetings) return;
    const meeting = A.data.meetings.find((m) => m.id === state.meetingId);
    if (!meeting) return;

    const combinedOriginal = state.entries
      .map((e) => e.original)
      .filter(Boolean)
      .join("\n\n");
    if (!combinedOriginal) return;

    const segments = meeting.transcriptSegments || [];
    const idx = segments.findIndex((seg) => seg.id === state.segmentId);
    const nextSegments =
      idx >= 0
        ? segments.map((seg, i) =>
            i === idx ? { ...seg, text: combinedOriginal } : seg,
          )
        : [
            ...segments,
            {
              id: state.segmentId,
              recordingId: state.recordingId,
              text: combinedOriginal,
              source: "live",
              order: segments.length,
              createdAt: state.createdAt,
            },
          ];

    await A.updateMeeting(meeting.id, { transcriptSegments: nextSegments });
  }

  function enqueueUtterance(state, utt) {
    if (state.stopped || state.finished) return;
    if (!hasConsent(state)) {
      stop(state, "Live transcription stopped (cloud consent disabled).");
      return;
    }

    // Backpressure: if connection is too slow and queue hits cap, stop live uploads
    if (state.pending >= MAX_PENDING_CHUNKS) {
      stop(state, "Live draft stopped (connection too slow).");
      return;
    }

    state.pending++;
    updateStatus(state);

    state.tail = state.tail.then(async () => {
      try {
        if (state.stopped || state.finished) return;
        if (!hasConsent(state)) {
          stop(state, "Live transcription stopped (cloud consent disabled).");
          return;
        }

        const blob = utt.hasStereo
          ? encodeWavStereo(utt.stereoParts, 16000)
          : encodeWav(utt.monoParts, 16000);
        const role = classifySpeakerRole(utt);
        const cfg = role
          ? { ...state.config, speakerRole: role }
          : state.config;

        if (!A.ai?.transcribePart) {
          throw new Error("Transcription service unavailable");
        }

        const signal = state.abort?.signal;
        const raw = await A.ai.transcribePart(blob, cfg, signal);

        // Reject late responses if stopped or consent revoked while in flight
        if (state.stopped || state.finished) return;
        if (!hasConsent(state)) {
          stop(state, "Live transcription stopped (cloud consent disabled).");
          return;
        }

        const text = String(raw || "").trim();
        if (!text) return;

        const prefix =
          role && !/^\[(Me|Remote)/i.test(text) ? `[${role}] ` : "";
        const entry = {
          original: `${prefix}${text}`,
          translation: "",
          translationError: "",
        };
        state.entries.push(entry);
        renderPanel(state);

        await persistTranscript(state);
        if (state.stopped || state.finished) return;

        if ($("liveTranslateEnabled")?.checked && A.ai?.translateLive) {
          try {
            const translated = await A.ai.translateLive(
              state.meetingId,
              entry.original,
              signal,
            );
            if (!state.stopped && !state.finished && translated) {
              entry.translation = String(translated).trim();
              state.translations.push(entry.translation);
              A.ai?.setLiveTranslation?.(state.meetingId, [
                ...state.translations,
              ]);
              renderPanel(state);
            }
          } catch (trErr) {
            // Translation failure must not stop live transcription or mark session failed
            entry.translationError = trErr?.message || "Translation failed";
            renderPanel(state);
          }
        }
      } catch (err) {
        if (!state.stopped && !state.finished) {
          state.failed = true;
          stop(state, `Live draft stopped: ${err?.message || "Error"}`);
        }
      } finally {
        if (state.pending > 0) state.pending--;
        if (!state.stopped) updateStatus(state);
      }
    });
  }

  function flushBuffer(state, force = false) {
    if (!state || state.bytes === 0) return;
    if (!force && state.bytes < MIN_UTTERANCE_BYTES) return;

    const monoParts = state.monoParts;
    const stereoParts = state.stereoParts;
    const hasStereo = state.hasStereo;
    const leftEnergy = state.leftEnergy;
    const rightEnergy = state.rightEnergy;
    const utteranceMs = (state.bytes / (16000 * 2)) * 1000;

    state.monoParts = [];
    state.stereoParts = [];
    state.bytes = 0;
    state.speechActive = false;
    state.silenceMs = 0;
    state.leftEnergy = 0;
    state.rightEnergy = 0;

    if (state.stopped || state.finished) return;
    state.sentAudioMs += utteranceMs;
    enqueueUtterance(state, {
      monoParts,
      stereoParts,
      hasStereo,
      leftEnergy,
      rightEnergy,
    });
  }

  function handleFrame(state, frame) {
    if (!state || state.stopped || state.finished) return;
    if (!hasConsent(state)) {
      stop(state, "Live transcription stopped (cloud consent disabled).");
      return;
    }

    const mono = frame.monoBytes;
    const stereo = frame.stereoBytes || new Uint8Array(mono.byteLength * 2);
    const dt = frame.durationMs || (mono.byteLength / (16000 * 2)) * 1000;
    state.totalCapturedMs += dt;
    if (frame.hasStereo) state.hasStereo = true;

    const level = Math.max(
      frame.rmsMono || 0,
      frame.rmsLeft || 0,
      frame.rmsRight || 0,
    );

    if (!state.speechActive && level < VAD_SPEECH_RMS && !frame.forceVoice) {
      state.noiseFloor = Math.min(
        VAD_NOISE_FLOOR_MAX,
        state.noiseFloor * 0.92 + level * 0.08,
      );
    }
    const threshold = Math.max(VAD_SPEECH_RMS, state.noiseFloor * 2.4);
    const isVoice = Boolean(frame.forceVoice) || level >= threshold;

    if (!state.speechActive) {
      state.preRoll.push({
        mono,
        stereo,
        dt,
        rmsLeft: frame.rmsLeft || 0,
        rmsRight: frame.rmsRight || 0,
      });
      if (state.preRoll.length > PREROLL_FRAMES) state.preRoll.shift();

      if (isVoice) {
        state.speechActive = true;
        state.silenceMs = 0;
        for (const pre of state.preRoll) {
          state.monoParts.push(pre.mono);
          state.stereoParts.push(pre.stereo);
          state.bytes += pre.mono.byteLength;
          state.leftEnergy += pre.rmsLeft ** 2;
          state.rightEnergy += pre.rmsRight ** 2;
        }
        state.preRoll = [];
      } else {
        return;
      }
    } else {
      state.monoParts.push(mono);
      state.stereoParts.push(stereo);
      state.bytes += mono.byteLength;
      state.leftEnergy += (frame.rmsLeft || 0) ** 2;
      state.rightEnergy += (frame.rmsRight || 0) ** 2;
    }

    if (isVoice) {
      state.silenceMs = 0;
    } else {
      state.silenceMs += dt;
    }

    // Cut 1: ~0.7s pause after >= 1s speech
    if (
      state.silenceMs >= PAUSE_CUTOFF_MS &&
      state.bytes >= MIN_UTTERANCE_BYTES
    ) {
      flushBuffer(state, false);
      return;
    }

    // Cut 2: Continuous speech reached 4-5s window
    if (
      (state.bytes >= TARGET_WINDOW_BYTES && !isVoice) ||
      state.bytes >= MAX_WINDOW_BYTES
    ) {
      flushBuffer(state, false);
    }
  }

  function start(session, config = {}) {
    if (active && !active.finished) {
      stop(active, "Live draft restarted.");
    }

    const state = {
      session,
      recordingId: session.id,
      meetingId: session.meetingId,
      segmentId: crypto.randomUUID(),
      createdAt: session.created || Date.now(),
      config,
      abort: typeof AbortController !== "undefined" ? new AbortController() : null,
      stopped: false,
      finished: false,
      failed: false,
      pending: 0,
      bytes: 0,
      tail: Promise.resolve(),
      hasStereo: Boolean(Capture?.latest?.hasStereo),
      noiseFloor: 0.002,
      speechActive: false,
      silenceMs: 0,
      leftEnergy: 0,
      rightEnergy: 0,
      preRoll: [],
      monoParts: [],
      stereoParts: [],
      entries: [],
      translations: [],
      totalCapturedMs: 0,
      sentAudioMs: 0,
    };

    active = state;
    if (Capture) {
      Capture.onGlobalFrame = (frame) => handleFrame(state, frame);
    }
    if ($("stopLiveBtn")) $("stopLiveBtn").hidden = false;
    if ($("dismissLiveBtn")) $("dismissLiveBtn").hidden = true;
    renderPanel(state);
    updateStatus(state);
    return state;
  }

  function push(handle, pcmBytes) {
    const state = handle || active;
    if (!state || state.stopped || state.finished || !pcmBytes?.length) return;
    if (Capture?.latest && Capture?.onGlobalFrame) return;

    if (!hasConsent(state)) {
      stop(state, "Live transcription stopped (cloud consent disabled).");
      return;
    }

    const bytes =
      pcmBytes instanceof Uint8Array
        ? pcmBytes
        : new Uint8Array(
            pcmBytes.buffer || pcmBytes,
            pcmBytes.byteOffset || 0,
            pcmBytes.byteLength || pcmBytes.length,
          );
    const samples = Math.floor(bytes.byteLength / 2);
    if (!samples) return;

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let sq = 0;
    for (let i = 0; i < samples; i++) {
      const s = view.getInt16(i * 2, true) / 32768;
      sq += s * s;
    }
    const rms = Math.sqrt(sq / samples);

    // If a large batch (>= 5s) is pushed directly (e.g. unit tests or buffered fallback), flush cleanly
    if (bytes.byteLength >= MAX_WINDOW_BYTES) {
      if (state.bytes > 0) flushBuffer(state, true);
      state.monoParts.push(bytes);
      state.stereoParts.push(new Uint8Array(bytes.byteLength * 2));
      state.bytes += bytes.byteLength;
      state.totalCapturedMs += (samples / 16000) * 1000;
      flushBuffer(state, true);
      return;
    }

    // Slice into ~100ms sub-frames (3200 bytes) for real-time RMS VAD & 0.7s pause cutoff
    const STEP_BYTES = 3200;
    const isSyntheticZero = rms === 0;
    for (let offset = 0; offset < bytes.byteLength; offset += STEP_BYTES) {
      const slice = bytes.subarray(
        offset,
        Math.min(offset + STEP_BYTES, bytes.byteLength),
      );
      const subSamples = Math.floor(slice.byteLength / 2);
      handleFrame(state, {
        monoBytes: new Uint8Array(slice),
        stereoBytes: new Uint8Array(slice.byteLength * 2),
        rmsLeft: rms,
        rmsRight: 0,
        rmsMono: rms,
        hasStereo: false,
        forceVoice: isSyntheticZero,
        durationMs: (subSamples / 16000) * 1000,
      });
    }
  }

  function stop(handle, reason = "Live draft stopped.") {
    const state = handle || active;
    if (!state || state.stopped) return;
    state.stopped = true;
    try {
      state.abort?.abort();
    } catch {}
    state.monoParts = [];
    state.stereoParts = [];
    state.preRoll = [];
    state.bytes = 0;
    state.pending = 0;
    if (Capture?.onGlobalFrame) Capture.onGlobalFrame = null;
    renderPanel(state);
    setStatus(reason, state.failed || /stopped/i.test(reason));
    if ($("stopLiveBtn")) $("stopLiveBtn").hidden = true;
    if ($("dismissLiveBtn")) $("dismissLiveBtn").hidden = false;
  }

  async function finish(handle) {
    const state = handle || active;
    if (!state || state.finished) return;
    if (!state.stopped && state.bytes > 0) {
      flushBuffer(state, true);
    }
    await state.tail;
    if (!state.stopped) {
      state.stopped = true;
      if (Capture?.onGlobalFrame) Capture.onGlobalFrame = null;
      renderPanel(state);
      setStatus("Live draft completed.", false);
      if ($("stopLiveBtn")) $("stopLiveBtn").hidden = true;
      if ($("dismissLiveBtn")) $("dismissLiveBtn").hidden = false;
    }
    state.finished = true;
    if (active === state) active = null;
  }

  function owns(recordingId) {
    return Boolean(
      active && !active.finished && active.recordingId === recordingId,
    );
  }

  if ($("stopLiveBtn")) {
    $("stopLiveBtn").onclick = () => {
      if (active) stop(active, "Live draft stopped. Full audio still recording.");
    };
  }

  if ($("dismissLiveBtn")) {
    $("dismissLiveBtn").onclick = () => {
      if ($("liveDraftPanel")) $("liveDraftPanel").hidden = true;
    };
  }

  function installDefaultAutoSync() {
    injectLiveDefaultSetting();
    applyLiveDefaultToCurrentMeeting();
    dockLivePanelAboveNotes();

    const liveBox = $("liveDraftEnabled");
    if (liveBox && typeof MutationObserver !== "undefined") {
      const obs = new MutationObserver(() => {
        if (
          !liveBox.disabled &&
          !liveBox.checked &&
          getLiveDefault() &&
          !A.recording
        ) {
          applyLiveDefaultToCurrentMeeting();
        }
      });
      obs.observe(liveBox, { attributes: true, attributeFilter: ["disabled"] });
    }
  }

  if (
    typeof window !== "undefined" &&
    typeof window.addEventListener === "function"
  ) {
    window.addEventListener("zminutes:ready", installDefaultAutoSync);
  }
  if (typeof document !== "undefined") {
    if (typeof document.addEventListener === "function") {
      document.addEventListener("click", (e) => {
        if (
          e.target?.closest?.(
            ".card-main, #heroNewBtn, #newMeetingBtn, #settingsBtn",
          )
        ) {
          setTimeout(() => {
            injectLiveDefaultSetting();
            applyLiveDefaultToCurrentMeeting();
            dockLivePanelAboveNotes();
          }, 60);
        }
      });
    }
    if (document.readyState !== "loading") {
      setTimeout(installDefaultAutoSync, 0);
    }
  }

  A.live = {
    get busy() {
      return Boolean(active && !active.finished && !active.stopped);
    },
    start,
    push,
    stop,
    finish,
    owns,
  };
})();
