import Link from "next/link";
import { PackageCheck, Truck, CheckCircle2, AlertTriangle } from "lucide-react";
import { PageHeader, Card, StatTile, Badge } from "@/components/ui/primitives";
import { PrintButton } from "@/components/PrintButton";
import { DeliveryActions } from "@/components/panel/OpsTools";
import { deliveryDesk, DELIVERY_STATUS } from "@/lib/panel/operations";
import { money, today } from "@/lib/utils";

export const dynamic = "force-dynamic";
const FILTERS: [string, string][] = [["open", "قيد العمل"], ["new", "جديد"], ["prepare", "قيد التجهيز"], ["shipped", "في الطريق"], ["failed", "تعذّر"], ["delivered", "سُلّم"], ["", "الكل"]];

/** «مكتب التوصيل» (after spir-lab-manager): each invoice prepared → shipped (who takes it, which
 *  day) → delivered (who received it at the lab), or failed with the reason. */
export default async function DeliveriesPage(props: { searchParams: Promise<{ s?: string }> }) {
  const sp = await props.searchParams;
  const st = sp.s === undefined ? "open" : FILTERS.some(([k]) => k === sp.s) ? sp.s : "open";
  const [rows, all] = await Promise.all([deliveryDesk(st), deliveryDesk("open")]);
  const now = today();
  const count = (s: string) => all.filter((r) => r.status === s).length;
  return (
    <div data-testid="deliveries">
      <PageHeader title="مكتب التوصيل" subtitle="فواتير آخر 45 يوماً: تجهيز ← شحن (الموصِّل واليوم) ← تسليم (من استلم في المختبر) — ويظهر يوم التوصيل في التقويم" action={<div className="no-print"><PrintButton /></div>} />
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="جديد بلا تجهيز" value={String(count("new"))} tone="neutral" icon={<PackageCheck className="size-5" />} />
        <StatTile label="قيد التجهيز" value={String(count("prepare"))} tone="warn" icon={<PackageCheck className="size-5" />} />
        <StatTile label="في الطريق" value={<span data-testid="deliveries-shipped">{count("shipped")}</span>} tone="brand" icon={<Truck className="size-5" />} />
        <StatTile label="تعذّر التسليم" value={String(count("failed"))} tone={count("failed") ? "danger" : "neutral"} icon={<AlertTriangle className="size-5" />} />
      </div>
      <div className="no-print mb-3 flex flex-wrap gap-1">
        {FILTERS.map(([k, label]) => <Link key={k || "all"} href={`/deliveries?s=${k}`} className={`rounded-full border px-3 py-1 text-xs ${st === k ? "border-brand bg-brand text-white" : "border-line hover:bg-canvas"}`}>{label}</Link>)}
      </div>
      <Card className="data-table p-0">
        <table className="text-sm" data-testid="deliveries-list">
          <thead><tr><th>الفاتورة</th><th>المختبر</th><th>المبلغ</th><th>الحالة</th><th>التوصيل</th><th className="no-print">الخطوة التالية</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-muted"><CheckCircle2 className="mx-auto mb-1 size-5" />لا شيء هنا</td></tr>}
            {rows.map((r) => (
              <tr key={r.sale_id} data-sale={r.sale_no}>
                <td><Link href={`/sales/${r.sale_id}`} className="font-mono hover:underline">#{r.sale_no}</Link><div className="text-[11px] text-muted">{r.sale_date} · {r.lines} مادة</div></td>
                <td>{r.lab_name}<div className="text-[11px] text-muted">{[r.lab_address, r.lab_phone].filter(Boolean).join(" · ")}</div></td>
                <td className="tabular-nums">{money(r.net)}</td>
                <td data-testid="delivery-status"><Badge tone={DELIVERY_STATUS[r.status]?.tone}>{DELIVERY_STATUS[r.status]?.label ?? r.status}</Badge>{r.note && <div className="text-[11px] text-muted">{r.note}</div>}</td>
                <td className="text-xs">
                  {r.planned_date && <div className={r.planned_date < now && r.status !== "delivered" ? "font-semibold text-red-600" : ""}>يوم {r.planned_date}</div>}
                  {r.driver && <div>الموصِّل: {r.driver}</div>}
                  {r.receiver && <div>استلمه: {r.receiver}</div>}
                  {r.delivered_at && <div className="text-muted" dir="ltr">{r.delivered_at.slice(0, 16).replace("T", " ")}</div>}
                </td>
                <td className="no-print"><DeliveryActions saleId={r.sale_id} status={r.status} driver={r.driver} planned={r.planned_date} today={now} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
