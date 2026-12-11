"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import {
  LayoutDashboard, Wallet, Coins, AlertTriangle, Boxes, CalendarClock, FileSignature, ClipboardCheck, TrendingUp, ReceiptText, Wrench, CalendarSearch, Smartphone,
  RefreshCw, Settings, Package, Users, Store, FileBarChart, BarChart3, ShoppingCart, ArrowUpRight, ArrowDownRight,
} from "lucide-react";
import { serviceAlerts } from "@/lib/supply/service";
import { forecast } from "@/lib/supply/forecast";
import { getQuotes, quoteState } from "@/lib/supply/quotes";
import { dashData, smartAlerts } from "@/lib/supply/analytics";
import { monthCompare, dailyNet, purchasesGlance, rosterToday, lettersGlance } from "@/lib/supply/board";
import { getPrefs, type DashPart } from "@/lib/supply/prefs";
import { saleRef } from "@/lib/supply/store";
import { STATUS_LABEL } from "@/lib/roster/store";
import { useLocal } from "@/lib/supply/useLocal";
import { LineChart } from "@/components/charts/LineChart";
import { money, CURRENCY } from "@/lib/utils";
import { Hint, HINTS } from "@/components/accounts/period";

function Box({ icon: Icon, title, href, children, testId }: { icon: typeof Wallet; title: string; href?: string; children: React.ReactNode; testId?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]" data-testid={testId}>
      <div className="mb-3 flex items-center gap-2 text-sm font-bold">
        <span className="grid size-8 place-items-center rounded-lg bg-brand-light text-brand-dark"><Icon className="size-4" /></span>
        <span className="flex-1">{title}</span>
        {href && <Link href={href} className="text-xs font-normal text-brand-dark hover:underline">عرض الكل</Link>}
      </div>
      {children}
    </div>
  );
}
const Num = ({ label, value, tone, hint, href }: { label: string; value: string; tone?: string; hint?: string; href?: string }) => {
  const body = <><div className="flex items-center gap-1 text-[11px] text-muted">{label}{hint && <Hint text={hint} />}</div><div className={`text-lg font-bold tabular-nums ${tone ?? ""}`}>{value}</div></>;
  return href ? <Link href={href} className="block rounded-xl bg-canvas px-3 py-2 hover:ring-1 hover:ring-brand/40">{body}</Link> : <div className="rounded-xl bg-canvas px-3 py-2">{body}</div>;
};
/** A month figure with its change against the same days of the month before. */
function Kpi({ label, value, change, hint, explain, href }: { label: string; value: string; change: number | null; hint: string; explain?: string; href: string }) {
  const up = (change ?? 0) >= 0;
  return (
    <Link href={href} className="ui-kpi block rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-card)] hover:border-brand/40" data-testid="kpi">
      <div className="flex items-center gap-1 text-xs text-muted">{label}{explain && <Hint text={explain} />}</div>
      <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
      <div className="mt-1 flex items-center gap-1 text-[11px] text-muted">
        {change != null && (
          <span className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold ${up ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`} data-testid="kpi-change">
            {up ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}{change > 0 ? "+" : ""}{change}%
          </span>
        )}
        <span className="truncate">{hint}</span>
      </div>
    </Link>
  );
}
/** One line of «يحتاج انتباهك»: how urgent, what, and where to deal with it. */
interface Alert { kind: string; tone: "danger" | "warn" | "info"; text: string; meta?: string; href: string }
const TONE: Record<Alert["tone"], string> = { danger: "bg-red-50 text-red-800", warn: "bg-amber-50 text-amber-900", info: "bg-canvas text-ink" };
function Attention({ alerts }: { alerts: Alert[] }) {
  const [all, setAll] = useState(false);
  const order = { danger: 0, warn: 1, info: 2 };
  const list = [...alerts].sort((a, b) => order[a.tone] - order[b.tone]);
  const shown = all ? list : list.slice(0, 8);
  return (
    <div className="mb-4 rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]" data-testid="dash-attention">
      <div className="mb-3 flex items-center gap-2 text-sm font-bold">
        <span className="grid size-8 place-items-center rounded-lg bg-amber-50 text-amber-700"><AlertTriangle className="size-4" /></span>
        <span className="flex-1">يحتاج انتباهك</span>
        {list.length > 0 && <span className="rounded-full bg-canvas px-2 py-0.5 text-xs font-semibold tabular-nums">{list.length}</span>}
      </div>
      {list.length === 0 ? <p className="text-sm text-muted">لا شيء يحتاج انتباهك الآن — لا نواقص ولا متأخرات ولا مواد منتهية.</p> : (
        <ul className="grid gap-1.5 text-sm md:grid-cols-2">
          {shown.map((a, i) => (
            <li key={`${a.kind}-${i}`} data-kind={a.kind}>
              <Link href={a.href} className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 hover:ring-1 hover:ring-brand/40 ${TONE[a.tone]}`}>
                <span className="min-w-0 flex-1 truncate">{a.text}</span>{a.meta && <span className="shrink-0 text-xs tabular-nums opacity-80">{a.meta}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {list.length > 8 && <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 text-xs font-semibold text-brand-dark hover:underline">{all ? "عرض أقل" : `عرض الكل (${list.length})`}</button>}
    </div>
  );
}
const compact = (v: number) => (Math.abs(v) >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}K` : String(Math.round(v)));
const SHORTCUTS = [
  { href: "/station", label: "فاتورة جديدة", icon: Store },
  { href: "/accounts/reports?tab=sales", label: "التقارير", icon: FileBarChart },
  { href: "/accounts/reports?tab=debts", label: "الديون", icon: BarChart3 },
  { href: "/store", label: "المشتريات", icon: ShoppingCart },
  { href: "/station/letters/new", label: "كتاب تخويل", icon: FileSignature },
  { href: "/roster/attendance", label: "الحضور", icon: Users },
  { href: "/sync", label: "المزامنة", icon: RefreshCw },
];

/** «اللوحة العامة»: the day and the month at a glance, with what needs attention in every station on
 *  this device — sales, money in, debts, shortages, expiry, quotations, service, purchases, staff, letters. */
export default function GeneralBoard() {
  const read = useCallback(() => {
    const p = getPrefs();
    return {
      prefs: p,
      d: dashData(),
      month: monthCompare(),
      days: dailyNet(14),
      service: p.service ? serviceAlerts(p.serviceWarnDays) : null,
      needs: p.forecast ? forecast(p.forecastDays, p.forecastMinOrders).soon : [],
      rep: p.repOrders ? getQuotes().filter((q) => q.origin === "rep" && quoteState(q) === "open").sort((a, b) => b.created_at - a.created_at) : [],
      purchases: purchasesGlance(),
      smart: smartAlerts(),
      roster: rosterToday(),
      letters: lettersGlance(),
    };
  }, []);
  const [v, reload] = useLocal(read);
  if (!v) return null;
  const { prefs, d, month: m } = v;
  const extra = v;
  const on = (k: DashPart) => prefs.dashParts[k];
  // «يحتاج انتباهك»: what was spread over separate boxes, in one list, most urgent first.
  const alerts: Alert[] = [
    ...(prefs.credit ? d.debts.late.map(({ sale, due, days }) => ({ kind: "overdue", tone: "danger" as const, text: `فاتورة متأخرة ${saleRef(sale)} — ${sale.lab_name}`, meta: `${days} يوم · ${money(due.remaining)}`, href: `/station/invoice/${sale.id}` })) : []),
    ...(prefs.credit ? d.debts.overLimit.map((a) => ({ kind: "limit", tone: "danger" as const, text: `${a.lab.name} تجاوز حدّه الأعلى`, meta: money(a.balance), href: "/accounts/reports?tab=debts" })) : []),
    ...d.lowStock.map((i) => ({ kind: "low", tone: i.quantity <= 0 ? ("danger" as const) : ("warn" as const), text: `${i.quantity <= 0 ? "نفد" : "نقص"}: ${i.name}`, meta: `${i.quantity} / ${i.min_qty ?? 3}`, href: "/store/inventory" })),
    ...d.expiry.map((e) => ({ kind: "expiry", tone: e.days < 0 ? ("danger" as const) : ("warn" as const), text: `${e.days < 0 ? "منتهية" : "قرب الانتهاء"}: ${e.item}${e.lot ? ` · ${e.lot}` : ""}`, meta: `${e.qty} · ${e.days < 0 ? "انتهت" : `${e.days} يوم`}`, href: e.lot ? `/store/lots?q=${encodeURIComponent(e.lot)}` : "/store/inventory" })),
    ...(prefs.stocktake && d.stocktake.due ? [{ kind: "stocktake", tone: "warn" as const, text: "حان موعد الجرد", meta: d.stocktake.last ? `آخر جرد ${d.stocktake.last}` : "لم يُجرَ بعد", href: "/store/stocktake" }] : []),
    ...(extra.service ? [
      ...extra.service.open.map((x) => ({ kind: "ticket", tone: "danger" as const, text: `بلاغ عطل ${x.ticket_ref} — ${x.lab_name}`, meta: x.urgent ? "عاجل" : undefined, href: "/guide/service" })),
      ...extra.service.late.map(({ unit, next }) => ({ kind: "service", tone: "warn" as const, text: `صيانة متأخرة: ${unit.lab_name} · ${unit.model}`, meta: next, href: "/guide/service" })),
    ] : []),
    ...(prefs.quotes ? d.quotes.map((q) => ({ kind: "quote", tone: "info" as const, text: `عرض سعر مفتوح — ${q.lab_name}`, meta: `حتى ${q.valid_until}`, href: `/station?quote=${q.id}` })) : []),
    // «تنبيهات ذكية»: read from the sales themselves.
    ...extra.smart.stopped.map((x) => ({ kind: "stopped", tone: "warn" as const, text: `توقف عن الشراء: ${x.lab_name}`, meta: `آخر شراء قبل ${x.days} يوماً · عادةً كل ${x.every}`, href: `/station/statement/${x.lab_id}` })),
    ...extra.smart.underCost.map((x) => ({ kind: "underCost", tone: "warn" as const, text: `تُباع تحت الكلفة كثيراً: ${x.name}`, meta: `${x.n} مرات في 30 يوماً`, href: "/accounts/analysis" })),
    ...(prefs.credit ? extra.smart.nearLimit.map((x) => ({ kind: "nearLimit", tone: "info" as const, text: `${x.lab_name} قرب حدّه الأعلى`, meta: `${money(x.balance)} من ${money(x.limit)}`, href: `/station/statement/${x.lab_id}` })) : []),
    ...extra.rep.map((q) => ({ kind: "repOrders", tone: "info" as const, text: `طلب مندوب — ${q.lab_name}`, meta: q.rep ?? undefined, href: `/station?quote=${q.id}` })),
  ];
  if (!prefs.dashboard) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-6 text-sm text-muted">
        اللوحة العامة مطفأة. <Link href="/accounts/settings#board" className="text-brand-dark underline">شغّلها من الإعدادات</Link> أو افتح <Link href="/accounts/reports" className="text-brand-dark underline">التقارير</Link>.
      </div>
    );
  }
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 text-2xl font-bold"><LayoutDashboard className="size-6" /> اللوحة العامة</h1>
          <p className="mt-1 text-sm text-muted">{new Date().toLocaleDateString("ar-IQ-u-nu-latn", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} — اليوم والشهر وما يحتاج انتباهك في كل المحطات على هذا الجهاز.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={reload} data-testid="board-refresh" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas"><RefreshCw className="size-4" /> تحديث</button>
          <Link href="/accounts/settings#board" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas"><Settings className="size-4" /> ما يظهر هنا</Link>
        </div>
      </div>

      {on("attention") && <Attention alerts={alerts} />}
      {on("kpis") && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="dash-kpis">
          <Kpi label="صافي مبيعات الشهر" value={money(m.now.net)} change={m.change.net} hint={`مقابل ${money(m.before.net)} للفترة نفسها من الشهر السابق`} explain={HINTS.net} href="/accounts/reports?tab=sales" />
          <Kpi label="صافي أرباح الشهر" value={money(m.now.profit)} change={m.change.profit} hint={CURRENCY} explain={HINTS.profit} href="/accounts/reports?tab=sales" />
          <Kpi label="فواتير الشهر" value={String(m.now.invoices)} change={m.change.invoices} hint={`${m.from} ← ${m.to}`} explain={HINTS.invoices} href="/accounts/reports?tab=sales" />
          <Kpi label="الكتات المبيوعة" value={String(m.now.kits)} change={m.change.kits} hint="بعد المرتجعات" explain={HINTS.kits} href="/accounts/reports?tab=devices" />
        </div>
      )}
      {on("trend") && (
        <div className="mb-4 rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]" data-testid="dash-trend">
          <div className="mb-1 flex items-center gap-2 text-sm font-bold"><TrendingUp className="size-4 text-brand" /> صافي المبيعات — آخر 14 يوماً</div>
          <p className="mb-2 text-xs text-muted">{CURRENCY} · {v.days.reduce((a, x) => a + x.invoices, 0)} فاتورة · {money(v.days.reduce((a, x) => a + x.net, 0))} صافي</p>
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <LineChart id="days" data={v.days.map((x) => ({ label: x.date.slice(5), value: Math.max(0, x.net) }))} formatValue={compact} ariaLabel="صافي المبيعات لآخر 14 يوماً" />
            <table className="w-full text-sm">
              <thead className="text-right text-xs text-muted"><tr className="border-b border-line"><th className="py-1.5 font-medium">اليوم</th><th className="py-1.5 font-medium">الفواتير</th><th className="py-1.5 font-medium">الصافي</th><th className="py-1.5 font-medium">الربح</th></tr></thead>
              <tbody>
                {v.days.slice(-7).reverse().map((x) => (
                  <tr key={x.date} className="border-b border-line last:border-0">
                    <td className="py-1.5 tabular-nums text-muted">{x.date.slice(5)}</td>
                    <td className="py-1.5 tabular-nums">{x.invoices}</td>
                    <td className="py-1.5 font-semibold tabular-nums">{money(x.net)}</td>
                    <td className={`py-1.5 tabular-nums ${x.profit < 0 ? "text-red-600" : ""}`}>{money(x.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {on("today") && (
          <Box icon={TrendingUp} title="مبيعات اليوم" href="/station/sales" testId="dash-today">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Num label="الفواتير" value={String(d.today.count)} />
              <Num label="الكتات" value={String(d.today.kits)} />
              <Num label="الصافي" value={money(d.today.net)} hint={HINTS.net} />
              <Num label="الربح" value={money(d.today.profit)} tone={d.today.profit < 0 ? "text-red-600" : "text-brand-dark"} hint={HINTS.profit} />
            </div>
            {d.today.credit > 0 && <p className="mt-2 text-xs text-muted">منها آجل: <b className="tabular-nums">{money(d.today.credit)}</b> {CURRENCY}</p>}
          </Box>
        )}
        {on("collections") && prefs.credit && (
          <Box icon={Coins} title="مقبوضات اليوم" href="/station/receipts" testId="dash-collections">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Num label="فواتير نقدية" value={money(d.collections.cash)} />
              <Num label="سندات قبض" value={`${money(d.collections.payments)}`} />
              <Num label="مرتجع نقدي" value={money(d.collections.refunds)} tone={d.collections.refunds ? "text-red-600" : ""} />
              <Num label="صافي المقبوض" value={money(d.collections.total)} tone="text-brand-dark" hint={HINTS.collected} />
            </div>
          </Box>
        )}
        {on("debts") && prefs.credit && (
          <Box icon={Wallet} title="الديون والمتأخرات" href="/accounts/reports?tab=debts" testId="dash-debts">
            <div className="mb-2 grid grid-cols-3 gap-2">
              <Num label="مجموع الديون" value={money(d.debts.total)} hint={HINTS.debts} href="/accounts/reports?tab=debts" />
              <Num label="المتأخر" value={money(d.debts.overdue)} tone={d.debts.overdue ? "text-red-600" : ""} hint={HINTS.overdue} href="/accounts/reports?tab=debts" />
              <Num label="مختبرات مدينة" value={String(d.debts.labs)} href="/accounts/reports?tab=debts" />
            </div>
            {d.debts.late.length === 0 ? <p className="text-xs text-muted">لا فواتير متأخرة.</p> : (
              <ul className="flex flex-col gap-1 text-sm">
                {d.debts.late.map(({ sale, due, days }) => (
                  <li key={sale.id} className="flex items-center gap-2 rounded-lg bg-red-50/60 px-2 py-1">
                    <Link href={`/station/invoice/${sale.id}`} className="font-mono text-xs underline" dir="ltr">{saleRef(sale)}</Link>
                    <span className="flex-1 truncate">{sale.lab_name}</span><span className="text-xs text-red-700">{days} يوم</span><b className="tabular-nums">{money(due.remaining)}</b>
                  </li>
                ))}
              </ul>
            )}
            {d.debts.overLimit.length > 0 && <p className="mt-2 flex items-center gap-1 text-xs text-red-700"><AlertTriangle className="size-3.5" /> تجاوزت الحد الأعلى: {d.debts.overLimit.map((a) => a.lab.name).join("، ")}</p>}
          </Box>
        )}
        {on("lowStock") && (
          <Box icon={Boxes} title="النواقص" href="/store/inventory" testId="dash-low">
            {d.lowStock.length === 0 ? <p className="text-xs text-muted">لا نواقص.</p> : (
              <ul className="flex flex-col gap-1 text-sm">
                {d.lowStock.map((i) => <li key={i.id} className="flex justify-between rounded-lg bg-canvas px-2 py-1"><span className="truncate">{i.name}</span><b className={`tabular-nums ${i.quantity <= 0 ? "text-red-600" : "text-amber-700"}`}>{i.quantity} / {i.min_qty ?? 3}</b></li>)}
              </ul>
            )}
            {prefs.reorder && d.lowStock.length > 0 && <Link href="/store/reorder" className="mt-2 inline-block text-xs text-brand-dark underline">اقتراح الشراء</Link>}
          </Box>
        )}
        {on("expiry") && (
          <Box icon={CalendarClock} title={`قرب انتهاء الصلاحية (${prefs.expiryWarnDays} يوماً)`} href="/store/inventory" testId="dash-expiry">
            {d.expiry.length === 0 ? <p className="text-xs text-muted">لا مواد قريبة الانتهاء.</p> : (
              <ul className="flex flex-col gap-1 text-sm">
                {d.expiry.map((e) => <li key={`${e.item_id}-${e.lot}`} className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 ${e.days < 0 ? "bg-red-50" : "bg-amber-50/60"}`}><span className="truncate">{e.item}{e.lot ? ` · ${e.lot}` : ""}</span><span className="text-xs">{e.qty} · {e.days < 0 ? "منتهية" : `${e.days} يوم`}</span></li>)}
              </ul>
            )}
          </Box>
        )}
        {on("quotes") && prefs.quotes && (
          <Box icon={FileSignature} title="عروض الأسعار المفتوحة" href="/station/quotes" testId="dash-quotes">
            {d.quotes.length === 0 ? <p className="text-xs text-muted">لا عروض مفتوحة.</p> : (
              <ul className="flex flex-col gap-1 text-sm">
                {d.quotes.map((q) => <li key={q.id} className="flex items-center justify-between gap-2 rounded-lg bg-canvas px-2 py-1"><Link href={`/station?quote=${q.id}`} className="truncate underline">{q.lab_name}</Link><span className="text-xs text-muted">حتى {q.valid_until}</span><b className="tabular-nums">{money(q.net_total)}</b></li>)}
              </ul>
            )}
          </Box>
        )}
        {on("stocktake") && prefs.stocktake && (
          <Box icon={ClipboardCheck} title="الجرد" href="/store/stocktake" testId="dash-stocktake">
            <p className={`text-sm ${d.stocktake.due ? "font-semibold text-amber-700" : "text-muted"}`}>
              {d.stocktake.last ? `آخر جرد ${d.stocktake.last} (قبل ${d.stocktake.days} يوم)` : "لم يُجرَ جرد بعد"}{d.stocktake.due ? " — حان موعد الجرد" : ""}
            </p>
          </Box>
        )}
        {on("service") && prefs.service && extra.service && (
          <Box icon={Wrench} title="الصيانة والأعطال" href="/guide/service" testId="dash-service">
            <div className="mb-2 grid grid-cols-3 gap-2">
              <Num label="صيانة مستحقة" value={String(extra.service.due.length)} tone={extra.service.due.length ? "text-amber-700" : ""} />
              <Num label="متأخرة" value={String(extra.service.late.length)} tone={extra.service.late.length ? "text-red-600" : ""} />
              <Num label="بلاغات مفتوحة" value={String(extra.service.open.length)} tone={extra.service.open.length ? "text-red-600" : ""} />
            </div>
            <ul className="flex flex-col gap-1 text-sm">
              {extra.service.open.slice(0, 4).map((t) => <li key={t.id} className="flex gap-2 rounded-lg bg-red-50/60 px-2 py-1"><span className="font-mono text-xs" dir="ltr">{t.ticket_ref}</span><span className="flex-1 truncate">{t.lab_name}: {t.problem}</span>{t.urgent && <span className="text-[10px] text-red-700">عاجل</span>}</li>)}
              {extra.service.due.slice(0, 4).map(({ unit, next }) => <li key={unit.id} className="flex gap-2 rounded-lg bg-canvas px-2 py-1"><span className="flex-1 truncate">{unit.lab_name} · {unit.model}</span><span className="text-xs tabular-nums">{next}</span></li>)}
            </ul>
          </Box>
        )}
        {on("forecast") && prefs.forecast && (
          <Box icon={CalendarSearch} title={`مختبرات ستحتاج مواد (${prefs.forecastDays} يوم)`} href="/accounts/forecast" testId="dash-forecast">
            {extra.needs.length === 0 ? <p className="text-xs text-muted">لا توقعات قريبة.</p> : (
              <ul className="flex flex-col gap-1 text-sm">{extra.needs.slice(0, 6).map((n) => <li key={`${n.lab_id}-${n.item_id}`} className="flex gap-2 rounded-lg bg-canvas px-2 py-1"><span className="truncate font-medium">{n.lab_name}</span><span className="flex-1 truncate text-muted">{n.item_name} ({n.usual})</span><span className="text-xs tabular-nums">{n.next}</span></li>)}</ul>
            )}
          </Box>
        )}
        {on("repOrders") && prefs.repOrders && (
          <Box icon={Smartphone} title="طلبات المندوبين" href="/station/quotes?show=rep" testId="dash-rep">
            {extra.rep.length === 0 ? <p className="text-xs text-muted">لا طلبات تنتظر.</p> : (
              <ul className="flex flex-col gap-1 text-sm">{extra.rep.slice(0, 6).map((q) => <li key={q.id} className="flex items-center gap-2 rounded-lg bg-canvas px-2 py-1"><Link href={`/station?quote=${q.id}`} className="truncate underline">{q.lab_name}</Link><span className="flex-1 truncate text-xs text-muted">{q.rep ?? ""}</span><b className="tabular-nums">{money(q.net_total)}</b></li>)}</ul>
            )}
          </Box>
        )}
        {on("purchases") && extra.purchases.used && (
          <Box icon={Package} title="المشتريات والمورّدون" href="/store" testId="dash-purchases">
            <div className="mb-2 grid grid-cols-3 gap-2">
              <Num label="غير مدفوعة" value={money(extra.purchases.unpaid.total)} tone={extra.purchases.unpaid.total ? "text-amber-700" : ""} />
              <Num label="طلبات لم تصل" value={String(extra.purchases.ordered)} />
              <Num label="مشتريات الشهر" value={money(extra.purchases.month.total)} />
            </div>
            {extra.purchases.owed.length > 0 && (
              <ul className="flex flex-col gap-1 text-sm">{extra.purchases.owed.map((o) => <li key={o.name} className="flex justify-between rounded-lg bg-canvas px-2 py-1"><span className="truncate">{o.name}</span><b className="tabular-nums">{money(o.total)}</b></li>)}</ul>
            )}
          </Box>
        )}
        {on("roster") && extra.roster && (
          <Box icon={Users} title="الكادر اليوم" href="/roster/attendance" testId="dash-roster">
            <div className="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Num label="حاضر" value={String((extra.roster.count.present ?? 0) + (extra.roster.count.late ?? 0))} tone="text-brand-dark" />
              <Num label="متأخر" value={String(extra.roster.count.late ?? 0)} tone={extra.roster.count.late ? "text-amber-700" : ""} />
              <Num label="إجازة" value={String(extra.roster.count.leave ?? 0)} />
              <Num label="لم يحضر" value={String((extra.roster.count.absent ?? 0) + (extra.roster.count.pending ?? 0))} tone={extra.roster.count.absent ? "text-red-600" : ""} />
            </div>
            {extra.roster.absent.length > 0 ? <p className="text-xs text-muted">{STATUS_LABEL.pending}: {extra.roster.absent.join("، ")}</p> : <p className="text-xs text-muted">من {extra.roster.total} موظف.</p>}
          </Box>
        )}
        {on("letters") && extra.letters.used && (
          <Box icon={FileSignature} title="كتب التخويل" href="/station/letters" testId="dash-letters">
            <p className="mb-2 text-xs text-muted">هذا الشهر: <b className="tabular-nums">{extra.letters.month}</b> كتاب{extra.letters.cancelled ? ` (منها ${extra.letters.cancelled} ملغى)` : ""}</p>
            <ul className="flex flex-col gap-1 text-sm">{extra.letters.latest.map((l) => <li key={l.id} className={`flex items-center gap-2 rounded-lg bg-canvas px-2 py-1 ${l.cancelled ? "opacity-60" : ""}`}><Link href={`/station/letters/view/${l.id}`} className="font-mono text-xs underline" dir="ltr">{l.no}</Link><span className="flex-1 truncate">{l.to}</span><span className="text-xs text-muted tabular-nums">{l.date}</span></li>)}</ul>
          </Box>
        )}
        {on("topItems") && (
          <Box icon={TrendingUp} title="الأكثر مبيعاً هذا الشهر" testId="dash-top">
            {d.topItems.length === 0 ? <p className="text-xs text-muted">لا مبيعات هذا الشهر.</p> : (
              <ul className="flex flex-col gap-1 text-sm">{d.topItems.map((t) => <li key={t.name} className="flex justify-between rounded-lg bg-canvas px-2 py-1"><span className="truncate">{t.name}</span><span className="tabular-nums"><b>{t.qty}</b> · {money(t.net)}</span></li>)}</ul>
            )}
          </Box>
        )}
        {on("recent") && (
          <Box icon={ReceiptText} title="آخر الفواتير" href="/station/sales" testId="dash-recent">
            {d.recent.length === 0 ? <p className="text-xs text-muted">لا فواتير بعد.</p> : (
              <ul className="flex flex-col gap-1 text-sm">{d.recent.map((s) => <li key={s.id} className="flex items-center gap-2 rounded-lg bg-canvas px-2 py-1"><Link href={`/station/invoice/${s.id}`} className="font-mono text-xs underline" dir="ltr">{saleRef(s)}</Link><span className="flex-1 truncate">{s.lab_name}</span>{s.pay === "credit" && <span className="text-[10px] text-amber-700">آجل</span>}<b className="tabular-nums">{money(s.net_total)}</b></li>)}</ul>
            )}
          </Box>
        )}
      </div>

      {on("shortcuts") && (
        <div className="mt-5" data-testid="dash-shortcuts">
          <div className="mb-2 text-xs font-semibold text-muted">اختصارات</div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {SHORTCUTS.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} className="flex flex-col items-center gap-1.5 rounded-xl border border-line bg-surface p-3 text-center text-xs font-medium hover:border-brand/40 hover:bg-brand-light/30">
                <Icon className="size-5 text-brand" /> {label}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
