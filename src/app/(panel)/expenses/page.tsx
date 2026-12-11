import Link from "next/link";
import { ChevronLeft, ChevronRight, Receipt } from "lucide-react";
import { PageHeader, Card, StatTile } from "@/components/ui/primitives";
import { PrintButton } from "@/components/PrintButton";
import { DeleteExpenseButton, ExpenseForm } from "@/components/panel/CashTools";
import { query } from "@/lib/db";
import { ensurePanel } from "@/lib/panel/schema";
import { addMonths, isMonth, monthEnd, periodCosts, METHOD_LABEL, EXPENSE_CATEGORIES } from "@/lib/panel/cash";
import { money, today, CURRENCY } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** «المصروفات»: a month's expenses by category (rent, salaries, transport, customs…), recorded here or
 *  from the cash box; they come off the profit in «الأرباح والخسائر». */
export default async function ExpensesPage(props: { searchParams: Promise<{ m?: string; c?: string }> }) {
  const sp = await props.searchParams;
  const now = today();
  const month = isMonth(sp.m) ? sp.m! : now.slice(0, 7);
  const cat = String(sp.c ?? "").slice(0, 60);
  await ensurePanel();
  const [rows, costs, cats] = await Promise.all([
    query<{ id: string; spent_on: string; title: string; category: string | null; method: string; amount: number; note: string | null; closed: boolean; by: string | null }>(
      `select e.id, e.spent_on::text, e.title, e.category, e.method, e.amount::float, e.note,
              exists (select 1 from cash_closings c where c.day = e.spent_on) as closed, u.full_name as by
         from expenses e left join app_users u on u.id = e.created_by
        where e.spent_on between $1 and $2 and ($3 = '' or coalesce(nullif(e.category, ''), 'أخرى') = $3)
        order by e.spent_on desc, e.created_at desc`, [`${month}-01`, monthEnd(month), cat]),
    periodCosts(`${month}-01`, monthEnd(month)),
    query<{ category: string }>(`select distinct category from expenses where category is not null and category <> '' order by 1`),
  ]);
  const categories = [...new Set([...EXPENSE_CATEGORIES, ...cats.map((c) => c.category)])];
  const total = rows.reduce((a, r) => a + r.amount, 0);
  return (
    <div data-testid="expenses">
      <PageHeader title="المصروفات" subtitle="رواتب، إيجار، نقل وتوصيل، كمارك… — تُطرح من الربح في «الأرباح والخسائر»، والنقدية منها تخرج من الصندوق اليومي" action={<div className="no-print"><PrintButton /></div>} />
      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        <Link href={`/expenses?m=${addMonths(month, -1)}`} className="grid size-9 place-items-center rounded-lg border border-line bg-surface hover:bg-canvas" aria-label="الشهر السابق"><ChevronRight className="size-4" /></Link>
        <span className="px-2 font-semibold tabular-nums" dir="ltr">{month}</span>
        {month < now.slice(0, 7) && <Link href={`/expenses?m=${addMonths(month, 1)}`} className="grid size-9 place-items-center rounded-lg border border-line bg-surface hover:bg-canvas" aria-label="الشهر التالي"><ChevronLeft className="size-4" /></Link>}
        <div className="ms-auto flex flex-wrap gap-1" data-testid="expense-cats">
          <Link href={`/expenses?m=${month}`} className={`rounded-full border px-3 py-1 text-xs ${!cat ? "border-brand bg-brand text-white" : "border-line hover:bg-canvas"}`}>الكل</Link>
          {costs.byCat.map((c) => (
            <Link key={c.category} href={`/expenses?m=${month}&c=${encodeURIComponent(c.category)}`} className={`rounded-full border px-3 py-1 text-xs ${cat === c.category ? "border-brand bg-brand text-white" : "border-line hover:bg-canvas"}`}>{c.category} · {money(c.amount)}</Link>
          ))}
        </div>
      </div>
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <StatTile label={cat ? `مصروفات «${cat}»` : "مصروفات الشهر"} value={<span data-testid="expenses-total">{money(total)} <span className="text-sm font-normal text-muted">{CURRENCY}</span></span>} tone="danger" icon={<Receipt className="size-5" />} hint={`${rows.length} بند`} />
        <StatTile label="الأكبر" value={costs.byCat[0] ? costs.byCat[0].category : "—"} tone="neutral" hint={costs.byCat[0] ? `${money(costs.byCat[0].amount)} ${CURRENCY}` : undefined} />
        <StatTile label="المشتريات بالكلفة" value={<>{money(costs.purchases)} <span className="text-sm font-normal text-muted">{CURRENCY}</span></>} tone="warn" hint="من «الاستلام والدفعات» — للمقارنة" />
      </div>
      <Card className="no-print mb-4"><ExpenseForm day={month === now.slice(0, 7) ? now : monthEnd(month)} categories={categories} withDate /></Card>
      <Card className="data-table p-0">
        <table className="text-sm" data-testid="expenses-list">
          <thead><tr><th>التاريخ</th><th>البيان</th><th>التصنيف</th><th>الدفع</th><th>المبلغ</th><th>سجّله</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-muted">لا مصروفات في هذا الشهر</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} data-expense={r.title}>
                <td className="tabular-nums text-muted"><Link href={`/cashbox?d=${r.spent_on}`} className="hover:underline" dir="ltr">{r.spent_on}</Link></td>
                <td>{r.title}{r.note && <div className="text-[11px] text-muted">{r.note}</div>}</td>
                <td className="text-xs">{r.category || "أخرى"}</td>
                <td className="text-xs text-muted">{METHOD_LABEL[r.method] ?? r.method}</td>
                <td className="font-semibold tabular-nums">{money(r.amount)}</td>
                <td className="text-xs text-muted">{r.by ?? "—"}</td>
                <td className="no-print">{r.closed ? <span className="text-[11px] text-muted" title="صندوق هذا اليوم مغلق">مغلق</span> : <DeleteExpenseButton id={r.id} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
