import Link from "next/link";
import { Card, PageHeader } from "@/components/ui/primitives";
import { query } from "@/lib/db";
import { ensurePanel } from "@/lib/panel/schema";
import { getCurrentUser } from "@/lib/auth/current-user";
import { DeleteReturnButton, ReturnFinder } from "@/components/panel/SalesExtras";
import { money } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** «المرتجعات»: items given back from invoices — back in the stock, off the balance or paid back. */
export default async function ReturnsPage() {
  await ensurePanel();
  const user = await getCurrentUser();
  const rows = await query<{ id: string; return_no: number; return_date: string; lab_name: string; sale_id: string; sale_no: number; total: number; refund: string; items: string }>(
    `select r.id, r.return_no, r.return_date, r.lab_name, r.sale_id, s.sale_no, r.total::float, r.refund,
            (select string_agg(ri.item_name || ' × ' || ri.qty, '، ') from return_items ri where ri.return_id = r.id) as items
       from sale_returns r join sales s on s.id = r.sale_id order by r.created_at desc limit 500`);
  return (
    <div>
      <PageHeader title="المرتجعات" subtitle="المنتجات المرتجعة من الفواتير: تعود إلى المخزن، وقيمتها تُخصم من رصيد الزبون أو تُعاد نقداً. ابحث عن الفاتورة في «مرتجع جديد»، أو افتحها واضغط «مرتجع»." />
      {user && ["admin", "sales", "accountant"].includes(user.role) && <ReturnFinder />}
      <Card className="data-table p-0">
        <table className="text-sm" data-testid="returns-list">
          <thead><tr><th>الرقم</th><th>التاريخ</th><th>الزبون</th><th>الفاتورة</th><th>المنتجات</th><th>القيمة</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-muted">لا مرتجعات</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} data-return={r.return_no}>
                <td className="font-mono text-xs">R{r.return_no}</td>
                <td className="tabular-nums text-muted">{r.return_date}</td>
                <td>{r.lab_name}</td>
                <td><Link href={`/sales/${r.sale_id}`} className="underline">#{r.sale_no}</Link></td>
                <td className="text-xs">{r.items}</td>
                <td className="tabular-nums font-semibold">{money(r.total)} <span className="text-[11px] font-normal text-muted">{r.refund === "credit" ? "من الرصيد" : "نقداً"}</span></td>
                <td>{user?.role === "admin" && <DeleteReturnButton id={r.id} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
