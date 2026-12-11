/* The site's root worker (scope "/"): the addresses outside the stations — the root "/", the admin
   panel, sign-in. The stations have their own worker and offline copy (local-sw.js, a scope each).
   - Navigations: straight to the site (one request, as without a worker). Offline, or the site not
     answering: the stations' offline copy (a redirect to /welcome, which the stations' worker opens
     from the copy). An app installed while its start address was the root "/" (the old manifest)
     opens there: without this it showed the browser's «أنت غير متصل» page instead of the offline copy.
   - Nothing else is handled: no files are kept or re-fetched here (the earlier version re-fetched every
     script on every request — requests to the site for nothing). Writes always go to the network.
   Registered by the panel and, for the root address, by every station page (OfflineReady). */

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    // Only this worker's own caches (from earlier versions): the stations' offline copy (local-meta,
    // local-app-…, local-mandoob-…) lives in the same origin and must never be wiped from here.
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith("lab-cache-")).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.mode !== "navigate") return;
  if (new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(req).catch(() => Response.redirect(new URL("/welcome", self.location.origin).href, 302)),
  );
});
