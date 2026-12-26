const STATIC_CACHE = "cashier-static-v9";
const PAGES_CACHE = "cashier-pages-v9";
const NETWORK_TIMEOUT_MS = 2500;

const PRECACHE_URLS = [
  "/",
  "/login",
  "/trial",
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
  // In-app page data goes straight to the network. It shares its address with the full
  // page, so caching it here mixed the two up and could stall a tap for 2.5 seconds.
  // Offline, Next.js falls back to a full page load, which is served from the cache below.
  if (req.headers.get("RSC") || url.searchParams.has("_rsc")) return;

  // Hashed static assets & brand/bank images: cache-first
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/banks/") ||
    url.pathname === "/logo.png" ||
    url.pathname === "/logo-dark.png" ||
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

  // Full page loads: fast network-with-timeout (2.5s), fallback to cache if network is slow or offline
  event.respondWith(
    (async () => {
      const cache = await caches.open(PAGES_CACHE);
      const match = { ignoreSearch: true, ignoreVary: true };
      // Newest copy first, then the one saved at install
      const cachedPath = (await cache.match(url.pathname, match)) ?? (await caches.match(url.pathname, match));

      const networkPromise = fetch(req).then((res) => {
        if (res.ok && res.type === "basic" && !res.redirected) {
          cache.put(url.pathname, res.clone());
        }
        return res;
      });

      if (cachedPath) {
        // Race network against a short timeout so slow mobile connections never freeze navigation
        const timeoutPromise = new Promise((resolve) => {
          setTimeout(() => resolve(cachedPath), NETWORK_TIMEOUT_MS);
        });
        return Promise.race([networkPromise.catch(() => cachedPath), timeoutPromise]);
      }

      try {
        return await networkPromise;
      } catch {
        if (req.mode === "navigate") {
          const home = await caches.match("/", { ignoreSearch: true });
          if (home) return home;
        }
        return new Response("غير متصل بالإنترنت", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SHOW_MOTIVATION") {
    const title = event.data.title || "كاشير · جرّب الآن!";
    const body = event.data.body || "لا تتردد! افتح التطبيق وابدأ تجربة نظام كاشير بسهولة وبدون إنترنت.";
    event.waitUntil(
      self.registration.showNotification(title, {
        body,
        icon: "/logo.png?v=4",
        badge: "/logo.png?v=4",
        tag: "cashier-hourly-motivation",
        renotify: true,
      }),
    );
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow("/trial");
    }),
  );
});
