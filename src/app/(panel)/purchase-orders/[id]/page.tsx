import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader, Card, Badge } from "@/components/ui/primitives";
import { TableDoc } from "@/components/docs/TableDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { PoForm, PoReceiveForm, PoStatusButtons } from "@/components/panel/PurchasingTools";
import { purchaseOrder, PO_STATUS } from "@/lib/panel/purchasing";
import { query } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { fillTemplate } from "@/lib/settings-shared";

export const dynamic = "force-dynamic";

/** A purchase order: the sheet for the supplier (print / PDF / WhatsApp), its status, receiving it. */
export default async function PurchaseOrderPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const data = await purchaseOrder(id);
  if (!data) notFound();
  const { po, lines, supplier, receipts } = data;
  const s = await getSettings();
  const st = PO_STATUS[po.status];
  const open = lines.map((l) => ({ id: l.id, item_name: l.item_name, left: Math.max(0, l.qty - l.received_qty), unit_cost: l.unit_cost })).filter((l) => l.left > 0);
  const canReceive = po.status === "sent" || po.status === "partial" || po.status === "draft";
  const edit = po.status === "draft" ? await Promise.all([
    query<{ id: string; name: string }>(`select id, name from suppliers where is_active or id::text = $1 order by name`, [po.supplier_id ?? ""]),
    query<{ id: string; name: string; cost: number; quantity: number }>(`select id, name, cost::float, quantity from items where is_active order by name`),
  ]) : null;
  return (
    <div data-testid="po">
      <PageHeader title={`أمر شراء PO-${po.po_no}`} subtitle={<>{po.supplier_id ? <Link href={`/suppliers/${po.supplier_id}`} className="hover:underline">{po.supplier_name}</Link> : (po.supplier_name ?? "بلا مورّد")} · {po.order_date}</>}
        action={<span data-testid="po-status"><Badge tone={st?.tone}>{st?.label ?? po.status}</Badge></span>} />
      <div className="no-print mb-3 flex flex-wrap items-center gap-2">
        <PoStatusButtons id={po.id} status={po.status} received={po.received} />
        <div className="ms-auto"><DocActions fileName={`PO-${po.po_no}`} phone={supplier?.phone ?? null} countryCode={s.countryCode} message={fillTemplate(s.shareMessage, { document: `أمر شراء PO-${po.po_no}`, company: s.companyName, lab: po.supplier_name ?? "" })} /></div>
      </div>
      <DocFrame>
        <TableDoc
          s={s}
          title="أمر شراء"
          meta={[["الرقم", `PO-${po.po_no}`], ["التاريخ", po.order_date], ["المورّد", po.supplier_name ?? "—"], ...(po.expected_date ? [["الوصول المتوقع", po.expected_date] as [string, string]] : [])]}
          cols={[{ key: "n", label: "#", width: 28 }, { key: "item", label: "المادة" }, { key: "qty", label: "الكمية", align: "center" }, { key: "cost", label: "كلفة الوحدة", money: true }, { key: "total", label: "المجموع", money: true }]}
          rows={lines.map((l, i) => ({ n: i + 1, item: <>{l.item_name}{l.device ? <div style={{ fontSize: "0.82em", color: "#6b7280" }}>{l.device}</div> : null}</>, qty: l.qty, cost: l.unit_cost, total: Math.round(l.qty * l.unit_cost) }))}
          totals={[["الإجمالي", Math.round(po.total), "strong"]]}
          notes={po.notes}
        />
      </DocFrame>
      {canReceive && open.length > 0 && (
        <Card className="no-print mt-4">
          <div className="mb-2 font-semibold">استلام ما وصل</div>
          <PoReceiveForm key={open.map((l) => `${l.id}:${l.left}`).join(",")} poId={po.id} lines={open} />
        </Card>
      )}
      {receipts.length > 0 && (
        <Card className="data-table no-print mt-4 p-0">
          <div className="px-4 pt-3 font-semibold">ما استُلم ({po.received}/{po.qty})</div>
          <table className="text-sm" data-testid="po-receipts">
            <thead><tr><th>الاستلام</th><th>التاريخ</th><th>المادة</th><th>الكمية</th><th>الدفعة</th><th>فاتورة المورّد</th></tr></thead>
            <tbody>{receipts.map((r) => <tr key={r.id}><td className="font-mono text-xs">{r.receipt_no}</td><td className="tabular-nums text-muted">{r.receipt_date}</td><td>{r.item_name}</td><td className="tabular-nums">{r.qty}</td><td className="font-mono text-xs" dir="ltr">{r.lot ?? "—"}{r.expiry ? ` · ${r.expiry}` : ""}</td><td className="text-xs">{r.ref ?? "—"}</td></tr>)}</tbody>
          </table>
        </Card>
      )}
      {edit && (
        <Card className="no-print mt-4">
          <details>
            <summary className="cursor-pointer font-semibold">تعديل المسودة</summary>
            <div className="mt-3"><PoForm suppliers={edit[0]} items={edit[1]} initial={{ id: po.id, supplier_id: po.supplier_id, expected_date: po.expected_date, notes: po.notes, lines: lines.filter((l) => l.item_id).map((l) => ({ item_id: l.item_id!, qty: l.qty, unit_cost: l.unit_cost })) }} /></div>
          </details>
        </Card>
      )}
    </div>
  );
}
