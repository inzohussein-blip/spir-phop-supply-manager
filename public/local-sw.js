/* Offline service worker for the LOCAL stations only (welcome portal, sales station,
   accounts & statistics, online orders, products guide, purchasing, staff, sync, reps,
   about; the reps' phone window «مندوب» has a set of its own, see SET). Every page must be listed —
   tests/e2e/offline.routes.cjs fails when one is missing. The admin panel keeps its own /sw.js.

   - Registered once per station scope; every registration shares one versioned cache,
     so the app is downloaded once.
   - On the first online visit the whole app (every station page + its scripts, styles,
     icons and the bundled Arabic font) is saved. After that pages open without internet.
   - Pages: once the whole copy is saved, opening a station page (typing the address, a refresh,
     a shortcut) comes from it straight away, without asking the site (a page with an id in its
     address — an invoice, a custom page — still asks first, the copy if the site is slow). Moving between pages inside
     an open station asks for the next page's data — a static file from the CDN (the stations'
     own frame, src/app/(local)/layout.tsx, reads nothing from the request); offline: the copy at once.
     Before the copy is saved (or for a page not in it): from the server, the copy as fallback.
   - A page asks for a check (on opening, every half hour) with the site's build its daily check heard
     (one request a day, /api/daily) — compared here, no request; otherwise once a day: /local-build.json — a static file
     the CDN serves without running anything — names the site's build; only when it differs is
     the new version downloaded in the background into a new cache, switched atomically, and the
     page told an update is ready (the old version keeps working until then). */

// Two sets: the company's stations (every page), or — registered as /local-sw.js?set=mandoob for the
// /mandoob scope — the reps' phone window alone (its few pages, so a phone downloads little).
const SET = new URL(self.location.href).searchParams.get("set") === "mandoob" ? "mandoob" : "all";
const META_CACHE = SET === "mandoob" ? "local-meta-mandoob" : "local-meta";
const PREFIX = SET === "mandoob" ? "local-mandoob-" : "local-app-";
const ALL_BASES = ["/welcome", "/station", "/accounts", "/stats", "/orders", "/guide", "/store", "/roster", "/sync", "/reps", "/about"];
const MANDOOB_BASES = ["/mandoob"];
const BASES = SET === "mandoob" ? MANDOOB_BASES : ALL_BASES;
const MANDOOB_ROUTES = ["/mandoob", "/mandoob/orders", "/mandoob/labs", "/mandoob/visits", "/mandoob/commission", "/mandoob/settings"];
const ALL_ROUTES = [
  "/welcome",
  "/station", "/station/sales", "/station/labs", "/station/trash", "/station/items", "/station/devices", "/station/settings",
  "/station/receive", "/station/quotes", "/station/debts", "/station/receipts", "/station/returns", "/station/pricing", 
  "/station/invoice/_", "/station/page/_", "/station/quote/_", "/station/statement/_", "/station/receipt/_",
  "/orders", "/orders/new", "/orders/view", "/orders/buy", "/orders/delivery", "/orders/calculator", "/orders/platforms", "/orders/shop", "/orders/report", "/orders/settings",
  "/accounts", "/accounts/dashboard", "/accounts/analytics", "/accounts/tasks", "/accounts/reports", "/accounts/stock", "/accounts/report", "/accounts/analysis", "/accounts/stats", "/accounts/labs", "/accounts/forecast", "/accounts/settings",
  "/guide", "/guide/service", "/guide/edit", "/guide/manual", "/guide/media", "/guide/settings", "/guide/device/_",
  "/store", "/store/inventory", "/store/stocktake", "/store/reorder", "/store/lots", "/store/report", "/store/settings", "/store/suppliers",
  "/roster", "/roster/attendance", "/roster/leaves", "/roster/payroll", "/roster/schedule", "/roster/settings", "/roster/staff",
  "/sync", "/sync/file", "/sync/auto", "/sync/log", "/sync/move", "/sync/phone", "/sync/backup", "/sync/settings",
  "/reps", "/reps/order", "/reps/list", "/reps/commissions", "/reps/field", "/reps/performance", "/reps/settings",
  "/about", "/about/settings", "/about/start", "/about/station", "/about/report", "/about/accounts", "/about/orders", "/about/guide", "/about/store", "/about/roster", "/about/reps", "/about/sync", "/about/admin", "/about/data", "/about/tips", "/about/faq", "/about/support", "/about/status",
];
const ROUTES = SET === "mandoob" ? MANDOOB_ROUTES : ALL_ROUTES;
const FIRST = ROUTES[0]; // fetched first: its build id names the version
// Pages with an id in the URL are client pages: one saved copy serves every id.
const TEMPLATES = [["/station/invoice/", "/station/invoice/_"], ["/station/page/", "/station/page/_"], ["/station/quote/", "/station/quote/_"], ["/station/statement/", "/station/statement/_"], ["/station/receipt/", "/station/receipt/_"], ["/guide/device/", "/guide/device/_"]];
const EXTRA = ["/app-logo.png", "/icon.svg", "/icon-192.png", "/icon-512.png", "/manifest.webmanifest"];

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// ── Meta: which cache holds the complete current version ─────────────────────
let metaMemo;
async function getMeta() {
  if (metaMemo !== undefined) return metaMemo;
  try {
    const r = await (await caches.open(META_CACHE)).match("/__local-meta");
    metaMemo = r ? await r.json() : null;
  } catch { metaMemo = null; }
  // The cache itself may have been cleared by the browser or another worker.
  if (metaMemo && !(await caches.has(metaMemo.cache))) metaMemo = null;
  return metaMemo;
}
async function setMeta(m) {
  metaMemo = m;
  await (await caches.open(META_CACHE)).put("/__local-meta", new Response(JSON.stringify(m), { headers: { "content-type": "application/json" } }));
}

const isLocal = (p) => BASES.some((b) => p === b || p.startsWith(b + "/"));
function pageKey(pathname) {
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  for (const [prefix, tpl] of TEMPLATES) if (p.startsWith(prefix) && p.length > prefix.length) return tpl;
  return p;
}

// ── Fetch handling ───────────────────────────────────────────────────────────
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.origin !== self.location.origin) return;

  // Client-side navigation data (RSC): a station page's from the saved copy once fetched (rscFetch).
  // Offline or very slow otherwise: fail fast, so Next.js falls back to a full page load — from the cache.
  if (req.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) {
    event.respondWith(rscFetch(req));
    return;
  }
  if (req.mode === "navigate") {
    if (isLocal(url.pathname)) event.respondWith(navigate(req, url));
    return;
  }
  // The guide's own images (public/guide-images) are part of the app, like its scripts.
  if (url.pathname.startsWith("/_next/static/") || EXTRA.includes(url.pathname) || url.pathname.startsWith("/guide-images/")) {
    event.respondWith(cacheFirst(req));
  }
});

/** A station page's data for moving between pages (RSC). The stations' pages are static, so their data
 *  is the same for everyone in a build: once fetched it is kept in the saved copy (per page, and per kind
 *  of request — a prefetch, or one of its segments), and moving to that page again asks the site
 *  nothing. A page rendered on the server (not static) is never kept. */
const rscKey = (req, url) => `/__rsc${pageKey(url.pathname)}|${req.headers.get("Next-Router-Prefetch") || ""}|${req.headers.get("Next-Router-Segment-Prefetch") || ""}`;
async function rscFetch(req) {
  const url = new URL(req.url);
  // A station page prefetching a page outside the stations (the admin panel, the sign-in): that page is
  // rendered on the server — not asked for until it is actually opened (opening it works as before).
  if (!isLocal(url.pathname) && req.headers.get("Next-Router-Prefetch") === "1") return Response.error();
  const meta = isLocal(url.pathname) ? await getMeta() : null;
  const cache = meta ? await caches.open(meta.cache) : null;
  const key = rscKey(req, url);
  if (cache) {
    const hit = await cache.match(key);
    if (hit) return hit;
  }
  if (self.navigator && self.navigator.onLine === false) return Response.error();
  try {
    const res = await Promise.race([
      fetch(req),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 4000)),
    ]);
    if (cache && res.ok && res.headers.get("x-nextjs-prerender") === "1" && !res.redirected) {
      const keep = res.clone();
      const headers = new Headers();
      for (const h of ["content-type", "x-nextjs-prerender", "x-nextjs-stale-time", "x-nextjs-postponed"]) { const v = keep.headers.get(h); if (v) headers.set(h, v); }
      keep.blob().then((body) => cache.put(key, new Response(body, { status: 200, headers }))).catch(() => {});
    }
    return res;
  } catch {
    return Response.error();
  }
}

/** A page of this app (its build in a <meta>), not something else answering at the address: a stopped
 *  hosting's own page («deployment paused», «not found»), an error page — which never replaces the copy. */
const OURS = /<meta name="lab-build" content="[^"]+"/;
async function ours(res) {
  if (!res.ok || !(res.headers.get("content-type") || "").includes("text/html")) return false;
  // The <meta> is in the page's <head>: read only its first part (at most 32 KB), not the whole page.
  let reader;
  try {
    reader = res.clone().body.getReader();
    const dec = new TextDecoder();
    let head = "";
    while (head.length < 32768) {
      const { done, value } = await reader.read();
      if (done) break;
      head += dec.decode(value, { stream: true });
      if (OURS.test(head)) return true;
      if (head.includes("</head>")) break;
    }
    return OURS.test(head);
  } catch { return false; } finally { try { reader && reader.cancel(); } catch { /* done */ } }
}

async function navigate(req, url) {
  const meta = await getMeta();
  const cached = meta ? await (await caches.open(meta.cache)).match(pageKey(url.pathname)) : undefined;
  // The whole copy is saved: the page opens from it (updates arrive through the check above) — a page
  // with an id in its address too (an invoice, a receipt…): one saved copy serves every id.
  if (cached) return cached;
  try {
    const res = await fetch(req);
    // A page not in the copy, and the site not itself (stopped, an error): the copy's home instead.
    // (A redirect — an old address sending to its new place — goes through as it is.)
    if (meta && !res.redirected && res.type !== "opaqueredirect" && !(res.status >= 300 && res.status < 400) && !(await ours(res))) {
      const home = await (await caches.open(meta.cache)).match(FIRST);
      if (home) return home;
    }
    return res;
  } catch {
    if (meta) {
      const home = await (await caches.open(meta.cache)).match(FIRST);
      if (home) return home;
    }
    return new Response(
      '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>بدون إنترنت</title>' +
      '<body style="font-family:system-ui;padding:40px;text-align:center;color:#334155"><h2>لا يوجد اتصال بالإنترنت</h2>' +
      "<p>لم تُجهَّز المحطات للعمل بدون إنترنت على هذا الجهاز بعد. افتحها مرة واحدة مع الإنترنت ثم ستعمل بدونه.</p></body></html>",
      { status: 503, headers: { "content-type": "text/html; charset=utf-8" } },
    );
  }
}

async function cacheFirst(req, cacheName) {
  const hit = await caches.match(req, { ignoreVary: true });
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res.ok || res.type === "opaque") {
      const name = cacheName || (await getMeta())?.cache;
      if (name) (await caches.open(name)).put(req, res.clone()).catch(() => {});
    }
    return res;
  } catch {
    return Response.error();
  }
}

// ── Prepare / update on request from a page ──────────────────────────────────
/** A page that does not say the site's build (see OfflineReady's daily check): how often the worker asks
 *  /local-build.json itself. */
const CHECK_EVERY = 24 * 60 * 60 * 1000;
let running = null;
self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type !== "local-prepare") return;
  const source = event.source;
  const tell = (msg) => { try { source && source.postMessage({ type: "local-offline", ...msg }); } catch { /* page gone */ } };
  running = running || prepare(tell, typeof data.build === "string" ? data.build : "").finally(() => { running = null; });
  // With the build the copy now holds: the page keeps it as the site's (see OfflineReady).
  // `req` echoes the asker's id, so a page can tell its own answer from another one's (UpdateApp).
  const req = typeof data.req === "string" ? data.req : undefined;
  event.waitUntil(running.then((r) => tell({ ...r, req, build: (r && r.build) || (metaMemo && metaMemo.build) || undefined }), (e) => tell({ status: "error", req, error: String((e && e.message) || e) })));
});

// The build a page belongs to: <meta name="lab-build"> (set in the root layout), else the
// id Next.js 14 wrote into the page data.
const buildIdOf = (html) => {
  const m = /<meta name="lab-build" content="([^"]+)"/.exec(html) || /buildId\\?"\s*:\s*\\?"([^"\\]+)/.exec(html);
  return m ? m[1] : null;
};

async function prepare(tell, siteBuild) {
  metaMemo = undefined; // read again: another station's worker (same copy) may have updated it
  const meta = await getMeta();
  // The site's build from a static file (no page rendered on the server): nothing to do when the
  // saved copy is already this build.
  if (meta) {
    // The site's build as the page's daily check heard it: the same as the copy → nothing to ask.
    if (siteBuild && siteBuild === meta.build) return { status: "ready" };
    // Not known (an older page), and asked lately: the copy stays as it is.
    if (!siteBuild && meta.checkedAt && Date.now() - meta.checkedAt < CHECK_EVERY) return { status: "ready" };
    // Known to differ (a new version): straight to the download below.
    if (!siteBuild) try {
      const r = await fetch("/local-build.json", { cache: "no-store" });
      const d = r.ok ? await r.json() : null;
      if (d && d.build && d.build === meta.build) { await setMeta({ ...meta, checkedAt: Date.now() }); return { status: "ready" }; }
    } catch {
      return { status: "ready" }; // offline: keep using what we have
    }
  }
  let first;
  try {
    const res = await fetch(FIRST, { cache: "no-store", credentials: "same-origin" });
    if (!res.ok) throw new Error("status " + res.status);
    first = await res.text();
  } catch {
    return { status: meta ? "ready" : "offline" }; // offline: keep using what we have
  }
  const build = buildIdOf(first);
  if (!build) return { status: meta ? "ready" : "error" };
  if (meta && meta.build === build) return { status: "ready" };

  const name = PREFIX + build;
  const cache = await caches.open(name);
  const assets = new Set();
  const collect = (text) => {
    for (const m of text.matchAll(/\/_next\/static\/[^"'\\\s)]+/g)) assets.add(m[0]);
  };
  const store = async (key, res) => {
    // Re-wrap with a clean header set: never keep a "redirected" response or a stale
    // content-encoding for a body that is already decoded.
    const body = await res.blob();
    await cache.put(key, new Response(body, { status: 200, headers: { "content-type": res.headers.get("content-type") || "text/html; charset=utf-8" } }));
  };
  // Progress for the page's indicator, the first copy and an update alike (`update`): the pages, then the
  // files they need (scripts, styles, fonts — the list grows as they are read), so the bar reaches its end
  // only when the whole copy is saved. At most a message every 250 ms.
  const update = !!meta;
  let lastTold = 0;
  const progress = (phase, done, total, force) => {
    const now = Date.now();
    if (!force && now - lastTold < 250) return;
    lastTold = now;
    tell({ status: "progress", update, phase, done, total, pages: ROUTES.length });
  };
  try {
    const total = ROUTES.length;
    for (let i = 0; i < ROUTES.length; i++) {
      const path = ROUTES[i];
      const res = path === FIRST ? new Response(first, { headers: { "content-type": "text/html; charset=utf-8" } })
        : await fetch(path, { cache: "no-store", credentials: "same-origin" });
      if (!res.ok || res.redirected) throw new Error(path + " → " + res.status);
      const html = await res.clone().text();
      if (buildIdOf(html) !== build) throw new Error("build changed during download");
      collect(html);
      await store(path, res);
      progress("pages", i + 1, total, i === 0 || i + 1 === total);
    }
    // Scripts, styles and anything they reference; hashed files are immutable, so
    // reuse copies from the previous version instead of downloading them again.
    const queue = [...assets];
    const optional = new Set(); // found inside scripts: saved when they exist, never fatal
    for (let i = 0; i < queue.length; i++) {
      progress("files", i, queue.length, i === 0);
      const u = queue[i];
      let res = await caches.match(u);
      if (!res) {
        res = await fetch(u, { credentials: "same-origin" }).catch(() => null);
        if (!res || !res.ok) {
          if (optional.has(u)) continue;
          throw new Error(u + " → " + (res ? res.status : "network"));
        }
      }
      await cache.put(u, res.clone());
      const add = (a) => { if (!assets.has(a)) { assets.add(a); queue.push(a); } };
      if (u.endsWith(".css")) {
        // Fonts and images: absolute (/_next/static/…) or relative to the stylesheet (../media/…).
        const css = await res.clone().text();
        for (const m of css.matchAll(/url\(\s*["']?([^)"']+)["']?\s*\)/g)) {
          if (m[1].startsWith("data:")) continue;
          const p = new URL(m[1], self.location.origin + u).pathname;
          if (p.startsWith("/_next/static/")) add(p);
        }
      }
      if (u.endsWith(".js")) {
        // Lazily loaded chunks (the barcode, QR and license-check libraries…): Turbopack names
        // them in the chunks that load them ("static/chunks/….js").
        const js = await res.clone().text();
        for (const m of js.matchAll(/["'](static\/(?:chunks|media)\/[^"'\\\s]+)["']/g)) {
          const a = "/_next/" + m[1];
          if (!assets.has(a)) optional.add(a);
          add(a);
        }
        // The guide's own images (public/guide-images): their list is written into the scripts at build.
        const plain = js.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))); // Arabic names may be escaped
        for (const m of plain.matchAll(/\/guide-images\/[^"'\\\n]+?\.(?:png|jpe?g|webp|gif|svg|avif)/gi)) {
          if (!assets.has(m[0])) optional.add(m[0]);
          add(m[0]);
        }
      }
      if (/\/webpack-[^/]+\.js$/.test(u)) {
        // Lazily loaded chunks (e.g. the barcode library) are listed in the webpack runtime.
        const js = await res.text();
        const m = /"static\/chunks\/"\+\((\{[^}]*\})\)\[e\]\+"\."\+\((\{[^}]*\})\)\[e\]\+"\.js"/.exec(js);
        if (m) {
          const toMap = (s) => Object.fromEntries([...s.matchAll(/(\d+):"([^"]+)"/g)].map((x) => [x[1], x[2]]));
          const names = toMap(m[1]), hashes = toMap(m[2]);
          for (const id of Object.keys(hashes)) {
            const lazy = `/_next/static/chunks/${names[id] || id}.${hashes[id]}.js`;
            if (!assets.has(lazy)) { assets.add(lazy); queue.push(lazy); }
          }
        }
      }
    }
    progress("files", queue.length, queue.length, true);
    for (const u of EXTRA) {
      try { const r = await fetch(u); if (r.ok) await cache.put(u, r); } catch { /* optional */ }
    }
  } catch (e) {
    await caches.delete(name);
    // Keep the previous saved version; the next page open simply tries again.
    return { status: meta ? "update-failed" : "error", error: String(e && e.message || e) };
  }

  await setMeta({ cache: name, build, at: Date.now(), checkedAt: Date.now() });
  for (const k of await caches.keys()) if ((k.startsWith(PREFIX) && k !== name) || k === "local-fonts") await caches.delete(k);
  return { status: meta ? "updated" : "installed", build };
}
