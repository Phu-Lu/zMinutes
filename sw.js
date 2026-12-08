const CACHE = "zminutes-v84";
const LLM_CACHE = "zminutes-llm";
const FILES = [
  "./index.html",
  "./manifest.webmanifest?v=84",
  "./zminutes-tokens.css?v=84",
  "./styles.css?v=84",
  "./zminutes-v2.css?v=84",
  "./zminutes-layout.css?v=84",
  "./zminutes-ui.css?v=84",
  "./zminutes-polish.css?v=84",
  "./zminutes-format.css?v=84",
  "./zminutes-settings.css?v=84",
  "./zminutes-search.css?v=84",
  "./zminutes-themes.css?v=84",
  "./zminutes-model.js?v=84",
  "./zminutes-repository.js?v=84",
  "./zminutes-app.js?v=84",
  "./zminutes-feedback.js?v=84",
  "./zminutes-icons-retro.js?v=84",
  "./zminutes-views.js?v=84",
  "./zminutes-theme.js?v=84",
  "./zminutes-settings.js?v=84",
  "./zminutes-editor.bundle.js?v=84",
  "./zminutes-format-toolbar.js?v=84",
  "./zminutes-rich-notes.js?v=84",
  "./zminutes-capture.js?v=84",
  "./zminutes-audio.js?v=84",
  "./zminutes-local-ai.js?v=84",
  "./zminutes-intelligence.js?v=84",
  "./zminutes-live.js?v=84",
  "./zminutes-exports.js?v=84",
  "./zminutes-actions.js?v=84",
  "./zminutes-sync.js?v=84",
  "./zminutes-recovery.js?v=84",
  "./zminutes-reminders.js?v=84",
  "./zminutes-personal-store.js?v=84",
  "./zminutes-personal.js?v=84",
  "./zminutes-calendar.js?v=84",
  "./zminutes-tasks.js?v=84",
  "./zminutes-personal-export.js?v=84",
  "./zminutes-search.js?v=84",
  "./zminutes-pwa.js?v=84",
  "./zminutes-icon.svg",
  "./zminutes-icon-192.png",
  "./zminutes-icon-512.png",
];
// Offline app shell. Versioned assets (?v=) are served cache-first; a new
// deploy ships a new CACHE name, installs alongside, and waits until the user
// selects "Check for updates" (no silent reload in the middle of a meeting).
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});
self.addEventListener("message", (e) => {
  if (e.data?.type === "ACTIVATE") self.skipWaiting();
});
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("zminutes-v") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // Google sign-in / Drive / Calendar, AI providers and model downloads are
  // never cached here.
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  // The offline-AI engine (~6 MB) is cached only once someone downloads a
  // model, in its own cache that survives app updates (named by WebLLM
  // version, not build number). Model weights are cached by WebLLM itself.
  if (url.pathname.endsWith("/zminutes-llm-worker.bundle.js")) {
    e.respondWith(
      caches.open(LLM_CACHE).then((c) =>
        c.match(e.request).then(
          (cached) =>
            cached ||
            fetch(e.request).then((response) => {
              if (response.ok) c.put(e.request, response.clone());
              return response;
            }),
        ),
      ),
    );
    return;
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  const navigate = e.request.mode === "navigate";
  if (local) {
    // Development: always fresh, cache only as an offline fallback.
    e.respondWith(
      fetch(e.request).catch(() =>
        caches.open(CACHE).then((c) => c.match(navigate ? "./index.html" : e.request, { ignoreSearch: navigate })),
      ),
    );
    return;
  }
  if (navigate) {
    e.respondWith(
      caches
        .open(CACHE)
        .then((c) => c.match("./index.html"))
        .then((cached) => cached || fetch(e.request)),
    );
    return;
  }
  e.respondWith(
    caches.open(CACHE).then((c) =>
      c.match(e.request).then(
        (cached) =>
          cached ||
          fetch(e.request).then((response) => {
            if (response.ok && url.search.includes("v=")) c.put(e.request, response.clone());
            return response;
          }),
      ),
    ),
  );
});
