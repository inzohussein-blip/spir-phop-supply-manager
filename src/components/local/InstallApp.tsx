"use client";

import { useEffect, useState } from "react";
import { Download, CheckCircle2, Share, MoreVertical, RefreshCw } from "lucide-react";
import { dailyCheck, SITE_BUILD_KEY } from "@/lib/license/client";

/** The browser's install prompt (beforeinstallprompt; not in the DOM typings). */
interface InstallPrompt extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }

/**
 * «تثبيت التطبيق»: the app on this device like any other app — its own icon and window, opening on
 * the welcome page from the copy saved here (public/local-sw.js), so opening it asks the site for
 * nothing and works without internet. Chrome / Edge show their install window; on an iPhone (Safari)
 * and other browsers, the steps are shown instead.
 */
export function InstallApp() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as InstallPrompt); };
    const onInstalled = () => { setInstalled(true); setPrompt(null); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    const standalone = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- how this page was opened is known once it is on screen
    setInstalled(!!standalone);
    setIos(/iPhone|iPad|iPod/.test(navigator.userAgent));
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  if (installed) return (
    <div className="flex flex-col items-center gap-2" data-testid="install-app" data-state="installed">
      <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-light px-3 py-1.5 text-xs font-semibold text-brand-dark">
        <CheckCircle2 className="size-4" /> التطبيق مثبّت ويعمل من هذا الجهاز
      </div>
      <UpdateApp />
    </div>
  );

  async function install() {
    if (!prompt) { setHelp((v) => !v); return; }
    await prompt.prompt();
    try { if ((await prompt.userChoice).outcome === "accepted") setInstalled(true); } catch { /* closed */ }
    setPrompt(null);
  }

  return (
    <div className="flex flex-col items-center gap-2" data-testid="install-app" data-state={prompt ? "ready" : "manual"}>
      <button type="button" onClick={() => void install()} data-testid="install-app-button"
        className="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-card)] hover:bg-brand-dark">
        <Download className="size-4" /> تثبيت التطبيق على هذا الجهاز
      </button>
      <p className="max-w-md text-center text-xs text-muted">يعمل من الجهاز نفسه بدون إنترنت، بأيقونة ونافذة خاصة — ولا يُحمَّل من الموقع عند كل فتح.</p>
      <UpdateApp quiet />
      {help && !prompt && (
        <div className="max-w-md rounded-xl border border-line bg-surface p-3 text-xs leading-6 text-muted" data-testid="install-app-help">
          {ios ? (
            <>على iPhone وiPad (Safari): اضغط <Share className="inline size-3.5" /> «مشاركة» أسفل الشاشة ← «إضافة إلى الشاشة الرئيسية» ← «إضافة».</>
          ) : (
            <>من قائمة المتصفح <MoreVertical className="inline size-3.5" /> ← «تثبيت التطبيق» أو «Install Spir Supply» (Chrome وEdge). على الموبايل: القائمة ← «إضافة إلى الشاشة الرئيسية». إن لم يظهر الخيار فانتظر لحظة حتى يكتمل حفظ النسخة على الجهاز ثم أعد تحميل الصفحة.</>
          )}
        </div>
      )}
    </div>
  );
}

const UPDATE_MSG: Record<string, string> = {
  checking: "جارٍ البحث عن نسخة أحدث…",
  downloading: "تُنزَّل النسخة الجديدة…",
  latest: "لديك أحدث نسخة.",
  unreachable: "تعذّر الوصول إلى الموقع الآن — تبقى النسخة الحالية تعمل كما هي.",
  failed: "لم يكتمل التنزيل — تبقى النسخة الحالية تعمل كما هي، وأعد المحاولة لاحقاً.",
};

/**
 * «تحديث التطبيق»: an app installed earlier (before this button, or long ago) takes the site's newest
 * version now instead of waiting for the daily check. It asks the site (one request); a newer version
 * is downloaded into a new copy, switched only once it is complete, then the page reloads. The site
 * down, stopped or answering something else: nothing changes — the copy on this device keeps working.
 */
export function UpdateApp({ quiet = false }: { quiet?: boolean }) {
  const [st, setSt] = useState<"" | "checking" | "downloading" | "latest" | "unreachable" | "failed">("");
  async function update() {
    setSt("checking");
    try {
      if (!(await dailyCheck(true))) { setSt("unreachable"); return; }
      const site = (() => { try { return localStorage.getItem(SITE_BUILD_KEY) ?? ""; } catch { return ""; } })();
      const here = document.querySelector<HTMLMetaElement>('meta[name="lab-build"]')?.content ?? "";
      if (!site || site === here) { setSt("latest"); return; }
      const reg = await navigator.serviceWorker?.getRegistration(location.pathname);
      await reg?.update().catch(() => {}); // the worker script itself may be new too
      const sw = reg?.active ?? navigator.serviceWorker?.controller;
      if (!sw) { location.reload(); return; }
      setSt("downloading");
      // This request's own id: the worker echoes it, so another tab's (or OfflineReady's) answer is not
      // taken for this one. A worker from before the id: its answer for this build, or a failure.
      const id = `upd-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const done = await new Promise<string>((res) => {
        const t = setTimeout(() => { off(); res("update-failed"); }, 5 * 60_000);
        const on = (e: MessageEvent) => {
          const d = e.data;
          if (!d || d.type !== "local-offline" || d.status === "progress") return;
          const mine = d.req === id || (d.req === undefined && (d.build === site || d.status === "error" || d.status === "update-failed" || d.status === "offline"));
          if (!mine) return;
          off(); clearTimeout(t); res(String(d.status));
        };
        const off = () => navigator.serviceWorker.removeEventListener("message", on);
        navigator.serviceWorker.addEventListener("message", on);
        sw.postMessage({ type: "local-prepare", build: site, req: id });
      });
      if (done === "updated" || done === "installed" || done === "ready") location.reload();
      else setSt("failed");
    } catch {
      setSt("failed"); // never left on «جارٍ البحث…»
    }
  }
  return (
    <div className="flex flex-col items-center gap-1" data-testid="update-app" data-state={st || "idle"}>
      <button type="button" onClick={() => void update()} disabled={st === "checking" || st === "downloading"} data-testid="update-app-button"
        className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-semibold disabled:opacity-60 ${quiet ? "border-line text-muted hover:bg-surface" : "border-brand text-brand-dark hover:bg-brand-light"}`}>
        <RefreshCw className={`size-3.5 ${st === "checking" || st === "downloading" ? "animate-spin" : ""}`} /> تحديث التطبيق
      </button>
      {st && <p className="text-xs text-muted" data-testid="update-app-msg">{UPDATE_MSG[st]}</p>}
    </div>
  );
}
