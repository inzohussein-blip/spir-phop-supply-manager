import Link from "next/link";
import { Coins, Tag, Snail, AlertTriangle } from "lucide-react";
import { PageHeader, Card, StatTile } from "@/components/ui/primitives";
import { PrintButton } from "@/components/PrintButton";
import { stockValue } from "@/lib/panel/cash";
import { money, today, CURRENCY } from "@/lib/utils";

export const dynamic = "force-dynamic";
/** An amount for a tile: the number large, the currency small beside it. */
const iqd = (n: number) => <>{money(n)} <span className="text-sm font-normal text-muted">{CURRENCY}</span></>;

/** «تقييم المخزون» (after spir-lab-manager's stock balance): quantity × cost per item, by device, the
 *  value at list price beside it, and the items that have not sold for a while (money held in stock). */
export default async function StockValuePage(props: { searchParams: Promise<{ slow?: string }> }) {
  const sp = await props.searchParams;
  const slowDays = [30, 60, 90, 180, 365].includes(Number(sp.slow)) ? Number(sp.slow) : 90;
  const v = await stockValue(slowDays);
  const soon = (d: string | null) => !!d && d <= new Date(Date.parse(`${today()}T00:00:00Z`) + 60 * 86_400_000).toISOString().slice(0, 10);
  return (
    <div data-testid="stock-value">
      <PageHeader title="تقييم المخزون" subtitle="قيمة المخزن بسعر الكلفة (الكمية × الكلفة)، وقيمته بسعر البيع، والمنتجات الراكدة" action={<div className="no-print"><PrintButton /></div>} />
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="stock-value-tiles">
        <StatTile label="قيمة المخزون بالكلفة" value={<span data-testid="stock-value-total">{iqd(v.total)}</span>} tone="brand" icon={<Coins className="size-5" />} hint={`${v.items.filter((i) => i.qty > 0).length} منتج في المخزن`} />
        <StatTile label="قيمته بسعر البيع" value={iqd(v.totalSale)} tone="neutral" icon={<Tag className="size-5" />} hint={v.total ? `ربح متوقع ${money(v.totalSale - v.total)}` : undefined} />
        <StatTile label={`راكد (لم يُبع ${slowDays} يوماً)`} value={iqd(v.slowValue)} tone={v.slow.length ? "warn" : "neutral"} icon={<Snail className="size-5" />} hint={`${v.slow.length} منتج`} />
        <StatTile label="أرصدة سالبة" value={String(v.negative)} tone={v.negative ? "danger" : "neutral"} icon={<AlertTriangle className="size-5" />} hint={v.negative ? "راجعها في الجرد" : "لا شيء"} />
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Card className="data-table p-0">
          <div className="px-4 pt-3 font-semibold">حسب القسم</div>
          <table className="text-sm" data-testid="stock-value-devices">
            <thead><tr><th>القسم</th><th>الكمية</th><th>القيمة</th><th>النسبة</th></tr></thead>
            <tbody>
              {v.devices.map((d) => (
                <tr key={d.device}><td>{d.device}<div className="text-[11px] text-muted">{d.n} منتج</div></td><td className="tabular-nums">{d.qty}</td><td className="font-semibold tabular-nums">{money(d.value)}</td><td className="tabular-nums text-muted">{v.total ? `${Math.round((d.value / v.total) * 100)}%` : "—"}</td></tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card className="data-table p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
            <span className="font-semibold">كل المنتجات</span>
            <form className="no-print flex items-center gap-1 text-xs text-muted">الراكد بعد
              <select name="slow" defaultValue={slowDays} aria-label="أيام الركود" className="rounded-md border border-line bg-surface px-2 py-1 text-xs">
                {[30, 60, 90, 180, 365].map((d) => <option key={d} value={d}>{d} يوم</option>)}
              </select>
              <button className="rounded-md border border-line px-2 py-1">تطبيق</button>
            </form>
          </div>
          <table className="text-sm" data-testid="stock-value-items">
            <thead><tr><th>المنتج</th><th>الرصيد</th><th>الكلفة</th><th>القيمة</th><th>آخر بيع</th><th>أقرب انتهاء</th></tr></thead>
            <tbody>
              {v.items.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-muted">لا منتجات — أضفها من «المخزن والمنتجات»</td></tr>}
              {v.items.map((i) => (
                <tr key={i.id} data-item={i.name}>
                  <td><Link href={`/inventory?q=${encodeURIComponent(i.name)}`} className="font-medium hover:underline">{i.name}</Link><div className="text-[11px] text-muted">{i.device ?? "—"}</div></td>
                  <td className={`tabular-nums ${i.qty < 0 ? "text-red-600" : ""}`}>{i.qty} <span className="text-[11px] text-muted">{i.unit}</span></td>
                  <td className="tabular-nums text-muted">{money(i.cost)}</td>
                  <td className="font-semibold tabular-nums">{money(i.value)}</td>
                  <td className="text-xs tabular-nums">{i.last_sold ?? "—"}{i.slow && <span className="ms-1 rounded-full bg-amber-50 px-1.5 text-[10px] font-semibold text-amber-700" data-testid="slow">راكد</span>}</td>
                  <td className={`text-xs tabular-nums ${soon(i.next_expiry) ? "font-semibold text-red-600" : "text-muted"}`}>{i.next_expiry ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
