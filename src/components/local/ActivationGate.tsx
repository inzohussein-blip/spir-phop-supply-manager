"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { KeyRound, Lock, WifiOff, Clock, ArrowRight, RefreshCw, X, MessageSquare, ShieldCheck, Ticket, Copy } from "lucide-react";
import {
  LICENSE_EVENT, evaluate, fetchEnabled, refreshLicense, activateCode, applyRenewal, licenseContact, cachedContact, providerMessage, WARN_DAYS, cachedSignup, type LicenseState,
  localMode, localInstall, activateLocal,
} from "@/lib/license/client";
import { moduleLabel, type LicenseModule } from "@/lib/license/modules";

/**
 * Lab-code gate for the Welcome page and every local station («منظومة الرموز»).
 *  - no code on a new device → activation window (cannot be dismissed);
 *  - code expired / stopped / clock turned back / 30-day transition over → full lock;
 *  - the station is not in this lab's code → that station is locked;
 *  - ending within 14 days, or a device still on the old activation → a small notice.
 * Does nothing while lab codes are switched off on the server.
 */
const DAY = 86_400_000;
const fmt = (ms?: number) => (ms ? new Date(ms).toLocaleDateString("en-CA") : "");
const HIDE_KEY = "local.license.noticeHidden";
const MSG_SEEN_KEY = "local.license.messageSeen";

// One server round per page load, shared by every gate / card on the page.
let boot: Promise<void> | null = null;

export function useLicense(module?: LicenseModule) {
  const [state, setState] = useState<LicenseState | null>(null);
  const run = useCallback(async () => setState(await evaluate(module)), [module]);
  useEffect(() => {
    let alive = true;
    (async () => {
      await run();                      // offline answer first (cached "enabled" + stored license)
      boot ??= (async () => { await fetchEnabled(); await refreshLicense(); })();
      await boot;
      if (alive) await run();
    })();
    const again = () => { void run(); };
    window.addEventListener(LICENSE_EVENT, again);
    return () => { alive = false; window.removeEventListener(LICENSE_EVENT, again); };
  }, [run]);
  return { state, recheck: run };
}

const ERR: Record<string, string> = {
  not_found: "الرمز غير صحيح.",
  other_device: "هذا الرمز مفعّل على جهاز آخر — تواصل مع المزوّد لنقله.",
  stopped: "هذا الرمز موقوف — تواصل مع المزوّد.",
  expired: "انتهت مدة هذا الرمز — تواصل مع المزوّد للتجديد.",
  too_many: "محاولات كثيرة — حاول بعد قليل.",
  offline: "لا يوجد اتصال بالإنترنت — التفعيل يحتاج اتصالاً.",
  bad_request: "اكتب الرمز كاملاً كما وصلك.",
  disabled: "منظومة الرموز غير مفعّلة حالياً.",
};

function CodeForm({ onDone, cta = "تفعيل" }: { onDone: () => void; cta?: string }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { setTimeout(() => ref.current?.focus(), 50); }, []);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true); setErr("");
    const r = await activateCode(code.trim());
    setBusy(false);
    if (r.ok) { setCode(""); onDone(); } else setErr(ERR[r.error] ?? "تعذّر التفعيل — حاول مرة أخرى.");
  }
  return (
    <form onSubmit={submit}>
      <input ref={ref} value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setErr(""); }}
        autoComplete="off" spellCheck={false} dir="ltr" placeholder="XXXX-XXXX-XXXX" aria-label="رمز الشركة"
        className={`w-full rounded-lg border bg-surface px-3 py-2.5 text-center font-mono text-base tracking-widest outline-none focus:border-brand ${err ? "border-red-400" : "border-line"}`} />
      <button disabled={busy || !code.trim()}
        className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60">
        <KeyRound className="size-4" /> {busy ? "جارٍ التحقق…" : cta}
      </button>
      {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
      {cta === "تفعيل" && cachedSignup() && (
        <a href="/signup" data-testid="signup-link" className="mt-3 block text-center text-xs font-semibold text-brand-dark hover:underline">
          ليس لديك رمز؟ سجّل شركتك وجرّب مجاناً
        </a>
      )}
    </form>
  );
}

const RENEW_ERR: Record<string, string> = {
  bad: "رمز التجديد غير صحيح — انسخه كاملاً كما وصلك.",
  other: "رمز التجديد هذا لشركة أخرى.",
  old: "رمز التجديد هذا قديم: الرمز الحالي يمتد أبعد منه.",
  none: "لا يوجد ترخيص على هذا الجهاز ليُجدَّد — فعّله برمز الشركة أولاً.",
};
/** «رمز تجديد بلا إنترنت»: the text the provider sends (signed), pasted here — no internet needed. */
function RenewForm({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true); setErr("");
    const r = await applyRenewal(text.trim());
    setBusy(false);
    if (r.ok) { setText(""); onDone(); } else setErr(RENEW_ERR[r.error]);
  }
  return (
    <form onSubmit={submit} data-testid="renew-form">
      <textarea value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} rows={3} dir="ltr" spellCheck={false} aria-label="رمز التجديد"
        placeholder="الصق رمز التجديد هنا" className={`w-full rounded-lg border bg-surface px-3 py-2 font-mono text-[11px] outline-none focus:border-brand ${err ? "border-red-400" : "border-line"}`} />
      <button disabled={busy || !text.trim()} className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-brand px-4 py-2 text-sm font-semibold text-brand-dark hover:bg-brand-light disabled:opacity-60">
        <Ticket className="size-4" /> تجديد بدون إنترنت
      </button>
      {err && <p className="mt-2 text-xs text-red-600" data-testid="renew-error">{err}</p>}
    </form>
  );
}

const LOCAL_ERR: Record<string, string> = {
  bad: "رمز التفعيل غير صحيح — انسخه كاملاً كما وصلك.",
  other_install: "هذا الرمز لنسخة أخرى: أرسل للمزوّد رقم التثبيت الظاهر هنا.",
  expired: "انتهت مدة هذا الرمز — اطلب من المزوّد رمز تجديد.",
};
/** The local copy (no internet): its installation number to send to the provider, and the activation
 *  code he sends back — checked on this computer with the provider's key built into the copy. */
function LocalForm({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const install = localInstall();
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true); setErr("");
    const r = await activateLocal(text.trim());
    setBusy(false);
    if (r.ok) { setText(""); onDone(); } else setErr(LOCAL_ERR[r.error]);
  }
  return (
    <form onSubmit={submit} data-testid="local-form">
      <div className="rounded-lg border border-line bg-canvas p-3">
        <div className="text-xs text-muted">رقم التثبيت — أرسله للمزوّد</div>
        <div className="mt-1 flex items-center justify-center gap-2">
          <span dir="ltr" className="font-mono text-lg font-bold tracking-widest" data-testid="local-install">{install}</span>
          <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(install); setCopied(true); } catch { /* copy by hand */ } }}
            title="نسخ" aria-label="نسخ رقم التثبيت" className="grid size-7 place-items-center rounded-md border border-line hover:bg-surface"><Copy className="size-3.5" /></button>
        </div>
        {copied && <div className="text-[11px] text-brand-dark">نُسخ ✓</div>}
      </div>
      <textarea value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} rows={3} dir="ltr" spellCheck={false} aria-label="رمز التفعيل"
        placeholder="الصق رمز التفعيل هنا" className={`mt-3 w-full rounded-lg border bg-surface px-3 py-2 font-mono text-[11px] outline-none focus:border-brand ${err ? "border-red-400" : "border-line"}`} />
      <button disabled={busy || !text.trim()} className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60">
        <KeyRound className="size-4" /> {busy ? "جارٍ التحقق…" : "تفعيل"}
      </button>
      {err && <p className="mt-2 text-xs text-red-600" data-testid="local-error">{err}</p>}
    </form>
  );
}

function Screen({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  const contact = cachedContact();
  return (
    <div className="no-print fixed inset-0 z-[90] grid place-items-center overflow-y-auto bg-slate-900/80 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={title}>
      <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6 text-center shadow-[var(--shadow-pop)]">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-brand-light text-brand-dark">{icon}</span>
        <div className="mt-3 text-lg font-bold">{title}</div>
        {children}
        {contact && <p className="mt-4 border-t border-line pt-3 text-xs text-muted">{contact}</p>}
      </div>
    </div>
  );
}

export function ActivationGate({ module, paths }: { module?: LicenseModule; paths?: [string, LicenseModule][] }) {
  // Pages moved into a station from another keep the module that opened them (e.g. the stock
  // pages in «المشتريات والمخزن» still open with the sales station).
  const pathname = usePathname();
  const mod = paths?.find(([p]) => pathname === p || pathname.startsWith(`${p}/`))?.[1] ?? module;
  const { state, recheck } = useLicense(mod);
  const [openForm, setOpenForm] = useState(false);
  const [openRenew, setOpenRenew] = useState(false);
  const [hidden, setHidden] = useState(true);
  const [checking, setChecking] = useState(false);
  const [msg, setMsg] = useState("");
  const [openedAt] = useState(() => Date.now());
  // The provider's note: shown until dismissed; a new note shows again.
  useEffect(() => {
    if (state?.kind !== "ok") return;
    const m = providerMessage();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data (browser storage, address bar, media) is read once the page is on screen, never while rendering on the server
    try { setMsg(m && localStorage.getItem(MSG_SEEN_KEY) !== m ? m : ""); } catch { setMsg(m); }
  }, [state]);
  const dismissMsg = () => { try { localStorage.setItem(MSG_SEEN_KEY, msg); } catch { /* ignore */ } setMsg(""); };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data (browser storage, address bar, media) is read once the page is on screen, never while rendering on the server
  useEffect(() => { try { setHidden(localStorage.getItem(HIDE_KEY) === new Date().toLocaleDateString("en-CA")); } catch { setHidden(false); } }, []);
  const hideToday = () => { try { localStorage.setItem(HIDE_KEY, new Date().toLocaleDateString("en-CA")); } catch { /* ignore */ } setHidden(true); };
  const done = () => { setOpenForm(false); setOpenRenew(false); recheck(); };
  async function checkNow() { setChecking(true); await fetchEnabled(true); await refreshLicense(true); await recheck(); setChecking(false); }

  if (!state || state.kind === "off") return null;

  if (state.kind === "need" && localMode()) return (
    <Screen icon={<Lock className="size-6" />} title="تفعيل النسخة المحلية">
      <p className="mb-4 mt-1 text-sm text-muted">تُفعَّل مرة واحدة بدون إنترنت: أرسل رقم التثبيت للمزوّد، والصق رمز التفعيل الذي يرسله. حواسيب الشركة الأخرى التي تفتح هذه النسخة تتفعّل معها تلقائياً.</p>
      <LocalForm onDone={done} />
    </Screen>
  );

  if (state.kind === "need") return (
    <Screen icon={<Lock className="size-6" />} title="تفعيل المحطات">
      <p className="mb-4 mt-1 text-sm text-muted">أدخل رمز شركتك لتفعيل المحطات على هذا الجهاز. يُطلب مرة واحدة ويحتاج اتصالاً بالإنترنت.</p>
      <CodeForm onDone={done} />
      {!navigator.onLine && <p className="mt-2 inline-flex items-center gap-1 text-xs text-amber-700"><WifiOff className="size-3.5" /> لا يوجد اتصال بالإنترنت الآن.</p>}
    </Screen>
  );

  if (state.kind === "locked") {
    const msg = {
      expired: `انتهت مدة رمز «${state.lab}» بتاريخ ${fmt(state.until)}.`,
      stopped: `رمز «${state.lab}» موقوف.`,
      gone: "رمز هذا الجهاز لم يعد صالحاً (نُقل لجهاز آخر أو حُذف).",
      grace_over: "انتهت فترة التفعيل السابق على هذا الجهاز (30 يوماً).",
      clock: "تاريخ الجهاز أو ساعته غير صحيحة — صحّحها ثم اضغط «تحقق الآن».",
    }[state.reason];
    return (
      <Screen icon={state.reason === "clock" ? <Clock className="size-6" /> : <Lock className="size-6" />} title="المحطات مقفلة">
        <p className="mb-1 mt-1 text-sm text-muted">{msg}</p>
        <p className="mb-4 text-xs text-muted">بيانات الشركة محفوظة على هذا الجهاز وتعود كاملة بعد التجديد.</p>
        {state.reason !== "clock" && (localMode() ? <LocalForm onDone={done} /> : <CodeForm onDone={done} cta="تفعيل رمز جديد" />)}
        {state.reason === "expired" && (
          <details className="mt-3 rounded-lg border border-line p-2 text-start">
            <summary className="cursor-pointer text-xs font-semibold text-brand-dark">لديك رمز تجديد بلا إنترنت؟</summary>
            <div className="mt-2"><RenewForm onDone={done} /></div>
          </details>
        )}
        <button onClick={checkNow} disabled={checking} className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas disabled:opacity-60">
          <RefreshCw className={`size-4 ${checking ? "animate-spin" : ""}`} /> تحقق الآن (بعد التمديد)
        </button>
      </Screen>
    );
  }

  if (state.kind === "module_off") return (
    <Screen icon={<Lock className="size-6" />} title="المحطة غير مفعّلة">
      <p className="mb-4 mt-1 text-sm text-muted">«{moduleLabel(state.module)}» غير مفعّلة في رمز {state.lab ? `«${state.lab}»` : "هذا الجهاز"}. تواصل مع المزوّد لإضافتها.</p>
      <a href="/welcome" className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark">
        <ArrowRight className="size-4" /> الرجوع للصفحة الرئيسية
      </a>
      <button onClick={checkNow} disabled={checking} className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas disabled:opacity-60">
        <RefreshCw className={`size-4 ${checking ? "animate-spin" : ""}`} /> تحقق الآن
      </button>
    </Screen>
  );

  // Small notices (the stations stay usable).
  const left = state.kind === "grace" || state.kind === "ok" ? Math.ceil((state.until - openedAt) / DAY) : 0;
  const contact = licenseContact();
  const notice =
    state.kind === "grace" ? `هذا الجهاز يعمل بالتفعيل السابق حتى ${fmt(state.until)} (${left} يوم) — أدخل رمز شركتك قبل ذلك.`
    : state.kind === "ok" && state.extended ? `يعمل بـ«ضمان الاستمرارية» حتى ${fmt(state.until)}: لم يصل ردّ من المزوّد منذ ${contact.at ? fmt(contact.at) : "مدة"}. تواصل معه للتجديد، أو أدخل رمز تجديد بلا إنترنت.`
    : state.kind === "ok" && contact.keyChanged ? "المزوّد غيّر مفتاح التوقيع: أدخل رمز شركتك مرة أخرى (مع الإنترنت) ليتحدّث الترخيص على هذا الجهاز."
    : state.kind === "ok" && left <= WARN_DAYS ? `ينتهي رمز «${state.lab}» خلال ${left} يوم (${fmt(state.until)}) — تواصل مع المزوّد للتجديد.`
    : "";
  const canRenew = state.kind === "ok" && (state.extended || left <= WARN_DAYS) && !contact.keyChanged;
  return (
    <>
      {msg && !openForm && (
        <div className="no-print pointer-events-none fixed inset-x-0 bottom-14 z-[80] flex justify-center p-3">
          <div className="pointer-events-auto flex max-w-2xl items-start gap-2 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs text-sky-900 shadow-[var(--shadow-pop)]">
            <MessageSquare className="mt-0.5 size-4 shrink-0" />
            <span className="flex-1"><b>رسالة من المزوّد:</b> {msg}</span>
            <button onClick={dismissMsg} className="rounded-md bg-sky-600 px-2 py-1 font-semibold text-white hover:bg-sky-700">تم</button>
          </div>
        </div>
      )}
      {notice && !hidden && !openForm && !openRenew && (
        <div className="no-print pointer-events-none fixed inset-x-0 bottom-0 z-[80] flex justify-center p-3">
          <div className="pointer-events-auto flex max-w-2xl flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 shadow-[var(--shadow-pop)]" data-testid="license-notice">
            {state.kind === "ok" && state.extended ? <ShieldCheck className="size-4 shrink-0" /> : <Clock className="size-4 shrink-0" />}
            <span className="flex-1">{notice}</span>
            {canRenew && (
              <button onClick={() => setOpenRenew(true)} data-testid="renew-open" className="rounded-md border border-amber-500 px-2 py-1 font-semibold hover:bg-amber-100">رمز تجديد</button>
            )}
            {state.kind === "ok" && contact.keyChanged && (
              <button onClick={() => setOpenForm(true)} className="rounded-md bg-amber-600 px-2 py-1 font-semibold text-white hover:bg-amber-700">إدخال الرمز</button>
            )}
            {state.kind === "grace" && (
              <button onClick={() => setOpenForm(true)} className="rounded-md bg-amber-600 px-2 py-1 font-semibold text-white hover:bg-amber-700">إدخال الرمز</button>
            )}
            <button onClick={hideToday} aria-label="إخفاء اليوم" title="إخفاء اليوم" className="grid size-6 place-items-center rounded-md hover:bg-amber-100"><X className="size-3.5" /></button>
          </div>
        </div>
      )}
      {openRenew && (
        <Screen icon={<Ticket className="size-6" />} title="رمز تجديد بلا إنترنت">
          <p className="mb-4 mt-1 text-sm text-muted">الصق رمز التجديد الذي أرسله المزوّد. يعمل بدون إنترنت.</p>
          <RenewForm onDone={done} />
          <button onClick={() => setOpenRenew(false)} className="mt-2 w-full rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas">لاحقاً</button>
        </Screen>
      )}
      {openForm && (
        <Screen icon={<KeyRound className="size-6" />} title="رمز الشركة">
          <p className="mb-4 mt-1 text-sm text-muted">أدخل الرمز الذي وصلك لشركتك.</p>
          <CodeForm onDone={done} />
          <button onClick={() => setOpenForm(false)} className="mt-2 w-full rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas">لاحقاً</button>
        </Screen>
      )}
    </>
  );
}
