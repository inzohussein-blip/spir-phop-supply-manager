"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { field } from "@/components/ui/Modal";
import { receiveStock, deleteReceipt, setMinQty, saveCount, disposeLot } from "@/app/actions/stock";
import { money } from "@/lib/utils";

/**
 * Receiving from a supplier, with the prices: the purchase price (into the weighted cost) and the
 * sale price — the one in use to start with (or suggested from the margin in Settings when the item
 * has none yet). The profit %, a sale price that changes («من X إلى Y») and one below the purchase
 * price are shown; a change is confirmed before saving, and below cost is refused when Settings say so.
 */
export function ReceiveForm({ items, suppliers = [], policy = { suggestMargin: true, defaultMargin: 25, belowCostPolicy: "warn" } }: {
  items: { id: string; name: string; cost: number; price?: number }[]; suppliers?: string[];
  policy?: { suggestMargin: boolean; defaultMargin: number; belowCostPolicy: "warn" | "block" };
}) {
  const router = useRouter();
  const [v, setV] = useState({ item_id: "", qty: "", unit_cost: "", sale_price: "", lot: "", expiry: "", supplier: "", ref: "" });
  const [saleTouched, setSaleTouched] = useState(false);
  const [pending, start] = useTransition();
  const it = items.find((i) => i.id === v.item_id);
  const unit = v.unit_cost === "" ? it?.cost ?? 0 : Number(v.unit_cost) || 0;
  const sale = Number(v.sale_price) || 0;
  const suggest = (u: number) => (policy.suggestMargin && u > 0 ? String(Math.round(u * (1 + policy.defaultMargin / 100))) : "");
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => {
    const next = { ...v, [k]: e.target.value };
    if (k === "sale_price") setSaleTouched(true);
    if (k === "item_id") {
      const ni = items.find((i) => i.id === e.target.value);
      setSaleTouched(false);
      next.sale_price = ni && (ni.price ?? 0) > 0 ? String(ni.price) : suggest(Number(next.unit_cost) || ni?.cost || 0);
    }
    if (k === "unit_cost" && !saleTouched && !((it?.price ?? 0) > 0)) next.sale_price = suggest(Number(e.target.value) || 0);
    setV(next);
  };
  const changed = !!it && sale > 0 && sale !== (it.price ?? 0);
  const below = sale > 0 && unit > 0 && sale < unit;
  const profit = sale > 0 && unit > 0 ? Math.round(((sale - unit) / unit) * 1000) / 10 : null;
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" data-testid="receive-form">
      <label className="text-xs text-muted lg:col-span-2">المادة
        <select value={v.item_id} onChange={set("item_id")} aria-label="مادة الاستلام" className={`mt-1 ${field}`}>
          <option value="">اختر…</option>{items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </select>
        {it && <span className="mt-0.5 block text-[11px]">الكلفة الحالية {money(it.cost)} · سعر البيع {money(it.price ?? 0)}</span>}
      </label>
      <label className="text-xs text-muted">الكمية<input value={v.qty} onChange={set("qty")} inputMode="numeric" aria-label="كمية الاستلام" className={`mt-1 ${field}`} /></label>
      <label className="text-xs text-muted">سعر الشراء للواحد<input value={v.unit_cost} onChange={set("unit_cost")} inputMode="decimal" aria-label="كلفة الوحدة" placeholder={String(it?.cost ?? "")} className={`mt-1 ${field}`} /></label>
      <label className="text-xs text-muted">سعر البيع
        <input value={v.sale_price} onChange={set("sale_price")} inputMode="decimal" aria-label="سعر البيع" className={`mt-1 ${field} ${changed ? "border-amber-400" : ""} ${below ? "border-red-400 text-red-700" : ""}`} />
        <span className="mt-0.5 block text-[11px]" data-testid="receive-profit">{profit == null ? "" : `الربح ${profit}% على الشراء`}</span>
        {changed && <span className="block text-[11px] font-semibold text-amber-800" data-testid="receive-price-change">يتغير من {money(it!.price ?? 0)} إلى {money(sale)}</span>}
        {below && <span className="block text-[11px] font-semibold text-red-700" data-testid="receive-below">أقل من سعر الشراء</span>}
      </label>
      <label className="text-xs text-muted">رقم الدفعة<input value={v.lot} onChange={set("lot")} aria-label="رقم الدفعة" dir="ltr" className={`mt-1 ${field}`} /></label>
      <label className="text-xs text-muted">تاريخ الانتهاء<input type="date" value={v.expiry} onChange={set("expiry")} aria-label="تاريخ الانتهاء" className={`mt-1 ${field}`} /></label>
      <label className="text-xs text-muted">المورّد<input value={v.supplier} onChange={set("supplier")} list="receive-suppliers" aria-label="المورّد" className={`mt-1 ${field}`} /></label>
      <datalist id="receive-suppliers">{suppliers.map((s) => <option key={s} value={s} />)}</datalist>
      <label className="text-xs text-muted">رقم فاتورة المورّد<input value={v.ref} onChange={set("ref")} className={`mt-1 ${field}`} /></label>
      <div className="lg:col-span-4">
        <button type="button" disabled={pending} data-testid="receive-save" className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white"
          onClick={() => {
            if (below && policy.belowCostPolicy === "block") return void toast.error("سعر البيع أقل من سعر الشراء — عدّله أو غيّر هذا من الإعدادات");
            if ((changed || below) && !window.confirm([`تأكيد الاستلام — ${it?.name ?? ""}`, ...(changed ? [`تغيير سعر البيع: ${money(it!.price ?? 0)} ← ${money(sale)}`] : []), ...(below ? ["تنبيه: سعر البيع أقل من سعر الشراء"] : []), "", "حفظ؟"].join("\n"))) return;
            start(async () => {
              const r = await receiveStock({ ...v, qty: Number(v.qty), unit_cost: v.unit_cost === "" ? null : Number(v.unit_cost), sale_price: v.sale_price === "" ? null : Number(v.sale_price) });
              if (!r.ok) return void toast.error(r.error ?? "تعذّر الحفظ");
              toast.success(changed ? "دخلت المخزن وتغيّر سعر البيع" : "دخلت المخزن"); setV({ ...v, qty: "", unit_cost: "", lot: "", expiry: "", ref: "" }); router.refresh();
            });
          }}>حفظ الاستلام</button>
      </div>
    </div>
  );
}

/** Write off a batch («إتلاف»): the quantity (all by default) and the reason, kept as a loss. */
export function DisposeLotButton({ id, lot, balance, expired }: { id: string; lot: string; balance: number; expired: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} data-testid="lot-dispose" aria-label={`إتلاف لوت ${lot}`}
      className={`rounded px-2 py-0.5 text-xs font-semibold ${expired ? "bg-red-600 text-white" : "border border-line hover:bg-red-50 hover:text-red-700"}`}
      onClick={() => {
        const n = window.prompt(`إتلاف من اللوت «${lot}» — الكمية (المتوفر ${balance}):`, String(balance));
        if (n == null) return;
        const reason = window.prompt("سبب الإتلاف:", expired ? "منتهي الصلاحية" : "تالف");
        if (reason == null) return;
        start(async () => { const r = await disposeLot(id, Number(n), reason); if (!r.ok) return void toast.error(r.error ?? ""); toast.success(`أُتلفت ${r.n}`); router.refresh(); });
      }}>إتلاف</button>
  );
}

export function DeleteReceiptButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} aria-label="حذف الاستلام" className="text-muted hover:text-red-600"
      onClick={() => { if (confirm("حذف الاستلام؟ تخرج كميته من المخزن.")) start(async () => { const r = await deleteReceipt(id); if (!r.ok) toast.error(r.error ?? ""); router.refresh(); }); }}>
      <Trash2 className="size-4" />
    </button>
  );
}

export function MinQtyInput({ id, name, value }: { id: string; name: string; value: number | null }) {
  const router = useRouter();
  const [v, setV] = useState(value == null ? "" : String(value));
  return <input value={v} onChange={(e) => setV(e.target.value)} onBlur={async () => { await setMinQty(id, v === "" ? null : Number(v)); router.refresh(); }} inputMode="numeric" aria-label={`الحد الأدنى ${name}`} placeholder="3" className="w-16 rounded-md border border-line px-2 py-1 text-center tabular-nums" />;
}

/** The stocktake sheet: the counted quantity of each item / batch (blank rows are left out). */
export interface CountRow { key: string; item_id: string; lot_id: string | null; label: string; lot: string | null; system: number; device?: string | null; expiry?: string | null; price?: number; sold?: number; free?: number }
/**
 * The stocktake sheet, grouped by device: what was sold and given free in the period, what the
 * system has, the count (optional) and its difference, and the sale price — with the totals and a print.
 */
export function CountForm({ rows }: { rows: CountRow[] }) {
  const router = useRouter();
  const [counted, setCounted] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  // Sold/free belong to the item: shown once, on its first row.
  const firstOf = new Set<string>(), seen = new Set<string>();
  for (const r of rows) if (!seen.has(r.item_id)) { seen.add(r.item_id); firstOf.add(r.key); }
  const tot = rows.reduce((a, r) => ({ sold: a.sold + (firstOf.has(r.key) ? r.sold ?? 0 : 0), free: a.free + (firstOf.has(r.key) ? r.free ?? 0 : 0), system: a.system + r.system, value: a.value + r.system * (r.price ?? 0) }), { sold: 0, free: 0, system: 0, value: 0 });
  return (
    <div>
      <div className="data-table overflow-x-auto">
        <table className="text-sm" data-testid="count-list">
          <thead><tr><th>الجهاز</th><th>المادة</th><th>الدفعة</th><th>الإكسباير</th><th>ما تم بيعه</th><th>ما أُعطي مجاناً</th><th>المتبقي (في النظام)</th><th>العدد الفعلي</th><th>الفرق</th><th>سعر البيع</th></tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const c = counted[r.key];
              const diff = c === undefined || c === "" ? null : Number(c) - r.system;
              const dev = r.device ?? "بدون جهاز";
              const newDev = i === 0 || (rows[i - 1].device ?? "بدون جهاز") !== dev;
              const span = newDev ? rows.slice(i).findIndex((x) => (x.device ?? "بدون جهاز") !== dev) : 0;
              return (
                <tr key={r.key} data-item={r.label}>
                  {newDev && <td rowSpan={span < 0 ? rows.length - i : span} className="align-top font-semibold">{dev}</td>}
                  <td>{r.label}</td><td className="font-mono text-xs" dir="ltr">{r.lot ?? "—"}</td>
                  <td className="tabular-nums text-xs" dir="ltr">{r.expiry ?? "—"}</td>
                  <td className="tabular-nums">{firstOf.has(r.key) ? r.sold ?? 0 : ""}</td>
                  <td className="tabular-nums">{firstOf.has(r.key) ? r.free ?? 0 : ""}</td>
                  <td className="tabular-nums font-semibold">{r.system}</td>
                  <td><input value={c ?? ""} onChange={(e) => setCounted({ ...counted, [r.key]: e.target.value })} inputMode="numeric" aria-label={`معدود ${r.label}${r.lot ? ` ${r.lot}` : ""}`} className="w-20 rounded-md border border-line px-2 py-1 text-center" /></td>
                  <td className={`tabular-nums font-semibold ${diff ? (diff < 0 ? "text-red-600" : "text-emerald-700") : ""}`}>{diff == null ? "" : diff > 0 ? `+${diff}` : diff}</td>
                  <td className="tabular-nums">{money(r.price ?? 0)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr className="font-semibold" data-testid="count-totals">
            <td colSpan={4}>المجموع</td><td className="tabular-nums">{tot.sold}</td><td className="tabular-nums">{tot.free}</td><td className="tabular-nums">{tot.system}</td><td colSpan={2} /><td className="tabular-nums" title="قيمة المتبقي بسعر البيع">{money(tot.value)}</td>
          </tr></tfoot>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة الجرد" className={`${field} max-w-sm`} />
        <button type="button" disabled={pending} data-testid="count-save" className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white"
          onClick={() => start(async () => {
            const lines = rows.filter((r) => counted[r.key] !== undefined && counted[r.key] !== "").map((r) => ({ item_id: r.item_id, lot_id: r.lot_id, counted: Number(counted[r.key]) }));
            const res = await saveCount({ note, lines });
            if (!res.ok) return void toast.error(res.error ?? "تعذّر الحفظ");
            toast.success("حُفظ الجرد"); router.push(`/stocktake/${res.id}`);
          })}>حفظ الجرد وتسوية الفروقات</button>
        <button type="button" onClick={() => window.print()} data-testid="count-print" className="rounded-lg border border-line px-4 py-2 text-sm">طباعة ورقة الجرد</button>
      </div>
    </div>
  );
}
