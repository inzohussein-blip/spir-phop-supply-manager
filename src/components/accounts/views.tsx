"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Building2, CheckCircle2, ShoppingBag } from "lucide-react";
import { Badge, Card, EmptyState, StatTile } from "@/components/ui/primitives";
import { field } from "@/components/ui/Modal";
import { HBarList } from "@/components/charts/HBarList";
import { ReportDoc } from "@/components/docs/ReportDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { StatsBoard } from "@/components/stats/StatsBoard";
import { financeReport, getDevices, getItems, getLabs, getReturns, getSales, getSettings, salesIn, salesReps, statsData } from "@/lib/supply/store";
import { getPurchases } from "@/lib/purchasing/store";
import { labAccounts, overdueInvoices } from "@/lib/supply/finance";
import { fillTemplate } from "@/lib/settings-shared";
import { useLocal } from "@/lib/supply/useLocal";
import { todayYmd, daysUntil } from "@/lib/local/util";
import { getAccountsPrefs, getStatsPrefs } from "@/lib/local/stationPrefs";
import type { Cell } from "@/lib/xlsx";
import { cn, money, CURRENCY } from "@/lib/utils";
import { HINTS, Hint } from "./period";

export type Sheets = { name: string; rows: Cell[][] }[];
/** Each tab hands the reports page what its «Excel» button saves. */
export type SetExport = (fn: () => Sheets) => void;
interface ViewProps { from: string; to: string; setExport?: SetExport }

/** A figure with its explanation (؟) — and, given a link, a way into its details. */
export function Figure({ label, value, hint, href, tone, testId }: { label: string; value: string; hint?: string; href?: string; tone?: string; testId?: string }) {
  const body = (
    <>
      <div className="flex items-center gap-1 text-xs text-muted">{label}{hint && <Hint text={hint} />}</div>
      <div className={cn("mt-1 text-xl font-bold tabular-nums", tone)}>{value}</div>
    </>
  );
  const cls = "block rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-card)]";
  return href ? <Link href={href} className={cn(cls, "hover:border-brand/40")} data-testid={testId}>{body}</Link> : <div className={cls} data-testid={testId}>{body}</div>;
}

// ── المبيعات والأرباح: the statement («كشف الحسابات») for the period, by lab or rep ──
export function ReportView({ from, to, setExport }: ViewProps) {
  const [prefs] = useState(getAccountsPrefs);
  const [lab, setLab] = useState("");
  const [rep, setRep] = useState("");
  const read = useCallback(() => {
    const s = getSettings();
    return { labs: getLabs(), reps: salesReps(), s: prefs.title ? { ...s, reportTitle: prefs.title } : s, data: financeReport(from, to, lab, rep) };
  }, [from, to, lab, rep, prefs.title]);
  const [v] = useLocal(read);
  useEffect(() => {
    if (!v) return;
    const t = v.data.totals;
    setExport?.(() => [
      { name: "الملخص", rows: [["من", from || "البداية"], ["إلى", to || "اليوم"], ["المختبر", v.data.labLabel], ["الفواتير", t.sales_count], ["الكتات", t.kits], ["الإجمالي", t.gross], ["الخصومات", t.discount], ["المجاني", t.free_value], ["المرتجعات", t.returns ?? 0], ["الصافي", t.net], ["الكلفة", t.cost], ["الربح", t.profit]] },
      { name: "حسب المختبر", rows: [["المختبر", "الفواتير", "الإجمالي", "الخصم", "المجاني", "الصافي", "الربح"], ...v.data.byLab.map((r) => [r.label, r.sales_count ?? 0, r.gross, r.discount, r.free_value, r.net, r.profit])] },
      { name: "الفواتير", rows: [["الفاتورة", "التفاصيل", "الإجمالي", "الخصم", "المجاني", "الصافي", "الربح"], ...v.data.sales.map((r) => [r.label, r.sub ?? "", r.gross, r.discount, r.free_value, r.net, r.profit])] },
    ]);
  }, [v, from, to, setExport]);
  if (!v) return null;
  const phone = v.labs.find((l) => l.id === lab)?.phone ?? null;
  const doc = `${v.s.reportTitle} (${from || "البداية"} — ${to || "اليوم"})`;
  return (
    <div>
      <div className="no-print mb-3 flex flex-wrap items-end gap-2">
        <label className="text-xs text-muted">المختبر
          <select value={lab} onChange={(e) => setLab(e.target.value)} className={`mt-1 ${field} w-52`} data-testid="accounts-lab">
            <option value="">كل المختبرات</option>
            {v.labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        {v.reps.length > 0 && (
          <label className="text-xs text-muted">المندوب
            <select value={rep} onChange={(e) => setRep(e.target.value)} className={`mt-1 ${field} w-44`} data-testid="accounts-rep">
              <option value="">كل المندوبين</option>
              {v.reps.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
        )}
        <div className="ms-auto">
          <DocActions fileName={`report-${from || "all"}-${to || todayYmd()}`} phone={phone} countryCode={v.s.countryCode} message={fillTemplate(v.s.shareMessage, { document: doc, company: v.s.companyName, lab: v.data.labLabel })} />
        </div>
      </div>
      <DocFrame><ReportDoc s={v.s} data={v.data} o={prefs} /></DocFrame>
    </div>
  );
}

// ── المختبرات: what each lab bought in the period, the active ones and the lapsed ──
export function LabsView({ from, to, setExport }: ViewProps) {
  const [prefs] = useState(getStatsPrefs);
  const read = useCallback(() => {
    const list = salesIn(from, to);
    const all = salesIn("", "");
    return getLabs()
      .map((l) => {
        const mine = list.filter((s) => s.lab_id === l.id);
        return {
          id: l.id, name: l.name, city: l.city ?? "", active: l.is_active, sales: mine.length,
          kits: mine.reduce((a, s) => a + s.lines.reduce((b, x) => b + x.qty, 0), 0),
          net: mine.reduce((a, s) => a + s.net_total, 0),
          profit: mine.reduce((a, s) => a + s.net_total - s.cost_total, 0),
          last: all.filter((s) => s.lab_id === l.id).map((s) => s.sale_date).sort().pop() ?? null,
        };
      })
      .filter((r) => !prefs.hideInactive || r.active)
      .map((r) => ({ ...r, lapsed: prefs.lapseDays > 0 && r.active && !!r.last && -daysUntil(r.last) > prefs.lapseDays }))
      .sort((a, b) => Number(b.active) - Number(a.active) || b.net - a.net);
  }, [from, to, prefs]);
  const [rows] = useLocal(read);
  useEffect(() => {
    if (rows) setExport?.(() => [{ name: "المختبرات", rows: [["المختبر", "العنوان", "الحالة", "الفواتير", "الكتات", "الصافي", "الربح", "آخر شراء"], ...rows.map((r) => [r.name, r.city, r.active ? "نشط" : "غير نشط", r.sales, r.kits, r.net, r.profit, r.last ?? ""])] }]);
  }, [rows, setExport]);
  if (!rows) return null;
  const active = rows.filter((r) => r.active);
  const buying = rows.filter((r) => r.sales > 0);
  return (
    <div>
      <h2 className="mb-3 text-base font-bold">إحصائية المختبرات الفعّالة</h2>
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <StatTile label="المختبرات الفعّالة" value={active.length} hint={`من ${rows.length} مختبر`} icon={<CheckCircle2 className="size-5" />} />
        <StatTile label="اشترت في الفترة" value={buying.length} icon={<ShoppingBag className="size-5" />} tone="neutral" />
        <StatTile label="نشطة بلا شراء" value={active.filter((r) => r.sales === 0).length} hint={prefs.lapseDays ? `منها ${rows.filter((r) => r.lapsed).length} منقطعة (أكثر من ${prefs.lapseDays} يوماً)` : "تستحق المتابعة"} icon={<Building2 className="size-5" />} tone="warn" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Card>
          <div className="mb-1 font-semibold">صافي المشتريات لكل مختبر</div>
          <p className="mb-4 text-xs text-muted">{CURRENCY}</p>
          <HBarList data={buying.slice(0, 10).map((r) => ({ label: r.name, value: r.net }))} format={money} empty="لا مبيعات في هذه الفترة" />
        </Card>
        <Card className="data-table p-0">
          {rows.length === 0 ? <EmptyState title="لا توجد مختبرات" hint="أضفها من «محطة البيع ← المختبرات»" /> : (
            <table className="text-sm" data-testid="labs-table">
              <thead className="border-b border-line text-right text-muted">
                <tr><th className="px-4 py-3 font-medium">المختبر</th><th className="px-4 py-3 font-medium">الحالة</th><th className="px-4 py-3 font-medium">الفواتير</th><th className="px-4 py-3 font-medium">الكتات</th><th className="px-4 py-3 font-medium">الصافي</th><th className="px-4 py-3 font-medium">الربح</th><th className="px-4 py-3 font-medium">آخر شراء</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-2.5 font-medium"><Link href={`/station/statement/${r.id}`} className="hover:text-brand-dark hover:underline" title="كشف حساب المختبر">{r.name}</Link>{r.city && <span className="block text-xs text-muted">{r.city}</span>}</td>
                    <td className="px-4 py-2.5"><Badge tone={r.active ? "brand" : "neutral"}>{r.active ? "نشط" : "غير نشط"}</Badge>{r.lapsed && <span className="ms-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800" data-testid="lab-lapsed">منقطع</span>}</td>
                    <td className="px-4 py-2.5 tabular-nums">{r.sales}</td>
                    <td className="px-4 py-2.5 tabular-nums">{r.kits}</td>
                    <td className="px-4 py-2.5 font-semibold tabular-nums">{money(r.net)}</td>
                    <td className={cn("px-4 py-2.5 tabular-nums", r.profit < 0 && "text-red-600")}>{money(r.profit)}</td>
                    <td className="px-4 py-2.5 text-muted">{r.last ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}

// ── الأجهزة والمواد: kits and profit per device and type, the months, the shortages ──
export function DevicesView({ from, to, setExport }: ViewProps) {
  const read = useCallback(() => statsData(from, todayYmd(), to), [from, to]);
  const [data] = useLocal(read);
  useEffect(() => {
    if (data) setExport?.(() => [
      { name: "الأجهزة", rows: [["الجهاز", "النوع", "الكتات", "الربح"], ...data.byDevice.map((d) => [d.label, d.sub ?? "", d.kits, d.profit])] },
      { name: "أنواع الأجهزة", rows: [["النوع", "الكتات", "الربح"], ...data.byKind.map((d) => [d.label, d.kits, d.profit])] },
      { name: "الأشهر", rows: [["الشهر", "الصافي", "الربح"], ...data.months.map((m) => [m.m, m.net, m.profit])] },
    ]);
  }, [data, setExport]);
  if (!data) return null;
  return <StatsBoard data={data} posHref={(id) => `/station?lab=${id}`} inventoryHref="/store/inventory" />;
}

// ── الديون: what each lab owes, the overdue part, the late invoices ──
export function DebtsView({ setExport }: { setExport?: SetExport }) {
  const read = useCallback(() => ({ accounts: labAccounts().filter((a) => Math.round(a.balance) !== 0).sort((a, b) => b.balance - a.balance), late: overdueInvoices() }), []);
  const [v] = useLocal(read);
  useEffect(() => {
    if (v) setExport?.(() => [
      { name: "الديون", rows: [["المختبر", "الرصيد", "المتأخر"], ...v.accounts.map((a) => [a.lab.name, a.balance, a.overdue])] },
      { name: "الفواتير المتأخرة", rows: [["الفاتورة", "المختبر", "الاستحقاق", "أيام التأخر", "المتبقي"], ...v.late.map((x) => [x.sale.sale_ref ?? String(x.sale.sale_no), x.sale.lab_name, x.sale.due_date ?? "", x.days, x.due.remaining])] },
    ]);
  }, [v, setExport]);
  if (!v) return null;
  const owed = v.accounts.filter((a) => a.balance > 0);
  const total = owed.reduce((a, x) => a + x.balance, 0), overdue = owed.reduce((a, x) => a + x.overdue, 0);
  return (
    <div data-testid="debts-view">
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Figure label="مجموع الديون" value={money(total)} hint={HINTS.debts} testId="debts-total" />
        <Figure label="المتأخر" value={money(overdue)} hint={HINTS.overdue} tone={overdue ? "text-red-600" : undefined} />
        <Figure label="مختبرات مدينة" value={String(owed.length)} />
      </div>
      <Card className="data-table p-0">
        {v.accounts.length === 0 ? <EmptyState title="لا ديون" hint="كل المختبرات مسدّدة" /> : (
          <table className="text-sm" data-testid="debts-table">
            <thead className="border-b border-line text-right text-muted"><tr><th className="px-4 py-3 font-medium">المختبر</th><th className="px-4 py-3 font-medium">الرصيد</th><th className="px-4 py-3 font-medium">المتأخر</th><th className="px-4 py-3 font-medium" /></tr></thead>
            <tbody>
              {v.accounts.map((a) => (
                <tr key={a.lab.id} data-lab={a.lab.name} className="border-b border-line last:border-0">
                  <td className="px-4 py-2.5 font-medium">{a.lab.name}</td>
                  <td className={cn("px-4 py-2.5 font-semibold tabular-nums", a.balance < 0 && "text-emerald-700")}>{money(a.balance)}{a.balance < 0 && <span className="ms-1 text-[11px] font-normal">(له)</span>}</td>
                  <td className={cn("px-4 py-2.5 tabular-nums", a.overdue > 0 && "text-red-600")}>{a.overdue ? money(a.overdue) : "—"}</td>
                  <td className="px-4 py-2.5 text-end"><Link href={`/station/statement/${a.lab.id}`} className="text-xs text-brand-dark underline">كشف حساب</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

// ── المخزون والمشتريات: bought against sold month by month, owed to suppliers, stock by device ──
export function StockView({ setExport }: { setExport?: SetExport }) {
  const [year, setYear] = useState(() => todayYmd().slice(0, 4));
  const read = useCallback(() => {
    const purchases = getPurchases().filter((p) => !p.ordered);
    const sales = getSales().filter((s) => s.status === "done" && !s.deleted_at);
    const live = new Set(sales.map((s) => s.id));
    const rets = getReturns().filter((r) => live.has(r.sale_id));
    const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
    const rows = months.map((m) => {
      const bought = purchases.filter((p) => p.date.startsWith(m)).reduce((a, p) => a + Number(p.total || 0), 0);
      const sold = sales.filter((s) => s.sale_date.startsWith(m));
      // Items given back come off the month they were returned in (as in the reports and the board).
      const back = rets.filter((r) => r.date.startsWith(m));
      const net = sold.reduce((a, s) => a + s.net_total, 0) - back.reduce((a, r) => a + r.total, 0);
      const cost = sold.reduce((a, s) => a + s.cost_total, 0) - back.reduce((a, r) => a + r.cost_total, 0);
      return { m, bought, net, cost, profit: net - cost };
    });
    const owed = new Map<string, { name: string; total: number; n: number }>();
    for (const p of getPurchases()) if (!p.paid && !p.ordered) { // an order not received yet is not owed
      const k = p.supplierName || "بلا مورّد";
      const o = owed.get(k) ?? { name: k, total: 0, n: 0 };
      o.total += Number(p.total || 0); o.n++; owed.set(k, o);
    }
    const dn = new Map(getDevices().map((d) => [d.id, d.name]));
    const byDev = new Map<string, { name: string; value: number; qty: number; items: number }>();
    for (const i of getItems().filter((x) => x.is_active && x.quantity > 0)) {
      const k = dn.get(i.deviceId ?? "") ?? "بلا جهاز";
      const o = byDev.get(k) ?? { name: k, value: 0, qty: 0, items: 0 };
      o.value += i.quantity * i.cost; o.qty += i.quantity; o.items++; byDev.set(k, o);
    }
    const years = [...new Set([...purchases.map((p) => p.date.slice(0, 4)), ...sales.map((s) => s.sale_date.slice(0, 4)), todayYmd().slice(0, 4)])].sort().reverse();
    return { rows, owed: [...owed.values()].sort((a, b) => b.total - a.total), devices: [...byDev.values()].sort((a, b) => b.value - a.value), years };
  }, [year]);
  const [v] = useLocal(read);
  useEffect(() => {
    if (v) setExport?.(() => [
      { name: `شهراً بشهر ${year}`, rows: [["الشهر", "المشتريات", "المبيعات", "كلفة المباع", "مجمل الربح"], ...v.rows.map((r) => [r.m, r.bought, r.net, r.cost, r.profit])] },
      { name: "ما للموردين", rows: [["المورّد", "العمليات", "المبلغ"], ...v.owed.map((o) => [o.name, o.n, o.total])] },
      { name: "المخزن لكل جهاز", rows: [["الجهاز", "المواد", "الكمية", "القيمة"], ...v.devices.map((d) => [d.name, d.items, d.qty, d.value])] },
    ]);
  }, [v, year, setExport]);
  if (!v) return null;
  const sum = (k: "bought" | "net" | "cost" | "profit") => v.rows.reduce((a, r) => a + r[k], 0);
  const stock = v.devices.reduce((a, d) => a + d.value, 0);
  const owed = v.owed.reduce((a, o) => a + o.total, 0);
  return (
    <div data-testid="accounts-stock">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="flex-1 text-xs text-muted">ملخّص من «المشتريات والمخزن» و«محطة البيع» لسنة كاملة — التفاصيل والإدخال في <Link href="/store" className="text-brand-dark underline">محطة المشتريات والمخزن</Link>.</p>
        <select value={year} onChange={(e) => setYear(e.target.value)} aria-label="السنة" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm">{v.years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
      </div>
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label={`المشتريات ${year}`} value={<span data-testid="acc-bought">{money(sum("bought"))}</span>} tone="warn" />
        <StatTile label={`المبيعات ${year}`} value={money(sum("net"))} tone="brand" hint={`ربح ${money(sum("profit"))}`} />
        <StatTile label="المستحق للموردين" value={<span data-testid="acc-owed">{money(owed)}</span>} tone={owed ? "danger" : "neutral"} hint={`${v.owed.reduce((a, o) => a + o.n, 0)} عملية غير مدفوعة`} />
        <StatTile label="قيمة المخزن بالكلفة" value={<span data-testid="acc-stock">{money(stock)}</span>} tone="neutral" />
      </div>
      <Card className="data-table mb-4 p-0">
        <div className="px-4 pt-3 font-semibold">شهراً بشهر</div>
        <table className="text-sm" data-testid="acc-months">
          <thead><tr><th>الشهر</th><th>المشتريات</th><th>المبيعات</th><th>كلفة المباع</th><th>مجمل الربح</th></tr></thead>
          <tbody>{v.rows.map((r) => <tr key={r.m}><td className="tabular-nums" dir="ltr">{r.m}</td><td className="tabular-nums">{money(r.bought)}</td><td className="tabular-nums">{money(r.net)}</td><td className="tabular-nums">{money(r.cost)}</td><td className={`tabular-nums font-semibold ${r.profit < 0 ? "text-red-600" : ""}`}>{money(r.profit)}</td></tr>)}</tbody>
        </table>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="data-table p-0">
          <div className="flex items-center px-4 pt-3 font-semibold">ما للموردين (غير مدفوع)<Link href="/store" className="ms-auto text-xs font-normal text-brand-dark hover:underline">المشتريات</Link></div>
          <table className="text-sm" data-testid="acc-owed-list">
            <thead><tr><th>المورّد</th><th>العمليات</th><th>المبلغ</th></tr></thead>
            <tbody>{v.owed.length === 0 ? <tr><td colSpan={3} className="py-6 text-center text-muted">لا شيء غير مدفوع</td></tr> : v.owed.map((o) => <tr key={o.name} data-supplier={o.name}><td>{o.name}</td><td className="tabular-nums">{o.n}</td><td className="tabular-nums font-semibold">{money(o.total)}</td></tr>)}</tbody>
          </table>
        </Card>
        <Card className="data-table p-0">
          <div className="flex items-center px-4 pt-3 font-semibold">المخزن لكل جهاز<Link href="/store/inventory" className="ms-auto text-xs font-normal text-brand-dark hover:underline">المخزن</Link></div>
          <table className="text-sm" data-testid="acc-devices">
            <thead><tr><th>الجهاز</th><th>المواد</th><th>الكمية</th><th>القيمة</th></tr></thead>
            <tbody>{v.devices.length === 0 ? <tr><td colSpan={4} className="py-6 text-center text-muted">المخزن فارغ</td></tr> : v.devices.map((d) => <tr key={d.name} data-device={d.name}><td>{d.name}</td><td className="tabular-nums">{d.items}</td><td className="tabular-nums">{d.qty}</td><td className="tabular-nums font-semibold">{money(d.value)}</td></tr>)}</tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
