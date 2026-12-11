"use client";

import { useEffect, useRef, useState } from "react";
import { CloudOff, CheckCircle2, RefreshCw, X, WifiOff, Clock } from "lucide-react";
import { dailyCheck, DAILY_EVENT, SITE_BUILD_KEY } from "@/lib/license/client";

/**
 * Makes the local stations work without internet (see /public/local-sw.js):
 * the first online visit — to any page: a station, the welcome page, or the admin panel — saves the
 * whole app on this device by itself, with nothing to press. Until the copy is complete it keeps trying
 * (a dropped connection, the device back online) as long as a page is open. Later visits open from it.
 * When online it also fetches newer versions in the background and offers a reload. The admin panel
 * keeps its own worker (/sw.js) for its pages; it only starts the stations' copy here (daily={false}).
 *
 * What the page shows meanwhile:
 *  - the first copy: a card with one bar over the whole copy — its pages, then the files they need
 *    (scripts, styles, fonts) — so it reaches its end only when everything is saved;
 *  - an update of a saved copy: a small chip with its percentage (the old copy keeps working);
 *  - no copy yet and a try failed or the device is offline: a card saying so, and when the next try is.
 */
const SCOPES = ["/welcome", "/station", "/accounts", "/stats", "/letters", "/guide", "/store", "/roster", "/sync", "/reps", "/about", "/mandoob"];
const RECHECK_EVERY = 30 * 60 * 1000; // while a page stays open
/** After a failed or unanswered attempt, try again sooner (then back to RECHECK_EVERY). With no copy on
 *  this device yet, the last step repeats for as long as the page stays open: the first copy is a must. */
const RETRY_AFTER = [15_000, 60_000, 5 * 60_000];
const NO_ANSWER = 60_000; // the worker says nothing for this long → treat as failed
/** The bar's share for the pages; the files they need take the rest. */
const PAGES_SHARE = 0.4;

/** Build id of the code running in this page (<meta name="lab-build">, else Next 14's inline data). */
function pageBuild(): string | null {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="lab-build"]')?.content;
  if (meta) return meta;
  for (const s of Array.from(document.scripts)) {
    const m = /buildId\\?"\s*:\s*\\?"([^"\\]+)/.exec(s.textContent ?? "");
    if (m) return m[1];
  }
  return null;
}

/** Is a complete copy saved on this device (the same check as OfflineStatusLine)? */
async function copySaved(phone: boolean): Promise<boolean> {
  try {
    const r = await (await caches.open(phone ? "local-meta-mandoob" : "local-meta")).match("/__local-meta");
    const m = r ? await r.json() : null;
    return !!m && (await caches.has(m.cache));
  } catch { return false; }
}

type State =
  | { kind: "idle" }
  | { kind: "progress"; update: boolean; pct: number; phase: "pages" | "files"; done: number; total: number }
  | { kind: "waiting"; offline: boolean; next: number }
  | { kind: "installed" }
  | { kind: "updated" }
  | { kind: "refreshed" }
  | { kind: "update-failed" };

function activeWorker(reg?: ServiceWorkerRegistration): Promise<ServiceWorker | null> {
  if (!reg) return Promise.resolve(null);
  if (reg.active) return Promise.resolve(reg.active);
  const sw = reg.installing ?? reg.waiting;
  if (!sw) return Promise.resolve(null);
  return new Promise((resolve) => {
    sw.addEventListener("statechange", () => {
      if (sw.state === "activated") resolve(sw);
      if (sw.state === "redundant") resolve(null);
    });
  });
}

/** Seconds until `at`, ticking each second (the waiting card's countdown). */
function Countdown({ at }: { at: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.round((at - now) / 1000));
  if (s === 0) return <>الآن…</>;
  return <>خلال <span dir="ltr">{s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${s}`}</span> {s >= 60 ? "دقيقة" : "ثانية"}</>;
}

export function OfflineReady({ daily: withDaily = true }: { daily?: boolean } = {}) {
  const [st, setSt] = useState<State>({ kind: "idle" });
  const retryNow = useRef<() => void>(() => {});

  useEffect(() => {
    // Ask the browser to keep this site's data permanently (station records, logos…), so it is never cleared automatically when the disk runs low.
    (async () => {
      try {
        if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
      } catch { /* unsupported — nothing to do */ }
    })();
    if (!("serviceWorker" in navigator)) return;
    let alive = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (fn: () => void, ms: number) => timers.push(setTimeout(() => alive && fn(), ms));
    // The reps' phone window keeps only its own pages; the stations keep every station.
    const phone = location.pathname === "/mandoob" || location.pathname.startsWith("/mandoob/");
    // A download that failed once (a dropped connection, the worker stopped) is retried a few
    // times while the page stays open, instead of waiting for the next page open.
    let tries = 0;
    let hasCopy = false; // a complete saved copy on this device (read below, then as the worker tells)
    let pending: ReturnType<typeof setTimeout> | undefined; // the next try
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    let shownPct = 0; // the bar never moves back (the list of files grows as they are read)
    const schedule = (ms: number, offline: boolean) => {
      clearTimeout(pending);
      pending = setTimeout(() => alive && void check(), ms);
      // No copy yet: say so, and when the next try is. (An update that failed stays quiet: the copy works.)
      if (!hasCopy) setSt({ kind: "waiting", offline, next: Date.now() + ms });
    };
    const retry = (offline = typeof navigator !== "undefined" && navigator.onLine === false) => {
      clearTimeout(watchdog);
      if (tries < RETRY_AFTER.length) schedule(RETRY_AFTER[tries++], offline);
      else if (!hasCopy) schedule(RETRY_AFTER[RETRY_AFTER.length - 1], offline); // no copy yet: never give up
    };
    const waitAnswer = () => { clearTimeout(watchdog); watchdog = setTimeout(() => alive && retry(), NO_ANSWER); };

    const onMsg = (e: MessageEvent) => {
      const d = e.data;
      if (!alive || !d || d.type !== "local-offline") return;
      // The version the saved copy now holds (checked against the site): the next comparison needs no request.
      if ((d.status === "installed" || d.status === "updated") && typeof d.build === "string" && d.build) {
        try { localStorage.setItem(SITE_BUILD_KEY, d.build); } catch { /* ignore */ }
      }
      if (d.status === "installed" || d.status === "updated" || d.status === "ready" || d.status === "update-failed") hasCopy = true;
      if (d.status === "progress") waitAnswer();
      else if (d.status === "error" || d.status === "update-failed") retry();
      else if (d.status === "offline") retry(true);
      else { clearTimeout(watchdog); tries = 0; }

      if (d.status === "progress") {
        const total = Math.max(1, Number(d.total) || 1);
        const done = Math.min(total, Number(d.done) || 0);
        const files = d.phase === "files";
        const pct = Math.round(100 * (files ? PAGES_SHARE + (1 - PAGES_SHARE) * (done / total) : PAGES_SHARE * (done / total)));
        shownPct = Math.max(shownPct, Math.min(files && done >= total ? 100 : 99, pct));
        setSt({ kind: "progress", update: !!d.update || hasCopy, pct: shownPct, phase: files ? "files" : "pages", done, total });
        return;
      }
      shownPct = 0;
      if (d.status === "installed") {
        setSt({ kind: "installed" });
        try { localStorage.setItem("local-offline-ready", String(Date.now())); } catch { /* ignore */ }
        later(() => setSt((s) => (s.kind === "installed" ? { kind: "idle" } : s)), 6000);
      } else if (d.status === "updated") {
        // This page already runs the new version (it came from the server) → just confirm.
        if (d.build && d.build === pageBuild()) {
          setSt({ kind: "refreshed" });
          later(() => setSt((s) => (s.kind === "refreshed" ? { kind: "idle" } : s)), 6000);
        } else setSt({ kind: "updated" });
      } else if (d.status === "update-failed") {
        // Only when its chip was on screen: a short note that the copy here keeps working.
        setSt((s) => (s.kind === "progress" ? { kind: "update-failed" } : s));
        later(() => setSt((s) => (s.kind === "update-failed" ? { kind: "idle" } : s)), 6000);
      } else if (d.status === "ready") {
        setSt((s) => (s.kind === "progress" || s.kind === "waiting" ? { kind: "idle" } : s));
      }
      // "error" / "offline" with no copy: retry() above already shows the waiting card.
    };
    navigator.serviceWorker.addEventListener("message", onMsg);

    // Is the saved copy the site's version? The site's build comes with the daily check (the one
    // request a day, lib/license/client): the worker compares, and downloads only a new version. On
    // every page open and every 30 minutes the comparison asks the site nothing.
    let reg: ServiceWorkerRegistration | undefined;
    const check = async () => {
      if (!alive) return;
      clearTimeout(pending);
      try {
        const build = (() => { try { return localStorage.getItem(SITE_BUILD_KEY) ?? ""; } catch { return ""; } })();
        // A new version: the worker script itself may be new too.
        if (build && build !== pageBuild()) reg?.update().catch(() => {});
        const sw = await activeWorker(reg);
        if (!alive) return;
        if (sw) { sw.postMessage({ type: "local-prepare", build }); waitAnswer(); } else retry();
      } catch { retry(); }
    };
    retryNow.current = () => { tries = 0; void check(); };
    const daily = () => { if (withDaily) void dailyCheck(); };
    // Back online: the daily check, and — while there is no copy yet — the download straight away.
    const online = () => { daily(); if (!hasCopy) { tries = 0; void check(); } };
    // Offline with no copy yet: the waiting card says so at once (the next try starts when back online).
    const offline = () => { if (!hasCopy) setSt((s) => (s.kind === "waiting" ? { ...s, offline: true } : s)); };
    window.addEventListener(DAILY_EVENT, check);
    (async () => {
      try {
        hasCopy = await copySaved(phone);
        await Promise.all(phone ? [navigator.serviceWorker.register("/local-sw.js?set=mandoob", { scope: "/mandoob" })]
          : SCOPES.filter((sc) => sc !== "/mandoob").map((scope) => navigator.serviceWorker.register("/local-sw.js", { scope })));
        // The root address "/" too (the site's worker, /sw.js): an app installed when its start address
        // was "/" opens there, and offline it must reach the copy (/welcome), not the browser's offline page.
        if (!phone) navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
        // By its scope, not this page's address: from the admin panel (scope "/" is its own /sw.js) too.
        reg = await navigator.serviceWorker.getRegistration(phone ? "/mandoob" : "/welcome");
        await check();
      } catch {
        /* unsupported / private window — the stations still work online */
      }
    })();
    const every = setInterval(() => { daily(); void check(); }, RECHECK_EVERY);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    daily();

    return () => {
      alive = false;
      clearTimeout(watchdog);
      clearTimeout(pending);
      timers.forEach(clearTimeout);
      clearInterval(every);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
      window.removeEventListener(DAILY_EVENT, check);
      navigator.serviceWorker.removeEventListener("message", onMsg);
    };
  }, [withDaily]);

  if (st.kind === "idle") return null;
  const box = "no-print fixed bottom-4 left-4 z-[70] w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-4 text-sm shadow-[var(--shadow-pop)]";

  if (st.kind === "progress" && st.update) {
    // An update: small, out of the way — the copy on this device keeps working meanwhile.
    return (
      <div className="no-print fixed bottom-4 left-4 z-[70] flex w-56 flex-col gap-1.5 rounded-full border border-line bg-surface px-3.5 py-2 text-xs shadow-[var(--shadow-pop)]" role="status" data-testid="offline-progress" data-kind="update" data-pct={st.pct}>
        <div className="flex items-center gap-1.5 font-semibold text-muted"><RefreshCw className="size-3.5 animate-spin text-brand" /> تحديث نسخة الأوفلاين… <span dir="ltr" className="ms-auto">{st.pct}%</span></div>
        <div className="h-1 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${st.pct}%` }} /></div>
      </div>
    );
  }
  if (st.kind === "progress") {
    return (
      <div className={box} role="status" data-testid="offline-progress" data-kind="first" data-pct={st.pct}>
        <div className="flex items-center gap-2 font-semibold"><CloudOff className="size-4 text-brand" /> جارٍ تنزيل نسخة العمل بدون إنترنت… <span dir="ltr" className="ms-auto text-xs text-muted">{st.pct}%</span></div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${st.pct}%` }} /></div>
        <div className="mt-1 text-xs text-muted">
          مرة واحدة فقط — {st.phase === "pages" ? "الصفحات" : "ملفات التطبيق والخطوط"} <span dir="ltr">{st.done} / {st.total}</span>
        </div>
      </div>
    );
  }
  if (st.kind === "waiting") {
    return (
      <div className={box} role="status" data-testid="offline-waiting" data-offline={st.offline ? "1" : "0"}>
        <div className="flex items-center gap-2 font-semibold text-amber-700">
          {st.offline ? <WifiOff className="size-4" /> : <Clock className="size-4" />}
          {st.offline ? "بانتظار الاتصال بالإنترنت" : "لم يكتمل تنزيل نسخة العمل بدون إنترنت"}
        </div>
        <div className="mt-1 text-xs text-muted">
          {st.offline
            ? "يبدأ تنزيل نسخة الأوفلاين تلقائياً فور عودة الاتصال."
            : <>ستُعاد المحاولة تلقائياً <Countdown at={st.next} />.</>}
        </div>
        {!st.offline && (
          <button onClick={() => retryNow.current()} className="mt-2 rounded-lg border border-line px-3 py-1 text-xs font-semibold hover:bg-canvas" data-testid="offline-retry">إعادة المحاولة الآن</button>
        )}
      </div>
    );
  }
  if (st.kind === "installed") {
    return (
      <div className={box} role="status" data-testid="offline-installed">
        <div className="flex items-center gap-2 font-semibold text-green-700"><CheckCircle2 className="size-4" /> جاهز للعمل بدون إنترنت</div>
        <div className="mt-1 text-xs text-muted">حُفظت كل المحطات على هذا الجهاز، وستفتح من الآن بدون إنترنت.</div>
      </div>
    );
  }
  if (st.kind === "refreshed") {
    return (
      <div className={box} role="status">
        <div className="flex items-center gap-2 font-semibold text-green-700"><CheckCircle2 className="size-4" /> تم تحديث المحطات إلى أحدث نسخة</div>
        <div className="mt-1 text-xs text-muted">وحُدِّثت النسخة المحفوظة للعمل بدون إنترنت أيضاً.</div>
      </div>
    );
  }
  if (st.kind === "update-failed") {
    return (
      <div className={box} role="status">
        <div className="font-semibold text-amber-700">لم يكتمل تحديث نسخة الأوفلاين</div>
        <div className="mt-1 text-xs text-muted">النسخة الحالية على الجهاز تعمل كما هي، وسيُعاد التحديث تلقائياً.</div>
      </div>
    );
  }
  return (
    <div className={box} role="status">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold"><RefreshCw className="size-4 text-brand" /> يوجد تحديث جديد للمحطات</div>
        <button onClick={() => setSt({ kind: "idle" })} aria-label="لاحقاً" className="grid size-7 place-items-center rounded-lg text-muted hover:bg-canvas"><X className="size-4" /></button>
      </div>
      <div className="mt-1 text-xs text-muted">تم تنزيله على الجهاز. احفظ عملك ثم أعد التحميل لتطبيقه، أو سيُطبَّق تلقائياً في المرة القادمة.</div>
      <button onClick={() => location.reload()} className="mt-3 rounded-lg bg-brand px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-brand-dark">إعادة التحميل الآن</button>
    </div>
  );
}

/** One-line status for a settings page: is this computer ready to work offline, and is its data kept permanently? */
export function OfflineStatusLine() {
  const [at, setAt] = useState<number | null | undefined>(undefined);
  const [kept, setKept] = useState<boolean | null>(null);
  useEffect(() => {
    (async () => {
      try {
        const r = await (await caches.open("local-meta")).match("/__local-meta");
        const m = r ? await r.json() : null;
        setAt(m && (await caches.has(m.cache)) ? m.at : null);
      } catch { setAt(null); }
      try { setKept(navigator.storage?.persisted ? await navigator.storage.persisted() : null); } catch { setKept(null); }
    })();
  }, []);
  if (at === undefined) return null;
  return (
    <>
      {at ? (
        <p className="flex items-center gap-1.5 text-xs text-green-700" data-testid="offline-ready"><CheckCircle2 className="size-3.5" /> المحطات جاهزة للعمل بدون إنترنت على هذا الجهاز (آخر تحديث: <span dir="ltr">{new Date(at).toLocaleDateString("en-CA")}</span>)</p>
      ) : (
        <p className="text-xs text-amber-700" data-testid="offline-missing">لم تُجهَّز المحطات للعمل بدون إنترنت بعد — تُجهَّز تلقائياً عند فتحها مع الإنترنت.</p>
      )}
      {kept === false && (
        <p className="mt-1 text-xs text-amber-700" data-testid="offline-not-kept">المتصفح لم يسمح بالحفظ الدائم بعد، فقد يمسح النسخة المحفوظة عند امتلاء القرص. ثبّت التطبيق (زر «تثبيت» في شريط العنوان) أو أضفه إلى الإشارات المرجعية، وخذ نسخة احتياطية بانتظام.</p>
      )}
    </>
  );
}
