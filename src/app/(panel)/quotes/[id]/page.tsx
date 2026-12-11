import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { query, queryOne } from "@/lib/db";
import { ensurePanel } from "@/lib/panel/schema";
import { getSettings } from "@/lib/settings";
import { fillTemplate } from "@/lib/settings-shared";
import { getCurrentUser } from "@/lib/auth/current-user";
import { TableDoc } from "@/components/docs/TableDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { Button } from "@/components/ui/primitives";
import { QuoteTools } from "@/components/panel/SalesExtras";
import { today } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** A quotation («عرض سعر»): print / PDF / WhatsApp, turn into an invoice, cancel. */
export default async function QuotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await ensurePanel();
  const q = await queryOne<{ id: string; quote_no: number; quote_date: string; valid_until: string; lab_name: string; lab_phone: string | null; gross_total: number; discount_total: number; free_value: number; net_total: number; notes: string | null; status: string }>(
    `select q.id, q.quote_no, q.quote_date, q.valid_until, q.lab_name, l.phone as lab_phone, q.gross_total::float, q.discount_total::float, q.free_value::float, q.net_total::float, q.notes, q.status
       from quotes q left join labs l on l.id = q.lab_id where q.id = $1`, [id]);
  if (!q) notFound();
  const lines = await query<{ item_name: string; device_name: string | null; qty: number; unit_price: number; discount_pct: number; is_free: boolean; line_total: number }>(
    `select item_name, device_name, qty, unit_price::float, discount_pct::float, is_free, line_total::float from quote_items where quote_id = $1 order by is_free, item_name`, [id]);
  const s = await getSettings();
  const user = await getCurrentUser();
  const open = q.status === "open" && q.valid_until >= today();
  const doc = `عرض سعر Q${q.quote_no}`;
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button href="/quotes" variant="ghost"><ArrowRight className="size-4" /> العروض</Button>
          <h1 className="text-xl font-bold">{doc} — {q.lab_name}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <QuoteTools id={q.id} open={open} canDelete={user?.role === "admin"} />
          <DocActions fileName={`quote-${q.quote_no}`} phone={q.lab_phone} countryCode={s.countryCode} message={fillTemplate(s.shareMessage, { document: doc, company: s.companyName, lab: q.lab_name })} />
        </div>
      </div>
      <DocFrame>
        <TableDoc
          s={s}
          title="عرض سعر"
          meta={[["رقم العرض", `Q${q.quote_no}`], ["التاريخ", q.quote_date], ["صالح حتى", q.valid_until], ["المختبر", q.lab_name]]}
          cols={[{ key: "n", label: "#", width: 28 }, { key: "item", label: "المادة" }, { key: "qty", label: "الكمية", align: "center" }, { key: "price", label: "السعر", money: true }, { key: "pct", label: "الخصم %", align: "center" }, { key: "total", label: "المجموع", money: true }]}
          rows={lines.map((l, i) => ({ n: i + 1, item: <>{l.item_name}{l.device_name ? <div style={{ fontSize: "0.82em", color: "#6b7280" }}>{l.device_name}</div> : null}</>, qty: l.qty, price: l.unit_price, pct: l.is_free ? "مجاني" : l.discount_pct || "", total: l.line_total }))}
          totals={[["الإجمالي", q.gross_total], ...(q.discount_total ? [["الخصم", q.discount_total] as [string, number]] : []), ["الصافي", q.net_total, "strong"]]}
          notes={q.notes}
        />
      </DocFrame>
    </div>
  );
}
