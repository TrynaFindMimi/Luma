self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  // Pass through requests. The private card is refreshed from the server so its
  // stamps/rewards do not become stale in an offline cache.
  if (event.request.method === "GET") {
    event.respondWith(fetch(event.request));
  }
});
