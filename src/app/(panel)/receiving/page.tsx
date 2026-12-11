import { Card, PageHeader } from "@/components/ui/primitives";
import { query } from "@/lib/db";
import { ensurePanel } from "@/lib/panel/schema";
import { getPanelPrefs } from "@/lib/panel/prefs";
import { lotsInStock } from "@/lib/panel/stock";
import { getCurrentUser } from "@/lib/auth/current-user";
import { ReceiveForm, DeleteReceiptButton, DisposeLotButton } from "@/components/panel/StockControls";
import Link from "next/link";
import { money } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** «الاستلام والدفعات»: stock in from suppliers (weighted cost, batch, expiry) and the batches in stock. */
export default async function ReceivingPage() {
  await ensurePanel();
  const [items, receipts, lots, prefs, user, suppliers] = await Promise.all([
    query<{ id: string; name: string; cost: number; price: number }>(`select id, name, cost::float, price::float from items where is_active order by name`),
    query<{ id: string; receipt_no: number; receipt_date: string; supplier: string | null; ref: string | null; item_name: string; qty: number; unit_cost: number; lot: string | null; expiry: string | null }>(
      `select r.id, r.receipt_no, r.receipt_date, r.supplier, r.ref, r.item_name, r.qty, r.unit_cost::float, l.lot, l.expiry
         from stock_receipts r left join item_lots l on l.id = r.lot_id order by r.created_at desc limit 200`),
    lotsInStock(),
    getPanelPrefs(),
    getCurrentUser(),
    query<{ name: string }>(`select name from suppliers where is_active order by name`),
  ]);
  return (
    <div>
      <PageHeader title="الاستلام والدفعات" subtitle="ما يصل من المورّدين يدخل المخزن بكلفة متوسطة مرجّحة، برقم دفعة وتاريخ انتهاء — والبيع يأخذ من الأقرب انتهاءً أولاً. المورّد المسجّل في «المورّدون» يُضاف الاستلام إلى كشف حسابه" />
      <Card className="mb-4"><div className="mb-2 font-semibold">استلام من مورّد</div><ReceiveForm items={items} suppliers={suppliers.map((x) => x.name)} policy={{ suggestMargin: prefs.suggestMargin, defaultMargin: prefs.defaultMargin, belowCostPolicy: prefs.belowCostPolicy }} /></Card>
      <Card className="data-table mb-4 p-0">
        <div className="px-4 pt-3 font-semibold">الدفعات في المخزن</div>
        <table className="text-sm" data-testid="lots-list">
          <thead><tr><th>المادة</th><th>الدفعة</th><th>الانتهاء</th><th>الرصيد</th><th /></tr></thead>
          <tbody>
            {lots.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-muted">لا دفعات بعد</td></tr>}
            {lots.map((l) => (
              <tr key={l.id} data-lot={l.lot} className={l.days != null && l.days < 0 ? "bg-red-50" : l.days != null && l.days <= prefs.expiryWarnDays ? "bg-amber-50/60" : ""}>
                <td>{l.item_name}</td><td className="font-mono text-xs" dir="ltr"><Link href={`/lots?q=${encodeURIComponent(l.lot)}`} className="hover:underline" title="تتبّع اللوت">{l.lot}</Link></td>
                <td className="tabular-nums">{l.expiry ?? "—"}{l.days != null && l.days <= prefs.expiryWarnDays && <span className="ms-1 text-xs">{l.days < 0 ? "منتهية" : `بعد ${l.days} يوم`}</span>}</td>
                <td className="tabular-nums font-semibold">{l.balance}</td>
                <td><DisposeLotButton id={l.id} lot={l.lot} balance={l.balance} expired={l.days != null && l.days < 0} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card className="data-table p-0">
        <div className="px-4 pt-3 font-semibold">سجل الاستلام</div>
        <table className="text-sm" data-testid="receipts-list">
          <thead><tr><th>الرقم</th><th>التاريخ</th><th>المورّد</th><th>المادة</th><th>الكمية</th><th>الكلفة</th><th>الدفعة</th><th /></tr></thead>
          <tbody>
            {receipts.length === 0 && <tr><td colSpan={8} className="py-6 text-center text-muted">لا استلام بعد</td></tr>}
            {receipts.map((r) => (
              <tr key={r.id}>
                <td className="font-mono text-xs">{r.receipt_no}</td><td className="tabular-nums text-muted">{r.receipt_date}</td>
                <td>{r.supplier ?? "—"}{r.ref ? <div className="text-xs text-muted">{r.ref}</div> : null}</td>
                <td>{r.item_name}</td><td className="tabular-nums">{r.qty}</td><td className="tabular-nums">{money(r.unit_cost)}</td>
                <td className="font-mono text-xs" dir="ltr">{r.lot ?? "—"}{r.expiry ? ` · ${r.expiry}` : ""}</td>
                <td>{user?.role === "admin" && <DeleteReceiptButton id={r.id} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
