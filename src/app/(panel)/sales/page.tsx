import Link from "next/link";
import { query } from "@/lib/db";
import { ensurePanel } from "@/lib/panel/schema";
import { PageHeader, Card, Badge, Button, EmptyState } from "@/components/ui/primitives";
import { field } from "@/components/ui/Modal";
import { money, isoDate, CURRENCY } from "@/lib/utils";
import { Plus, ReceiptText } from "lucide-react";
import { Pager, pageOf } from "@/components/Pager";

export const dynamic = "force-dynamic";

type Sp = { from?: string; to?: string; lab?: string; status?: string; page?: string };

const PAGE = 200;

export default async function SalesPage({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const from = isoDate(sp.from);
  const to = isoDate(sp.to);
  const lab = sp.lab ?? "";
  const status = sp.status === "cancelled" ? "cancelled" : sp.status === "all" ? "all" : "done";
  const page = pageOf(sp.page);
  await ensurePanel();
  const labs = await query<{ id: string; name: string }>(`select id, name from labs order by name`);
  const found = await query<{
    id: string; sale_no: number; sale_date: string; lab_name: string; status: string;
    net_total: number; discount_total: number; free_value: number; kits: number; pay: string;
  }>(
    `select s.id, s.sale_no, s.sale_date, s.lab_name, s.status, s.net_total::float, s.discount_total::float, s.free_value::float, s.pay,
            coalesce((select sum(qty)::int from sale_items si where si.sale_id = s.id), 0) as kits
       from sales s
      where ($1 = '' or s.sale_date >= $1::date) and ($2 = '' or s.sale_date <= $2::date)
        and ($3 = '' or s.lab_id::text = $3) and (($4 = 'all' and s.status <> 'deleted') or s.status = $4)
      order by s.sale_date desc, s.sale_no desc
      limit ${PAGE + 1} offset ${(page - 1) * PAGE}`,
    [from, to, lab, status]
  );
  const rows = found.slice(0, PAGE);
  const sum = rows.filter((r) => r.status === "done").reduce((a, r) => ({ net: a.net + r.net_total, kits: a.kits + r.kits }), { net: 0, kits: 0 });

  return (
    <div>
      <PageHeader
        title="سجل المبيعات"
        subtitle="كل فواتير البيع المباشر"
        action={<Button href="/pos"><Plus className="size-4" /> بيع جديد</Button>}
      />
      <Card className="mb-4">
        <form className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-xs text-muted">من<input type="date" name="from" defaultValue={from} className={`mt-1 ${field}`} /></label>
          <label className="text-xs text-muted">إلى<input type="date" name="to" defaultValue={to} className={`mt-1 ${field}`} /></label>
          <label className="text-xs text-muted">المختبر
            <select name="lab" defaultValue={lab} className={`mt-1 ${field}`}>
              <option value="">كل المختبرات</option>
              {labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
          <label className="text-xs text-muted">الحالة
            <select name="status" defaultValue={status} className={`mt-1 ${field}`}>
              <option value="done">المنفّذة</option>
              <option value="cancelled">الملغاة</option>
              <option value="all">الكل</option>
            </select>
          </label>
          <div className="flex items-end gap-2"><Button>عرض</Button><Button href="/sales" variant="ghost">مسح</Button></div>
        </form>
      </Card>
      <Card className="data-table p-0">
        {rows.length === 0 ? (
          <EmptyState icon={<ReceiptText className="size-6" />} title="لا توجد فواتير" hint="غيّر الفلتر أو ابدأ بيعاً جديداً" />
        ) : (
          <table className="text-sm">
            <thead className="border-b border-line text-right text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">رقم</th>
                <th className="px-4 py-3 font-medium">التاريخ</th>
                <th className="px-4 py-3 font-medium">المختبر</th>
                <th className="px-4 py-3 font-medium">الكتات</th>
                <th className="px-4 py-3 font-medium">الخصم</th>
                <th className="px-4 py-3 font-medium">المجاني</th>
                <th className="px-4 py-3 font-medium">الصافي</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3">
                    <Link href={`/sales/${r.id}`} className="font-semibold text-brand-dark hover:underline">#{r.sale_no}</Link>
                    {r.status === "cancelled" && <span className="ms-2"><Badge tone="danger">ملغاة</Badge></span>}
                    {r.pay === "credit" && r.status === "done" && <span className="ms-2 text-[11px] font-semibold text-amber-700">آجل</span>}
                  </td>
                  <td className="px-4 py-3 text-muted">{r.sale_date}</td>
                  <td className="px-4 py-3">{r.lab_name}</td>
                  <td className="px-4 py-3 tabular-nums">{r.kits}</td>
                  <td className="px-4 py-3 tabular-nums text-amber-600">{money(r.discount_total)}</td>
                  <td className="px-4 py-3 tabular-nums text-green-700">{money(r.free_value)}</td>
                  <td className="px-4 py-3 font-semibold tabular-nums">{money(r.net_total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-line font-bold">
              <tr>
                <td className="px-4 py-3" colSpan={3}>المجموع (المنفّذة{page > 1 || found.length > PAGE ? " — هذه الصفحة" : ""})</td>
                <td className="px-4 py-3 tabular-nums">{sum.kits}</td>
                <td className="px-4 py-3" colSpan={2} />
                <td className="px-4 py-3 tabular-nums">{money(sum.net)} <span className="text-xs font-normal text-muted">{CURRENCY}</span></td>
              </tr>
            </tfoot>
          </table>
        )}
      </Card>
      <Pager page={page} hasMore={found.length > PAGE} path="/sales" params={{ from, to, lab, status: status === "done" ? "" : status }} />
    </div>
  );
}
