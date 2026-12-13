/* global self, caches */

const CACHE_PREFIX = "migra-mobile-static-";
const CACHE_NAME = `${CACHE_PREFIX}v3`;
const OFFLINE_URL = "/mobile-offline.html";
const PUBLIC_ASSETS = [
  OFFLINE_URL,
  "/icons/brand/180.png",
  "/icons/brand/192.png",
  "/icons/brand/512.png",
  "/icons/brand/maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PUBLIC_ASSETS)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ),
    ),
  );
});

function isPublicStaticAsset(url) {
  return (
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/_next/static/") ||
      url.pathname === "/favicon.svg" ||
      url.pathname.startsWith("/icons/"))
  );
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (
    request.mode === "navigate" &&
    (url.pathname === "/m" || url.pathname.startsWith("/m/"))
  ) {
    event.respondWith(
      fetch(request).catch(() => caches.match(OFFLINE_URL)),
    );
    return;
  }

  // A local logo change does not require a new application or service worker build.
  if (url.pathname.startsWith("/icons/brand/")) {
    event.respondWith(
      fetch(request).then(async (response) => {
        if (response.ok && !response.redirected && response.type === "basic") {
          const copy = response.clone();
          await caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      }).catch(() => caches.match(request)),
    );
    return;
  }

  if (!isPublicStaticAsset(url)) return;
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (!response.ok || response.redirected || response.type !== "basic") return response;
        const copy = response.clone();
        void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        return response;
      });
    }),
  );
});
