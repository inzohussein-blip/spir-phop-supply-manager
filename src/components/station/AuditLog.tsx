"use client";

import { useMemo, useState } from "react";
import { History, Search } from "lucide-react";
import { getAudit, getStaff } from "@/lib/supply/staff";
import { getPrefs } from "@/lib/supply/prefs";

/** «سجل النشاط» (a section of the station's settings): what each employee did while staff sign-in is on. */
export function AuditLog() {
  const all = useMemo(() => [...getAudit()].sort((a, b) => b.at - a.at), []);
  const staff = useMemo(() => getStaff(), []);
  const [user, setUser] = useState("");
  const [day, setDay] = useState("");
  const [q, setQ] = useState("");
  const shown = all.filter((e) => (!user || e.user_id === user) && (!day || new Date(e.at).toLocaleDateString("en-CA") === day)
    && (!q.trim() || `${e.action} ${e.detail}`.includes(q.trim()))).slice(0, 500);
  return (
    <div>
      <div className="mb-3">
        <p className="flex items-start gap-2 text-sm text-muted"><History className="mt-0.5 size-4 shrink-0" /> ما فعله كل موظف في المحطة: الفواتير وتعديلها وحذفها، السندات، الأسعار، المخزن، الإعدادات… يُسجَّل ما دام «دخول الموظفين» مفعّلاً{getPrefs().staffLock ? "" : " (مطفأ الآن)"}. يُحفظ آخر 5000 عملية.</p>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select value={user} onChange={(e) => setUser(e.target.value)} aria-label="الموظف" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm">
          <option value="">كل الموظفين</option>{staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="اليوم" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm" />
        <div className="flex min-w-56 flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3">
          <Search className="size-4 text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث في العمليات…" className="w-full bg-transparent py-2 text-sm outline-none" />
        </div>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
        <table className="w-full min-w-[640px] text-sm" data-testid="audit-list">
          <thead className="border-b border-line text-right text-muted"><tr><th className="px-4 py-3 font-medium">الوقت</th><th className="px-4 py-3 font-medium">الموظف</th><th className="px-4 py-3 font-medium">العملية</th><th className="px-4 py-3 font-medium">التفاصيل</th></tr></thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-muted">لا عمليات مسجّلة</td></tr>}
            {shown.map((e) => (
              <tr key={e.id} className="border-b border-line last:border-0">
                <td className="whitespace-nowrap px-4 py-2 tabular-nums text-xs text-muted">{new Date(e.at).toLocaleString("en-GB")}</td>
                <td className="px-4 py-2 font-medium">{e.user}</td>
                <td className="px-4 py-2">{e.action}</td>
                <td className="px-4 py-2 text-muted">{e.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
