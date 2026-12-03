/* Option 1 Live Draft: RMS VAD + ~0.7s sentence-pause chunking (3-5s) + Stereo Me/Remote role split + Saved Live Default. */
(() => {
  const A = ZM,
    $ = A.$,
    { Capture, wav, wavStereo } = ZMinutesCapture;

  const AI_SETTINGS_KEY = "zminutes-ai-settings-v1";
  const LIVE_DEFAULT_KEY = "zminutes-live-default-v1";

  // VAD & sentence-pause chunking parameters (3-5s window, ~0.7s pause cutoff)
  const VAD_SPEECH_RMS = 0.0085;
  const VAD_NOISE_FLOOR_MAX = 0.006;
  const PAUSE_CUTOFF_MS = 700;
  const MIN_UTTERANCE_MS = 1100;
  const TARGET_WINDOW_MS = 4200;
  const MAX_WINDOW_MS = 5800;
  const PREROLL_FRAMES = 4; // ~340ms pre-roll so first syllable is never clipped

  let active = null;

  function readAiSettings() {
    try {
      return JSON.parse(localStorage.getItem(AI_SETTINGS_KEY) || "{}") || {};
    } catch {
      return {};
    }
  }

  function writeAiSettings(patch) {
    try {
      const cur = readAiSettings();
      localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify({ ...cur, ...patch }));
    } catch {}
  }

  function getLiveDefault() {
    try {
      return localStorage.getItem(LIVE_DEFAULT_KEY) === "1";
    } catch {
      return false;
    }
  }

  function setLiveDefault(enabled) {
    try {
      localStorage.setItem(LIVE_DEFAULT_KEY, enabled ? "1" : "0");
    } catch {}
    if (enabled) {
      writeAiSettings({ cloudAudio: true });
      const cloudBox = $("cloudAudioEnabled");
      if (cloudBox && !cloudBox.checked) {
        cloudBox.checked = true;
      }
    }
    applyLiveDefaultToCurrentMeeting();
  }

  function applyLiveDefaultToCurrentMeeting() {
    const liveBox = $("liveDraftEnabled");
    if (!liveBox || liveBox.disabled) return;
    if (!getLiveDefault()) return;
    const m = A.current?.();
    if (m && !m.cloudAudioAllowed) {
      A.updateMeeting?.(m.id, { cloudAudioAllowed: true });
    }
    liveBox.checked = true;
  }

  function injectLiveDefaultSetting() {
    const cloudBox = $("cloudAudioEnabled");
    if (!cloudBox || $("liveDraftDefaultEnabled")) return;
    const hostLabel = cloudBox.closest("label");
    if (!hostLabel || !hostLabel.parentElement) return;

    const label = document.createElement("label");
    label.className = "ai-consent settings-consent";
    label.style.marginTop = "10px";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.id = "liveDraftDefaultEnabled";
    cb.checked = getLiveDefault();

    cb.addEventListener("change", () => {
      setLiveDefault(cb.checked);
      A.notice?.(
        cb.checked
          ? "Live draft & cloud transcription enabled by default for meetings."
          : "Live draft default turned off.",
      );
    });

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
    el.classList.toggle("error", Boolean(isError));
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
    const buf = new Uint8Array(await blob.arrayBuffer());
    return bytesToBase64(buf);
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
    const txModel = (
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
        model: txModel || "gpt-4o-mini-transcribe",
        chatModel: mainProvider === "openai" ? mainModel : "gpt-4o-mini",
      };
    }
    return {
      provider: "gemini",
      apiKey: txKey || mainKey,
      model:
        txModel ||
        (mainProvider === "gemini" && mainModel ? mainModel : "gemini-2.5-flash"),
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

  async function transcribeUtteranceWithGemini(
    cfg,
    audioBlob,
    roleHint,
    translateOn,
    targetLang,
  ) {
    const b64 = await blobToBase64(audioBlob);
    const channelNote =
      roleHint === "Me"
        ? "Audio is stereo (Left = Me, Right = Remote); the active speaker in this clip is Me (local mic)."
        : roleHint === "Remote"
          ? "Audio is stereo (Left = Me, Right = Remote); the active speaker in this clip is Remote (meeting audio)."
          : roleHint === "Me / Remote"
            ? "Audio is stereo where Left channel is Me (local mic) and Right channel is Remote (meeting audio). Label speaker turns as [Me] or [Remote] if both speak."
            : "Transcribe the spoken speech accurately.";

    const instruction = translateOn
      ? `${channelNote} Transcribe the speech verbatim in its original language, and on the next line provide a concise ${targetLang} translation prefixed with "→ ". Return ONLY the transcript and translation, with no extra commentary.`
      : `${channelNote} Transcribe the speech verbatim in its original language. Return ONLY the spoken words, with no commentary or timestamps.`;

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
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
        generationConfig: {
          temperature: 0.1,
        },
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

  async function transcribeUtteranceWithOpenAI(
    cfg,
    audioBlob,
    roleHint,
    translateOn,
    targetLang,
  ) {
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
    const transcript = (data?.text || "").trim();
    if (!transcript) return "";

    if (!translateOn) return transcript;

    const trRes = await fetch("https://api.openai.com/v1/chat/completions", {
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
          { role: "user", content: transcript },
        ],
      }),
    });
    if (!trRes.ok) return transcript;
    const trData = await trRes.json();
    const translated = trData?.choices?.[0]?.message?.content?.trim();
    return translated ? `${transcript}\n→ ${translated}` : transcript;
  }

  function renderPanel(state) {
    const panel = $("liveDraftPanel");
    const box = $("liveDraftText");
    if (!panel || !box) return;
    panel.hidden = false;

    const lines = state.entries.map((e) => e.displayText);
    const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.textContent =
      lines.join("\n") ||
      (state.stopped
        ? "Live draft ended."
        : "Listening (VAD active · skips silence, cuts on ~0.7s pause)…");
    if (nearBottom) box.scrollTop = box.scrollHeight;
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
    const trLabel = isTranslateEnabled()
      ? ` + ${resolveTargetLanguage()}`
      : "";
    const queueLabel = state.queue.length
      ? ` · sending (${state.queue.length})`
      : state.speechActive
        ? " · speaking…"
        : " · listening";
    setStatus(
      `Live (${modeLabel}${trLabel})${queueLabel}${savedPct > 5 ? ` · ~${savedPct}% silence skipped` : ""}`,
    );
  }

  async function processQueue(state) {
    if (state.processing) return;
    state.processing = true;
    try {
      while (state.queue.length && !state.finished) {
        const utt = state.queue.shift();
        updateIdleStatus(state);

        const audioBlob = utt.hasStereo
          ? wavStereo(utt.stereoParts, 16000)
          : wav(utt.monoParts, 16000);
        const role = classifySpeakerRole(utt);
        const translateOn = isTranslateEnabled();
        const targetLang = resolveTargetLanguage();

        try {
          const rawText =
            state.cfg.provider === "openai"
              ? await transcribeUtteranceWithOpenAI(
                  state.cfg,
                  audioBlob,
                  role,
                  translateOn,
                  targetLang,
                )
              : await transcribeUtteranceWithGemini(
                  state.cfg,
                  audioBlob,
                  role,
                  translateOn,
                  targetLang,
                );

          const cleaned = (rawText || "").trim();
          if (cleaned && !/^[.\s,!?-]+$/.test(cleaned)) {
            const prefix =
              role && !/^\[(Me|Remote)/i.test(cleaned) ? `[${role}] ` : "";
            const displayText = `${prefix}${cleaned}`;
            state.entries.push({
              id: crypto.randomUUID(),
              role,
              displayText,
              at: utt.startedAt,
            });
            renderPanel(state);
          }
        } catch (err) {
          setStatus(`Live warning: ${err.message}`, true);
        }
      }
    } finally {
      state.processing = false;
      updateIdleStatus(state);
      if (state.flushResolve && !state.queue.length) {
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
    if (state.utteranceMs >= MIN_UTTERANCE_MS) {
      state.sentAudioMs += state.utteranceMs;
      state.queue.push({
        monoParts: state.monoParts,
        stereoParts: state.stereoParts,
        hasStereo: state.hasStereo,
        leftEnergy: state.leftEnergy,
        rightEnergy: state.rightEnergy,
        startedAt: state.utteranceStartedAt || Date.now(),
      });
      processQueue(state);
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
    const dt = frame.durationMs || 85;
    state.totalCapturedMs += dt;
    if (frame.hasStereo) state.hasStereo = true;

    const level = Math.max(
      frame.rmsMono || 0,
      frame.rmsLeft || 0,
      frame.rmsRight || 0,
    );

    if (!state.speechActive && level < VAD_SPEECH_RMS) {
      state.noiseFloor = Math.min(
        VAD_NOISE_FLOOR_MAX,
        state.noiseFloor * 0.92 + level * 0.08,
      );
    }
    const threshold = Math.max(VAD_SPEECH_RMS, state.noiseFloor * 2.4);
    const isVoice = level >= threshold;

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

    // Cut 1: Speaker paused for ~0.7s after speaking >= 1.1s
    if (
      state.silenceMs >= PAUSE_CUTOFF_MS &&
      state.utteranceMs >= MIN_UTTERANCE_MS
    ) {
      sealCurrentUtterance(state);
      updateIdleStatus(state);
      return;
    }

    // Cut 2: Continuous speech reached 3-5s target window; cut at slight dip or hard 5.8s max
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
      cfg,
      stopped: false,
      finished: false,
      processing: false,
      hasStereo: Boolean(Capture.latest?.hasStereo),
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
      totalCapturedMs: 0,
      sentAudioMs: 0,
      flushResolve: null,
    };

    active = state;
    Capture.onGlobalFrame = (frame) => handleAudioFrame(state, frame);
    if ($("stopLiveBtn")) $("stopLiveBtn").hidden = false;
    if ($("dismissLiveBtn")) $("dismissLiveBtn").hidden = true;
    renderPanel(state);
    updateIdleStatus(state);
    return state;
  }

  function push(handle, pcmBytes) {
    const state = handle || active;
    if (!state || state.stopped || state.finished || !pcmBytes?.length) return;
    if (Capture.latest && Capture.onGlobalFrame) return;

    const view = new DataView(
      pcmBytes.buffer,
      pcmBytes.byteOffset,
      pcmBytes.byteLength,
    );
    const samples = Math.floor(pcmBytes.byteLength / 2);
    let sq = 0;
    for (let i = 0; i < samples; i++) {
      const s = view.getInt16(i * 2, true) / 32768;
      sq += s * s;
    }
    const rms = samples ? Math.sqrt(sq / samples) : 0;
    handleAudioFrame(state, {
      monoBytes: new Uint8Array(pcmBytes),
      stereoBytes: new Uint8Array(pcmBytes.length * 2),
      rmsLeft: rms,
      rmsRight: 0,
      rmsMono: rms,
      hasStereo: false,
      durationMs: (samples / 16000) * 1000,
    });
  }

  function stop(handle, reason = "Live draft stopped.") {
    const state = handle || active;
    if (!state || state.stopped) return;
    state.stopped = true;
    if (Capture.onGlobalFrame) Capture.onGlobalFrame = null;
    sealCurrentUtterance(state);
    renderPanel(state);
    setStatus(reason, /failed|error/i.test(reason));
    if ($("stopLiveBtn")) $("stopLiveBtn").hidden = true;
    if ($("dismissLiveBtn")) $("dismissLiveBtn").hidden = false;
  }

  async function persistLiveEntries(state) {
    if (!state || state.persisted) return;
    if (state.processing || state.queue.length) {
      await new Promise((resolve) => {
        state.flushResolve = resolve;
        setTimeout(resolve, 12000);
      });
    }
    state.persisted = true;
    if (!state.entries.length || !A.updateMeeting || !A.data?.meetings) return;

    const meeting = A.data.meetings.find((m) => m.id === state.meetingId);
    if (!meeting) return;

    const baseOrder = (meeting.transcriptSegments || []).length;
    const newSegments = state.entries.map((entry, idx) => ({
      id: entry.id,
      recordingId: state.recordingId,
      text: entry.displayText,
      source: entry.role ? `live-${entry.role.toLowerCase()}` : "live-vad",
      order: baseOrder + idx,
      createdAt: entry.at,
    }));

    await A.updateMeeting(meeting.id, {
      transcriptSegments: [
        ...(meeting.transcriptSegments || []),
        ...newSegments,
      ],
    });
  }

  function finish(handle) {
    const state = handle || active;
    if (!state || state.finished) return;
    if (!state.stopped) {
      stop(state, "Live draft completed.");
    }
    state.finished = true;
    if (active === state) active = null;
    A.run(() => persistLiveEntries(state));
  }

  function owns(recordingId) {
    return Boolean(
      active && !active.finished && active.recordingId === recordingId,
    );
  }

  $("stopLiveBtn")?.addEventListener("click", () => {
    if (active) stop(active, "Live draft stopped. Full audio still recording.");
  });

  $("dismissLiveBtn")?.addEventListener("click", () => {
    if ($("liveDraftPanel")) $("liveDraftPanel").hidden = true;
  });

  function installDefaultAutoSync() {
    injectLiveDefaultSetting();
    applyLiveDefaultToCurrentMeeting();

    const liveBox = $("liveDraftEnabled");
    if (liveBox) {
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

  window.addEventListener("zminutes:ready", installDefaultAutoSync);
  document.addEventListener("click", (e) => {
    if (
      e.target.closest(".card-main, #heroNewBtn, #newMeetingBtn, #settingsBtn")
    ) {
      setTimeout(() => {
        injectLiveDefaultSetting();
        applyLiveDefaultToCurrentMeeting();
      }, 60);
    }
  });
  if (document.readyState !== "loading") {
    setTimeout(installDefaultAutoSync, 0);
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
