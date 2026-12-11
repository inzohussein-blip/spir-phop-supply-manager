import Link from "next/link";
import { PageHeader, Card, Badge } from "@/components/ui/primitives";
import { UndoButton } from "@/components/panel/Phase6Tools";
import { editHistory, FIELDS } from "@/lib/panel/history";

export const dynamic = "force-dynamic";
const KIND: Record<string, string> = { item: "مادة", lab: "مختبر", supplier: "مورّد" };
const show = (v: unknown) => (v == null || v === "" ? "—" : typeof v === "boolean" ? (v ? "نعم" : "لا") : typeof v === "number" ? v.toLocaleString("en-US") : String(v));

/** «سجل التعديلات» (after spir-lab-manager): each edit to an item, a lab or a supplier, field by
 *  field, with «تراجع» (fields changed again since keep their newer value). */
export default async function HistoryPage(props: { searchParams: Promise<{ e?: string }> }) {
  const e = (await props.searchParams).e;
  const kind = e && e in KIND ? e : "";
  const rows = await editHistory(kind);
  return (
    <div data-testid="history">
      <PageHeader title="سجل التعديلات" subtitle="ما تغيّر في المواد والأسعار والمختبرات والمورّدين: القيمة السابقة والجديدة، ومن غيّرها، مع التراجع" />
      <div className="mb-3 flex flex-wrap gap-1">
        {[["", "الكل"], ["item", "المواد"], ["lab", "المختبرات"], ["supplier", "المورّدون"]].map(([k, l]) => (
          <Link key={k || "all"} href={`/history${k ? `?e=${k}` : ""}`} className={`rounded-full border px-3 py-1 text-xs ${kind === k ? "border-brand bg-brand text-white" : "border-line hover:bg-canvas"}`}>{l}</Link>
        ))}
      </div>
      <Card className="data-table p-0">
        <table className="text-sm" data-testid="history-list">
          <thead><tr><th>متى</th><th>السجل</th><th>ما تغيّر</th><th>بواسطة</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-muted">لا تعديلات بعد</td></tr>}
            {rows.map((r) => {
              const ch = (typeof r.changes === "string" ? JSON.parse(r.changes) : r.changes) as Record<string, [unknown, unknown]>;
              return (
                <tr key={r.id} data-history={r.label} className={r.undone_at ? "opacity-60" : ""}>
                  <td className="tabular-nums text-xs text-muted" dir="ltr">{r.at.slice(0, 16).replace("T", " ")}</td>
                  <td><Badge>{KIND[r.entity]}</Badge> <span className="font-medium">{r.label}</span></td>
                  <td className="text-xs">
                    {Object.entries(ch).map(([col, [a, b]]) => (
                      <div key={col}><span className="text-muted">{FIELDS[r.entity].find((f) => f.col === col)?.label ?? col}:</span> <s className="text-red-600">{show(a)}</s> ← <b className="text-brand-dark">{show(b)}</b></div>
                    ))}
                  </td>
                  <td className="text-xs">{r.by_name ?? "—"}</td>
                  <td>{r.undone_at ? <span className="text-xs text-muted">تراجع {r.undone_name ?? ""}</span> : <UndoButton id={r.id} />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
