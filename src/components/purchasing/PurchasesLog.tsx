"use client";

import { useMemo, useState } from "react";
import { Trash2, Search, Pencil } from "lucide-react";
import { deletePurchases, receivePurchase, isStocked, type Purchase } from "@/lib/purchasing/store";
import { money } from "@/lib/utils";
import { receiptShortfall } from "@/lib/supply/store";
import { supplierColors } from "./supplierColor";

/** A purchase's materials, each device on a line of its own (the device's name, then its materials). */
function byDevice(items: Purchase["items"]): [string, Purchase["items"]][] {
  const groups = new Map<string, Purchase["items"]>();
  for (const it of items) { const d = (it.device ?? "").trim(); (groups.get(d) ?? groups.set(d, []).get(d)!).push(it); }
  return [...groups];
}

/**
 * The purchases log: search, select and delete (what a purchase brought into the stock leaves it),
 * receive an ordered purchase into the stock, or edit one (opened in the entry form, saved in its
 * place). The parent reloads its data after each change.
 */
export function PurchasesLog({ purchases, onChanged, onMsg, onEdit }: { purchases: Purchase[]; onChanged: () => void; onMsg: (m: string) => void; onEdit?: (p: Purchase) => void }) {
  const [q, setQ] = useState("");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the suppliers list is re-read with the purchases
  const colorOf = useMemo(() => supplierColors(), [purchases]);
  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return purchases;
    return purchases.filter((p) => (p.supplierName ?? "").toLowerCase().includes(term) || p.items.some((it) => it.name.toLowerCase().includes(term) || (it.device ?? "").toLowerCase().includes(term)));
  }, [purchases, q]);

  function remove(ids: string[]) {
    if (ids.length === 0) return;
    // Part of it already sold: say so — the stock would go below zero.
    const short = receiptShortfall(ids);
    const warn = short.length ? `\n\nتنبيه: بيع جزء من هذا المنتجات، فيصبح رصيدها سالباً:\n• ${short.join("\n• ")}` : "";
    if (!window.confirm((ids.length === 1 ? "حذف هذه العملية؟ (ما أدخلته إلى المخزن يخرج منه)" : `حذف ${ids.length} عملية؟ (ما أدخلته إلى المخزن يخرج منه)`) + warn)) return;
    deletePurchases(ids);
    setChecked((c) => { const n = new Set(c); ids.forEach((id) => n.delete(id)); return n; });
    onChanged();
  }
  function toggle(id: string) { setChecked((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; }); }
  const allChecked = filtered.length > 0 && filtered.every((p) => checked.has(p.id));
  function toggleAll() {
    setChecked((c) => { const n = new Set(c); if (allChecked) filtered.forEach((p) => n.delete(p.id)); else filtered.forEach((p) => n.add(p.id)); return n; });
  }

  return (
    <div data-testid="purchases-log">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3">
          <Search className="size-4 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالمورّد أو القسم أو المنتج…" className="w-full bg-transparent py-2 text-sm outline-none" />
        </div>
        {checked.size > 0 && (
          <button onClick={() => remove(Array.from(checked))} className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700">
            <Trash2 className="size-4" /> حذف المحدَّد ({checked.size})
          </button>
        )}
      </div>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-right text-muted">
            <tr>
              <th className="px-4 py-3"><input type="checkbox" checked={allChecked} onChange={toggleAll} className="size-4 align-middle" aria-label="تحديد الكل" /></th>
              <th className="px-4 py-3 font-medium">التاريخ</th>
              <th className="px-4 py-3 font-medium">المورّد</th>
              <th className="px-4 py-3 font-medium">البنود</th>
              <th className="px-4 py-3 font-medium">الإجمالي</th>
              <th className="px-4 py-3 font-medium">الدفع</th>
              <th className="px-4 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-muted">{purchases.length === 0 ? "لا عمليات شراء بعد" : "لا نتائج مطابقة"}</td></tr>}
            {filtered.map((p) => (
              <tr key={p.id} className={`border-b border-line last:border-0 hover:bg-canvas ${checked.has(p.id) ? "bg-amber-50" : ""}`} data-supplier-color={colorOf(p).edge}>
                <td className="px-4 py-3" style={{ borderInlineStart: `4px solid ${colorOf(p).edge}` }}><input type="checkbox" checked={checked.has(p.id)} onChange={() => toggle(p.id)} className="size-4 align-middle" aria-label={`تحديد عملية ${p.date}`} /></td>
                <td className="whitespace-nowrap px-4 py-3 text-muted">{p.date}</td>
                <td className="px-4 py-3 font-medium">
                  {p.supplierName
                    ? <span className="inline-block rounded-full px-2.5 py-0.5" style={{ background: colorOf(p).bg, color: colorOf(p).fg }} data-testid="purchase-supplier">{p.supplierName}</span>
                    : "—"}
                  {p.supplierRef && <div className="text-[11px] font-normal text-muted" dir="ltr">فاتورة {p.supplierRef}</div>}
                </td>
                <td className="px-4 py-3 text-muted">
                  {byDevice(p.items).map(([dev, its], gi) => (
                    <div key={dev || "-"} className={gi > 0 ? "mt-1.5 border-t border-line pt-1.5" : ""} data-testid="purchase-device-group">
                      {dev && <span className="font-semibold text-ink">{dev}: </span>}
                      {its.map((it) => `${it.name} × ${it.qty}${it.lot ? ` (${it.lot}${it.expiry ? ` · ${it.expiry}` : ""})` : it.expiry ? ` (${it.expiry})` : ""}`).join("، ")}
                    </div>
                  ))}
                </td>
                <td className="px-4 py-3 font-medium tabular-nums">{money(p.total)} د.ع</td>
                <td className="px-4 py-3">
                  {p.paid
                    ? <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-brand-dark">مدفوعة</span>
                    : <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-600">غير مدفوعة</span>}
                  {p.ordered
                    ? <button data-testid="purchase-receive" onClick={() => { const n = receivePurchase(p.id); onMsg(n ? `استُلمت الطلبية وأُضيفت ${n} منتج إلى المخزن.` : "استُلمت الطلبية."); onChanged(); }} className="ms-1 rounded-full bg-amber-500 px-2 py-0.5 text-xs font-semibold text-white hover:bg-amber-600">بانتظار الاستلام — استلام</button>
                    : isStocked(p) && <span className="ms-1 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">دخلت المخزن</span>}
                </td>
                <td className="flex gap-1 px-4 py-3">
                  {onEdit && <button onClick={() => onEdit(p)} aria-label="تعديل العملية" data-testid="purchase-edit" className="grid size-7 place-items-center rounded-lg border border-line text-ink hover:bg-canvas"><Pencil className="size-4" /></button>}
                  <button onClick={() => remove([p.id])} aria-label="حذف العملية" className="grid size-7 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
