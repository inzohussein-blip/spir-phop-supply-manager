import Link from "next/link";
import { AlertTriangle, Wallet } from "lucide-react";
import { Card, PageHeader, StatTile } from "@/components/ui/primitives";
import { labAccounts } from "@/lib/panel/finance";
import { PayButton, LabAccountFields } from "@/components/panel/MoneyControls";
import { money, CURRENCY } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** «الديون والتحصيل»: what each lab owes, the late invoices, receipts and statements. */
export default async function DebtsPage() {
  const all = await labAccounts();
  const owing = all.filter((a) => a.balance !== 0 || a.credits.length || a.opening);
  const late = all.flatMap((a) => a.credits.filter((c) => c.late).map((c) => ({ ...c, lab: a }))).sort((x, y) => y.days_late - x.days_late);
  const total = owing.reduce((s, a) => s + Math.max(0, a.balance), 0);
  const overdue = owing.reduce((s, a) => s + a.overdue, 0);
  return (
    <div>
      <PageHeader title="الديون والتحصيل" subtitle="رصيد كل مختبر من فواتيره الآجلة وسندات القبض، والفواتير المتأخرة عن موعد سدادها" />
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <StatTile label="مجموع الديون" value={`${money(total)} ${CURRENCY}`} icon={<Wallet className="size-5" />} />
        <StatTile label="المتأخر" value={`${money(overdue)} ${CURRENCY}`} icon={<AlertTriangle className="size-5" />} tone="warn" />
        <StatTile label="مختبرات مدينة" value={owing.filter((a) => a.balance > 0).length} icon={<Wallet className="size-5" />} tone="neutral" />
      </div>
      {late.length > 0 && (
        <Card className="mb-4">
          <div className="mb-2 flex items-center gap-2 font-semibold text-red-700"><AlertTriangle className="size-4" /> الفواتير المتأخرة</div>
          <ul className="flex flex-col gap-1 text-sm" data-testid="overdue-list">
            {late.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-red-50/60 px-3 py-1.5">
                <Link href={`/sales/${c.id}`} className="font-mono text-xs underline">{c.sale_no}</Link>
                <span className="flex-1">{c.lab.name}</span>
                <span className="text-xs text-red-700">متأخرة {c.days_late} يوم (استحقت {c.due_date})</span>
                <b className="tabular-nums">{money(c.remaining)}</b>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card className="data-table p-0">
        <table className="text-sm" data-testid="debts-list">
          <thead><tr><th>المختبر</th><th>رصيد سابق / الحد الأعلى</th><th>الفواتير الآجلة</th><th>المدفوع</th><th>الرصيد</th><th /></tr></thead>
          <tbody>
            {owing.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-muted">لا ديون — الفواتير الآجلة تظهر هنا</td></tr>}
            {owing.map((a) => (
              <tr key={a.id} data-lab={a.name}>
                <td className="font-medium">{a.name}{a.limit > 0 && a.balance > a.limit && <span className="ms-1 rounded bg-red-600 px-1 text-[10px] text-white">تجاوز الحد</span>}</td>
                <td><LabAccountFields id={a.id} opening={a.opening} limit={a.limit} /></td>
                <td className="tabular-nums">{money(a.invoices)}</td>
                <td className="tabular-nums">{money(a.paid)}</td>
                <td className={`font-bold tabular-nums ${a.balance > 0 ? "text-red-700" : ""}`} data-testid="debt-balance">{money(a.balance)}</td>
                <td><div className="flex flex-wrap gap-1"><PayButton labId={a.id} labName={a.name} /><Link href={`/statement/${a.id}`} className="inline-flex items-center rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-canvas">كشف حساب</Link></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
