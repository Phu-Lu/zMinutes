/* Option 1 Live Draft: RMS VAD + ~0.7s sentence-pause chunking (3-5s) + Stereo Me/Remote role split + Saved Live Default. */
(() => {
  const A = ZM,
    $ = A.$;

  const CaptureMod =
    typeof ZMinutesCapture !== "undefined" ? ZMinutesCapture : null;
  const Capture = CaptureMod?.Capture || null;

  function fallbackWav(parts, rate = 16000, channels = 1) {
    const bytes = parts.reduce((n, p) => n + p.byteLength, 0),
      h = new ArrayBuffer(44),
      v = new DataView(h),
      word = (at, s) =>
        [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
    const blockAlign = channels * 2;
    word(0, "RIFF");
    v.setUint32(4, 36 + bytes, true);
    word(8, "WAVE");
    word(12, "fmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, channels, true);
    v.setUint32(24, rate, true);
    v.setUint32(28, rate * blockAlign, true);
    v.setUint16(32, blockAlign, true);
    v.setUint16(34, 16, true);
    word(36, "data");
    v.setUint32(40, bytes, true);
    return new Blob([h, ...parts], { type: "audio/wav" });
  }

  const encodeWav =
    CaptureMod?.wav || ((parts, rate = 16000) => fallbackWav(parts, rate, 1));
  const encodeWavStereo =
    CaptureMod?.wavStereo ||
    ((parts, rate = 16000) => fallbackWav(parts, rate, 2));

  const AI_SETTINGS_KEY = "zminutes-ai-settings-v1";
  const LIVE_DEFAULT_KEY = "zminutes-live-default-v1";

  // VAD & sentence-pause chunking parameters (3-5s window, ~0.7s pause cutoff)
  const VAD_SPEECH_RMS = 0.0085;
  const VAD_NOISE_FLOOR_MAX = 0.006;
  const PAUSE_CUTOFF_MS = 700;
  const MIN_UTTERANCE_MS = 1000;
  const TARGET_WINDOW_MS = 4000;
  const MAX_WINDOW_MS = 5000;
  const PREROLL_FRAMES = 4;
  const MAX_QUEUE_CHUNKS = 6;

  let active = null;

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

  function resolveTargetLanguage() {
    const sel = $("translationLanguage")?.value?.trim();
    if (sel === "custom") {
      return $("customTranslationLanguage")?.value?.trim() || "Vietnamese";
    }
    return sel || "Vietnamese";
  }

  function isTranslateEnabled() {
    return Boolean($("liveTranslateEnabled")?.checked);
  }

  function setStatus(text, isError = false) {
    const el = $("liveDraftStatus");
    if (!el) return;
    el.textContent = text;
    el.classList?.toggle?.("error", Boolean(isError));
  }

  function bytesToBase64(bytes) {
    let bin = "";
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    }
    return btoa(bin);
  }

  async function blobToBase64(blob) {
    if (typeof blob.arrayBuffer === "function") {
      const buf = new Uint8Array(await blob.arrayBuffer());
      return bytesToBase64(buf);
    }
    return "";
  }

  function resolveProviderConfig(liveConfig = {}) {
    const cfg = readAiSettings();
    const txProvider =
      liveConfig.provider ||
      $("transcriptionProvider")?.value ||
      cfg.transcriptionProvider ||
      "gemini";
    const mainProvider = $("aiProvider")?.value || cfg.provider || "gemini";
    const mainKey = ($("aiApiKey")?.value || cfg.apiKey || "").trim();
    const txKey = (
      liveConfig.apiKey ||
      liveConfig.key ||
      $("transcriptionApiKey")?.value ||
      cfg.transcriptionApiKey ||
      ""
    ).trim();
    const rawTxModel = (
      liveConfig.model ||
      $("transcriptionModel")?.value ||
      cfg.transcriptionModel ||
      ""
    ).trim();
    const mainModel = (
      $("aiModel")?.value ||
      cfg.model ||
      "gemini-2.5-flash"
    ).trim();

    if (txProvider === "openai") {
      return {
        provider: "openai",
        apiKey: txKey || (mainProvider === "openai" ? mainKey : ""),
        model: rawTxModel || "gpt-4o-mini-transcribe",
        chatModel: mainProvider === "openai" ? mainModel : "gpt-4o-mini",
      };
    }
    const model =
      rawTxModel ||
      (mainProvider === "gemini" && mainModel ? mainModel : "gemini-2.5-flash");
    return {
      provider: "gemini",
      apiKey: txKey || mainKey,
      model: model.replace(/^models\//, ""),
    };
  }

  function classifySpeakerRole(utterance) {
    if (!utterance.hasStereo) return "";
    const l = utterance.leftEnergy;
    const r = utterance.rightEnergy;
    if (l <= 0 && r <= 0) return "";
    if (l > r * 1.45 && l > 0.00004) return "Me";
    if (r > l * 1.45 && r > 0.00004) return "Remote";
    return "Me / Remote";
  }

  async function transcribeWithGemini(cfg, audioBlob, roleHint) {
    const b64 = await blobToBase64(audioBlob);
    const channelNote =
      roleHint === "Me"
        ? "Audio is stereo (Left = Me, Right = Remote); the active speaker in this clip is Me (local mic)."
        : roleHint === "Remote"
          ? "Audio is stereo (Left = Me, Right = Remote); the active speaker in this clip is Remote (meeting audio)."
          : roleHint === "Me / Remote"
            ? "Audio is stereo where Left channel is Me (local mic) and Right channel is Remote (meeting audio). Label speaker turns as [Me] or [Remote] if both speak."
            : "Transcribe the spoken speech accurately.";

    const instruction = `${channelNote} Transcribe the speech verbatim in its original language. Return ONLY the spoken words, with no commentary or timestamps.`;
    const modelName = cfg.model.replace(/^models\//, "");
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: instruction },
              { inlineData: { mimeType: "audio/wav", data: b64 } },
            ],
          },
        ],
        generationConfig: { temperature: 0.1 },
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Gemini error ${res.status}: ${errText.slice(0, 120)}`);
    }
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    return parts.map((p) => p.text || "").join("").trim();
  }

  async function transcribeWithOpenAI(cfg, audioBlob) {
    const fd = new FormData();
    fd.append("file", audioBlob, "utterance.wav");
    fd.append("model", cfg.model);
    const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      body: fd,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(
        `OpenAI transcription ${res.status}: ${errText.slice(0, 120)}`,
      );
    }
    const data = await res.json();
    return (data?.text || "").trim();
  }

  async function translateUtterance(cfg, text, targetLang) {
    if (cfg.provider === "openai") {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.chatModel || "gpt-4o-mini",
          temperature: 0.1,
          messages: [
            {
              role: "system",
              content: `Translate the user's meeting utterance into natural, concise ${targetLang}. Output ONLY the translated text.`,
            },
            { role: "user", content: text },
          ],
        }),
      });
      if (!res.ok) throw new Error(`Translation ${res.status}`);
      const data = await res.json();
      return (data?.choices?.[0]?.message?.content || "").trim();
    }

    const modelName = cfg.model.replace(/^models\//, "");
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Translate the following meeting transcript line into natural, concise ${targetLang}. Output ONLY the translated text:\n\n${text}`,
              },
            ],
          },
        ],
        generationConfig: { temperature: 0.1 },
      }),
    });
    if (!res.ok) throw new Error(`Translation ${res.status}`);
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    return parts.map((p) => p.text || "").join("").trim();
  }

  function renderPanel(state) {
    const panel = $("liveDraftPanel");
    const box = $("liveDraftText");
    if (!panel || !box) return;
    panel.hidden = false;

    const lines = [];
    for (const e of state.entries) {
      lines.push(e.originalText);
      if (e.translation) lines.push(`→ ${e.translation}`);
    }
    const nearBottom =
      (box.scrollHeight || 0) - (box.scrollTop || 0) - (box.clientHeight || 0) <
      60;
    box.textContent =
      lines.join("\n") ||
      (state.stopped
        ? "Live draft ended."
        : "Listening (VAD active · skips silence, cuts on ~0.7s pause)…");
    if (nearBottom && typeof box.scrollHeight === "number") {
      box.scrollTop = box.scrollHeight;
    }
  }

  function updateIdleStatus(state) {
    if (!state || state.stopped) return;
    const savedPct =
      state.totalCapturedMs > 1000
        ? Math.max(
            0,
            Math.round(
              (1 - state.sentAudioMs / state.totalCapturedMs) * 100,
            ),
          )
        : 0;
    const modeLabel = state.hasStereo ? "Stereo Me/Remote" : "Mono VAD";
    const trLabel = isTranslateEnabled() ? ` + ${resolveTargetLanguage()}` : "";
    const queueLabel = state.queue.length
      ? ` · sending (${state.queue.length})`
      : state.speechActive
        ? " · speaking…"
        : " · listening";
    setStatus(
      `Live (${modeLabel}${trLabel})${queueLabel}${savedPct > 5 ? ` · ~${savedPct}% silence skipped` : ""}`,
    );
  }

  function hasMeetingConsent(state) {
    const meeting = A.data?.meetings?.find((m) => m.id === state.meetingId);
    if (!meeting) return true;
    return meeting.cloudAudioAllowed !== false;
  }

  async function persistStableSegment(state) {
    if (!A.updateMeeting || !A.data?.meetings) return;
    const meeting = A.data.meetings.find((m) => m.id === state.meetingId);
    if (!meeting) return;

    // Saved transcript must contain ONLY original transcript text (translations stay UI-only)
    const combinedOriginal = state.entries
      .map((e) => e.originalText)
      .join("\n")
      .trim();
    if (!combinedOriginal) return;

    const existing = meeting.transcriptSegments || [];
    const idx = existing.findIndex((s) => s.id === state.segmentId);
    const updatedSegments =
      idx >= 0
        ? existing.map((seg, i) =>
            i === idx ? { ...seg, text: combinedOriginal } : seg,
          )
        : [
            ...existing,
            {
              id: state.segmentId,
              recordingId: state.recordingId,
              text: combinedOriginal,
              source: "live",
              order: existing.length,
              createdAt: state.startedAt,
            },
          ];

    await A.updateMeeting(meeting.id, {
      transcriptSegments: updatedSegments,
    });
  }

  function enqueueUtterance(state, utt) {
    while (state.queue.length >= MAX_QUEUE_CHUNKS) {
      state.queue.shift();
    }
    state.queue.push(utt);
    processQueue(state);
  }

  async function processQueue(state) {
    if (state.processing) return;
    state.processing = true;
    try {
      while (state.queue.length && !state.stopped && !state.finished) {
        if (!hasMeetingConsent(state)) {
          stop(state, "Live transcription stopped (cloud consent disabled).");
          return;
        }

        const utt = state.queue.shift();
        updateIdleStatus(state);

        const audioBlob = utt.hasStereo
          ? encodeWavStereo(utt.stereoParts, 16000)
          : encodeWav(utt.monoParts, 16000);
        const role = classifySpeakerRole(utt);

        let rawText = "";
        try {
          rawText =
            state.cfg.provider === "openai"
              ? await transcribeWithOpenAI(state.cfg, audioBlob)
              : await transcribeWithGemini(state.cfg, audioBlob, role);
        } catch (err) {
          if (state.stopped || state.finished) return;
          stop(state, `Live stopped: ${err.message}`);
          return;
        }

        // Reject late responses after stop() or revoked consent
        if (state.stopped || state.finished) return;
        if (!hasMeetingConsent(state)) {
          stop(state, "Live transcription stopped (cloud consent disabled).");
          return;
        }

        const cleaned = (rawText || "").trim();
        if (!cleaned || /^[.\s,!?-]+$/.test(cleaned)) {
          continue;
        }

        const prefix =
          role && !/^\[(Me|Remote)/i.test(cleaned) ? `[${role}] ` : "";
        const entry = {
          id: crypto.randomUUID(),
          role,
          originalText: `${prefix}${cleaned}`,
          translation: "",
          at: utt.startedAt,
        };
        state.entries.push(entry);
        renderPanel(state);

        // Persist original-only segment immediately so each chunk updates the single stable segment
        state.persistChain = state.persistChain.then(async () => {
          if (state.stopped || state.finished || !hasMeetingConsent(state))
            return;
          await persistStableSegment(state);
        });
        await state.persistChain;

        // Optional live translation (isolated: failure never stops live transcript)
        if (isTranslateEnabled() && !state.stopped && !state.finished) {
          const targetLang = resolveTargetLanguage();
          try {
            const translated = await translateUtterance(
              state.cfg,
              entry.originalText,
              targetLang,
            );
            if (!state.stopped && !state.finished && translated) {
              entry.translation = translated;
              renderPanel(state);
            }
          } catch {
            // Keep live transcription running even if translation fails
          }
        }
      }
    } finally {
      state.processing = false;
      if (!state.stopped) updateIdleStatus(state);
      if (state.flushResolve && (!state.queue.length || state.stopped)) {
        state.flushResolve();
        state.flushResolve = null;
      }
    }
  }

  function sealCurrentUtterance(state) {
    if (!state.speechActive || !state.monoParts.length) {
      state.speechActive = false;
      state.monoParts = [];
      state.stereoParts = [];
      state.utteranceMs = 0;
      state.silenceMs = 0;
      state.leftEnergy = 0;
      state.rightEnergy = 0;
      return;
    }
    if (
      !state.stopped &&
      !state.finished &&
      state.utteranceMs >= MIN_UTTERANCE_MS
    ) {
      state.sentAudioMs += state.utteranceMs;
      enqueueUtterance(state, {
        monoParts: state.monoParts,
        stereoParts: state.stereoParts,
        hasStereo: state.hasStereo,
        leftEnergy: state.leftEnergy,
        rightEnergy: state.rightEnergy,
        startedAt: state.utteranceStartedAt || Date.now(),
      });
    }
    state.speechActive = false;
    state.monoParts = [];
    state.stereoParts = [];
    state.utteranceMs = 0;
    state.silenceMs = 0;
    state.leftEnergy = 0;
    state.rightEnergy = 0;
  }

  function handleAudioFrame(state, frame) {
    if (!state || state.stopped || state.finished) return;
    if (!hasMeetingConsent(state)) {
      stop(state, "Live transcription stopped (cloud consent disabled).");
      return;
    }

    const dt = frame.durationMs || 85;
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
      state.preRoll.push(frame);
      if (state.preRoll.length > PREROLL_FRAMES) state.preRoll.shift();

      if (isVoice) {
        state.speechActive = true;
        state.utteranceStartedAt = Date.now();
        state.silenceMs = 0;
        for (const pre of state.preRoll) {
          state.monoParts.push(pre.monoBytes);
          state.stereoParts.push(pre.stereoBytes);
          state.utteranceMs += pre.durationMs || 85;
          state.leftEnergy += (pre.rmsLeft || 0) ** 2;
          state.rightEnergy += (pre.rmsRight || 0) ** 2;
        }
        state.preRoll = [];
        updateIdleStatus(state);
      }
      return;
    }

    state.monoParts.push(frame.monoBytes);
    state.stereoParts.push(frame.stereoBytes);
    state.utteranceMs += dt;
    state.leftEnergy += (frame.rmsLeft || 0) ** 2;
    state.rightEnergy += (frame.rmsRight || 0) ** 2;

    if (isVoice) {
      state.silenceMs = 0;
    } else {
      state.silenceMs += dt;
    }

    // Cut 1: Speaker paused for ~0.7s after speaking >= 1.0s
    if (
      state.silenceMs >= PAUSE_CUTOFF_MS &&
      state.utteranceMs >= MIN_UTTERANCE_MS
    ) {
      sealCurrentUtterance(state);
      updateIdleStatus(state);
      return;
    }

    // Cut 2: Continuous speech reached 3-5s target window
    if (
      (state.utteranceMs >= TARGET_WINDOW_MS && !isVoice) ||
      state.utteranceMs >= MAX_WINDOW_MS
    ) {
      sealCurrentUtterance(state);
      updateIdleStatus(state);
    }
  }

  function start(session, liveConfig = {}) {
    if (active && !active.finished) {
      finish(active);
    }
    const cfg = resolveProviderConfig(liveConfig);
    if (!cfg.apiKey) {
      throw new Error(
        "Add a Gemini or OpenAI API key in Settings → AI & transcription before starting Live draft.",
      );
    }

    const state = {
      session,
      recordingId: session.id,
      meetingId: session.meetingId,
      segmentId: crypto.randomUUID(),
      startedAt: Date.now(),
      cfg,
      stopped: false,
      finished: false,
      processing: false,
      hasStereo: Boolean(Capture?.latest?.hasStereo),
      noiseFloor: 0.002,
      speechActive: false,
      utteranceStartedAt: 0,
      utteranceMs: 0,
      silenceMs: 0,
      leftEnergy: 0,
      rightEnergy: 0,
      preRoll: [],
      monoParts: [],
      stereoParts: [],
      queue: [],
      entries: [],
      persistChain: Promise.resolve(),
      totalCapturedMs: 0,
      sentAudioMs: 0,
      flushResolve: null,
    };

    active = state;
    if (Capture) {
      Capture.onGlobalFrame = (frame) => handleAudioFrame(state, frame);
    }
    if ($("stopLiveBtn")) $("stopLiveBtn").hidden = false;
    if ($("dismissLiveBtn")) $("dismissLiveBtn").hidden = true;
    renderPanel(state);
    updateIdleStatus(state);
    return state;
  }

  function push(handle, pcmBytes) {
    const state = handle || active;
    if (!state || state.stopped || state.finished || !pcmBytes?.length) return;
    if (Capture?.latest && Capture?.onGlobalFrame) return;

    const view = new DataView(
      pcmBytes.buffer,
      pcmBytes.byteOffset,
      pcmBytes.byteLength,
    );
    const samples = Math.floor(pcmBytes.byteLength / 2);
    if (!samples) return;

    let sq = 0;
    for (let i = 0; i < samples; i++) {
      const s = view.getInt16(i * 2, true) / 32768;
      sq += s * s;
    }
    const rms = Math.sqrt(sq / samples);

    // Slice into ~100ms sub-frames (3200 bytes) so VAD & 4s windowing work uniformly for any push size
    const STEP_BYTES = 3200;
    const isSyntheticZero = rms === 0;
    for (let offset = 0; offset < pcmBytes.byteLength; offset += STEP_BYTES) {
      const slice = pcmBytes.subarray(
        offset,
        Math.min(offset + STEP_BYTES, pcmBytes.byteLength),
      );
      const subSamples = Math.floor(slice.byteLength / 2);
      handleAudioFrame(state, {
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
    state.queue.length = 0;
    if (Capture?.onGlobalFrame) Capture.onGlobalFrame = null;
    sealCurrentUtterance(state);
    renderPanel(state);
    setStatus(
      reason,
      /failed|error|stopped/i.test(reason) && !/completed/i.test(reason),
    );
    if ($("stopLiveBtn")) $("stopLiveBtn").hidden = true;
    if ($("dismissLiveBtn")) $("dismissLiveBtn").hidden = false;
    if (state.flushResolve) {
      state.flushResolve();
      state.flushResolve = null;
    }
  }

  function finish(handle) {
    const state = handle || active;
    if (!state || state.finished) return;
    if (!state.stopped) {
      sealCurrentUtterance(state);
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
