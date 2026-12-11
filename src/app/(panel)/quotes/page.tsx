import Link from "next/link";
import { Plus } from "lucide-react";
import { Button, Card, PageHeader } from "@/components/ui/primitives";
import { query } from "@/lib/db";
import { ensurePanel } from "@/lib/panel/schema";
import { money, today } from "@/lib/utils";

export const dynamic = "force-dynamic";

const LABEL = { open: "مفتوح", converted: "تحوّل إلى فاتورة", cancelled: "ملغى", expired: "منتهي الصلاحية" } as const;
const TONE = { open: "bg-sky-50 text-sky-700", converted: "bg-teal-50 text-brand-dark", cancelled: "bg-canvas text-muted", expired: "bg-amber-50 text-amber-800" } as const;

/** «عروض الأسعار»: open, converted, cancelled, expired — each opens to print or turn into an invoice. */
export default async function QuotesPage() {
  await ensurePanel();
  const rows = await query<{ id: string; quote_no: number; quote_date: string; valid_until: string; lab_name: string; net_total: number; status: keyof typeof LABEL; sale_no: number | null; sale_id: string | null; origin: string; rep: string | null }>(
    `select q.id, q.quote_no, q.quote_date, q.valid_until, q.lab_name, q.net_total::float, q.status, s.sale_no, q.sale_id, q.origin, q.rep
       from quotes q left join sales s on s.id = q.sale_id order by q.created_at desc limit 500`);
  const day = today();
  return (
    <div>
      <PageHeader title="عروض الأسعار" subtitle="عرض السعر لا يُخصم من المخزن؛ عند موافقة المختبر حوّله إلى فاتورة بضغطة" action={<Button href="/pos?new=quote"><Plus className="size-4" /> عرض سعر جديد</Button>} />
      <Card className="data-table p-0">
        <table className="text-sm" data-testid="quotes-list">
          <thead><tr><th>الرقم</th><th>التاريخ</th><th>المختبر</th><th>الصافي</th><th>الحالة</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-muted">لا عروض بعد</td></tr>}
            {rows.map((r) => {
              const st = r.status === "open" && r.valid_until < day ? "expired" : r.status;
              return (
                <tr key={r.id} data-quote={r.lab_name}>
                  <td><Link href={`/quotes/${r.id}`} className="font-semibold text-brand-dark hover:underline">Q{r.quote_no}</Link></td>
                  <td className="tabular-nums text-muted">{r.quote_date}<div className="text-[11px]">حتى {r.valid_until}</div></td>
                  <td>{r.lab_name}{r.origin === "rep" && <span className="ms-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] text-violet-700" data-testid="quote-rep">طلب مندوب{r.rep ? ` — ${r.rep}` : ""}</span>}</td>
                  <td className="tabular-nums font-semibold">{money(r.net_total)}</td>
                  <td><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[st]}`}>{LABEL[st]}</span>{r.sale_id && <Link href={`/sales/${r.sale_id}`} className="ms-1 text-xs underline">#{r.sale_no}</Link>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
