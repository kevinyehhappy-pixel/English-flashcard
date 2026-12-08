const CACHE_NAME = "ankivocab-shell-v6";
const APP_SHELL_URLS = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./config.js",
  "./sample.csv",
  "./manifest.json",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

const SUPABASE_CDN_URL = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.all(
        APP_SHELL_URLS.map(async (url) => {
          const req = new Request(url, { cache: "no-cache" });
          const res = await fetch(req);
          if (res && res.ok) {
            await cache.put(url, res);
          }
        })
      );
      try {
        const res = await fetch(SUPABASE_CDN_URL, { mode: "cors" });
        if (res.ok) {
          await cache.put(SUPABASE_CDN_URL, res);
        }
      } catch (_) {
        // Best effort only; install succeeds even if offline
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Never intercept or cache Supabase API calls
  if (url.hostname.endsWith(".supabase.co")) {
    return;
  }

  // Same-origin: Network-first with cache fallback
  if (url.origin === self.location.origin) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
          const networkRes = await fetch(request, { cache: "no-cache" });
          if (networkRes && networkRes.ok) {
            cache.put(request, networkRes.clone());
          }
          return networkRes;
        } catch (_) {
          const cached = await cache.match(request);
          if (cached) return cached;
          if (request.mode === "navigate") {
            const fallback = await cache.match("./index.html");
            if (fallback) return fallback;
          }
          return new Response("Offline", { status: 503, statusText: "Offline" });
        }
      })()
    );
    return;
  }

  // CDN & Google Fonts: Cache-first with background refresh
  if (
    url.hostname === "cdn.jsdelivr.net" ||
    url.hostname === "fonts.googleapis.com" ||
    url.hostname === "fonts.gstatic.com"
  ) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request);
        const fetchPromise = fetch(request)
          .then((res) => {
            if (res && (res.ok || res.type === "opaque")) {
              cache.put(request, res.clone());
            }
            return res;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(fetchPromise);
          return cached;
        }

        const networkRes = await fetchPromise;
        return networkRes || new Response("", { status: 504 });
      })()
    );
  }
});
