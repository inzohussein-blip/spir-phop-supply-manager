import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { query, queryOne } from "@/lib/db";
import { ensurePanel } from "@/lib/panel/schema";
import { getSettings } from "@/lib/settings";
import { TableDoc } from "@/components/docs/TableDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { Button } from "@/components/ui/primitives";
import { fillTemplate } from "@/lib/settings-shared";

export const dynamic = "force-dynamic";

/** A stocktake's record («محضر جرد»). */
export default async function CountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await ensurePanel();
  const c = await queryOne<{ count_date: string; note: string | null }>(`select count_date, note from stock_counts where id = $1`, [id]);
  if (!c) notFound();
  const lines = await query<{ item_name: string; lot: string | null; system: number; counted: number; diff: number; value: number }>(
    `select item_name, lot, system, counted, diff, value::float from stock_count_lines where count_id = $1 order by item_name`, [id]);
  const s = await getSettings();
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2"><Button href="/stocktake" variant="ghost"><ArrowRight className="size-4" /> الجرد</Button><h1 className="text-xl font-bold">محضر جرد {c.count_date}</h1></div>
        <DocActions fileName={`stocktake-${c.count_date}`} phone={null} countryCode={s.countryCode} message={fillTemplate(s.shareMessage, { document: `محضر جرد ${c.count_date}`, company: s.companyName, lab: "" })} />
      </div>
      <DocFrame>
        <TableDoc
          s={s}
          title="محضر جرد"
          meta={[["التاريخ", c.count_date], ["المنتجات", String(lines.length)]]}
          cols={[{ key: "item", label: "المنتج" }, { key: "lot", label: "الدفعة" }, { key: "system", label: "النظام", align: "center" }, { key: "counted", label: "المعدود", align: "center" }, { key: "diff", label: "الفرق", align: "center" }, { key: "value", label: "قيمة الفرق", money: true }]}
          rows={lines.map((l) => ({ item: l.item_name, lot: l.lot ?? "", system: l.system, counted: l.counted, diff: l.diff > 0 ? `+${l.diff}` : l.diff, value: l.value, _tone: l.diff < 0 ? "red" as const : l.diff > 0 ? "green" as const : undefined }))}
          totals={[["صافي قيمة الفروقات", lines.reduce((a, l) => a + l.value, 0), "strong"]]}
          notes={c.note}
        />
      </DocFrame>
    </div>
  );
}
