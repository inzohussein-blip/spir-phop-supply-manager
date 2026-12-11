import Link from "next/link";
import { LayoutDashboard, TrendingUp, Coins, Wallet, Boxes, CalendarClock, FileText, ClipboardCheck, Wrench, ReceiptText, AlertTriangle } from "lucide-react";
import { PageHeader } from "@/components/ui/primitives";
import { query, queryOne } from "@/lib/db";
import { ensurePanel } from "@/lib/panel/schema";
import { getPanelPrefs } from "@/lib/panel/prefs";
import { labAccounts } from "@/lib/panel/finance";
import { expiringLots, lastCount, reorderList } from "@/lib/panel/stock";
import { serviceAlerts } from "@/lib/panel/service";
import { money, today } from "@/lib/utils";

export const dynamic = "force-dynamic";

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
const Num = ({ label, value, tone }: { label: string; value: string; tone?: string }) => (
  <div className="rounded-xl bg-canvas px-3 py-2"><div className="text-[11px] text-muted">{label}</div><div className={`text-lg font-bold tabular-nums ${tone ?? ""}`}>{value}</div></div>
);

/** «اللوحة العامة» (the local stations' name for it): the day at a glance — sales, money in, debts, shortages, expiry, quotations, stocktake, service. */
export default async function TodayPage() {
  await ensurePanel();
  const day = today();
  const prefs = await getPanelPrefs();
  const [sales, cash, pays, refunds, accts, expiry, reorder, count, quotes, service, recent, top] = await Promise.all([
    queryOne<{ n: number; net: number; profit: number; credit: number; kits: number }>(
      `select count(*)::int as n, coalesce(sum(net_total), 0)::float as net, coalesce(sum(net_total - cost_total), 0)::float as profit,
              coalesce(sum(net_total) filter (where pay = 'credit'), 0)::float as credit,
              coalesce((select sum(si.qty) from sale_items si join sales s2 on s2.id = si.sale_id where s2.status = 'done' and s2.sale_date = $1), 0)::int as kits
         from sales where status = 'done' and sale_date = $1`, [day]),
    queryOne<{ v: number }>(`select coalesce(sum(net_total), 0)::float as v from sales where status = 'done' and pay = 'cash' and sale_date = $1`, [day]),
    queryOne<{ v: number }>(`select coalesce(sum(amount), 0)::float as v from payments where pay_date = $1`, [day]),
    queryOne<{ v: number }>(`select coalesce(sum(total), 0)::float as v from sale_returns where refund = 'cash' and return_date = $1`, [day]),
    labAccounts(),
    expiringLots(prefs.expiryWarnDays),
    reorderList(prefs.reorderCoverDays),
    lastCount(),
    query<{ id: string; quote_no: number; lab_name: string; valid_until: string; net_total: number }>(
      `select id, quote_no, lab_name, valid_until, net_total::float from quotes where status = 'open' and valid_until >= $1 order by valid_until limit 6`, [day]),
    serviceAlerts(prefs.serviceWarnDays),
    query<{ id: string; sale_no: number; lab_name: string; net_total: number; pay: string }>(
      `select id, sale_no, lab_name, net_total::float, pay from sales where status = 'done' order by created_at desc limit 6`),
    query<{ name: string; qty: number; net: number }>(
      `select si.item_name as name, sum(si.qty)::int as qty, sum(si.line_total)::float as net from sale_items si join sales s on s.id = si.sale_id
        where s.status = 'done' and s.sale_date >= date_trunc('month', current_date) group by 1 order by qty desc limit 6`),
  ]);
  const late = accts.flatMap((a) => a.credits.filter((c) => c.late).map((c) => ({ ...c, lab: a.name }))).sort((a, b) => b.days_late - a.days_late);
  const debt = accts.reduce((s, a) => s + Math.max(0, a.balance), 0);
  const overLimit = accts.filter((a) => a.limit > 0 && a.balance > a.limit);
  const due = prefs.stocktakeEveryDays > 0 && (!count || count.days >= prefs.stocktakeEveryDays);
  return (
    <div>
      <PageHeader title="اللوحة العامة" subtitle={`${day} — اليوم وما يحتاج انتباهك`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Box icon={TrendingUp} title="مبيعات اليوم" href="/sales" testId="today-sales">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Num label="الفواتير" value={String(sales?.n ?? 0)} /><Num label="الكتات" value={String(sales?.kits ?? 0)} />
            <Num label="الصافي" value={money(sales?.net ?? 0)} /><Num label="الربح" value={money(sales?.profit ?? 0)} tone={(sales?.profit ?? 0) < 0 ? "text-red-600" : "text-brand-dark"} />
          </div>
          {(sales?.credit ?? 0) > 0 && <p className="mt-2 text-xs text-muted">منها آجل: <b className="tabular-nums">{money(sales!.credit)}</b></p>}
        </Box>
        <Box icon={Coins} title="مقبوضات اليوم" href="/debts" testId="today-cash">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Num label="فواتير نقدية" value={money(cash?.v ?? 0)} /><Num label="سندات قبض" value={money(pays?.v ?? 0)} />
            <Num label="مرتجع نقدي" value={money(refunds?.v ?? 0)} tone={refunds?.v ? "text-red-600" : ""} />
            <Num label="صافي المقبوض" value={money((cash?.v ?? 0) + (pays?.v ?? 0) - (refunds?.v ?? 0))} tone="text-brand-dark" />
          </div>
        </Box>
        <Box icon={Wallet} title="الديون والمتأخرات" href="/debts" testId="today-debts">
          <div className="mb-2 grid grid-cols-2 gap-2"><Num label="مجموع الديون" value={money(debt)} /><Num label="فواتير متأخرة" value={String(late.length)} tone={late.length ? "text-red-600" : ""} /></div>
          <ul className="flex flex-col gap-1 text-sm">{late.slice(0, 5).map((c) => <li key={c.id} className="flex gap-2 rounded-lg bg-red-50/60 px-2 py-1"><Link href={`/sales/${c.id}`} className="font-mono text-xs underline">{c.sale_no}</Link><span className="flex-1 truncate">{c.lab}</span><span className="text-xs text-red-700">{c.days_late} يوم</span><b className="tabular-nums">{money(c.remaining)}</b></li>)}</ul>
          {overLimit.length > 0 && <p className="mt-2 flex items-center gap-1 text-xs text-red-700"><AlertTriangle className="size-3.5" /> تجاوزت الحد الأعلى: {overLimit.map((a) => a.name).join("، ")}</p>}
        </Box>
        <Box icon={Boxes} title="النواقص واقتراح الشراء" href="/reorder" testId="today-low">
          {reorder.length === 0 ? <p className="text-xs text-muted">لا نواقص.</p> : <ul className="flex flex-col gap-1 text-sm">{reorder.slice(0, 6).map((r) => <li key={r.id} className="flex justify-between rounded-lg bg-canvas px-2 py-1"><span className="truncate">{r.name}</span><span className="tabular-nums"><b className={r.quantity <= 0 ? "text-red-600" : "text-amber-700"}>{r.quantity}</b> / {r.min} · اطلب {r.suggest}</span></li>)}</ul>}
        </Box>
        <Box icon={CalendarClock} title={`قرب انتهاء الصلاحية (${prefs.expiryWarnDays} يوماً)`} href="/receiving" testId="today-expiry">
          {expiry.length === 0 ? <p className="text-xs text-muted">لا دفعات قريبة الانتهاء.</p> : <ul className="flex flex-col gap-1 text-sm">{expiry.slice(0, 8).map((l) => <li key={l.id} className={`flex justify-between gap-2 rounded-lg px-2 py-1 ${l.days! < 0 ? "bg-red-50" : "bg-amber-50/60"}`}><span className="truncate">{l.item_name} · {l.lot}</span><span className="text-xs">{l.balance} · {l.days! < 0 ? "منتهية" : `${l.days} يوم`}</span></li>)}{expiry.length > 8 && <li className="text-xs text-muted" data-testid="today-expiry-more">و{expiry.length - 8} دفعات أخرى</li>}</ul>}
        </Box>
        <Box icon={FileText} title="عروض الأسعار المفتوحة" href="/quotes" testId="today-quotes">
          {quotes.length === 0 ? <p className="text-xs text-muted">لا عروض مفتوحة.</p> : <ul className="flex flex-col gap-1 text-sm">{quotes.map((q) => <li key={q.id} className="flex justify-between gap-2 rounded-lg bg-canvas px-2 py-1"><Link href={`/quotes/${q.id}`} className="truncate underline">{q.lab_name}</Link><span className="text-xs text-muted">حتى {q.valid_until}</span><b className="tabular-nums">{money(q.net_total)}</b></li>)}</ul>}
        </Box>
        <Box icon={ClipboardCheck} title="الجرد" href="/stocktake" testId="today-count">
          <p className={`text-sm ${due ? "font-semibold text-amber-700" : "text-muted"}`}>{count ? `آخر جرد ${count.date} (قبل ${count.days} يوم)` : "لم يُجرَ جرد بعد"}{due ? " — حان موعد الجرد" : ""}</p>
        </Box>
        <Box icon={Wrench} title="الصيانة والأعطال" href="/service" testId="today-service">
          <div className="mb-2 grid grid-cols-3 gap-2"><Num label="صيانة مستحقة" value={String(service.due.length)} tone={service.due.length ? "text-amber-700" : ""} /><Num label="متأخرة" value={String(service.late.length)} tone={service.late.length ? "text-red-600" : ""} /><Num label="بلاغات مفتوحة" value={String(service.open.length)} tone={service.open.length ? "text-red-600" : ""} /></div>
          <ul className="flex flex-col gap-1 text-sm">{service.open.slice(0, 4).map((t) => <li key={t.id} className="flex gap-2 rounded-lg bg-red-50/60 px-2 py-1"><span className="font-mono text-xs">T{t.ticket_no}</span><span className="flex-1 truncate">{t.lab_name}: {t.problem}</span></li>)}</ul>
        </Box>
        <Box icon={TrendingUp} title="الأكثر مبيعاً هذا الشهر" href="/analysis" testId="today-top">
          {top.length === 0 ? <p className="text-xs text-muted">لا مبيعات هذا الشهر.</p> : <ul className="flex flex-col gap-1 text-sm">{top.map((t) => <li key={t.name} className="flex justify-between rounded-lg bg-canvas px-2 py-1"><span className="truncate">{t.name}</span><span className="tabular-nums"><b>{t.qty}</b> · {money(t.net)}</span></li>)}</ul>}
        </Box>
        <Box icon={ReceiptText} title="آخر الفواتير" href="/sales" testId="today-recent">
          <ul className="flex flex-col gap-1 text-sm">{recent.map((s) => <li key={s.id} className="flex items-center gap-2 rounded-lg bg-canvas px-2 py-1"><Link href={`/sales/${s.id}`} className="font-mono text-xs underline">#{s.sale_no}</Link><span className="flex-1 truncate">{s.lab_name}</span>{s.pay === "credit" && <span className="text-[10px] text-amber-700">آجل</span>}<b className="tabular-nums">{money(s.net_total)}</b></li>)}</ul>
        </Box>
      </div>
      <p className="mt-4 text-xs text-muted"><LayoutDashboard className="inline size-3.5" /> التفاصيل في «التقارير المتقدمة» و«تقرير الحسابات».</p>
    </div>
  );
}
