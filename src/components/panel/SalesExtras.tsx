"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Undo2, Ban, Trash2, Search } from "lucide-react";
import { Modal, field } from "@/components/ui/Modal";
import { createReturn, deleteReturn, findReturnable, type ReturnCandidate } from "@/app/actions/returns";
import { money, CURRENCY } from "@/lib/utils";
import { cancelQuote, deleteQuote } from "@/app/actions/quotes";
import { setLabPrice, savePromo, togglePromo, deletePromo } from "@/app/actions/pricing";

const btn = "inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-canvas disabled:opacity-60";

/** «مرتجع» on a valid invoice: which lines come back (a box takes all of a line), how many, and how
 *  they are refunded — with the value as it adds up. */
export function ReturnButton({ saleId, credit, lines, label = "مرتجع", onDone }: { saleId: string; credit: boolean; lines: { id: string; item_name: string; left: number; is_free: boolean; unit?: number }[]; label?: string; onDone?: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [refund, setRefund] = useState(credit ? "credit" : "cash");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const left = lines.filter((l) => l.left > 0);
  if (!left.length) return null;
  /** What is typed, kept between 0 and what is left of the line. */
  const n = (l: (typeof left)[number]) => Math.min(l.left, Math.max(0, Math.round(Number(qty[l.id]) || 0)));
  const picked = left.filter((l) => n(l) > 0);
  const kits = picked.reduce((a, l) => a + n(l), 0);
  const value = picked.reduce((a, l) => a + (l.is_free ? 0 : Math.round((l.unit ?? 0) * n(l))), 0);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btn} data-testid="return-open"><Undo2 className="size-4" /> {label}</button>
      <Modal open={open} onClose={() => setOpen(false)} title="إشعار مرتجع" wide>
        <div className="grid gap-3" data-testid="return-dialog">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button type="button" onClick={() => setQty(Object.fromEntries(left.map((l) => [l.id, String(l.left)])))} data-testid="return-all" className="rounded-lg border border-brand px-2.5 py-1 font-semibold text-brand-dark hover:bg-brand-light">إرجاع الفاتورة كاملة</button>
            <button type="button" onClick={() => setQty({})} data-testid="return-clear" className="rounded-lg border border-line px-2.5 py-1 text-muted hover:bg-canvas">مسح</button>
            <span className="text-muted">علّم المربع لإرجاع الكمية كلها، أو اكتب العدد</span>
          </div>
          <table className="w-full text-sm">
            <thead className="text-right text-xs text-muted"><tr><th className="w-8" /><th className="py-1">المنتج</th><th>المتبقي</th><th>المرتجع</th></tr></thead>
            <tbody>
              {left.map((l) => (
                <tr key={l.id} className="border-t border-line" data-return-line={l.item_name}>
                  <td><input type="checkbox" checked={n(l) === l.left} onChange={(e) => setQty({ ...qty, [l.id]: e.target.checked ? String(l.left) : "" })} data-testid="return-pick" aria-label={`إرجاع كل ${l.item_name}`} className="size-4 accent-brand" /></td>
                  <td className="py-1.5">{l.item_name}{l.is_free && <span className="ms-1 text-[11px] text-green-700">مجاني</span>}</td>
                  <td className="tabular-nums">{l.left}</td>
                  <td><input value={qty[l.id] ?? ""} onChange={(e) => setQty({ ...qty, [l.id]: e.target.value })} inputMode="numeric" aria-label={`مرتجع ${l.item_name}`} className="w-20 rounded-md border border-line px-2 py-1 text-center" /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between rounded-lg bg-canvas px-3 py-2 text-sm" data-testid="return-total">
            <span>{picked.length} منتج · {kits} قطعة</span>
            <b className="tabular-nums">{money(value)} {CURRENCY}</b>
          </div>
          {credit && (
            <label className="text-sm">القيمة
              <select value={refund} onChange={(e) => setRefund(e.target.value)} className={`mt-1 ${field}`}>
                <option value="credit">تُخصم من رصيد الزبون</option><option value="cash">تُعاد نقداً</option>
              </select>
            </label>
          )}
          <label className="text-sm">ملاحظة<input value={note} onChange={(e) => setNote(e.target.value)} className={`mt-1 ${field}`} /></label>
          <button type="button" disabled={pending || !picked.length} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            onClick={() => start(async () => {
              const r = await createReturn(saleId, { lines: picked.map((l) => ({ id: l.id, qty: n(l) })), refund, note });
              if (!r.ok) return void toast.error(r.error ?? "تعذّر الحفظ");
              toast.success("سُجّل المرتجع"); setOpen(false); setQty({});
              if (onDone) { onDone(); router.refresh(); } else router.push("/returns");
            })}>حفظ المرتجع</button>
        </div>
      </Modal>
    </>
  );
}

/** «مرتجع جديد» on the returns page: find the invoice by its lab or number, then return from it. */
export function ReturnFinder() {
  const [term, setTerm] = useState("");
  const [found, setFound] = useState<ReturnCandidate[] | null>(null);
  const [pending, start] = useTransition();
  const search = () => { const t = term.trim(); if (t) start(async () => setFound(await findReturnable(t))); };
  return (
    <div className="mb-4 rounded-xl border border-line bg-surface p-4" data-testid="return-new">
      <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><Undo2 className="size-4" /> مرتجع جديد</div>
      <div className="flex gap-2">
        <input value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); search(); } }} placeholder="اسم الزبون أو رقم الفاتورة…" data-testid="return-find" className={field} />
        <button type="button" onClick={search} disabled={pending || !term.trim()} className={btn}><Search className="size-4" /> بحث</button>
      </div>
      {found && (
        found.length === 0 ? <p className="mt-2 text-sm text-muted">لا توجد فاتورة فيها منتجات يمكن إرجاعها</p> : (
          <ul className="mt-3 divide-y divide-line text-sm" data-testid="return-found">
            {found.map((s) => (
              <li key={s.id} data-left={s.lines.reduce((n, l) => n + l.left, 0)} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><b className="tabular-nums">#{s.sale_no}</b> · {s.lab_name} · <span className="tabular-nums text-muted">{s.sale_date}</span> · <span className="tabular-nums">{money(s.net_total)}</span></span>
                <ReturnButton key={s.lines.map((l) => l.left).join()} saleId={s.id} credit={s.pay === "credit"} lines={s.lines} label="إرجاع" onDone={search} />
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}

export function DeleteReturnButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} aria-label="حذف المرتجع" className="grid size-8 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50"
      onClick={() => { if (confirm("حذف المرتجع؟ تخرج منتجاته من المخزن مرة أخرى.")) start(async () => { const r = await deleteReturn(id); if (!r.ok) toast.error(r.error ?? ""); router.refresh(); }); }}>
      <Trash2 className="size-4" />
    </button>
  );
}

export function QuoteTools({ id, open, canDelete }: { id: string; open: boolean; canDelete: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <>
      {open && <a href={`/pos?quote=${id}`} className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white" data-testid="quote-convert">تحويل إلى فاتورة</a>}
      {open && <button type="button" disabled={pending} className={btn} onClick={() => start(async () => { await cancelQuote(id); router.refresh(); })}><Ban className="size-4" /> إلغاء العرض</button>}
      {canDelete && <button type="button" disabled={pending} className={`${btn} text-red-600`} onClick={() => { if (confirm("حذف العرض نهائياً؟")) start(async () => { await deleteQuote(id); router.push("/quotes"); }); }}><Trash2 className="size-4" /> حذف</button>}
    </>
  );
}

/** One item's special price / discount for the chosen lab (saved when the field loses focus). */
export function LabPriceCells({ labId, itemId, name, price, pct }: { labId: string; itemId: string; name: string; price: number | null; pct: number | null }) {
  const router = useRouter();
  const [p, setP] = useState(price == null ? "" : String(price));
  const [d, setD] = useState(pct == null ? "" : String(pct));
  const save = async (np: string, nd: string) => { await setLabPrice(labId, itemId, { price: np === "" ? null : Number(np), discount_pct: nd === "" ? null : Number(nd) }); router.refresh(); };
  return (
    <>
      <td><input value={p} onChange={(e) => setP(e.target.value)} onBlur={() => save(p, d)} inputMode="decimal" aria-label={`سعر خاص ${name}`} className="w-28 rounded-md border border-line px-2 py-1 tabular-nums" /></td>
      <td><input value={d} onChange={(e) => setD(e.target.value)} onBlur={() => save(p, d)} inputMode="decimal" aria-label={`خصم خاص ${name}`} className="w-20 rounded-md border border-line px-2 py-1 tabular-nums" /></td>
    </>
  );
}

export function PromoForm({ targets }: { targets: { value: string; label: string }[] }) {
  const router = useRouter();
  const [target, setTarget] = useState("");
  const [buy, setBuy] = useState("");
  const [free, setFree] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-end gap-2" data-testid="promo-form">
      <label className="text-xs text-muted">المنتج أو القسم
        <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="هدف العرض" className={`mt-1 ${field} w-64`}>
          <option value="">اختر…</option>{targets.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
      </label>
      <label className="text-xs text-muted">اشترِ<input value={buy} onChange={(e) => setBuy(e.target.value)} inputMode="numeric" aria-label="اشترِ" className={`mt-1 ${field} w-20`} /></label>
      <label className="text-xs text-muted">مجاناً<input value={free} onChange={(e) => setFree(e.target.value)} inputMode="numeric" aria-label="مجاناً" className={`mt-1 ${field} w-20`} /></label>
      <label className="text-xs text-muted">من<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`mt-1 ${field}`} /></label>
      <label className="text-xs text-muted">إلى<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`mt-1 ${field}`} /></label>
      <button type="button" disabled={pending} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white"
        onClick={() => start(async () => { const r = await savePromo({ name: "", target, buy: Number(buy), free: Number(free), from, to }); if (!r.ok) return void toast.error(r.error ?? ""); setBuy(""); setFree(""); router.refresh(); })}>
        إضافة العرض
      </button>
    </div>
  );
}
export function PromoRowTools({ id, active }: { id: string; active: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="flex gap-1">
      <button type="button" disabled={pending} className={btn} onClick={() => start(async () => { await togglePromo(id, !active); router.refresh(); })}>{active ? "إيقاف" : "تفعيل"}</button>
      <button type="button" disabled={pending} aria-label="حذف العرض" className={`${btn} text-red-600`} onClick={() => start(async () => { await deletePromo(id); router.refresh(); })}><Trash2 className="size-4" /></button>
    </div>
  );
}
