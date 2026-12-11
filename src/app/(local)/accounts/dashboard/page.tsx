"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Bell, Plus, Store, Wallet, Package, Inbox, CalendarClock } from "lucide-react";
import { controlData } from "@/lib/supply/control";
import { useLocal } from "@/lib/supply/useLocal";
import { PillBars, Gauge, Sparkline, Avatar } from "@/components/charts/NewCharts";
import { money, CURRENCY } from "@/lib/utils";

const card = "rounded-3xl bg-surface p-5 shadow-[var(--shadow-card)]";
const STATUS = { done: ["مكتمل", "border-emerald-300 text-emerald-700"], working: ["قيد التنفيذ", "border-amber-300 text-amber-700"], pending: ["معلّق", "border-rose-300 text-rose-700"], none: ["—", "border-line text-muted"] } as const;

/** One of the four figures at the top: the first in deep green, each opening its own page. */
function Kpi({ label, value, note, href, dark, testId }: { label: string; value: string; note: string; href: string; dark?: boolean; testId?: string }) {
  return (
    <Link href={href} data-testid={testId} className={`relative block rounded-3xl p-5 shadow-[var(--shadow-card)] transition-shadow hover:shadow-[var(--shadow-pop)] ${dark ? "bg-gradient-to-br from-[var(--ui-a,#14733f)] to-[var(--ui-a-x,#0b4527)] text-white" : "bg-surface"}`}>
      <div className="flex items-start justify-between gap-2">
        <span className={`text-sm font-semibold ${dark ? "text-white" : ""}`}>{label}</span>
        <span className={`grid size-9 place-items-center rounded-full border ${dark ? "border-white/60 bg-white text-[var(--ui-a-d,#0e5530)]" : "border-ink/20"}`}><ArrowUpRight className="size-4" /></span>
      </div>
      <div className="mt-3 text-4xl font-extrabold tabular-nums">{value}</div>
      <div className={`mt-2 text-[11px] ${dark ? "text-white/80" : "text-muted"}`}>{note}</div>
    </Link>
  );
}

/**
 * «لوحة التحكم» (the new green look): the month at a glance — net sales, debts, stock, open orders —
 * the week's sales, the next thing to do, the reps, how much of the month came in, and today.
 */
export default function ControlPage() {
  const load = useCallback(() => controlData(), []);
  const [d] = useLocal(load);
  const [clock, setClock] = useState("");
  useEffect(() => { const t = () => setClock(new Date().toLocaleTimeString("en-GB", { hour12: false })); t(); const i = setInterval(t, 1000); return () => clearInterval(i); }, []);
  if (!d) return null;
  const k = d.kpis;
  return (
    <div data-testid="control-page">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">لوحة التحكم</h1>
          <p className="mt-1 text-sm text-muted">كل ما تبيعه شركتك في مكان واحد هادئ — من بيانات هذا الجهاز.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/station" className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-b from-brand to-brand-dark px-5 py-2.5 text-sm font-semibold text-white shadow-[0_8px_18px_-10px_var(--color-brand)]"><Plus className="size-4" /> فاتورة جديدة</Link>
          <Link href="/accounts/analytics" className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-surface px-5 py-2.5 text-sm font-semibold">التحليلات</Link>
        </div>
      </div>

      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi dark testId="control-kpi-net" label="صافي مبيعات الشهر" value={money(k.net)} note={k.netChange == null ? CURRENCY : `${k.netChange > 0 ? "+" : ""}${k.netChange}% عن الفترة نفسها من الشهر الماضي`} href="/accounts/reports" />
        <Kpi testId="control-kpi-debt" label="الديون على المختبرات" value={money(k.debt)} note={k.overdue ? `${k.overdue} فاتورة متأخرة` : "لا فواتير متأخرة"} href="/accounts/reports?tab=debts" />
        <Kpi testId="control-kpi-low" label="مواد تحت الحد الأدنى" value={String(k.low)} note="اقتراح الشراء في المخزن" href="/store/reorder" />
        <Kpi testId="control-kpi-open" label="طلبات وعروض مفتوحة" value={String(k.open)} note={`${k.quotes} عرض · ${k.orders} طلب مندوب`} href="/accounts/tasks" />
      </div>

      <div className="mb-4 grid gap-4 xl:grid-cols-[2fr_1fr_1fr]">
        <section className={card} data-testid="control-week">
          <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold">مبيعات الأسبوع</h2><span className="text-xs text-muted tabular-nums">{money(d.weekTotal)} {CURRENCY}</span></div>
          <PillBars items={[...d.week].reverse().map((w) => ({ label: w.label.replace(/^ال/, ""), value: w.value, tone: w.tone, note: w.note }))} />
        </section>
        <section className={card} data-testid="control-reminder">
          <h2 className="mb-3 text-lg font-bold">تذكير</h2>
          {d.reminder ? (
            <>
              <div className="text-xl font-extrabold leading-snug text-brand-dark">{d.reminder.title}</div>
              <div className="mt-1 text-sm text-muted">{d.reminder.sub}</div>
              <div className="mt-2 text-xs text-muted">الموعد: <span className="tabular-nums" dir="ltr">{d.reminder.date}</span></div>
              <Link href={d.reminder.href} className="mt-5 flex items-center justify-center gap-2 rounded-full bg-gradient-to-b from-brand to-brand-dark px-4 py-2.5 text-sm font-semibold text-white">
                {d.reminder.kind === "service" ? <CalendarClock className="size-4" /> : <Wallet className="size-4" />} {d.reminder.kind === "service" ? "إلى الصيانة" : "إلى كشف الحساب"}
              </Link>
            </>
          ) : <p className="py-8 text-center text-sm text-muted"><Bell className="mx-auto mb-2 size-6" />لا شيء مستحق قريباً.</p>}
        </section>
        <section className={card} data-testid="control-next">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold">التالي</h2><Link href="/station" className="inline-flex items-center gap-1 rounded-full border border-ink/15 px-3 py-1 text-xs"><Plus className="size-3.5" /> جديد</Link></div>
          <ul className="flex flex-col gap-2.5">
            {d.next.length === 0 && <li className="py-6 text-center text-sm text-muted">لا مواعيد قريبة</li>}
            {d.next.map((n) => (
              <li key={n.key}><Link href={n.href} className="flex items-center gap-3 rounded-2xl px-1 py-0.5 hover:bg-canvas">
                <Avatar name={n.sub} className="size-8" />
                <span className="min-w-0 flex-1 leading-tight"><span className="block truncate text-sm font-semibold">{n.title}</span><span className="block truncate text-[11px] text-muted">الموعد: <span dir="ltr">{n.date}</span> · {n.sub}</span></span>
              </Link></li>
            ))}
          </ul>
        </section>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr_1fr]">
        <section className={card} data-testid="control-reps">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold">المندوبون</h2><Link href="/reps" className="inline-flex items-center gap-1 rounded-full border border-ink/15 px-3 py-1 text-xs"><Plus className="size-3.5" /> مندوب</Link></div>
          <ul className="flex flex-col gap-3">
            {d.reps.length === 0 && <li className="py-6 text-center text-sm text-muted">لا مندوبين بعد — أضفهم من محطة المندوب</li>}
            {d.reps.map((r) => (
              <li key={r.id} className="flex items-center gap-3">
                <Avatar name={r.name} />
                <span className="min-w-0 flex-1 leading-tight"><span className="block truncate text-sm font-semibold">{r.name}</span><span className="block truncate text-[11px] text-muted">{r.on}</span></span>
                <span className={`rounded-md border px-2 py-0.5 text-[11px] ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className={card} data-testid="control-collected">
          <h2 className="mb-2 text-lg font-bold">تحصيل الشهر</h2>
          <Gauge percent={d.collected} label="من فواتير هذا الشهر" />
          <div className="mt-3 flex justify-center gap-4 text-[11px] text-muted">
            <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[var(--ui-a-d,#0e5530)]" /> وصل {money(d.billed - d.left)}</span>
            <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-line" /> متبقٍ {money(d.left)}</span>
          </div>
        </section>
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[var(--ui-a-d,#0e5530)] to-[var(--ui-a-x,#06331c)] p-5 text-white shadow-[var(--shadow-card)]" data-testid="control-today">
          <svg className="pointer-events-none absolute inset-0 size-full opacity-[0.1]" aria-hidden><defs><pattern id="cw" width="26" height="26" patternUnits="userSpaceOnUse"><path d="M0 13 Q6.5 0 13 13 T26 13" fill="none" stroke="#fff" strokeWidth="1" /></pattern></defs><rect width="100%" height="100%" fill="url(#cw)" /></svg>
          <div className="relative flex items-center justify-between text-sm font-semibold"><span>مبيعات اليوم</span><span className="tabular-nums text-white/80" dir="ltr">{clock}</span></div>
          <div className="relative mt-2 text-4xl font-extrabold tabular-nums">{money(d.today.net)}</div>
          <div className="relative text-[11px] text-white/75">{d.today.invoices} فاتورة · {CURRENCY}</div>
          <div className="relative mt-3"><Sparkline values={d.today.spark} /></div>
          <div className="relative mt-3 flex gap-2">
            <Link href="/station" className="grid size-10 place-items-center rounded-full bg-white text-[var(--ui-a-d,#0e5530)]" aria-label="بيع جديد"><Store className="size-4" /></Link>
            <Link href="/store" className="grid size-10 place-items-center rounded-full bg-white/15" aria-label="المخزن"><Package className="size-4" /></Link>
            <Link href="/accounts/tasks" className="grid size-10 place-items-center rounded-full bg-white/15" aria-label="لوحة المهام"><Inbox className="size-4" /></Link>
          </div>
        </section>
      </div>
    </div>
  );
}
