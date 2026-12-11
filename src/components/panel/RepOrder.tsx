"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Smartphone, Search, Minus, Plus, Send, CheckCircle2, X } from "lucide-react";
import { saveQuote } from "@/app/actions/quotes";
import { money, CURRENCY } from "@/lib/utils";

type Item = { id: string; name: string; device: string | null; price: number; discount_pct: number; quantity: number };
type Special = { lab_id: string; item_id: string; price: number | null; discount_pct: number | null };
type Mine = { id: string; quote_no: number; lab_name: string; net_total: number; status: string; rep: string | null };
const STATUS: Record<string, string> = { open: "مفتوح", converted: "تحوّل إلى فاتورة", cancelled: "ملغى" };

/** The rep's phone screen: the lab, the items and quantities, then send. Nothing leaves the stock
 *  until the order is turned into an invoice at the point of sale. */
export function RepOrder(props: { me: string; asRep?: boolean; reps: string[]; labs: { id: string; name: string }[]; items: Item[]; special: Special[]; mine: Mine[]; start: { lab: string; item: string; qty: number } | null }) {
  const router = useRouter();
  const [rep, setRep] = useState(props.me);
  const [lab, setLab] = useState(props.start?.lab ?? "");
  const [q, setQ] = useState("");
  const [cart, setCart] = useState<Map<string, number>>(() => new Map(props.start?.item && props.items.some((i) => i.id === props.start!.item) ? [[props.start.item, props.start.qty]] : []));
  const [notes, setNotes] = useState("");
  const [sent, setSent] = useState<{ id: string } | null>(null);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();

  const priced = (it: Item) => {
    const sp = props.special.find((x) => x.lab_id === lab && x.item_id === it.id);
    return { price: sp?.price ?? it.price, pct: sp?.discount_pct ?? it.discount_pct, special: !!sp };
  };
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return props.items.filter((i) => !t || i.name.toLowerCase().includes(t) || (i.device ?? "").toLowerCase().includes(t)).slice(0, 80);
  }, [props.items, q]);
  const lines = [...cart].map(([id, qty]) => ({ it: props.items.find((i) => i.id === id)!, qty })).filter((x) => x.it && x.qty > 0);
  const total = lines.reduce((a, { it, qty }) => { const p = priced(it); return a + Math.round(qty * p.price * (1 - p.pct / 100)); }, 0);
  const setQty = (id: string, qty: number) => setCart((m) => { const n = new Map(m); if (qty > 0) n.set(id, qty); else n.delete(id); return n; });

  function send() {
    setErr("");
    if (!lab) return setErr("اختر المختبر");
    if (!lines.length) return setErr("أضف مادة واحدة على الأقل");
    start(async () => {
      const r = await saveQuote({
        labId: lab, origin: "rep", rep: rep || undefined, notes: notes || undefined,
        lines: lines.map(({ it, qty }) => { const p = priced(it); return { itemId: it.id, qty, unitPrice: p.price, discountPct: p.pct, isFree: false }; }),
      } as Parameters<typeof saveQuote>[0]);
      if (!r.ok || !r.id) return setErr(r.error ?? "تعذّر الإرسال");
      setSent({ id: r.id }); setCart(new Map()); setNotes(""); setLab("");
      router.refresh();
    });
  }

  if (sent) return (
    <div className="mx-auto max-w-md pt-10 text-center" data-testid="rep-sent">
      <CheckCircle2 className="mx-auto mb-3 size-14 text-emerald-600" />
      <div className="text-xl font-bold">أُرسل الطلب</div>
      <p className="mt-1 text-sm text-muted">يظهر في «عروض الأسعار» لتحويله إلى فاتورة من محطة البيع.</p>
      <div className="mt-5 flex justify-center gap-2">
        <button onClick={() => setSent(null)} className="rounded-2xl bg-brand px-6 py-3 font-semibold text-white">طلب جديد</button>
        {!props.asRep && <Link href={`/quotes/${sent.id}`} className="rounded-2xl border border-line px-6 py-3 font-semibold">عرض الطلب</Link>}
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-lg pb-28">
      <h1 className="mb-1 flex items-center gap-2 text-xl font-bold"><Smartphone className="size-5" /> طلب مندوب</h1>
      <p className="mb-4 text-xs text-muted">صفحة للهاتف: خذ طلب المختبر وأرسله. يصل إلى «عروض الأسعار» ولا يُخصم شيء من المخزن حتى يُحوَّل إلى فاتورة.</p>

      <div className="mb-3 grid gap-2 rounded-2xl border border-line bg-surface p-3">
        {props.asRep ? <div className="px-1 text-sm" data-testid="rep-me">المندوب: <b>{props.me}</b></div> : <input value={rep} onChange={(e) => setRep(e.target.value)} list="rep-names" placeholder="اسم المندوب" aria-label="اسم المندوب" className="rounded-xl border border-line bg-surface px-3 py-2.5 text-base outline-none focus:border-brand" />}
        <datalist id="rep-names">{props.reps.map((r) => <option key={r} value={r} />)}</datalist>
        <select value={lab} onChange={(e) => setLab(e.target.value)} aria-label="المختبر" data-testid="rep-lab" className="rounded-xl border border-line bg-surface px-3 py-2.5 text-base outline-none focus:border-brand">
          <option value="">اختر المختبر…</option>
          {props.labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </div>

      <div className="sticky top-0 z-10 mb-2 flex items-center gap-2 rounded-xl border border-line bg-surface px-3">
        <Search className="size-4 text-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن مادة أو جهاز…" aria-label="بحث المواد" className="w-full bg-transparent py-2.5 text-base outline-none" />
        {q && <button onClick={() => setQ("")} aria-label="مسح البحث"><X className="size-4 text-muted" /></button>}
      </div>
      <ul className="flex flex-col gap-1.5" data-testid="rep-items">
        {shown.map((it) => {
          const qty = cart.get(it.id) ?? 0;
          const p = priced(it);
          return (
            <li key={it.id} data-item={it.name} className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${qty ? "border-brand bg-brand-light/30" : "border-line bg-surface"}`}>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{it.name}</div>
                <div className="text-[11px] text-muted">{it.device ?? ""} · {money(p.price)}{p.pct ? ` −${p.pct}%` : ""}{p.special ? " · سعر خاص" : ""} · متوفر {it.quantity}</div>
              </div>
              {qty > 0 && <button onClick={() => setQty(it.id, qty - 1)} aria-label={`إنقاص ${it.name}`} className="grid size-10 place-items-center rounded-xl border border-line"><Minus className="size-4" /></button>}
              {qty > 0 && <input value={qty} onChange={(e) => setQty(it.id, Math.max(0, Math.round(Number(e.target.value) || 0)))} inputMode="numeric" aria-label={`كمية ${it.name}`} className="w-12 rounded-lg border border-line bg-surface py-2 text-center tabular-nums" />}
              <button onClick={() => setQty(it.id, qty + 1)} aria-label={`إضافة ${it.name}`} className="grid size-10 place-items-center rounded-xl bg-brand text-white"><Plus className="size-4" /></button>
            </li>
          );
        })}
      </ul>

      <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ملاحظات (موعد التوصيل…)" aria-label="ملاحظات الطلب" rows={2} className="mt-3 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand" />

      {props.mine.length > 0 && (
        <div className="mt-4 rounded-2xl border border-line bg-surface p-3" data-testid="rep-today">
          <div className="mb-1 text-xs font-semibold text-muted">طلبات المندوبين اليوم</div>
          <ul className="flex flex-col gap-1 text-sm">
            {props.mine.map((x) => (
              <li key={x.id} className="flex justify-between gap-2">
                {props.asRep ? <span className="truncate">{x.lab_name}</span> : <Link href={`/quotes/${x.id}`} className="truncate underline">{x.lab_name}</Link>}
                <span className="text-xs text-muted">{x.rep ?? ""} · {STATUS[x.status] ?? x.status}</span>
                <b className="tabular-nums">{money(x.net_total)}</b>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 p-3 backdrop-blur md:start-64">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <div className="flex-1 leading-tight"><div className="text-[11px] text-muted">{lines.length} مادة</div><div className="font-bold tabular-nums" data-testid="rep-total">{money(total)} {CURRENCY}</div></div>
          {err && <span className="text-xs text-red-600" role="alert">{err}</span>}
          <button onClick={send} disabled={pending} data-testid="rep-send" className="inline-flex items-center gap-2 rounded-2xl bg-brand px-5 py-3 font-semibold text-white disabled:opacity-60"><Send className="size-4" /> إرسال الطلب</button>
        </div>
      </div>
    </div>
  );
}
