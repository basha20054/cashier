const STATIC_CACHE = "cashier-static-v3";
const PAGES_CACHE = "cashier-pages-v3";

const PRECACHE_URLS = [
  "/",
  "/sell",
  "/menu",
  "/invoices",
  "/invoices/debts",
  "/purchases",
  "/more",
  "/offline-invoice",
  "/manifest.webmanifest",
  "/logo.png",
  "/logo-dark.png",
  "/brand-wordmark.png",
  "/banks/bank-of-palestine.png",
  "/banks/palpay.png",
  "/banks/jawwal-pay.jpg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      Promise.all(
        PRECACHE_URLS.map((url) =>
          fetch(url, { credentials: "same-origin" })
            .then((res) => {
              if (res.ok && !res.redirected) {
                return cache.put(url, res);
              }
            })
            .catch(() => {}),
        ),
      ),
    ),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== STATIC_CACHE && k !== PAGES_CACHE)
          .map((k) => caches.delete(k)),
      ),
    ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Hashed static assets & brand/bank images: cache-first
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/banks/") ||
    url.pathname === "/logo.png" ||
    url.pathname === "/logo-dark.png" ||
    url.pathname === "/brand-wordmark.png" ||
    url.pathname === "/manifest.webmanifest"
  ) {
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(STATIC_CACHE).then((c) => c.put(req, copy));
          }
          return res;
        });
      }),
    );
    return;
  }

  // Pages & RSC navigations: network-first, fallback to cache (ignoring ?_rsc=... query params)
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && res.type === "basic" && !res.redirected) {
          const copy = res.clone();
          caches.open(PAGES_CACHE).then((c) => c.put(url.pathname, copy));
        }
        return res;
      })
      .catch(async () => {
        const cachedExact = await caches.match(req, { ignoreSearch: true });
        if (cachedExact) return cachedExact;
        const cachedPath = await caches.match(url.pathname, { ignoreSearch: true });
        if (cachedPath) return cachedPath;
        if (req.mode === "navigate") {
          const home = await caches.match("/", { ignoreSearch: true });
          if (home) return home;
        }
        return new Response("غير متصل بالإنترنت", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }),
  );
});
