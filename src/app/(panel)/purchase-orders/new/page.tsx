import { PageHeader, Card } from "@/components/ui/primitives";
import { PoForm } from "@/components/panel/PurchasingTools";
import { query } from "@/lib/db";
import { ensurePanel } from "@/lib/panel/schema";
import { getPanelPrefs } from "@/lib/panel/prefs";
import { reorderList } from "@/lib/panel/stock";

export const dynamic = "force-dynamic";

/** A new purchase order — by hand, or with «اقتراح الشراء»'s items and quantities already in. */
export default async function NewPurchaseOrderPage(props: { searchParams: Promise<{ from?: string; supplier?: string }> }) {
  const sp = await props.searchParams;
  await ensurePanel();
  const [suppliers, items] = await Promise.all([
    query<{ id: string; name: string }>(`select id, name from suppliers where is_active order by name`),
    query<{ id: string; name: string; cost: number; quantity: number }>(`select id, name, cost::float, quantity from items where is_active order by name`),
  ]);
  const fromReorder = sp.from === "reorder";
  const lines = fromReorder ? (await reorderList((await getPanelPrefs()).reorderCoverDays)).map((r) => ({ item_id: r.id, qty: r.suggest, unit_cost: r.cost })) : [];
  const supplier = suppliers.some((s) => s.id === sp.supplier) ? sp.supplier! : null;
  return (
    <div>
      <PageHeader title="أمر شراء جديد" subtitle={fromReorder ? `من «اقتراح الشراء»: ${lines.length} منتج بالكمية المقترحة — عدّل أو احذف ما تريد قبل الحفظ` : "اختر المورّد والمنتجات والكميات؛ يُحفظ مسودة ثم يُرسل للمورّد"} />
      <Card><PoForm suppliers={suppliers} items={items} initial={{ supplier_id: supplier, lines }} /></Card>
    </div>
  );
}
