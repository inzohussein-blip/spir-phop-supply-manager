import Link from "next/link";
import { Card, PageHeader } from "@/components/ui/primitives";
import { query } from "@/lib/db";
import { ensurePanel } from "@/lib/panel/schema";
import { getPanelPrefs } from "@/lib/panel/prefs";
import { purgeExpiredTrash } from "@/lib/panel/trash";
import { TrashRowTools, EmptyTrashButton } from "@/components/panel/MoneyControls";
import { money } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** «سلة المحذوفات»: deleted invoices, restored or deleted for good (and on their own after the days in Settings). */
export default async function TrashPage() {
  await ensurePanel();
  await purgeExpiredTrash();
  const days = (await getPanelPrefs()).trashDays;
  const rows = await query<{ id: string; sale_no: number; sale_date: string; lab_name: string; net_total: number; deleted_at: string; status_before: string | null }>(
    `select id, sale_no, sale_date, lab_name, net_total::float, deleted_at, status_before from sales where status = 'deleted' order by deleted_at desc limit 500`);
  return (
    <div>
      <PageHeader
        title="سلة المحذوفات"
        subtitle={`الفواتير المحذوفة: منتجاتها رجعت إلى المخزن، ويمكن استرجاعها. ${days ? `تُحذف نهائياً بعد ${days} يوماً (الإعدادات).` : "تبقى حتى تُحذف يدوياً."}`}
        action={rows.length > 0 ? <EmptyTrashButton /> : undefined}
      />
      <Card className="data-table p-0">
        <table className="text-sm" data-testid="trash-list">
          <thead><tr><th>الرقم</th><th>التاريخ</th><th>الزبون</th><th>الصافي</th><th>حُذفت</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-muted">السلة فارغة</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} data-sale={r.sale_no}>
                <td><Link href={`/sales/${r.id}`} className="font-mono text-xs underline">{r.sale_no}</Link>{r.status_before === "cancelled" && <span className="ms-1 text-[10px] text-muted">ملغاة</span>}</td>
                <td className="tabular-nums text-muted">{r.sale_date}</td>
                <td>{r.lab_name}</td>
                <td className="tabular-nums">{money(r.net_total)}</td>
                <td className="tabular-nums text-xs text-muted">{String(r.deleted_at).slice(0, 16).replace("T", " ")}</td>
                <td><TrashRowTools id={r.id} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
