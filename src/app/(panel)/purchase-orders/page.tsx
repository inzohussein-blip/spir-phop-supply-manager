import Link from "next/link";
import { Plus, ShoppingBasket } from "lucide-react";
import { PageHeader, Card, Badge } from "@/components/ui/primitives";
import { purchaseOrders, PO_STATUS } from "@/lib/panel/purchasing";
import { money, today } from "@/lib/utils";

export const dynamic = "force-dynamic";
const FILTERS: [string, string][] = [["open", "المفتوحة"], ["", "الكل"], ["draft", "مسودة"], ["sent", "أُرسل"], ["partial", "جزئي"], ["received", "مستلم"], ["cancelled", "ملغى"]];

/** «أوامر الشراء» (after spir-lab-manager): drafted from «اقتراح الشراء» or by hand, sent to the
 *  supplier, received in full or in part into stock. */
export default async function PurchaseOrdersPage(props: { searchParams: Promise<{ s?: string }> }) {
  const sp = await props.searchParams;
  const st = sp.s === undefined ? "open" : FILTERS.some(([k]) => k === sp.s) ? sp.s : "open";
  const rows = await purchaseOrders({ status: st });
  const now = today();
  return (
    <div data-testid="purchase-orders">
      <PageHeader title="أوامر الشراء" subtitle="من «اقتراح الشراء» أو يدوياً ← تُرسل للمورّد (طباعة أو واتساب) ← تُستلم كلياً أو جزئياً إلى المخزن بالدفعة والانتهاء"
        action={<div className="flex gap-2">
          <Link href="/purchase-orders/new?from=reorder" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas" data-testid="po-from-reorder"><ShoppingBasket className="size-4" /> من اقتراح الشراء</Link>
          <Link href="/purchase-orders/new" className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white" data-testid="po-new"><Plus className="size-4" /> أمر جديد</Link>
        </div>} />
      <div className="mb-3 flex flex-wrap gap-1">
        {FILTERS.map(([k, label]) => (
          <Link key={k || "all"} href={`/purchase-orders?s=${k}`} className={`rounded-full border px-3 py-1 text-xs ${st === k ? "border-brand bg-brand text-white" : "border-line hover:bg-canvas"}`}>{label}</Link>
        ))}
      </div>
      <Card className="data-table p-0">
        <table className="text-sm" data-testid="po-list">
          <thead><tr><th>الرقم</th><th>المورّد</th><th>التاريخ</th><th>الوصول المتوقع</th><th>المنتجات</th><th>المستلم</th><th>الإجمالي</th><th>الحالة</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-muted">لا أوامر هنا</td></tr>}
            {rows.map((o) => {
              const late = o.expected_date && o.expected_date < now && ["sent", "partial"].includes(o.status);
              return (
                <tr key={o.id} data-po={o.po_no}>
                  <td><Link href={`/purchase-orders/${o.id}`} className="font-mono font-medium hover:underline">PO-{o.po_no}</Link></td>
                  <td>{o.supplier_id ? <Link href={`/suppliers/${o.supplier_id}`} className="hover:underline">{o.supplier_name}</Link> : <span className="text-muted">{o.supplier_name ?? "—"}</span>}</td>
                  <td className="tabular-nums text-muted">{o.order_date}</td>
                  <td className={`tabular-nums ${late ? "font-semibold text-red-600" : "text-muted"}`}>{o.expected_date ?? "—"}{late ? " · متأخر" : ""}</td>
                  <td className="tabular-nums">{o.lines}</td>
                  <td className="tabular-nums">{o.received}/{o.qty}</td>
                  <td className="tabular-nums">{money(o.total)}</td>
                  <td><Badge tone={PO_STATUS[o.status]?.tone}>{PO_STATUS[o.status]?.label ?? o.status}</Badge></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
