import Link from "next/link";
import { Card, PageHeader } from "@/components/ui/primitives";
import { getSettings } from "@/lib/settings";
import { getPanelPrefs } from "@/lib/panel/prefs";
import { reorderList } from "@/lib/panel/stock";
import { query } from "@/lib/db";
import { TableDoc } from "@/components/docs/TableDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { MinQtyInput } from "@/components/panel/StockControls";
import { fillTemplate } from "@/lib/settings-shared";
import { today } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** «اقتراح الشراء»: items to order (at their level, or not lasting the cover days) and a purchase order. */
export default async function ReorderPage() {
  const prefs = await getPanelPrefs();
  const [list, s, levels] = await Promise.all([
    reorderList(prefs.reorderCoverDays),
    getSettings(),
    query<{ id: string; name: string; quantity: number; min_qty: number | null }>(`select id, name, quantity, min_qty from items where is_active order by name`),
  ]);
  return (
    <div>
      <PageHeader title="اقتراح الشراء" subtitle={`المنتجات التي وصلت حدّها الأدنى أو لن تكفي ${prefs.reorderCoverDays} يوماً بمعدّل بيع آخر 90 يوماً — الكمية المقترحة تغطي هذه المدة مع الحد الأدنى`} />
      {list.length === 0 ? <Card className="mb-4"><p className="text-sm text-muted">لا منتجات تحتاج طلباً الآن.</p></Card> : (
        <>
          <div className="no-print mb-3 flex flex-wrap items-center justify-end gap-2">
            <Link href="/purchase-orders/new?from=reorder" className="rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white" data-testid="reorder-to-po">إنشاء أمر شراء من الاقتراح</Link>
            <DocActions fileName={`purchase-order-${today()}`} phone={null} countryCode={s.countryCode} message={fillTemplate(s.shareMessage, { document: "طلب شراء", company: s.companyName, lab: "" })} />
          </div>
          <DocFrame>
            <TableDoc
              s={s}
              title="طلب شراء"
              meta={[["التاريخ", today()], ["عدد المنتجات", String(list.length)]]}
              cols={[{ key: "n", label: "#", width: 28 }, { key: "item", label: "المنتج" }, { key: "stock", label: "الرصيد", align: "center" }, { key: "min", label: "الحد الأدنى", align: "center" }, { key: "qty", label: "الكمية المطلوبة", align: "center" }, { key: "cost", label: "الكلفة التقديرية", money: true }]}
              rows={list.map((r, i) => ({ n: i + 1, item: <>{r.name}{r.device ? <div style={{ fontSize: "0.82em", color: "#6b7280" }}>{r.device}</div> : null}</>, stock: r.quantity, min: r.min, qty: r.suggest, cost: Math.round(r.suggest * r.cost) }))}
              totals={[["الكلفة التقديرية", list.reduce((a, r) => a + Math.round(r.suggest * r.cost), 0), "strong"]]}
            />
          </DocFrame>
        </>
      )}
      <Card className="data-table no-print mt-4 p-0">
        <div className="px-4 pt-3 font-semibold">الحد الأدنى لكل منتج</div>
        <table className="text-sm" data-testid="min-levels">
          <thead><tr><th>المنتج</th><th>الرصيد</th><th>الحد الأدنى</th></tr></thead>
          <tbody>{levels.map((l) => <tr key={l.id} data-item={l.name}><td>{l.name}</td><td className="tabular-nums">{l.quantity}</td><td><MinQtyInput id={l.id} name={l.name} value={l.min_qty} /></td></tr>)}</tbody>
        </table>
      </Card>
    </div>
  );
}
