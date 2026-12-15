const CACHE_NAME = "screen-recorder-offline-v1";

const OFFLINE_ASSETS = [
  "/",
  "/pages/popup/popup.html",
  "/pages/popup/popup.css",
  "/css/common.css",
  "/js/PopupPage.js",
  "/js/FillLinks.js",
  "/js/Services/RecordingService.js",
  "/js/Services/AnnotationService.js",
  "/js/Services/StorageService.js",
  "/js/common/common.js",
  "/js/common/chrome-shim.js",
  "/js/common/link.js",
  "/libs/materialweb.min.js",
  "/libs/fontawesome/css/all.min.css",
  "/libs/fontawesome/webfonts/fa-solid-900.woff2",
  "/libs/fontawesome/webfonts/fa-regular-400.woff2",
  "/libs/fontawesome/webfonts/fa-brands-400.woff2",
  "/img/logo.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/manifest.json",
  "/manifest.webmanifest",
  "/_locales/vi/messages.json",
  "/_locales/en/messages.json"
];

async function precacheAll() {
  const cache = await caches.open(CACHE_NAME);
  let cachedCount = 0;
  for (const url of OFFLINE_ASSETS) {
    try {
      const response = await fetch(url, { cache: "reload" });
      if (response && response.ok) {
        await cache.put(url, response);
        cachedCount++;
      }
    } catch {
      // Skip unavailable assets gracefully
    }
  }
  return { cachedCount, total: OFFLINE_ASSETS.length };
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(OFFLINE_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "PRECACHE_ALL") {
    event.waitUntil(
      precacheAll().then((result) => {
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage({ ok: true, ...result });
        }
      })
    );
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone));
          return res;
        })
        .catch(() => caches.match("/") || caches.match("/pages/popup/popup.html"))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone));
        }
        return res;
      });
    })
  );
});
