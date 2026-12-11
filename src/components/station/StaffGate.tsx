"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Lock, Delete, ShieldOff } from "lucide-react";
import { currentUser, lockOn, signIn, touchSession, startAudit, permForPath, can, STAFF_EVENT, PERMS } from "@/lib/supply/staff";
import { KV_REMOTE_EVENT } from "@/lib/local/kv";

/** Asks for an employee's PIN while staff sign-in is on (Settings → الموظفون), and locks when idle. */
export function StaffGate({ children }: { children: ReactNode }) {
  const [locked, setLocked] = useState<boolean | null>(null);
  const check = useCallback(() => setLocked(lockOn() && !currentUser()), []);
  useEffect(() => {
    startAudit();
    check(); // eslint-disable-line react-hooks/set-state-in-effect
    const onAct = () => { if (currentUser()) touchSession(); };
    window.addEventListener(STAFF_EVENT, check);
    window.addEventListener(KV_REMOTE_EVENT, check);
    window.addEventListener("pointerdown", onAct);
    window.addEventListener("keydown", onAct);
    const t = setInterval(check, 20_000);
    return () => {
      window.removeEventListener(STAFF_EVENT, check);
      window.removeEventListener(KV_REMOTE_EVENT, check);
      window.removeEventListener("pointerdown", onAct);
      window.removeEventListener("keydown", onAct);
      clearInterval(t);
    };
  }, [check]);
  if (locked === null) return null;
  if (locked) return <PinPad onDone={check} />;
  return <>{children}</>;
}

function PinPad({ onDone }: { onDone: () => void }) {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // The digits typed so far, also kept outside React state so fast typing loses none.
  const typed = useRef("");
  const put = (v: string) => { typed.current = v; setPin(v); };
  async function submit() {
    const p = typed.current;
    if (p.length < 4 || busy) return;
    setBusy(true);
    const u = await signIn(p);
    setBusy(false);
    if (u) onDone(); else { setErr("الرمز غير صحيح"); put(""); }
  }
  const press = (d: string) => { setErr(""); put((typed.current + d).slice(0, 8)); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") put(typed.current.slice(0, -1));
      else if (e.key === "Enter") void submit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <div className="grid min-h-screen w-full place-items-center bg-canvas p-4" data-testid="staff-lock">
      <div className="w-full max-w-xs rounded-3xl border border-line bg-surface p-6 text-center shadow-[var(--shadow-pop)]">
        <span className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-brand to-brand-dark text-white"><Lock className="size-6" /></span>
        <div className="text-lg font-bold">دخول الموظف</div>
        <p className="mb-4 text-xs text-muted">أدخل رمز الموظف الخاص بك للمتابعة</p>
        <div className="mb-4 flex justify-center gap-2" aria-label="الرمز" data-testid="pin-dots">
          {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => <span key={i} className={`size-3 rounded-full ${i < pin.length ? "bg-brand" : "bg-line"}`} />)}
        </div>
        <div className="grid grid-cols-3 gap-2" dir="ltr">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => <button key={d} onClick={() => press(d)} className="h-14 rounded-2xl bg-canvas text-xl font-semibold hover:bg-brand-light">{d}</button>)}
          <button onClick={() => put(typed.current.slice(0, -1))} aria-label="مسح" className="grid h-14 place-items-center rounded-2xl text-muted hover:bg-canvas"><Delete className="size-5" /></button>
          <button onClick={() => press("0")} className="h-14 rounded-2xl bg-canvas text-xl font-semibold hover:bg-brand-light">0</button>
          <button onClick={() => submit()} disabled={pin.length < 4 || busy} data-testid="pin-enter" className="h-14 rounded-2xl bg-brand text-sm font-bold text-white disabled:opacity-40">دخول</button>
        </div>
        {err && <p className="mt-3 text-sm font-medium text-red-600" role="alert">{err}</p>}
        <Link href="/welcome" className="mt-4 inline-block text-xs text-muted hover:underline">الصفحة الرئيسية</Link>
      </div>
    </div>
  );
}

/** A page the signed-in employee has no permission for. */
export function PermGuard({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    const check = () => { const p = permForPath(path); setOk(!p || can(p)); };
    check();
    window.addEventListener(STAFF_EVENT, check);
    return () => window.removeEventListener(STAFF_EVENT, check);
  }, [path]);
  if (ok === null) return null;
  if (!ok) {
    const need = PERMS.find(([p]) => p === permForPath(path))?.[1];
    return (
      <div className="mx-auto mt-16 max-w-sm rounded-2xl border border-line bg-surface p-6 text-center shadow-[var(--shadow-card)]" data-testid="no-perm">
        <ShieldOff className="mx-auto mb-2 size-8 text-muted" />
        <div className="font-bold">لا تملك صلاحية هذه الصفحة</div>
        <p className="mt-1 text-sm text-muted">تحتاج صلاحية «{need}». اطلبها من المدير.</p>
      </div>
    );
  }
  return <>{children}</>;
}
