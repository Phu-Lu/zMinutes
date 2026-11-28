const CACHE = "zminutes-v67";
const FILES = [
  "./index.html",
  "./zminutes-tokens.css?v=67",
  "./zminutes-layout.css?v=67",
  "./styles.css?v=67",
  "./zminutes-v2.css?v=67",
  "./zminutes-ui.css?v=67",
  "./zminutes-model.js?v=67",
  "./zminutes-repository.js?v=67",
  "./zminutes-app.js?v=67",
  "./zminutes-feedback.js?v=67",
  "./zminutes-views.js?v=67",
  "./zminutes-editor.bundle.js?v=67",
  "./zminutes-rich-notes.js?v=67",
  "./zminutes-capture.js?v=67",
  "./zminutes-audio.js?v=67",
  "./zminutes-intelligence.js?v=67",
  "./zminutes-live.js?v=67",
  "./zminutes-exports.js?v=67",
  "./zminutes-sync.js?v=67",
  "./zminutes-recovery.js?v=67",
  "./zminutes-reminders.js?v=67",
  "./zminutes-pwa.js?v=67",
  "./zminutes-personal-store.js?v=67",
  "./zminutes-personal.js?v=67",
  "./zminutes-personal-export.js?v=67",
  "./manifest.webmanifest?v=67",
  "./zminutes-icon.svg",
  "./zminutes-icon-192.png",
  "./zminutes-icon-512.png",
];
self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});
self.addEventListener("message", (e) => {
  if (e.data?.type === "ACTIVATE") self.skipWaiting();
});
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (e) => {
  if (
    e.request.method !== "GET" ||
    new URL(e.request.url).origin !== self.location.origin
  )
    return;
  const url = new URL(e.request.url);
  const isLocalDev =
    url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (isLocalDev) {
    e.respondWith(
      fetch(e.request).catch(() =>
        caches
          .open(CACHE)
          .then((c) =>
            c.match(e.request.mode === "navigate" ? "./index.html" : e.request),
          ),
      ),
    );
    return;
  }
  if (
    e.request.mode === "navigate" &&
    url.pathname.startsWith(new URL(self.registration.scope).pathname)
  ) {
    e.respondWith(
      caches
        .open(CACHE)
        .then((c) => c.match("./index.html"))
        .then((cached) => cached || fetch(e.request)),
    );
    return;
  }
  e.respondWith(
    caches
      .open(CACHE)
      .then((c) => c.match(e.request))
      .then((cached) => cached || fetch(e.request)),
  );
});
