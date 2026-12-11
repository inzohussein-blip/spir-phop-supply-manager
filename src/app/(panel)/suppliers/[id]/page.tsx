import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader, Card, StatTile, Badge } from "@/components/ui/primitives";
import { PrintButton } from "@/components/PrintButton";
import { DeleteSupplierPaymentButton, SupplierActiveToggle, SupplierForm, SupplierPaymentForm } from "@/components/panel/PurchasingTools";
import { supplierOf, supplierStatement, purchaseOrders, PO_STATUS } from "@/lib/panel/purchasing";
import { METHOD_LABEL } from "@/lib/panel/cash";
import { getCurrentUser } from "@/lib/auth/current-user";
import { money, today, CURRENCY } from "@/lib/utils";

export const dynamic = "force-dynamic";
const iqd = (n: number) => <>{money(n)} <span className="text-sm font-normal text-muted">{CURRENCY}</span></>;

/** A supplier: its details, its statement (receipts and payments with the running balance), its orders. */
export default async function SupplierPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const s = await supplierOf(id);
  if (!s) notFound();
  const [lines, pos, user] = await Promise.all([supplierStatement(s.id, s.opening_balance), purchaseOrders({ supplier: s.id }), getCurrentUser()]);
  const canPay = user?.role === "admin" || user?.role === "accountant";
  return (
    <div data-testid="supplier">
      <PageHeader title={s.name} subtitle={[s.phone, s.address].filter(Boolean).join(" · ") || "مورّد"}
        action={<div className="no-print flex gap-2"><Link href={`/purchase-orders/new?supplier=${s.id}`} className="rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white">أمر شراء جديد</Link><PrintButton /></div>} />
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="supplier-tiles">
        <StatTile label="رصيد سابق" value={iqd(s.opening_balance)} tone="neutral" />
        <StatTile label="المستلم بالكلفة" value={iqd(s.received)} tone="warn" />
        <StatTile label="المدفوع" value={iqd(s.paid)} tone="brand" />
        <StatTile label="الرصيد (عليكم له)" value={<span data-testid="supplier-due">{iqd(s.balance)}</span>} tone={s.balance > 0 ? "danger" : "neutral"} />
      </div>
      {canPay && <Card className="no-print mb-4"><div className="mb-2 font-semibold">دفعة للمورّد</div><SupplierPaymentForm supplierId={s.id} day={today()} balance={s.balance} /></Card>}
      <Card className="data-table mb-4 p-0">
        <div className="px-4 pt-3 font-semibold">كشف الحساب</div>
        <table className="text-sm" data-testid="supplier-statement">
          <thead><tr><th>التاريخ</th><th>المستند</th><th>البيان</th><th>له (مستلم)</th><th>دُفع</th><th>الرصيد</th><th className="no-print" /></tr></thead>
          <tbody>
            <tr className="text-muted"><td colSpan={5}>رصيد سابق</td><td className="tabular-nums">{money(s.opening_balance)}</td><td className="no-print" /></tr>
            {lines.map((l) => (
              <tr key={l.kind + l.id} data-kind={l.kind}>
                <td className="tabular-nums text-muted">{l.date}</td>
                <td className="text-xs">{l.ref}{l.method ? <span className="text-muted"> · {METHOD_LABEL[l.method] ?? l.method}</span> : null}</td>
                <td>{l.text}</td>
                <td className="tabular-nums">{l.debit ? money(l.debit) : ""}</td>
                <td className="tabular-nums">{l.credit ? money(l.credit) : ""}</td>
                <td className="font-semibold tabular-nums">{money(l.balance)}</td>
                <td className="no-print">{l.kind === "payment" && canPay && <DeleteSupplierPaymentButton id={l.id} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card className="data-table no-print mb-4 p-0">
        <div className="px-4 pt-3 font-semibold">أوامر الشراء</div>
        <table className="text-sm">
          <thead><tr><th>الرقم</th><th>التاريخ</th><th>الحالة</th><th>المستلم</th><th>الإجمالي</th></tr></thead>
          <tbody>
            {pos.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-muted">لا أوامر بعد</td></tr>}
            {pos.map((o) => (
              <tr key={o.id}><td><Link href={`/purchase-orders/${o.id}`} className="font-mono hover:underline">PO-{o.po_no}</Link></td><td className="tabular-nums text-muted">{o.order_date}</td>
                <td><Badge tone={PO_STATUS[o.status]?.tone}>{PO_STATUS[o.status]?.label ?? o.status}</Badge></td><td className="tabular-nums">{o.received}/{o.qty}</td><td className="tabular-nums">{money(o.total)}</td></tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card className="no-print">
        <details>
          <summary className="cursor-pointer font-semibold">تعديل بيانات المورّد</summary>
          <div className="mt-3"><SupplierForm initial={s} /></div>
          <div className="mt-3 flex items-center gap-3 text-sm text-muted">{s.notes && <span>{s.notes}</span>}<span className="ms-auto"><SupplierActiveToggle id={s.id} active={s.is_active} /></span></div>
        </details>
      </Card>
    </div>
  );
}
