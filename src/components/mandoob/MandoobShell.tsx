"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Smartphone, ShoppingBag, ListChecks, Coins, Settings, CalendarCheck, Building2, CloudOff, X } from "lucide-react";
import { AppSidebar, type SideBadges, type SideSection } from "@/components/local/AppSidebar";
import { api, cacheMe, cachedMe, ME_CACHE_KEY, dropPending, ERR, flushOutbox, KEY, outbox, OUTBOX_EVENT, PENDING_LABEL, todayIdx, type Me, type Pending } from "./shared";

interface Ctx { me: Me; code: string; reload: () => Promise<void>; setMe: (fn: (m: Me) => Me) => void; signOut: () => void }
const MandoobCtx = createContext<Ctx | null>(null);
/** The signed-in rep (inside «مندوب»'s pages only). */
export function useMandoob(): Ctx {
  const c = useContext(MandoobCtx);
  if (!c) throw new Error("useMandoob outside «مندوب»");
  return c;
}

const SECTIONS: SideSection[] = [
  { title: "العمل", items: [
    { href: "/mandoob", label: "طلب جديد", hint: "المختبر والمواد ثم الإرسال", icon: ShoppingBag, exact: true },
    { href: "/mandoob/visits", label: "زياراتي", hint: "خطة اليوم والمختبرات التي تحتاج زيارة", icon: CalendarCheck },
    { href: "/mandoob/labs", label: "مختبراتي", hint: "كشف الحساب والتحصيل وبلاغ عطل", icon: Building2 },
    { href: "/mandoob/orders", label: "طلباتي", hint: "حالة كل طلب أرسلته", icon: ListChecks },
    { href: "/mandoob/commission", label: "عمولتي", hint: "عمولة هذا الشهر", icon: Coins },
  ] },
  { title: "الإدارة", items: [
    { href: "/mandoob/settings", label: "الإعدادات", hint: "المظهر والحساب والخروج", icon: Settings },
  ] },
];

/** «مندوب»: the rep signs in with their code (from the company's link ?c= or typed), then the
 *  window's pages with their side menu. Nothing of the company's other data is here. */
export function MandoobShell({ children }: { children: ReactNode }) {
  const [code, setCode] = useState("");
  const [typed, setTyped] = useState("");
  const [me, setMeState] = useState<Me | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  const load = useCallback(async (c: string) => {
    setBusy(true);
    const r = await api(c, "me");
    setBusy(false); setReady(true);
    if (!r.ok) {
      // No connection to the company: the last data that arrived, and sending waits on the phone.
      const cached = r.error !== "bad_code" ? cachedMe(c) : null;
      if (cached) { setErr("offline"); setMeState(cached); setCode(c); return; }
      setErr(String(r.error ?? "unreachable")); if (r.error === "bad_code") { try { localStorage.removeItem(KEY); } catch { /* ignore */ } setCode(""); setMeState(null); } return;
    }
    setErr(""); setMeState(r as unknown as Me); setCode(c); cacheMe(c, r as unknown as Me);
    try { localStorage.setItem(KEY, c); } catch { /* ignore */ }
    // What waited on the phone goes now, then the lists are fresh.
    if (outbox().some((p) => p.code === c && !p.error)) {
      const f = await flushOutbox(c);
      if (f.sent) { const again = await api(c, "me"); if (again.ok) { setMeState(again as unknown as Me); cacheMe(c, again as unknown as Me); } }
    }
  }, []);

  useEffect(() => {
    // The code comes from the link the company sent (?c=) or from this phone's last sign-in.
    const fromLink = new URLSearchParams(window.location.search).get("c");
    let saved = "";
    try { saved = localStorage.getItem(KEY) ?? ""; } catch { /* ignore */ }
    const c = fromLink || saved;
    if (fromLink) window.history.replaceState(null, "", window.location.pathname);
    // Signing in with the saved code: the network call, not a render-time update.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (c) void load(c); else setReady(true);
  }, [load]);

  // The phone's outbox: shown above the pages, sent when the connection is back (and every minute).
  const [pending, setPending] = useState<Pending[]>([]);
  useEffect(() => {
    const upd = () => setPending(outbox().filter((p) => p.code === code));
    upd();
    window.addEventListener(OUTBOX_EVENT, upd);
    if (!code) return () => window.removeEventListener(OUTBOX_EVENT, upd);
    const retry = () => { if (outbox().some((p) => p.code === code && !p.error)) void load(code); };
    window.addEventListener("online", retry);
    const every = setInterval(retry, 60_000);
    return () => { window.removeEventListener(OUTBOX_EVENT, upd); window.removeEventListener("online", retry); clearInterval(every); };
  }, [code, load]);

  const signOut = useCallback(() => { try { localStorage.removeItem(KEY); localStorage.removeItem(ME_CACHE_KEY); } catch { /* ignore */ } setMeState(null); setCode(""); setTyped(""); }, []);

  if (!me) return (
    <div className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center p-5" data-testid="mandoob-login">
      <div className="mb-6 text-center">
        <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-gradient-to-br from-brand to-brand-dark text-white"><Smartphone className="size-8" /></span>
        <h1 className="mt-3 text-2xl font-bold">مندوب</h1>
        <p className="mt-1 text-sm text-muted">ادخل برمز المندوب الذي أعطتك إياه شركتك.</p>
      </div>
      {/* Like the company code: XXXX-XXXX-XXXX (an older long code is pasted as it is, case kept). */}
      <input value={typed} onChange={(e) => { const v = e.target.value; setTyped(v.replace(/[\s-]/g, "").length <= 12 ? v.toUpperCase() : v); }}
        onKeyDown={(e) => { if (e.key === "Enter" && typed.trim() && ready && !busy) void load(typed.trim()); }}
        autoComplete="off" spellCheck={false} dir="ltr" placeholder="XXXX-XXXX-XXXX" aria-label="رمز المندوب"
        className={`w-full rounded-lg border bg-surface px-3 py-2.5 text-center font-mono text-base tracking-widest outline-none focus:border-brand ${err ? "border-red-400" : "border-line"}`} />
      {err && <p className="mt-2 text-sm text-red-600" role="alert" data-testid="mandoob-error">{ERR[err] ?? "تعذّر الدخول."}</p>}
      <button type="button" disabled={busy || !ready || !typed.trim()} onClick={() => void load(typed.trim())} className="mt-3 rounded-2xl bg-brand py-3 font-semibold text-white disabled:opacity-60" data-testid="mandoob-signin">دخول</button>
    </div>
  );

  const badges = (): SideBadges => ({
    "/mandoob/orders": { n: me.orders.filter((o) => o.status === "new" || o.status === "accepted").length, tone: "info" },
    "/mandoob/visits": { n: me.labs.filter((l) => (me.rep.plan?.[l.id] ?? []).includes(todayIdx())).length, tone: "info" },
  });
  return (
    <MandoobCtx.Provider value={{ me, code, reload: () => load(code), setMe: (fn) => setMeState((m) => (m ? fn(m) : m)), signOut }}>
      <AppSidebar appName="مندوب" appTag={me.company} icon={Smartphone} sections={SECTIONS} getBadges={badges} home={false}
        footerNote="نافذة المندوب: مختبراتك وزياراتك وطلباتك وعمولتك فقط." />
      <main className="min-w-0 flex-1 p-4 md:p-7">
        <div className="mb-4 flex items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-3 shadow-[var(--shadow-card)]">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-light text-brand-dark"><Smartphone className="size-4" /></span>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate font-bold" data-testid="mandoob-name">{me.rep.name}</div>
            <div className="truncate text-xs text-muted">{me.company}</div>
          </div>
        </div>
        {err === "offline" ? (
          <p className="mb-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800" role="status" data-testid="mandoob-offline"><CloudOff className="mt-0.5 size-4 shrink-0" />{ERR.offline}</p>
        ) : err && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{ERR[err] ?? "تعذّر الطلب."}</p>}
        {pending.length > 0 && (
          <div className="mb-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900" data-testid="mandoob-outbox">
            <div className="flex flex-wrap items-center gap-2 font-semibold">
              <CloudOff className="size-4" /> {pending.filter((p) => !p.error).length} بانتظار الإرسال — تُرسل تلقائياً عند عودة الاتصال
              <button type="button" onClick={() => void load(code)} className="ms-auto rounded-lg border border-amber-400 px-2.5 py-1 text-xs hover:bg-amber-100">إرسال الآن</button>
            </div>
            <ul className="mt-2 space-y-1 text-xs">
              {pending.map((p) => (
                <li key={p.cid} className="flex items-center gap-2">
                  <span>{PENDING_LABEL[p.op] ?? p.op} — {me.labs.find((l) => l.id === p.body.labId)?.name ?? ""}</span>
                  <span className="text-amber-700" dir="ltr">{new Date(p.at).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
                  {p.error && <><span className="text-red-700">لم تقبله الشركة: {ERR[p.error] ?? p.error}</span>
                    <button type="button" aria-label="حذف" onClick={() => dropPending(p.cid)} className="grid size-5 place-items-center rounded hover:bg-amber-100"><X className="size-3" /></button></>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {children}
      </main>
    </MandoobCtx.Provider>
  );
}
