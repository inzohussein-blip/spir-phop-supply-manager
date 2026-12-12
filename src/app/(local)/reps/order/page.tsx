"use client";

import { useEffect, useMemo, useState } from "react";
import { Smartphone, Search, Minus, Plus, Send, CheckCircle2, X } from "lucide-react";
import { getLabs, itemRows, priceFor, ensureLab } from "@/lib/supply/store";
import { getPrefs } from "@/lib/supply/prefs";
import { getQuotes, saveQuote, quoteState, QUOTE_LABEL } from "@/lib/supply/quotes";
import { currentUser } from "@/lib/supply/staff";
import { money, CURRENCY } from "@/lib/utils";
import { todayYmd } from "@/lib/local/util";

type Row = ReturnType<typeof itemRows>[number];

/**
 * «طلب مندوب» (in «محطة المندوبين والتوصيل»): the rep takes a lab's order on the phone — the lab, the items and quantities — and
 * sends it. It reaches the station (on this device, or on the others through the company's sync)
 * as an open order in «عروض الأسعار», to be turned into an invoice there.
 */
export default function RepOrderPage() {
  const prefs = getPrefs();
  const [items, setItems] = useState<Row[]>([]);
  const [labs, setLabs] = useState<ReturnType<typeof getLabs>>([]);
  const [rep, setRep] = useState("");
  const [lab, setLab] = useState("");
  const [phone, setPhone] = useState("");
  const [q, setQ] = useState("");
  const [cart, setCart] = useState<Map<string, number>>(new Map());
  const [notes, setNotes] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    setItems(itemRows().filter((i) => i.is_active));
    setLabs(getLabs().filter((l) => l.is_active));
    setRep(currentUser()?.name ?? (() => { try { return localStorage.getItem("spir.rep.name") ?? ""; } catch { return ""; } })());
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);
  const known = labs.find((l) => l.name.trim() === lab.trim());
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return items.filter((i) => !t || i.name.toLowerCase().includes(t) || (i.device_name ?? "").toLowerCase().includes(t)).slice(0, 60);
  }, [items, q]);
  const priced = (it: Row) => (prefs.labPrices ? priceFor(known?.id, it) : { price: it.price, pct: it.discount_pct, special: false });
  const lines = [...cart].map(([id, qty]) => ({ it: items.find((i) => i.id === id)!, qty })).filter((x) => x.it && x.qty > 0);
  const total = lines.reduce((a, { it, qty }) => { const p = priced(it); return a + Math.round(qty * p.price * (1 - p.pct / 100)); }, 0);
  const mine = useMemo(() => getQuotes().filter((x) => x.origin === "rep" && x.date === todayYmd() && (!rep || x.rep === rep)).sort((a, b) => b.created_at - a.created_at), [rep, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const setQty = (id: string, qty: number) => setCart((m) => { const n = new Map(m); if (qty > 0) n.set(id, qty); else n.delete(id); return n; });

  if (!prefs.repOrders) return <p className="text-sm text-muted">طلبات المندوبين مطفأة — <a href="/reps/settings#order" className="text-brand-dark underline">شغّلها من الإعدادات</a>.</p>;

  async function send() {
    setErr("");
    if (!lab.trim()) { setErr("اكتب اسم الزبون"); return; }
    if (!lines.length) { setErr("أضف منتج واحد على الأقل"); return; }
    const labId = ensureLab(lab, { phone });
    const r = await saveQuote({
      labId, labName: lab, labPhone: phone || known?.phone, rep: rep || undefined, notes: notes || undefined, validDays: prefs.quoteValidDays, origin: "rep",
      lines: lines.map(({ it, qty }) => { const p = priced(it); return { itemId: it.id, qty, unitPrice: p.price, discountPct: p.pct, isFree: false }; }),
    });
    if (!r.ok) { setErr(r.error ?? "تعذّر الإرسال"); return; }
    try { if (rep) localStorage.setItem("spir.rep.name", rep); } catch { /* ignore */ }
    setSent(getQuotes().find((x) => x.id === r.id)?.quote_ref ?? "");
    setCart(new Map()); setNotes(""); setLab(""); setPhone(""); setTick((n) => n + 1);
  }

  if (sent !== null) {
    return (
      <div className="mx-auto max-w-md pt-10 text-center" data-testid="rep-sent">
        <CheckCircle2 className="mx-auto mb-3 size-14 text-emerald-600" />
        <div className="text-xl font-bold">أُرسل الطلب</div>
        <p className="mt-1 text-sm text-muted">رقمه <b dir="ltr">{sent}</b> — يظهر في محطة البيع ضمن «عروض الأسعار» لتحويله إلى فاتورة.</p>
        <button onClick={() => setSent(null)} className="mt-5 rounded-2xl bg-brand px-6 py-3 font-semibold text-white">طلب جديد</button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg pb-28">
      <h1 className="mb-1 flex items-center gap-2 text-xl font-bold"><Smartphone className="size-5" /> طلب مندوب</h1>
      <p className="mb-4 text-xs text-muted">صفحة للهاتف: خذ طلب الزبون وأرسله إلى محطة البيع. لا يُخصم شيء من المخزن حتى يُحوَّل إلى فاتورة.</p>

      <div className="mb-3 grid gap-2 rounded-2xl border border-line bg-surface p-3">
        <input value={rep} onChange={(e) => setRep(e.target.value)} list="rep-names" placeholder="اسم المندوب" aria-label="اسم المندوب" disabled={!!currentUser()} className="rounded-xl border border-line bg-surface px-3 py-2.5 text-base outline-none focus:border-brand" />
        <datalist id="rep-names">{prefs.reps.map((r) => <option key={r} value={r} />)}</datalist>
        <input value={lab} onChange={(e) => setLab(e.target.value)} list="rep-labs" placeholder="الزبون" aria-label="الزبون" data-testid="rep-lab" className="rounded-xl border border-line bg-surface px-3 py-2.5 text-base outline-none focus:border-brand" />
        <datalist id="rep-labs">{labs.map((l) => <option key={l.id} value={l.name} />)}</datalist>
        {lab.trim() && !known && <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="هاتف الزبون (زبون جديد)" inputMode="tel" dir="ltr" className="rounded-xl border border-line bg-surface px-3 py-2.5 text-base outline-none focus:border-brand" />}
      </div>

      <div className="sticky top-14 z-10 mb-2 flex items-center gap-2 rounded-xl border border-line bg-surface px-3 md:top-0">
        <Search className="size-4 text-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن منتج أو قسم…" aria-label="بحث المنتجات" className="w-full bg-transparent py-2.5 text-base outline-none" />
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
                <div className="text-[11px] text-muted">{it.device_name ?? ""} · {money(p.price)}{p.pct ? ` −${p.pct}%` : ""}{prefs.showStock ? ` · متوفر ${it.quantity}` : ""}</div>
              </div>
              {qty > 0 && <button onClick={() => setQty(it.id, qty - 1)} aria-label={`إنقاص ${it.name}`} className="grid size-10 place-items-center rounded-xl border border-line"><Minus className="size-4" /></button>}
              {qty > 0 && <input value={qty} onChange={(e) => setQty(it.id, Math.max(0, Math.round(Number(e.target.value) || 0)))} inputMode="numeric" aria-label={`كمية ${it.name}`} className="w-12 rounded-lg border border-line bg-surface py-2 text-center tabular-nums" />}
              <button onClick={() => setQty(it.id, qty + 1)} aria-label={`إضافة ${it.name}`} className="grid size-10 place-items-center rounded-xl bg-brand text-white"><Plus className="size-4" /></button>
            </li>
          );
        })}
      </ul>

      <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ملاحظات للمحطة (موعد التوصيل…)" rows={2} className="mt-3 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand" />

      {mine.length > 0 && (
        <div className="mt-4 rounded-2xl border border-line bg-surface p-3">
          <div className="mb-1 text-xs font-semibold text-muted">طلباتي اليوم</div>
          <ul className="flex flex-col gap-1 text-sm">{mine.map((x) => <li key={x.id} className="flex justify-between gap-2"><span className="truncate">{x.lab_name}</span><span className="text-xs text-muted">{QUOTE_LABEL[quoteState(x)]}</span><b className="tabular-nums">{money(x.net_total)}</b></li>)}</ul>
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 p-3 backdrop-blur md:start-72">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <div className="flex-1 leading-tight"><div className="text-[11px] text-muted">{lines.length} منتج</div><div className="font-bold tabular-nums">{money(total)} {CURRENCY}</div></div>
          {err && <span className="text-xs text-red-600" role="alert">{err}</span>}
          <button onClick={send} data-testid="rep-send" className="inline-flex items-center gap-2 rounded-2xl bg-brand px-5 py-3 font-semibold text-white"><Send className="size-4" /> إرسال الطلب</button>
        </div>
      </div>
    </div>
  );
}
