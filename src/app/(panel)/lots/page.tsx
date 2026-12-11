import Link from "next/link";
import { Card, PageHeader } from "@/components/ui/primitives";
import { query } from "@/lib/db";
import { ensurePanel } from "@/lib/panel/schema";
import { DisposeLotButton } from "@/components/panel/StockControls";
import { money, today } from "@/lib/utils";

export const dynamic = "force-dynamic";

const KIND: Record<string, string> = { in: "وارد", sale: "بيع", free: "مجاني", return: "مرتجع", adjust: "تسوية / جرد" };

/**
 * «تتبّع اللوت»: where a batch came from and where it went — received (from which supplier), sold or
 * given free (to which labs, on which invoices), returned, written off («إتلاف») or counted — with its
 * balance; the labs it reached, for a supplier's recall. Without a search: every batch by expiry.
 */
export default async function LotsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await ensurePanel();
  const q = String((await searchParams).q ?? "").trim().slice(0, 60);
  const now = today();
  const lots = await query<{ id: string; lot: string; expiry: string | null; item: string; device: string | null; balance: number }>(
    `select l.id, l.lot, l.expiry, i.name as item, d.name as device, coalesce(sum(m.qty), 0)::int as balance
       from item_lots l join items i on i.id = l.item_id left join devices d on d.id = i.device_id left join stock_movements m on m.lot_id = l.id
      where ($1 = '' or l.lot ilike '%' || $1 || '%' or i.name ilike '%' || $1 || '%')
      group by l.id, i.name, d.name
      order by l.expiry nulls last, i.name limit 300`, [q]);
  const traces = q ? await Promise.all(lots.slice(0, 20).map(async (l) => ({
    lot: l,
    ev: await query<{ kind: string; qty: number; note: string | null; at: string; sale_id: string | null; sale_no: number | null; sale_date: string | null; lab: string | null; supplier: string | null; receipt_date: string | null; unit_cost: number | null }>(
      `select m.kind, m.qty, m.note, to_char(m.created_at, 'YYYY-MM-DD') as at, m.sale_id, s.sale_no, s.sale_date::text, s.lab_name as lab, r.supplier, r.receipt_date::text, m.unit_cost::float
         from stock_movements m left join sales s on s.id = m.sale_id left join stock_receipts r on r.id = m.receipt_id
        where m.lot_id = $1 order by m.created_at`, [l.id]),
  }))) : [];
  return (
    <div>
      <PageHeader title="تتبّع اللوت" subtitle="من أين جاءت الدفعة وإلى أين ذهبت: الوارد ومن أي مورّد، والمبيع والمجاني لأي مختبر وبأي فاتورة، والمرتجع والإتلاف والجرد — مع رصيدها" />
      <form className="mb-4 flex gap-2" action="/lots">
        <input name="q" defaultValue={q} placeholder="رقم اللوت أو اسم المادة…" aria-label="رقم اللوت" data-testid="lot-search" className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm" />
        <button className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white">بحث</button>
      </form>
      {!q && (
        <Card className="data-table p-0">
          <table className="text-sm" data-testid="lots-all">
            <thead><tr><th>اللوت</th><th>المادة</th><th>الجهاز</th><th>الإكسباير</th><th>الرصيد</th></tr></thead>
            <tbody>
              {lots.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-muted">لا دفعات بعد</td></tr>}
              {lots.map((l) => (
                <tr key={l.id}>
                  <td className="font-mono text-xs" dir="ltr"><Link href={`/lots?q=${encodeURIComponent(l.lot)}`} className="text-brand-dark hover:underline">{l.lot}</Link></td>
                  <td>{l.item}</td><td className="text-xs text-muted">{l.device ?? "—"}</td>
                  <td className={`tabular-nums ${l.expiry && l.expiry < now ? "font-semibold text-red-600" : ""}`}>{l.expiry ?? "—"}{l.expiry && l.expiry < now ? " (منتهية)" : ""}</td>
                  <td className="tabular-nums">{l.balance}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {q && traces.length === 0 && <Card><p className="text-center text-sm text-muted">لا دفعة بهذا الرقم.</p></Card>}
      <div className="flex flex-col gap-4">
        {traces.map(({ lot: l, ev }) => {
          const expired = !!l.expiry && l.expiry < now;
          const labs = [...new Set(ev.filter((e) => e.kind === "sale" || e.kind === "free").map((e) => e.lab).filter(Boolean))];
          const sum = (k: string) => ev.filter((e) => e.kind === k).reduce((a, e) => a + Math.abs(e.qty), 0);
          return (
            <Card key={l.id} data-testid="lot-trace" data-lot={l.lot}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-lg font-bold"><span dir="ltr">{l.lot}</span> — {l.item}</div>
                  <div className="text-xs text-muted">{l.device ?? "بدون جهاز"} · الإكسباير: <b className={expired ? "text-red-600" : ""}>{l.expiry ?? "—"}{expired ? " (منتهية)" : ""}</b></div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">وارد {sum("in")}</span>
                  <span className="rounded-full bg-canvas px-2.5 py-1">مبيع {sum("sale")}</span>
                  <span className="rounded-full bg-canvas px-2.5 py-1">مجاني {sum("free")}</span>
                  <span className="rounded-full bg-brand-light px-2.5 py-1 font-semibold text-brand-dark" data-testid="lot-balance">الرصيد {l.balance}</span>
                  {l.balance > 0 && <DisposeLotButton id={l.id} lot={l.lot} balance={l.balance} expired={expired} />}
                </div>
              </div>
              <div className="mt-3 rounded-xl bg-canvas p-3 text-sm" data-testid="lot-labs"><b>وصلت إلى {labs.length} مختبر:</b> {labs.length ? labs.join("، ") : "—"}</div>
              <table className="mt-3 w-full text-sm">
                <thead className="text-right text-xs text-muted"><tr className="border-b border-line"><th className="py-2 font-medium">التاريخ</th><th className="py-2 font-medium">الحركة</th><th className="py-2 font-medium">الجهة</th><th className="py-2 font-medium">الكمية</th><th className="py-2 font-medium">تفاصيل</th></tr></thead>
                <tbody>
                  {ev.map((e, i) => {
                    const dispose = e.kind === "adjust" && (e.note ?? "").startsWith("إتلاف");
                    return (
                      <tr key={i} className="border-b border-line last:border-0">
                        <td className="py-1.5 pe-3 tabular-nums text-xs text-muted">{e.sale_date ?? e.receipt_date ?? e.at}</td>
                        <td className={`py-1.5 pe-3 ${dispose ? "text-red-700" : ""}`}>{dispose ? "إتلاف" : KIND[e.kind] ?? e.kind}</td>
                        <td className="py-1.5 pe-3">{e.lab ?? e.supplier ?? (e.kind === "in" ? "استلام" : "")}</td>
                        <td className={`py-1.5 pe-3 font-semibold tabular-nums ${e.qty < 0 ? "text-red-600" : "text-emerald-700"}`} dir="ltr" style={{ textAlign: "right" }}>{e.qty > 0 ? `+${e.qty}` : e.qty}</td>
                        <td className="py-1.5 text-xs text-muted">{e.sale_id ? <Link href={`/sales/${e.sale_id}`} className="text-brand-dark underline">فاتورة {e.sale_no}</Link> : e.kind === "in" && e.unit_cost != null ? `بكلفة ${money(e.unit_cost)}` : e.note ?? ""}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
