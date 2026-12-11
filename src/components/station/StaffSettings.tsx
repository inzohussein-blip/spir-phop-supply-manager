"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { UserRound, Trash2, LogOut } from "lucide-react";
import { getStaff, saveStaff, deleteStaff, currentUser, signOut, PERMS, ALL_PERMS, STAFF_EVENT, type Perm, type StaffUser } from "@/lib/supply/staff";

const inp = "rounded-lg border border-line bg-surface px-2 py-1 text-sm outline-none focus:border-brand";

/** The employees, their PINs and permissions (inside «دخول الموظفين» in Settings → الميزات). */
export function StaffSettings() {
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [me, setMe] = useState<StaffUser | null>(null);
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [perms, setPerms] = useState<Perm[]>(["sell"]);
  const [msg, setMsg] = useState("");
  const [pins, setPins] = useState<Record<string, string>>({});
  useEffect(() => {
    const load = () => { setStaff(getStaff()); setMe(currentUser()); };
    load();
    window.addEventListener(STAFF_EVENT, load);
    return () => window.removeEventListener(STAFF_EVENT, load);
  }, []);
  const first = staff.length === 0;

  async function add() {
    const r = await saveStaff({ name, pin, perms: first ? ALL_PERMS : perms });
    setMsg(r.ok ? `أُضيف ${name}.` : r.error ?? "تعذّر الحفظ");
    if (r.ok) { setName(""); setPin(""); setPerms(["sell"]); }
  }
  async function update(u: StaffUser, patch: Partial<{ perms: Perm[]; active: boolean; pin: string }>) {
    const r = await saveStaff({ id: u.id, name: u.name, perms: patch.perms ?? u.perms, active: patch.active ?? u.active, pin: patch.pin });
    setMsg(r.ok ? (patch.pin ? `تغيّر رمز ${u.name}.` : "حُفظ.") : r.error ?? "تعذّر الحفظ");
    if (r.ok && patch.pin) setPins({ ...pins, [u.id]: "" });
  }

  return (
    <div className="w-full" data-testid="staff-settings">
      {me && <div className="mb-2 flex items-center gap-2 text-xs"><UserRound className="size-3.5" /> الداخل الآن: <b>{me.name}</b><button onClick={signOut} className="ms-2 inline-flex items-center gap-1 rounded border border-line px-2 py-0.5"><LogOut className="size-3" /> قفل</button><Link href="/station/settings#audit" className="ms-auto underline">سجل النشاط</Link></div>}
      <ul className="mb-2 flex flex-col gap-2">
        {staff.map((u) => (
          <li key={u.id} data-staff={u.name} className={`rounded-lg border border-line bg-surface p-2 ${u.active ? "" : "opacity-60"}`}>
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <b className="text-ink">{u.name}</b>
              <label className="inline-flex items-center gap-1"><input type="checkbox" checked={u.active} onChange={(e) => update(u, { active: e.target.checked })} /> فعّال</label>
              <input value={pins[u.id] ?? ""} onChange={(e) => setPins({ ...pins, [u.id]: e.target.value.replace(/\D/g, "") })} placeholder="رمز جديد" inputMode="numeric" aria-label={`رمز جديد ${u.name}`} className={`${inp} w-24`} />
              {pins[u.id] && <button onClick={() => update(u, { pin: pins[u.id] })} className="rounded border border-line px-2 py-0.5">تغيير الرمز</button>}
              <button onClick={async () => { if (!window.confirm(`حذف ${u.name}؟`)) return; const r = await deleteStaff(u.id); setMsg(r.ok ? "حُذف." : r.error ?? ""); }} aria-label={`حذف ${u.name}`} className="ms-auto text-red-600"><Trash2 className="size-4" /></button>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {PERMS.map(([p, l, hint]) => (
                <label key={p} title={hint} className="inline-flex items-center gap-1"><input type="checkbox" checked={u.perms.includes(p)} onChange={(e) => update(u, { perms: e.target.checked ? [...u.perms, p] : u.perms.filter((x) => x !== p) })} aria-label={`${l} ${u.name}`} /> {l}</label>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-line p-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={first ? "اسم المدير" : "اسم الموظف"} aria-label="اسم الموظف" className={`${inp} w-36`} />
        <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} placeholder="الرمز (4–8 أرقام)" inputMode="numeric" aria-label="رمز الموظف" className={`${inp} w-32`} />
        {!first && (
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {PERMS.map(([p, l]) => <label key={p} className="inline-flex items-center gap-1"><input type="checkbox" checked={perms.includes(p)} onChange={(e) => setPerms(e.target.checked ? [...perms, p] : perms.filter((x) => x !== p))} /> {l}</label>)}
          </div>
        )}
        <button onClick={add} data-testid="staff-add" className="rounded-lg bg-brand px-3 py-1 text-sm font-semibold text-white">إضافة</button>
        {first && <span className="w-full text-[11px]">أول موظف هو المدير: له كل الصلاحيات.</span>}
      </div>
      {msg && <p className="mt-1 text-brand-dark" role="status">{msg}</p>}
    </div>
  );
}
