import Link from "next/link";
import { ChevronRight, ChevronLeft, Wallet, ArrowDownCircle, ArrowUpCircle, Scale, Lock } from "lucide-react";
import { PageHeader, Card, StatTile, Badge } from "@/components/ui/primitives";
import { PrintButton } from "@/components/PrintButton";
import { CloseDayForm, DeleteExpenseButton, ExpenseForm, ReopenDayButton } from "@/components/panel/CashTools";
import { getCurrentUser } from "@/lib/auth/current-user";
import { money, cn, today, CURRENCY } from "@/lib/utils";
import { dayIn, dayOut, closingOf, monthDays, periodCosts, sum, cashOf, addDays, addMonths, monthEnd, isDay, isMonth, METHOD_LABEL, EXPENSE_CATEGORIES } from "@/lib/panel/cash";

export const dynamic = "force-dynamic";
/** An amount for a tile: the number large, the currency small beside it. */
const iqd = (n: number) => <>{money(n)} <span className="text-sm font-normal text-muted">{CURRENCY}</span></>;

/** «الصندوق اليومي» (after spir-lab-manager): what came in and went out on a day, its closing (the cash
 *  counted in the drawer against the records), and the month around it. */
export default async function CashboxPage(props: { searchParams: Promise<{ d?: string; m?: string }> }) {
  const sp = await props.searchParams;
  const now = today();
  const day = isDay(sp.d) && sp.d! <= now ? sp.d! : now;
  const month = isMonth(sp.m) ? sp.m! : day.slice(0, 7);
  const [ins, outs, closing, days, costs, user] = await Promise.all([dayIn(day), dayOut(day), closingOf(day), monthDays(month), periodCosts(`${month}-01`, monthEnd(month)), getCurrentUser()]);
  const inTotal = sum(ins), outTotal = sum(outs);
  const expected = cashOf(ins) - cashOf(outs);
  const byMethod = (m: string) => sum(ins.filter((r) => r.method === m));
  const monthIn = days.reduce((a, d) => a + d.cash_in + d.other_in, 0);
  const monthOut = days.reduce((a, d) => a + d.cash_out + d.other_out, 0);
  const diffDays = days.filter((d) => d.counted != null && d.counted !== d.expected).length;

  return (
    <div data-testid="cashbox">
      <PageHeader title="الصندوق اليومي" subtitle="الداخل والمصروف لكل يوم، وإغلاق الصندوق بالمعدود، وملخص الشهر" action={<div className="no-print"><PrintButton /></div>} />

      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        <Link href={`/cashbox?d=${addDays(day, -1)}`} className="grid size-9 place-items-center rounded-lg border border-line bg-surface hover:bg-canvas" aria-label="اليوم السابق"><ChevronRight className="size-4" /></Link>
        <form className="flex items-center gap-2">
          <input type="date" name="d" defaultValue={day} max={now} aria-label="اليوم" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm" />
          <button className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas">عرض</button>
        </form>
        {day < now && <Link href={`/cashbox?d=${addDays(day, 1)}`} className="grid size-9 place-items-center rounded-lg border border-line bg-surface hover:bg-canvas" aria-label="اليوم التالي"><ChevronLeft className="size-4" /></Link>}
        {day !== now && <Link href="/cashbox" className="text-sm text-brand-dark hover:underline">اليوم</Link>}
        <span className="ms-auto" data-testid="cashbox-state">{closing ? <Badge tone="brand"><Lock className="me-1 size-3" /> مغلق</Badge> : <Badge tone="warn">مفتوح</Badge>}</span>
      </div>

      <div className="mb-1 hidden text-lg font-bold print:block">الصندوق اليومي — <span dir="ltr">{day}</span></div>
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="cashbox-tiles">
        <StatTile label="الداخل" value={iqd(inTotal)} tone="brand" icon={<ArrowDownCircle className="size-5" />}
          hint={["cash", "transfer", "cheque"].filter((m) => byMethod(m)).map((m) => `${METHOD_LABEL[m]} ${money(byMethod(m))}`).join(" · ") || "لا شيء بعد"} />
        <StatTile label="المصروف" value={iqd(outTotal)} tone="danger" icon={<ArrowUpCircle className="size-5" />} hint={`${outs.length} بند`} />
        <StatTile label="صافي اليوم" value={iqd(inTotal - outTotal)} tone={inTotal - outTotal < 0 ? "danger" : "neutral"} icon={<Scale className="size-5" />} />
        <StatTile label="المتوقع في الصندوق (نقداً)" value={<span data-testid="cashbox-expected">{iqd(expected)}</span>} tone="neutral" icon={<Wallet className="size-5" />} hint="النقد الداخل − النقد الخارج" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-0">
          <div className="border-b border-line px-5 py-3 font-semibold">الداخل ({ins.length})</div>
          {ins.length === 0 ? <p className="px-5 py-6 text-center text-sm text-muted">لا مقبوضات في هذا اليوم.</p> : (
            <table className="w-full text-sm" data-testid="cashbox-in">
              <tbody>
                {ins.map((r, i) => (
                  <tr key={i} className="border-b border-line last:border-0">
                    <td className="px-5 py-2"><Link href={r.href} className="font-medium hover:underline">{r.lab}</Link>
                      <div className="text-[11px] text-muted">{r.kind === "sale" ? `فاتورة نقدية ${r.ref}` : r.ref}</div></td>
                    <td className="px-3 py-2 text-xs text-muted">{METHOD_LABEL[r.method] ?? r.method}</td>
                    <td className="px-5 py-2 text-left font-semibold tabular-nums">{money(r.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card className="p-0">
          <div className="border-b border-line px-5 py-3 font-semibold">المصروف ({outs.length})</div>
          {outs.length > 0 && (
            <table className="w-full text-sm" data-testid="cashbox-out">
              <tbody>
                {outs.map((e) => (
                  <tr key={e.kind + e.id} className="border-b border-line">
                    <td className="px-5 py-2 font-medium">{e.href ? <Link href={e.href} className="hover:underline">{e.title}</Link> : e.title}{e.category && <span className="ms-2 text-[11px] text-muted">{e.category}</span>}</td>
                    <td className="px-3 py-2 text-xs text-muted">{METHOD_LABEL[e.method] ?? e.method}</td>
                    <td className="px-3 py-2 text-left font-semibold tabular-nums">{money(e.amount)}</td>
                    <td className="no-print px-2 py-2">{e.kind === "expense" && !closing && <DeleteExpenseButton id={e.id} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!closing && <div className="no-print p-4"><ExpenseForm day={day} categories={EXPENSE_CATEGORIES} /></div>}
        </Card>
      </div>

      <Card className="mt-4">
        <div className="mb-2 flex items-center gap-2 font-semibold"><Lock className="size-4 text-brand-dark" /> إغلاق الصندوق</div>
        {closing ? (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm" data-testid="cashbox-closed">
            <span>المتوقع: <b className="tabular-nums">{money(closing.expected)}</b></span>
            <span>المعدود: <b className="tabular-nums">{money(closing.counted)}</b></span>
            <span>الفرق: <b data-testid="cashbox-diff" className={cn("tabular-nums", closing.counted - closing.expected < 0 ? "text-red-600" : closing.counted - closing.expected > 0 ? "text-amber-600" : "text-brand-dark")}>{money(closing.counted - closing.expected)}</b></span>
            {closing.notes && <span className="text-muted">{closing.notes}</span>}
            {closing.closed_by_name && <span className="text-xs text-muted">أغلقه {closing.closed_by_name}</span>}
            {user?.role === "admin" && <span className="no-print ms-auto"><ReopenDayButton day={day} /></span>}
          </div>
        ) : <div className="no-print"><CloseDayForm day={day} expected={expected} /></div>}
      </Card>

      <div className="mt-8 mb-3 flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold">ملخص الشهر</h2>
        <div className="no-print ms-auto flex items-center gap-1">
          <Link href={`/cashbox?d=${day}&m=${addMonths(month, -1)}`} className="grid size-8 place-items-center rounded-lg border border-line bg-surface hover:bg-canvas" aria-label="الشهر السابق"><ChevronRight className="size-4" /></Link>
          <span className="px-2 font-semibold tabular-nums" dir="ltr">{month}</span>
          {month < now.slice(0, 7) && <Link href={`/cashbox?d=${day}&m=${addMonths(month, 1)}`} className="grid size-8 place-items-center rounded-lg border border-line bg-surface hover:bg-canvas" aria-label="الشهر التالي"><ChevronLeft className="size-4" /></Link>}
        </div>
      </div>
      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="cashbox-month">
        <StatTile label="الداخل" value={iqd(monthIn)} tone="brand" />
        <StatTile label="المصروف (مع المرتجعات النقدية)" value={iqd(monthOut)} tone="danger" hint={costs.byCat.slice(0, 3).map((c) => `${c.category} ${money(c.amount)}`).join(" · ") || undefined} />
        <StatTile label="المشتريات (الاستلام بالكلفة)" value={iqd(costs.purchases)} tone="warn" hint={`${costs.purchaseCount} استلام`} />
        <StatTile label="أيام بفرق في الإغلاق" value={String(diffDays)} tone={diffDays ? "warn" : "neutral"} />
      </div>
      <Card className="p-0">
        {days.length === 0 ? <p className="px-5 py-6 text-center text-sm text-muted">لا حركة في هذا الشهر.</p> : (
          <table className="w-full text-sm" data-testid="cashbox-days">
            <thead className="border-b border-line text-right text-muted">
              <tr><th className="px-5 py-2.5 font-medium">اليوم</th><th className="px-3 py-2.5 font-medium">الداخل</th><th className="px-3 py-2.5 font-medium">المصروف</th><th className="px-3 py-2.5 font-medium">الصافي</th><th className="px-5 py-2.5 font-medium">الإغلاق</th></tr>
            </thead>
            <tbody>
              {days.map((d) => {
                const dIn = d.cash_in + d.other_in, dOut = d.cash_out + d.other_out;
                const diff = d.counted != null && d.expected != null ? d.counted - d.expected : null;
                return (
                  <tr key={d.day} className={cn("border-b border-line last:border-0", d.day === day && "bg-brand-light/40")}>
                    <td className="px-5 py-2"><Link href={`/cashbox?d=${d.day}&m=${month}`} className="font-medium tabular-nums hover:underline" dir="ltr">{d.day}</Link></td>
                    <td className="px-3 py-2 tabular-nums">{money(dIn)}</td>
                    <td className="px-3 py-2 tabular-nums">{money(dOut)}</td>
                    <td className="px-3 py-2 font-semibold tabular-nums">{money(dIn - dOut)}</td>
                    <td className="px-5 py-2 text-xs">{diff == null ? <span className="text-muted">مفتوح</span> : diff === 0 ? <span className="text-brand-dark">مطابق</span> : <span className={diff < 0 ? "text-red-600" : "text-amber-600"}>فرق {money(diff)}</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
      <p className="no-print mt-3 text-xs text-muted">
        الداخل = الفواتير النقدية + دفعات المختبرات (سندات القبض). المصروف = <Link href="/expenses" className="text-brand-dark hover:underline">المصروفات</Link> + المرتجعات المدفوعة نقداً. المتوقع في الصندوق يحسب النقد فقط (الحوالات والصكوك لا تدخل الصندوق).
      </p>
    </div>
  );
}
