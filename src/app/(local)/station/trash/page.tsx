"use client";

import { useMemo, useState } from "react";
import { RotateCcw, Trash2, ReceiptText, Search } from "lucide-react";
import { getTrash, restoreSale, purgeTrash, saleRef, type Sale } from "@/lib/supply/store";
import { money } from "@/lib/utils";

const fmt = (ms: number) => new Date(ms).toLocaleString("ar-IQ-u-nu-latn");

/** «سلة المحذوفات»: deleted invoices, restorable (their items leave the stock again). */
export default function StationTrashPage() {
  // The station renders once its data is loaded (LocalDataGate), so the bin can be read at once.
  const [items, setItems] = useState<Sale[]>(() => [...getTrash()].sort((a, b) => (b.deleted_at ?? 0) - (a.deleted_at ?? 0)));
  const [q, setQ] = useState("");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState("");
  const load = () => { setItems([...getTrash()].sort((a, b) => (b.deleted_at ?? 0) - (a.deleted_at ?? 0))); setChecked(new Set()); };

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? items.filter((x) => x.lab_name.toLowerCase().includes(t) || saleRef(x).toLowerCase().includes(t)) : items;
  }, [items, q]);

  async function restore(ids: string[]) {
    if (!ids.length) return;
    let n = 0;
    const errs: string[] = [];
    for (const id of ids) {
      const r = await restoreSale(id);
      if (r.ok) n++; else if (r.error) errs.push(r.error);
    }
    setMsg([n ? `استُرجعت ${n} فاتورة.` : "", ...errs].filter(Boolean).join(" "));
    load();
  }
  async function purge(ids?: string[]) {
    const n = ids ? ids.length : items.length;
    if (!n) return;
    if (!window.confirm(ids ? `حذف ${n} فاتورة نهائياً؟ لا يمكن استرجاعها بعدها.` : "إفراغ السلة وحذف كل ما فيها نهائياً؟")) return;
    if (ids) for (const id of ids) await purgeTrash(id); else await purgeTrash();
    setMsg(ids ? `حُذفت ${n} فاتورة نهائياً.` : "أُفرغت السلة.");
    load();
  }
  const toggle = (id: string) => setChecked((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div>
      <div className="mb-5">
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Trash2 className="size-6" /> سلة المحذوفات</h1>
        <p className="mt-1 text-sm text-muted">
          الفواتير المحذوفة تبقى هنا حتى تُسترجع أو تُحذف نهائياً. عند الحذف عادت منتجاتها إلى المخزن، وعند الاسترجاع تُخصم منه من جديد.
        </p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex min-w-56 flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3">
          <Search className="size-4 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالزبون أو رقم الفاتورة…" className="w-full bg-transparent py-2 text-sm outline-none" />
        </div>
        {checked.size > 0 && (
          <>
            <button onClick={() => restore([...checked])} className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
              <RotateCcw className="size-4" /> استرجاع المحدَّد ({checked.size})
            </button>
            <button onClick={() => purge([...checked])} className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-2 text-sm text-red-700 hover:bg-red-50">
              حذف نهائي ({checked.size})
            </button>
          </>
        )}
        {items.length > 0 && (
          <button onClick={() => purge()} className="rounded-lg border border-line px-3 py-2 text-sm text-red-700 hover:bg-red-50">إفراغ السلة</button>
        )}
      </div>
      {msg && <p className="mb-3 text-sm text-brand-dark" role="status">{msg}</p>}

      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]" data-testid="trash-list">
        {shown.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted">{items.length ? "لا نتائج مطابقة." : "السلة فارغة."}</p>
        ) : (
          <ul>
            {shown.map((x) => (
              <li key={x.id} data-trash={x.lab_name} className={`flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 last:border-0 ${checked.has(x.id) ? "bg-brand-light/40" : ""}`}>
                <input type="checkbox" checked={checked.has(x.id)} onChange={() => toggle(x.id)} className="size-4" aria-label={`تحديد ${saleRef(x)}`} />
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">
                  <ReceiptText className="size-3.5" /> فاتورة <span dir="ltr">{saleRef(x)}</span>
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{x.lab_name}</div>
                  <div className="text-xs text-muted">
                    {x.sale_date} · {x.lines.length} بند · <b className="tabular-nums">{money(x.net_total)}</b>{x.status !== "done" ? " · ملغاة" : ""} · حُذفت {x.deleted_at ? fmt(x.deleted_at) : "—"}
                  </div>
                </div>
                <button onClick={() => restore([x.id])} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1 text-xs hover:bg-canvas"><RotateCcw className="size-3.5" /> استرجاع</button>
                <button onClick={() => purge([x.id])} title="حذف نهائي" aria-label="حذف نهائي" className="grid size-7 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
