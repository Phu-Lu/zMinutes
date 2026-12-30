(() => {
  const A = ZM,
    $ = A.$,
    S = ZMinutesStore,
    KEY = "zminutes-ai-settings-v1",
    L = window.ZMLocalAI,
    W = window.ZMLocalASR;
  let cfg = A.safeRead(KEY),
    job = null;
  // Progress belongs to the workspace, not the provider configuration card.
  $("aiJobStatusHost").append($("aiStatus"));
  $("aiJobActions").prepend($("cancelAiBtn"));
  $("cancelAiBtn").textContent = "Cancel";
  $("dismissAiJobBtn").onclick = () => { $("aiJobPanel").hidden = true; };
  const busyMessage = "An AI request is already running. Wait or cancel it.";
  const defaults = {
    gemini: "gemini-2.5-flash",
    openai: "gpt-4.1-mini",
    claude: "claude-opus-5-5",
    ollama: "qwen2.5:3b",
    quick: "",
  };
  cfg = {
    provider: "quick",
    keys: {},
    transcriptionProvider: "gemini",
    aiMode: "online",
    localModel: L.DEFAULT,
    whisperModel: W.DEFAULT,
    ...cfg,
  };
  if (!["online", "offline", "auto"].includes(cfg.aiMode)) cfg.aiMode = "online";
  if (!defaults.hasOwnProperty(cfg.provider)) cfg.provider = "quick";
  if (!cfg.keys || typeof cfg.keys !== "object") cfg.keys = {};
  if (cfg.key && !cfg.keys[cfg.provider]) cfg.keys[cfg.provider] = cfg.key;
  function display() {
    const p = cfg.provider;
    $("aiProvider").value = p;
    $("aiModel").value = cfg.model ?? defaults[p];
    $("aiApiKey").value = cfg.keys?.[p] || "";
    $("ollamaUrl").value = cfg.url || "http://localhost:11434";
    $("transcriptionProvider").value = cfg.transcriptionProvider;
    $("transcriptionModel").value = cfg.transcriptionModel || "";
    $("transcriptionApiKey").value = cfg.transcriptionKey || "";
    $("cloudAudioEnabled").checked = !!cfg.cloudAudio;
    for (const radio of document.querySelectorAll('input[name="aiMode"]')) radio.checked = radio.value === cfg.aiMode;
    $("localModel").value = L.model(cfg.localModel).key;
    $("whisperModel").value = W.model(cfg.whisperModel).key;
    setSpokenLanguage(cfg.transcriptionLanguage || "");
    fields();
    localStatus();
  }
  function fields() {
    const p = $("aiProvider").value;
    $("apiKeyField").classList.toggle(
      "hidden",
      ["quick", "ollama"].includes(p),
    );
    $("ollamaUrlField").classList.toggle("hidden", p !== "ollama");
    $("apiKeyLabel").textContent =
      p === "gemini" ? "Gemini API key" : p === "claude" ? "Claude API key (Anthropic Console)" : "OpenAI API key";
    $("aiHelp").textContent =
      p === "quick"
        ? "A structured extract of your notes; no AI model or network request."
        : p === "ollama"
          ? "Connect to your local Ollama installation. Allow this site origin in Ollama."
          : p === "claude"
            ? "Claude receives the meeting text when you generate a recap. Model: claude-opus-5-5 (best), claude-sonnet-5-5 (cheaper) or claude-haiku-5-5 (cheapest). The key is stored only in this browser."
            : "The selected provider receives the meeting text when you generate a recap.";
    const transcriptProvider = $("transcriptionProvider").value;
    $("transcriptionModel").placeholder =
      transcriptProvider === "gemini"
        ? "Use selected Gemini model"
        : "gpt-4o-mini-transcribe";
    $("transcriptionModelHelp").textContent =
      transcriptProvider === "gemini"
        ? "Leave blank to use your selected Gemini recap model. If your recap provider differs, Gemini uses gemini-2.5-flash. Choose a Gemini model that accepts audio."
        : "Leave blank to use gpt-4o-mini-transcribe. Your Gemini recap model does not control OpenAI transcription.";
    const localAsr = transcriptProvider === "local";
    for (const id of ["transcriptionModel", "transcriptionApiKey"]) $(id).closest("label").hidden = localAsr;
    $("transcriptionModelHelp").hidden = localAsr;
    // Whisper settings matter when it is the provider, or as Auto's fallback.
    $("whisperBlock").hidden = !localAsr && document.querySelector('input[name="aiMode"]:checked')?.value !== "auto";
    asrStatus();
  }
  function read() {
    return {
      ...cfg,
      provider: $("aiProvider").value,
      model: $("aiModel").value.trim(),
      url: $("ollamaUrl").value.trim(),
      keys: {
        ...cfg.keys,
        [$("aiProvider").value]: $("aiApiKey").value.trim(),
      },
      transcriptionProvider: $("transcriptionProvider").value,
      transcriptionModel: $("transcriptionModel").value.trim(),
      transcriptionKey: $("transcriptionApiKey").value.trim(),
      cloudAudio: $("cloudAudioEnabled").checked,
      aiMode: document.querySelector('input[name="aiMode"]:checked')?.value || "online",
      localModel: $("localModel").value || L.DEFAULT,
      whisperModel: $("whisperModel").value || W.DEFAULT,
      transcriptionLanguage: spokenLanguage(),
    };
  }
  // The language people speak in the meeting. Short live chunks give the model
  // little to go on, so without a hint Mandarin can come back as Korean, or
  // translated. Settings → AI and the Live draft bar share this one value.
  const SPOKEN = { vi: "Vietnamese", en: "English", zh: "Mandarin Chinese", ko: "Korean", ja: "Japanese", th: "Thai" };
  function spokenLanguage() {
    const value = $("transcriptionLanguage")?.value || "";
    return SPOKEN[value] ? value : "";
  }
  function setSpokenLanguage(value) {
    for (const id of ["transcriptionLanguage", "liveSpokenLanguage"]) if ($(id)) $(id).value = SPOKEN[value] ? value : "";
  }
  $("liveSpokenLanguage")?.addEventListener("change", (event) => {
    setSpokenLanguage(event.target.value);
    cfg.transcriptionLanguage = spokenLanguage();
    localStorage.setItem(KEY, JSON.stringify({ ...A.safeRead(KEY), transcriptionLanguage: cfg.transcriptionLanguage }));
  });
  $("transcriptionLanguage")?.addEventListener("change", (event) => { if ($("liveSpokenLanguage")) $("liveSpokenLanguage").value = event.target.value; });
  function transcriptionPrompt(language) {
    const name = SPOKEN[language];
    return [
      "Transcribe the speech in this audio exactly as it is spoken.",
      "Do not translate. Keep every word in the language the speaker actually used; people may switch languages mid-sentence.",
      "Write Chinese in Chinese characters, Japanese in Japanese script, Korean in Hangul, and Vietnamese with full diacritics.",
      name ? `The speakers mainly speak ${name}${language === "zh" ? " (write it in Simplified Chinese characters)" : ""}, sometimes mixed with English. Transcribe ${name} speech as ${name}; never render it as another language.` : "",
      "Return only the transcript, with no labels, notes or translation. Return empty text if there is no clear speech.",
    ].filter(Boolean).join(" ");
  }
  // ---- Offline model (Settings → AI → Online or offline)
  $("localModel").innerHTML = L.MODELS.map((m) =>
    `<option value="${m.key}">${A.esc(m.label)} · up to ${m.gb} GB</option>`).join("");
  let localJob = null;
  async function localStatus() {
    const key = $("localModel").value || L.DEFAULT,
      info = L.downloaded(key),
      gpu = await L.probe();
    $("localModelInfo").textContent = L.model(key).note;
    $("aiModeCard").dataset.gpu = gpu.ok ? "ok" : "none";
    for (const radio of document.querySelectorAll('input[name="aiMode"]'))
      if (radio.value !== "online") radio.disabled = !gpu.ok;
    $("downloadModelBtn").disabled = !gpu.ok || !!localJob;
    $("downloadModelBtn").hidden = !!info;
    $("deleteModelBtn").hidden = !info || !!localJob;
    $("cancelModelBtn").hidden = !localJob;
    const any = Object.keys(L.readState().downloaded).length;
    $("localAiStatus").textContent = !gpu.ok ? "Not supported" : info ? "Ready offline" : any ? "Other model downloaded" : "Not downloaded";
    if (!localJob)
      $("localModelStatus").textContent = !gpu.ok
        ? gpu.reason
        : info
          ? `Downloaded ${new Date(info.at).toLocaleDateString()}. Works without internet.`
          : "Download once on this device. Wi-Fi recommended.";
  }
  $("localModel").onchange = () => {
    localStatus();
    A.feedback.show("ai-settings", "Unsaved settings", { target: "aiSaveStatus", busy: true });
  };
  document.addEventListener("zminutes:localai", () => localStatus());
  $("downloadModelBtn").onclick = () => A.run(async () => {
    const key = $("localModel").value;
    let message = "";
    localJob = new AbortController();
    $("localModelProgress").hidden = false;
    $("localModelProgress").value = 0;
    localStatus();
    try {
      await L.download(key, {
        signal: localJob.signal,
        onProgress: (p) => {
          if (p.progress != null) $("localModelProgress").value = p.progress;
          $("localModelStatus").textContent = p.text ? p.text.replace(/\[[^\]]*\]\s*/, "") : "Downloading…";
        },
      });
      localJob = null;
      // Saving the chosen model makes it the one recaps use.
      cfg.localModel = key;
      const saved = { ...A.safeRead(KEY), localModel: key };
      localStorage.setItem(KEY, JSON.stringify(saved));
      message = L.model(key).label + " is ready. Choose Auto or Offline above, then save.";
    } catch (error) {
      const canceled = error.name === "AbortError";
      localJob = null;
      message = canceled ? "Download canceled. Downloaded parts are kept and reused next time." : "Download failed: " + error.message;
      if (!canceled) throw error;
    } finally {
      localJob = null;
      $("localModelProgress").hidden = true;
      await localStatus();
      if (message) $("localModelStatus").textContent = message;
    }
  });
  $("cancelModelBtn").onclick = () => localJob?.abort();
  $("deleteModelBtn").onclick = () => A.run(async () => {
    const key = $("localModel").value;
    if (!(await A.confirm("You can download it again later.", { title: `Delete ${L.label(key)} from this device?`, ok: "Delete model" }))) return;
    await L.remove(key);
    $("localModelStatus").textContent = "Deleted from this device.";
  });
  // ---- Offline transcription (Whisper), shown under Transcription
  $("whisperModel").innerHTML = W.MODELS.map((m) =>
    `<option value="${m.key}">${A.esc(m.label)} · about ${m.gb} GB</option>`).join("");
  let asrJob = null;
  async function asrStatus() {
    const key = $("whisperModel").value || W.DEFAULT, info = W.downloaded(key), gpu = await L.probe();
    $("whisperInfo").textContent = W.model(key).note + (gpu.ok ? "" : " This device has no WebGPU, so it runs on the CPU (slower).");
    $("downloadWhisperBtn").hidden = !!info;
    $("downloadWhisperBtn").disabled = !!asrJob;
    $("deleteWhisperBtn").hidden = !info || !!asrJob;
    $("cancelWhisperBtn").hidden = !asrJob;
    if (!asrJob)
      $("whisperStatus").textContent = info
        ? `Downloaded ${new Date(info.at).toLocaleDateString()} (${info.device === "webgpu" ? "graphics chip" : "CPU"}). Works without internet.`
        : "Not downloaded. Download once on this device; Wi-Fi recommended.";
  }
  for (const radio of document.querySelectorAll('input[name="aiMode"]')) radio.addEventListener("change", fields);
  $("whisperModel").onchange = () => {
    asrStatus();
    A.feedback.show("ai-settings", "Unsaved settings", { target: "aiSaveStatus", busy: true });
  };
  document.addEventListener("zminutes:localasr", () => asrStatus());
  $("downloadWhisperBtn").onclick = () => A.run(async () => {
    const key = $("whisperModel").value;
    let message = "";
    asrJob = new AbortController();
    $("whisperProgress").hidden = false;
    $("whisperProgress").value = 0;
    asrStatus();
    try {
      await W.download(key, {
        signal: asrJob.signal,
        onProgress: (p) => {
          if (p.progress != null) $("whisperProgress").value = p.progress;
          if (p.text) $("whisperStatus").textContent = p.text;
        },
      });
      cfg.whisperModel = key;
      localStorage.setItem(KEY, JSON.stringify({ ...A.safeRead(KEY), whisperModel: key }));
      message = W.label(key) + " is ready. Choose it as the transcription provider (or Auto mode), then save.";
    } catch (error) {
      const canceled = error.name === "AbortError";
      message = canceled ? "Download canceled. Downloaded files are kept and reused next time." : "Download failed: " + error.message;
      if (!canceled) throw error;
    } finally {
      asrJob = null;
      $("whisperProgress").hidden = true;
      await asrStatus();
      if (message) $("whisperStatus").textContent = message;
    }
  });
  $("cancelWhisperBtn").onclick = () => asrJob?.abort();
  $("deleteWhisperBtn").onclick = () => A.run(async () => {
    const key = $("whisperModel").value;
    if (!(await A.confirm("You can download it again later.", { title: `Delete ${W.label(key)} from this device?`, ok: "Delete model" }))) return;
    await W.remove(key);
    $("whisperStatus").textContent = "Deleted from this device.";
  });
  // Which engine serves this job: "local" replaces the provider when the user
  // chose Offline, or chose Auto and the device has no connection.
  function effective(c, { forceOnline = false } = {}) {
    if (forceOnline) return { ...c, aiMode: "online" };
    if (c.aiMode === "offline" || (c.aiMode === "auto" && !navigator.onLine && L.ready(c.localModel)))
      return { ...c, provider: "local", _engine: "local" };
    return c;
  }
  function localText(prompt, c, signal, task) {
    c._engine = "local";
    return L.generate(prompt, {
      model: c.localModel,
      signal,
      task,
      onStatus: (message, progress) => {
        $("aiStatus").textContent = message;
        if (progress != null) { $("aiJobProgress").max = 1; $("aiJobProgress").value = progress; }
      },
    });
  }
  // Auto mode: try the online provider; if it fails for any reason other than
  // the user canceling, use the downloaded model instead.
  async function withFallback(c, signal, online, task, prompt) {
    if (c.aiMode !== "auto" || !L.ready(c.localModel)) return online();
    try {
      return await online();
    } catch (error) {
      if (signal.aborted) throw error;
      $("aiStatus").textContent = "Online AI failed (" + error.message + "). Using the offline model…";
      c._fallback = error.message;
      return localText(prompt, c, signal, task);
    }
  }
  function save() {
    const next = read();
    localStorage.setItem(KEY, JSON.stringify(next));
    cfg = next;
    A.feedback.show("ai-settings", "Saved on this device.", { target: "aiSaveStatus" });
  }
  display();
  $("aiProvider").onchange = () => {
    cfg.keys = { ...cfg.keys, [cfg.provider]: $("aiApiKey").value.trim() };
    cfg.provider = $("aiProvider").value;
    $("aiModel").value = defaults[cfg.provider];
    $("aiApiKey").value = cfg.keys[cfg.provider] || "";
    fields();
    A.feedback.show("ai-settings", "Unsaved settings", { target: "aiSaveStatus", busy: true });
  };
  $("transcriptionProvider").onchange = () => {
    $("transcriptionModel").value = "";
    fields();
    A.feedback.show("ai-settings", "Unsaved settings", { target: "aiSaveStatus", busy: true });
  };
  $("saveAiSettingsBtn").onclick = () => A.run(save);
  $("settings-ai").addEventListener("input", () =>
    A.feedback.show("ai-settings", "Unsaved settings", { target: "aiSaveStatus", busy: true }));
  $("clearAiKeysBtn").onclick = () =>
    A.run(async () => {
      if (!(await A.confirm("Saved API keys are removed from this device.", { title: "Clear API keys?", ok: "Clear keys" }))) return;
      cfg.keys = {};
      cfg.transcriptionKey = "";
      $("aiApiKey").value = $("transcriptionApiKey").value = "";
      save();
    });
  function quick(m) {
    const lines = [
        m.note,
        ZMinutesModel.fullTranscript(m),
        ...m.agenda.map((a) => a.text + " " + a.note),
      ]
        .join("\n")
        .split(/\n+/)
        .map((x) => x.trim())
        .filter(Boolean),
      overview = lines.length <= 8
        ? lines
        : [...lines.slice(0, 3), ...lines.slice(-5)],
      additions = (m.noteDoc?.content || [])
        .filter((block) => block.type === "sourceBlock")
        .map((block) => ZMinutesModel.noteText({ type: "doc", content: [block] }))
        .flatMap((value) => value.split(/\n+/).map((line) => line.trim()))
        .filter(Boolean),
      list = (xs) =>
        xs.length
          ? "<ul>" +
            xs.map((x) => "<li>" + A.esc(x) + "</li>").join("") +
            "</ul>"
          : "<p>None captured.</p>";
    return (
      "<h3>Overview</h3><p>" +
      A.esc(overview.join(" ") || "No notes yet.") +
      "</p>" + (additions.length ? "<h3>Recent additions</h3>" + list(additions) : "") + "<h3>Decisions</h3>" +
      list(lines.filter((x) => /decision|decided|agree|approved|◇/i.test(x))) +
      "<h3>Action items</h3>" +
      list(
        A.data.tasks.filter((t) => t.meetingId === m.id).map((t) => t.title),
      ) +
      "<h3>Open questions</h3>" +
      list(m.agenda.filter((a) => !a.done).map((a) => a.text))
    );
  }
  function noteSources(m) {
    return (m.noteDoc?.content || [])
      .filter((block) => block.type === "sourceBlock")
      .map((block) => ({
        source: block.attrs?.source || "transcript",
        language: block.attrs?.language || "",
        text: ZMinutesModel.noteText({ type: "doc", content: [block] }).trim(),
      }))
      .filter((block) => block.text);
  }
  async function request(url, options, signal, timeoutMs = 90000) {
    const controller = new AbortController(),
      abort = () => controller.abort(signal.reason);
    if (signal.aborted) throw new DOMException("Canceled", "AbortError");
    signal.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(
      () =>
        controller.abort(new Error(`AI request timed out after ${Math.round(timeoutMs / 1000)} seconds`)),
      timeoutMs,
    );
    try {
      const r = await fetch(url, { ...options, signal: controller.signal }),
        d = await r.json();
      if (!r.ok)
        throw new Error(
          d.error?.message || d.error || "Provider returned " + r.status,
        );
      return d;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    }
  }
  async function text(m, c, signal, override, task = "summary") {
    const sources = noteSources(m);
    const otherNotes = m.noteDoc
      ? ZMinutesModel.noteText({ type: "doc", content: m.noteDoc.content.filter((block) => block.type !== "sourceBlock") })
      : m.note;
    const prompt =
      override ||
      (m.summaryPrompt.trim() ||
        "Summarize this meeting accurately in its original language. Return HTML using only h3, p, ul, li, strong. Sections: Overview, Decisions, Action items, Open questions. Do not invent facts.") +
        "\nThis is a meeting RECAP, not a translation or transcript copy. Use all current meeting data, not any previous recap. A transcript or translation added to Notes is substantive source material: extract its concrete facts, not just its topic. For a substantial response, use distinct section headings and lists rather than one long paragraph.\n" +
        ZMActions.PROMPT +
        "\nMeeting data:\n" +
        JSON.stringify({
          title: m.title,
          date: m.date,
          note: otherNotes,
          notesAddedFromTranscript: sources,
          transcript: ZMinutesModel.fullTranscript(m),
          agenda: m.agenda,
          people: m.stakeholders,
          tasks: A.data.tasks.filter((t) => t.meetingId === m.id),
        });
    if (c.provider === "local") return localText(prompt, c, signal, task);
    if (c.provider === "quick") return quick(m);
    return withFallback(c, signal, () => onlineText(prompt, c, signal), task, prompt);
  }
  async function onlineText(prompt, c, signal) {
    const key = c.keys?.[c.provider];
    if (c.provider === "ollama") {
      const d = await request(
        c.url.replace(/\/$/, "") + "/api/chat",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: c.model,
            messages: [{ role: "user", content: prompt }],
            stream: false,
          }),
        },
        signal,
      );
      return d.message?.content || "";
    }
    if (!key)
      throw new Error("Enter the selected provider API key in Settings.");
    if (c.provider === "claude") return (await claude(key, c.model, prompt, signal)).text;
    if (c.provider === "gemini") {
      const d = await request(
        "https://generativelanguage.googleapis.com/v1beta/models/" +
          encodeURIComponent(c.model) +
          ":generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key,
          },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        },
        signal,
      );
      return (
        d.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") ||
        ""
      );
    }
    const d = await request(
      "https://api.openai.com/v1/responses",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + key,
        },
        body: JSON.stringify({ model: c.model, input: prompt, store: false }),
      },
      signal,
    );
    return (
      d.output_text ||
      d.output
        ?.flatMap((x) => x.content || [])
        .map((x) => x.text || "")
        .join("") ||
      ""
    );
  }
  // Anthropic Messages API, called from the browser with the user's own key.
  // Claude 5-generation models get the server-side fallback on a refusal.
  const CLAUDE_FALLBACK = /^claude-(opus-5|sonnet-5-5|fable-5-[12])/;
  async function claude(key, model, prompt, signal, { webSearch = false } = {}) {
    model = model || defaults.claude;
    const fallback = CLAUDE_FALLBACK.test(model);
    const messages = [{ role: "user", content: prompt }];
    let text = "", sources = [], searched = false;
    // A server tool may pause a long turn; resend to let it finish.
    for (let turn = 0; turn < 4; turn++) {
      const d = await request(
        "https://api.anthropic.com/v1/messages",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": key,
            "anthropic-version": "2026-10-21",
            "anthropic-dangerous-direct-browser-access": "true",
            ...(fallback ? { "anthropic-beta": "server-side-fallback-2026-07-01" } : {}),
          },
          body: JSON.stringify({
            model,
            max_tokens: 16000,
            messages,
            ...(fallback ? { fallbacks: "default" } : {}),
            ...(webSearch ? { tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 5 }] } : {}),
          }),
        },
        signal,
        300000,
      );
      if (d.stop_reason === "refusal")
        throw new Error("Claude declined this request" + (d.stop_details?.explanation ? ": " + d.stop_details.explanation : "."));
      for (const block of d.content || []) {
        if (block.type === "text") {
          text += block.text || "";
          for (const cite of block.citations || [])
            if (/^https?:\/\//i.test(cite.url || "")) sources.push({ title: cite.title || cite.url, url: cite.url });
        } else if (block.type === "web_search_tool_result") {
          searched = true;
          if (Array.isArray(block.content))
            for (const r of block.content)
              if (/^https?:\/\//i.test(r.url || "")) sources.push({ title: r.title || r.url, url: r.url });
        }
      }
      if (d.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: d.content });
    }
    sources = [...new Map(sources.map((s) => [s.url, s])).values()];
    return { text, sources, searched };
  }
  async function sourceDigest(m, c, signal) {
    const sources = noteSources(m);
    if (!sources.length || c.provider === "quick") return "";
    const sourceText = sources.map((source, index) =>
      `Source ${index + 1} (${source.source}${source.language ? ", " + source.language : ""}):\n${source.text}`,
    ).join("\n\n");
    const language = sources.at(-1).language || "the meeting's language";
    const prompt =
      `Summarize ONLY the following transcript/translation additions to a meeting in ${language}. ` +
      "These additions must have a substantial, separate place in the recap. Extract concrete points, explanations, decisions or risks actually stated in the source. " +
      "Do not merely say that the source discusses a topic. If the content is unrelated to the main meeting, say so without omitting its key points. " +
      "Return only an HTML <ul> with at least three informative <li> items for substantial source text; use fewer only if the source truly contains fewer distinct facts. No invented facts.\n\n" +
      sourceText;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (signal.aborted) throw new DOMException("Canceled", "AbortError");
      const raw = await text(m, c, signal, attempt ? prompt + "\n\nYour previous response was too vague. Provide specific points from the source, not a one-sentence topic label." : prompt);
      const formatted = A.formatAiText(raw);
      const container = document.createElement("div");
      container.innerHTML = formatted;
      const meaningful = container.textContent.trim();
      const substantial = sourceText.length >= 250;
      if (meaningful.length >= (substantial ? 90 : 25) &&
          (!substantial || container.querySelectorAll("li").length >= 2)) {
        container.querySelectorAll("h3").forEach((heading) => heading.remove());
        return "<h3>Transcript &amp; translation insights</h3>" + container.innerHTML;
      }
    }
    throw new Error("AI did not summarize the added transcript in enough detail. The previous recap was kept; try again or adjust the model/prompt.");
  }
  async function run(id, work, options = {}) {
    if (job) {
      $("aiJobPanel").hidden = false;
      $("aiJobPanel").scrollIntoView({ block: "nearest" });
      const error = new Error(busyMessage);
      error.code = "AI_BUSY";
      throw error;
    }
    job = new AbortController();
    A.feedback?.dismiss("ai-job");
    A.aiBusy = true;
    $("aiJobPanel").hidden = false;
    $("aiJobPanel").dataset.state = "working";
    $("aiJobProgress").hidden = false;
    $("aiJobProgress").removeAttribute("value");
    $("dismissAiJobBtn").hidden = true;
    $("aiTranscriptPreview").hidden = true;
    $("aiTranscriptPreviewText").textContent = "";
    $("cancelAiBtn").hidden = false;
    $("generateSummaryBtn").disabled = true;
    $("generateSolutionsBtn").disabled = true;
    A.feedback.show("ai-job", "Preparing meeting data…", { target: "aiStatus", container: "aiJobPanel", busy: true });
    try {
      await A.flush();
      const m = structuredClone(A.data.meetings.find((m) => m.id === id));
      if (!m) throw new Error("Meeting not found");
      $("aiStatus").textContent = "Working: " + m.title;
      const c = effective(structuredClone(read()), options);
      if (c.provider === "local") $("aiStatus").textContent = "Offline model · " + L.label(c.localModel) + ": " + m.title;
      await work(m, c, job.signal);
      A.feedback.show("ai-job", "Completed: " + m.title, { target: "aiStatus", container: "aiJobPanel" });
      $("aiJobPanel").dataset.state = "complete";
      $("aiTranscriptPreview").hidden = true;
    } catch (e) {
      $("aiJobPanel").dataset.state = "error";
      A.feedback.show("ai-job", e.name === "AbortError" ? "Canceled" : "Failed: " + e.message,
        { target: "aiStatus", container: "aiJobPanel", error: e.name !== "AbortError" });
      throw e;
    } finally {
      job = null;
      A.aiBusy = false;
      $("aiJobProgress").hidden = true;
      $("dismissAiJobBtn").hidden = false;
      if ($("appNotice").textContent === busyMessage) A.notice("");
      $("cancelAiBtn").hidden = true;
      $("generateSummaryBtn").disabled = false;
      $("generateSolutionsBtn").disabled = false;
    }
  }
  function recapStatus(id, message, state) {
    if (A.meetingId !== id) return;
    A.recapStatusMeetingId = id;
    const box = $("recapStatus");
    A.feedback.show("recap", message, { target: "recapStatus", busy: state === "working", error: state === "error" });
    box.dataset.state = state;
    box.hidden = false;
  }
  async function recap(id, requireTranscript = false, options = {}) {
    A.notice("");
    recapStatus(id, "Generating recap…", "working");
    let found = 0;
    try {
      await run(id, async (m, c, signal) => {
        if (requireTranscript && !ZMinutesModel.fullTranscript(m).trim())
          throw new Error("Transcribe or enter meeting content first.");
        let parsed = ZMActions.extract(await text(m, c, signal));
        if (signal.aborted) throw new DOMException("Canceled", "AbortError");
        let result = parsed.html;
        let summary = A.formatAiText(result);
        const visible = document.createElement("div");
        visible.innerHTML = summary;
        if (!visible.textContent.trim())
          throw new Error("The provider returned an empty recap");
        if (c.provider !== "quick" && visible.textContent.length > 350 &&
            visible.querySelectorAll("h3").length < 2) {
          $("aiStatus").textContent = "Reformatting unstructured recap…";
          result = await text(m, c, signal,
            "The previous response was an unstructured transcript or translation, not a meeting recap. " +
            "Create a concise MEETING RECAP now. Do not reproduce or translate the transcript. " +
            "Return HTML with separate <h3>Overview</h3>, <h3>Decisions</h3>, <h3>Action items</h3>, and <h3>Open questions</h3> sections; use <p> and <ul><li> for content. " +
            "Extract facts from the current meeting data. Do not invent facts.\n" + ZMActions.PROMPT + "\n" +
            (m.summaryPrompt.trim() ? "User's recap preference: " + m.summaryPrompt.trim() + "\n" : "") +
            "Meeting data:\n" + JSON.stringify({
              title: m.title, date: m.date, note: m.note,
              transcript: ZMinutesModel.fullTranscript(m), agenda: m.agenda,
              people: m.stakeholders,
              tasks: A.data.tasks.filter((task) => task.meetingId === m.id),
            }));
          parsed = ZMActions.extract(result);
          summary = A.formatAiText(parsed.html);
          visible.innerHTML = summary;
          if (visible.querySelectorAll("h3").length < 2)
            throw new Error("AI returned an unformatted transcript instead of a meeting recap. The previous recap was kept; check the custom recap prompt or try another model.");
        }
        if (noteSources(m).length && c.provider !== "quick") {
          $("aiStatus").textContent = "Summarizing added transcript…";
          summary += await sourceDigest(m, c, signal);
        }
        if (signal.aborted) throw new DOMException("Canceled", "AbortError");
        await A.updateMeeting(id, {
          summary,
          summaryType: c.provider === "quick" ? "quick" : "ai",
          summaryEngine: c._engine === "local" ? "local:" + L.model(c.localModel).key : c.provider,
        });
        // Action items → reviewable task suggestions (JSON list, else the Action items section).
        found = await ZMActions.offer(id, parsed.items ?? ZMActions.fromHtml(summary));
        if (c._fallback) A.notice("Online AI failed (" + c._fallback + "). This recap was written by the offline model; use Redo online later.");
      }, options);
      recapStatus(id, found ? `Recap saved. ${found} action item${found === 1 ? "" : "s"} to review below.` : "Recap saved.", "success");
    } catch (e) {
      recapStatus(
        id,
        e.name === "AbortError"
          ? "Recap canceled."
          : "Recap failed: " + e.message,
        "error",
      );
      throw e;
    }
  }
  async function solutions(id) {
    return run(id, async (m, c, signal) => {
      if (c.provider === "quick")
        throw new Error(
          "Select Gemini, OpenAI, Claude, or Ollama in Settings for suggested solutions.",
        );
      if (c.provider === "local") m.solutionGrounding = false;
      if (m.solutionGrounding && c.provider === "ollama")
        throw new Error(
          "Offline Ollama has no built-in web search. Turn off web sources to use project data only.",
        );
      const key = c.keys?.[c.provider];
      if (["gemini", "openai", "claude"].includes(c.provider) && !key && !(c.aiMode === "auto" && L.ready(c.localModel)))
        throw new Error("Enter your selected provider API key in Settings.");
      const project = A.data.projects.find((p) => p.id === m.projectId);
      const related = A.data.meetings
        .filter((item) => item.projectId === m.projectId)
        .sort((a, b) =>
          a.id === id ? -1 : b.id === id ? 1 : b.updated - a.updated,
        )
        .slice(0, 12)
        .map((item) => ({
          source: item.title,
          date: item.date,
          notes: item.note.slice(0, 3500),
          transcript: ZMinutesModel.fullTranscript(item).slice(0, 6000),
          recap: item.summary.replace(/<[^>]+>/g, " ").slice(0, 1800),
        }));
      const context = {
        project: project?.name || m.projectId,
        meetings: related,
        tasks: A.data.tasks
          .filter((task) => task.projectId === m.projectId)
          .slice(0, 40)
          .map((task) => ({
            title: task.title,
            status: task.status,
            due: task.due,
          })),
        fieldNotes: A.data.fieldNotes
          .filter((note) => note.projectId === m.projectId)
          .slice(0, 20)
          .map((note) => ({
            title: note.title,
            location: note.location,
            text: note.text.slice(0, 2500),
            photoCaptions: note.photos.map((p) => p.note).filter(Boolean),
          })),
      };
      const prompt =
        "Suggest practical solutions for this meeting in the original language. Return HTML using only h3, p, ul, li, strong. Include: problem, 2-3 options with tradeoffs, recommended next steps, and open assumptions. Cite internal meeting titles when using project facts. Cite web sources when available. Distinguish verified facts from suggestions; do not invent project details.\n" +
        "User objective: " +
        (m.solutionPrompt.trim() ||
          "Find actionable solutions to the issues in this meeting.") +
        "\nInternal project context:\n" +
        JSON.stringify(context).slice(0, 36000);
      let result,
        sources = [];
      if (["gemini", "openai", "claude"].includes(c.provider)) {
        // Auto mode: if the online call fails, answer from project data offline.
        try {
          ({ result, sources } = await onlineSolutions(m, c, key, prompt, signal));
        } catch (error) {
          if (signal.aborted || c.aiMode !== "auto" || !L.ready(c.localModel)) throw error;
          $("aiStatus").textContent = "Online AI failed (" + error.message + "). Using the offline model…";
          result = await localText(prompt, c, signal, "summary");
          sources = [];
        }
      } else {
        result = await text(m, c, signal, prompt);
      }
      if (signal.aborted) throw new DOMException("Canceled", "AbortError");
      if (!result?.trim())
        throw new Error("The provider returned no solutions.");
      await A.updateMeeting(id, {
        solutions: A.formatAiText(result),
        solutionSources: sources,
      });
      if (A.meetingId === id) A.renderEditor(false);
    });
  }
  async function onlineSolutions(m, c, key, prompt, signal) {
      if (!key) throw new Error("No API key for " + c.provider);
      let result,
        sources = [];
      if (c.provider === "claude") {
        const r = await claude(key, c.model, prompt, signal, { webSearch: !!m.solutionGrounding });
        if (m.solutionGrounding && !r.searched)
          throw new Error("Claude did not run web search. Existing solutions were kept.");
        result = r.text;
        sources = r.sources;
      } else if (c.provider === "gemini") {
        const response = await request(
          "https://generativelanguage.googleapis.com/v1beta/models/" +
            encodeURIComponent(c.model) +
            ":generateContent",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": key,
            },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              ...(m.solutionGrounding
                ? { tools: [{ google_search: {} }] }
                : {}),
            }),
          },
          signal,
        );
        const candidate = response.candidates?.[0];
        result = candidate?.content?.parts
          ?.map((part) => part.text || "")
          .join("");
        sources = (candidate?.groundingMetadata?.groundingChunks || [])
          .filter((chunk) => /^https?:\/\//i.test(chunk.web?.uri || ""))
          .map((chunk) => ({
            title: chunk.web.title || chunk.web.uri,
            url: chunk.web.uri,
          }));
      } else if (c.provider === "openai") {
        const response = await request(
          "https://api.openai.com/v1/responses",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + key,
            },
            body: JSON.stringify({
              model: c.model,
              input:
                prompt +
                "\nFor OpenAI, return plain text with paragraph breaks rather than HTML tags.",
              store: false,
              ...(m.solutionGrounding
                ? {
                    tools: [{ type: "web_search" }],
                    tool_choice: "required",
                    include: ["web_search_call.action.sources"],
                  }
                : {}),
            }),
          },
          signal,
        );
        const content = (response.output || [])
          .filter((item) => item.type === "message")
          .flatMap((item) => item.content || [])
          .filter((part) => part.type === "output_text");
        result = content.length
          ? content
              .map((part) => {
                const raw = part.text || "";
                const annotations = (part.annotations || [])
                  .filter(
                    (annotation) =>
                      annotation.type === "url_citation" &&
                      /^https?:\/\//i.test(annotation.url || "") &&
                      Number.isInteger(annotation.end_index),
                  )
                  .sort((a, b) => a.end_index - b.end_index);
                let at = 0;
                const chunks = [];
                for (const citation of annotations) {
                  const end = Math.min(raw.length, citation.end_index);
                  if (end <= at) continue;
                  chunks.push(A.esc(raw.slice(at, end)));
                  chunks.push(` <a href="${A.esc(citation.url)}">[source]</a>`);
                  at = end;
                }
                chunks.push(A.esc(raw.slice(at)));
                return `<p>${chunks.join("").replace(/\n/g, "<br>")}</p>`;
              })
              .join("")
          : response.output_text || "";
        const citations = content
          .flatMap((part) => part.annotations || [])
          .filter((annotation) => annotation.type === "url_citation")
          .map((annotation) => ({
            title: annotation.title || annotation.url,
            url: annotation.url,
          }));
        const searched = (response.output || [])
          .filter((item) => item.type === "web_search_call")
          .flatMap((item) => item.action?.sources || [])
          .map((source) => ({
            title: source.title || source.url,
            url: source.url,
          }));
        sources = [
          ...new Map(
            [...citations, ...searched]
              .filter((source) => /^https?:\/\//i.test(source.url || ""))
              .map((source) => [source.url, source]),
          ).values(),
        ];
        if (
          m.solutionGrounding &&
          !response.output?.some((item) => item.type === "web_search_call")
        )
          throw new Error(
            "OpenAI did not run web search. Existing solutions were kept.",
          );
      }
      return { result, sources };
  }
  function transcriptAction(message, error = false) {
    A.feedback.show("transcript", message, { target: "transcriptActionStatus", error, busy: /^Translating (transcript|part)/.test(message) });
  }
  function transcriptText() {
    const m = A.current();
    return m ? ZMinutesModel.fullTranscript(m).trim() : "";
  }
  const translationLanguageField = $("translationLanguage");
  const customTranslationLanguage = $("customTranslationLanguage");
  const translationLanguageKey = "zminutes-translation-target-v1";
  try {
    const saved = localStorage.getItem(translationLanguageKey) || "";
    const listed = [...translationLanguageField.options].some((option) => option.value === saved && saved !== "custom");
    translationLanguageField.value = listed ? saved : "custom";
    customTranslationLanguage.value = listed ? "" : saved;
    customTranslationLanguage.hidden = listed;
  } catch { /* Translation still works when storage is unavailable. */ }
  function translationLanguage() {
    return (translationLanguageField.value === "custom" ? customTranslationLanguage.value : translationLanguageField.value).trim().replace(/\s+/g, " ");
  }
  function requireTranslationLanguage() {
    const language = translationLanguage();
    if (!language) throw new Error("Enter the target language before translating.");
    if (language.length > 60) throw new Error("Keep the target language name under 60 characters.");
    return language;
  }
  function rememberTranslationLanguage() {
    const language = translationLanguage();
    if (!language) return;
    try { localStorage.setItem(translationLanguageKey, language); }
    catch { /* Device preference is optional. */ }
  }
  function translationChunks(source, limit = 8000) {
    const chunks = [];
    for (const line of source.split("\n")) {
      let rest = line;
      while (rest.length > limit) {
        let cut = rest.lastIndexOf(" ", limit);
        if (cut < limit / 2) cut = limit;
        chunks.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trimStart();
      }
      const last = chunks.at(-1);
      if (last && last.length + rest.length + 1 <= limit)
        chunks[chunks.length - 1] = last + "\n" + rest;
      else if (rest) chunks.push(rest);
    }
    return chunks.filter(Boolean);
  }
  async function copyText(value) {
    if (!value) throw new Error("No transcript text to copy yet.");
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(value);
    } catch {
      const field = document.createElement("textarea");
      field.value = value;
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.append(field);
      let copied = false;
      try { field.select(); copied = !!document.execCommand?.("copy"); }
      finally { field.remove(); }
      if (!copied) throw new Error("Clipboard access was blocked. Use Add to Notes instead.");
    }
    transcriptAction("Copied to clipboard.");
  }
  async function addToNotes(value, label, language = "") {
    if (!value) throw new Error("No transcript text to add yet.");
    const translation = label.startsWith("TRANSLATION");
    if (!A.richNotes?.insertSource(value, label, translation ? "translation" : "transcript", language))
      throw new Error("Open Notes and wait for its editor to become ready.");
    await A.flush();
    transcriptAction("Added to Notes and saved locally. Regenerate the recap to include this new content.");
  }
  function currentTranslation() {
    const translation = A.translation;
    return translation?.meetingId === A.meetingId &&
      translation.source === transcriptText() &&
      translation.language.toLocaleLowerCase() === translationLanguage().toLocaleLowerCase() ? translation.text : "";
  }
  A.showTranslation = () => {
    const text = currentTranslation();
    $("translationPanel").hidden = !text;
    $("translationOutput").textContent = text;
    if (text) $("translateBox").open = true;
    const draft = A.translation;
    const sameSource = draft?.meetingId === A.meetingId && draft.source === transcriptText();
    const languages = sameSource ? draft.detectedLanguages || [] : [];
    $("detectedLanguage").textContent = !sameSource ? "Detect language" :
      languages.length > 1 ? "Mixed: " + languages.join(", ") : languages[0] || "Not identified";
  };
  $("copyTranscriptBtn").onclick = () => A.run(() => copyText(transcriptText()));
  $("addTranscriptToNotesBtn").onclick = () => A.run(() => addToNotes(transcriptText(), "TRANSCRIPT:"));
  $("copyTranslationBtn").onclick = () => A.run(() => copyText(currentTranslation()));
  $("addTranslationToNotesBtn").onclick = () => A.run(() => {
    const draft = A.translation;
    const from = draft?.detectedLanguages?.join(", ");
    return addToNotes(currentTranslation(), "TRANSLATION (" + (from ? from + " → " : "") + draft?.language + "):", draft?.language || "");
  });
  translationLanguageField.oninput = () => A.showTranslation();
  translationLanguageField.onchange = () => {
    customTranslationLanguage.hidden = translationLanguageField.value !== "custom";
    rememberTranslationLanguage();
    A.showTranslation();
  };
  customTranslationLanguage.oninput = () => A.showTranslation();
  customTranslationLanguage.onchange = rememberTranslationLanguage;
  $("translateTranscriptBtn").onclick = () => A.run(async () => {
    const id = A.meetingId, source = transcriptText(), language = requireTranslationLanguage();
    if (!source) throw new Error("Transcribe or enter transcript text first.");
    A.notice("");
    rememberTranslationLanguage();
    transcriptAction("Translating transcript…");
    $("translateTranscriptBtn").disabled = true;
    try {
      await run(id, async (m, c, signal) => {
        if (c.provider === "quick")
          throw new Error("Choose Gemini, OpenAI, Claude, or local Ollama in Settings to translate.");
        // The offline model has a small context window: translate in smaller parts.
        const chunks = translationChunks(source, c.provider === "local" || (c.aiMode === "auto" && L.ready(c.localModel)) ? 2400 : 8000), translated = [], detected = new Set();
        for (let i = 0; i < chunks.length; i++) {
          if (signal.aborted) throw new DOMException("Canceled", "AbortError");
          transcriptAction(`Translating part ${i + 1} of ${chunks.length}…`);
          const prompt = `Translate the following meeting transcript into ${language}. Detect the source language automatically. Preserve speaker labels, order, names, numbers, and decisions. Do not summarize, add commentary, or invent details. Start with exactly one metadata line: SOURCE_LANGUAGES: followed by the detected language names in English, comma-separated. If uncertain, use Unknown. Identify the spoken content, ignoring generated labels such as Recording 1. After that first line, return only plain translated text. This is part ${i + 1} of ${chunks.length}.\n\nTranscript:\n${chunks[i]}`;
          const raw = (await text(m, c, signal, prompt, "translate")).trim();
          const header = raw.match(/^SOURCE_LANGUAGES:[ \t]*([^\r\n]{0,160})(?:\r?\n|$)/i);
          const part = header ? raw.slice(header[0].length).trim() : raw;
          if (header) for (const name of header[1].split(",").map((name) => name.trim())) {
            if (name && name.length <= 60 && !/^(unknown|undetermined|mixed)$/i.test(name)) detected.add(name);
          }
          if (!part) throw new Error(`The provider returned an empty translation for part ${i + 1}.`);
          translated.push(part);
        }
        const result = translated.join("\n\n");
        if (!result) throw new Error("The provider returned an empty translation.");
        if (A.meetingId !== id || transcriptText() !== source || translationLanguage().toLocaleLowerCase() !== language.toLocaleLowerCase()) {
          transcriptAction("Meeting, transcript, or target language changed during translation. Run Translate again.", true);
          return;
        }
        A.translation = { meetingId: id, source, language, text: result, detectedLanguages: [...detected] };
        A.showTranslation();
        transcriptAction("Translation ready. Review it before copying or adding to Notes.");
      });
    } catch (error) {
      transcriptAction("Translation failed: " + error.message, true);
      throw error;
    } finally {
      $("translateTranscriptBtn").disabled = false;
    }
  });
  function pcmSegment(audio, start, count) {
    const bytes = new Uint8Array(count * 2),
      v = new DataView(bytes.buffer),
      ratio = audio.sampleRate / 16000,
      channels = Array.from({ length: audio.numberOfChannels }, (_, i) =>
        audio.getChannelData(i),
      );
    for (let i = 0; i < count; i++) {
      const pos = (start + i) * ratio,
        lo = Math.floor(pos),
        f = pos - lo;
      let x = 0;
      for (const ch of channels) {
        const a = ch[Math.min(lo, ch.length - 1)] || 0,
          b = ch[Math.min(lo + 1, ch.length - 1)] || 0;
        x += a + (b - a) * f;
      }
      x = Math.max(-1, Math.min(1, x / channels.length));
      v.setInt16(i * 2, x < 0 ? x * 32768 : x * 32767, true);
    }
    return ZMinutesCapture.wav([bytes]);
  }
  function transcriptionConfig(c = read()) {
    const p = c.transcriptionProvider;
    if (p === "local") {
      if (!W.ready(c.whisperModel)) throw new Error("Download the offline transcription model in Settings → AI first.");
      return { p, model: W.model(c.whisperModel).key };
    }
    if (!["gemini", "openai"].includes(p)) throw new Error("Select Gemini or OpenAI transcription in Settings.");
    const key = c.transcriptionKey || c.keys?.[p];
    const model = c.transcriptionModel?.trim() || (p === "gemini"
      ? c.provider === "gemini" ? c.model : "gemini-2.5-flash"
      : "gpt-4o-mini-transcribe");
    if (!key) throw new Error("Enter a " + p + " API key in Settings.");
    return { p, key, model };
  }
  async function transcribePart(part, config, signal) {
    const { p, key, model } = config;
    const language = spokenLanguage();
    if (p === "local")
      return W.transcribeWav(part, { model, signal, ...(language ? { language } : {}), onStatus: (message) => { if (A.aiBusy) $("aiStatus").textContent = message; } });
    if (p === "openai") {
      const body = new FormData();
      body.append("file", part, "segment.wav");
      body.append("model", model);
      if (language) body.append("language", language);
      const result = await request("https://api.openai.com/v1/audio/transcriptions", {
        method: "POST", headers: { Authorization: "Bearer " + key }, body,
      }, signal);
      return result.text || "";
    }
    const data = (await S.toDataURL(part)).split(",")[1];
    const result = await request("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [
          { text: transcriptionPrompt(language) },
          { inlineData: { mimeType: "audio/wav", data } },
        ] }],
        generationConfig: { temperature: 0 },
      }),
    }, signal);
    return result.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
  }
  async function transcribe(id, blob, recordingId) {
    if (A.live?.owns(recordingId)) throw new Error("Wait for this recording's Live draft to finish before retranscribing it.");
    return run(id, async (m, c, signal) => {
      // Offline mode, or Auto with no connection/key: use Whisper when downloaded.
      const whisper = { p: "local", model: W.model(c.whisperModel).key };
      let config;
      if (W.ready(c.whisperModel) && (c.aiMode === "offline" || (c.aiMode === "auto" && !navigator.onLine))) config = whisper;
      else {
        try { config = transcriptionConfig(c); }
        catch (error) {
          if (c.aiMode !== "auto" || !W.ready(c.whisperModel)) throw error;
          config = whisper;
        }
      }
      // Audio only leaves the device with this meeting's cloud permission.
      if (config.p !== "local" && !m.cloudAudioAllowed)
        throw new Error("Cloud transcription is disabled for this meeting.");
      $("aiStatus").textContent = "Decoding audio: " + m.title;
      const decoder = new OfflineAudioContext(1, 1, 16000),
        audio = await decoder.decodeAudioData(await blob.arrayBuffer()),
        total = Math.round((audio.length * 16000) / audio.sampleRate),
        hop = 90 * 16000,
        parts = [];
      $("aiJobProgress").max = Math.max(1, Math.ceil(total / hop));
      $("aiJobProgress").value = 0;
      for (let start = 0; start < total; start += hop) {
        if (signal.aborted) throw new DOMException("Canceled", "AbortError");
        const part = pcmSegment(audio, start, Math.min(hop, total - start));
        $("aiStatus").textContent =
          "Transcribing " +
          m.title +
          " · completed " +
          Math.floor(start / hop) +
          "/" +
          Math.ceil(total / hop) + " segments";
        let result;
        try {
          result = await transcribePart(part, config, signal);
        } catch (error) {
          // Auto mode: if online transcription fails, continue with Whisper.
          if (signal.aborted || config.p === "local" || c.aiMode !== "auto" || !W.ready(c.whisperModel)) throw error;
          config = { p: "local", model: W.model(c.whisperModel).key };
          A.notice("Online transcription failed (" + error.message + "). Continuing with offline Whisper.");
          result = await transcribePart(part, config, signal);
        }
        parts.push(result);
        $("aiJobProgress").value = parts.length;
        $("aiTranscriptPreview").hidden = false;
        $("aiTranscriptPreviewText").textContent = parts.join("\n\n");
      }
      if (signal.aborted) throw new DOMException("Canceled", "AbortError");
      $("aiStatus").textContent = "Saving transcript: " + m.title;
      const transcript = parts.join("\n").trim();
      if (!transcript)
        throw new Error(
          "No speech was returned. Existing transcript retained.",
        );
      const current = A.data.meetings.find((meeting) => meeting.id === id),
        targetId = recordingId || current.recordings.at(-1)?.id;
      if (targetId) {
        const old = current.transcriptSegments.find(
          (segment) => segment.recordingId === targetId,
        );
        const segment = {
          id: old?.id || crypto.randomUUID(),
          recordingId: targetId,
          createdAt: old?.createdAt || Date.now(),
          text: transcript,
          ...(old && Number.isFinite(old.order)
            ? { order: old.order }
            : current.transcriptSegments.some((item) =>
                  Number.isFinite(item.order),
                )
              ? {
                  order:
                    Math.max(
                      ...current.transcriptSegments
                        .map((item) => item.order)
                        .filter(Number.isFinite),
                    ) + 1,
                }
              : {}),
        };
        await A.updateMeeting(id, {
          transcriptSegments: old
            ? current.transcriptSegments.map((item) =>
                item.id === old.id ? segment : item,
              )
            : [...current.transcriptSegments, segment],
        });
      } else {
        await A.updateMeeting(id, {
          transcript: [current.transcript, transcript]
            .filter(Boolean)
            .join("\n\n"),
        });
      }
      if (A.meetingId === id) A.renderEditor(false);
    });
  }
  $("generateSummaryBtn").onclick = () => A.run(() => recap(A.meetingId));
  $("generateSolutionsBtn").onclick = () => A.run(() => solutions(A.meetingId));
  $("redoOnlineBtn").onclick = () => A.run(() => recap(A.meetingId, false, { forceOnline: true }));
  $("transcriptRecapBtn").onclick = () =>
    A.run(async () => {
      const id = A.meetingId;
      if (A.meetingId === id) {
        A.tab = "summary";
        A.renderEditor();
      }
      await recap(id, true);
    });
  $("cancelAiBtn").onclick = () => job?.abort();
  // Live translation of one finished Live draft chunk; independent of the AI job panel so it never blocks it.
  async function translateLive(meetingId, snippet, signal) {
    const language = requireTranslationLanguage();
    const c = effective(structuredClone(read()));
    if (c.provider === "quick") throw new Error("choose Gemini, OpenAI, Claude, Ollama or the offline model in Settings");
    const m = A.data.meetings.find((item) => item.id === meetingId);
    if (!m) throw new Error("Meeting not found");
    const prompt = `Translate the following meeting speech into ${language}. Detect the source language automatically. Return ONLY the translation text, with no commentary, labels, or quotation marks. Keep names, numbers, and technical terms accurate. If the text is already in ${language}, return it unchanged.\n\n${snippet}`;
    const out = (await text(m, c, signal, prompt, "translate")).trim();
    if (!out) throw new Error("empty translation");
    return out;
  }
  // Mirror the live translation into the existing Translation panel (copy / Add to Notes).
  function setLiveTranslation(meetingId, parts) {
    if (A.meetingId !== meetingId || !parts.length) return;
    A.translation = { meetingId, source: transcriptText(), language: translationLanguage(), text: parts.join("\n\n"), detectedLanguages: [] };
    A.showTranslation();
  }
  A.ai = { recap, redoOnline: (id) => recap(id, false, { forceOnline: true }), effective, solutions, transcribe, quick, pcmSegment, transcriptionConfig, transcribePart, translateLive, setLiveTranslation };
})();
