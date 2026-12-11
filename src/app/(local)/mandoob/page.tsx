"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, Minus, Plus, Send, CheckCircle2, ShoppingBag } from "lucide-react";
import { money, CURRENCY } from "@/lib/utils";
import { useMandoob } from "@/components/mandoob/MandoobShell";
import { api, ERR, field, STOCK, type Item, type Order } from "@/components/mandoob/shared";

/** «طلب جديد»: the lab (only the rep's own), the items at the company's prices, then send. */
export default function MandoobOrder() {
  const { me, code, setMe } = useMandoob();
  const [lab, setLab] = useState("");
  const [q, setQ] = useState("");
  const [cart, setCart] = useState<Map<string, number>>(new Map());
  const [notes, setNotes] = useState("");
  const [sent, setSent] = useState<false | "sent" | "queued">(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const special = (it: Item) => !!(lab && me.prices[lab]?.[it.id]);
  const priced = (it: Item) => (lab && me.prices[lab]?.[it.id]) || { price: it.price, pct: it.pct };
  const stockOf = (it: Item) => it.stock ?? (it.inStock ? "ok" : "out");
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return me.items.filter((i) => !t || i.name.toLowerCase().includes(t) || i.device.toLowerCase().includes(t)).slice(0, 80);
  }, [me, q]);
  const lines = [...cart].map(([id, qty]) => ({ it: me.items.find((i) => i.id === id), qty })).filter((x): x is { it: Item; qty: number } => !!x.it && x.qty > 0);
  const total = lines.reduce((a, { it, qty }) => { const p = priced(it); return a + Math.round(qty * p.price * (1 - p.pct / 100)); }, 0);
  const setQty = (id: string, n: number) => setCart((m) => { const x = new Map(m); if (n > 0) x.set(id, n); else x.delete(id); return x; });

  async function send() {
    setErr("");
    if (!lab) return setErr("bad_lab");
    if (!lines.length) return setErr("no_lines");
    setBusy(true);
    const r = await api(code, "order", { labId: lab, notes, lines: lines.map(({ it, qty }) => ({ itemId: it.id, qty })) });
    setBusy(false);
    if (!r.ok) return setErr(String(r.error ?? "unreachable"));
    setMe((m) => ({ ...m, orders: (r.orders as Order[]) ?? m.orders }));
    setCart(new Map()); setNotes(""); setSent(r.queued ? "queued" : "sent");
  }

  if (sent) return (
    <div className="mx-auto max-w-lg p-8 text-center" data-testid="mandoob-sent">
      <CheckCircle2 className="mx-auto mb-2 size-14 text-emerald-600" />
      <div className="text-xl font-bold">{sent === "queued" ? "حُفظ الطلب على الهاتف" : "أُرسل الطلب إلى الشركة"}</div>
      <p className="mt-1 text-sm text-muted">{sent === "queued" ? "لا يوجد اتصال الآن — يُرسل تلقائياً عند عودة الاتصال." : "تتابع حالته في «طلباتي»."}</p>
      <div className="mt-4 flex justify-center gap-2">
        <button type="button" onClick={() => setSent(false)} className="rounded-2xl bg-brand px-6 py-3 font-semibold text-white">طلب جديد</button>
        <Link href="/mandoob/orders" className="rounded-2xl border border-line px-6 py-3 font-semibold">طلباتي</Link>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-lg pb-28">
      <h1 className="mb-3 flex items-center gap-2 text-2xl font-bold"><ShoppingBag className="size-6 text-brand" /> طلب جديد</h1>
      {err && <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{ERR[err] ?? "تعذّر الطلب."}</p>}
      <select value={lab} onChange={(e) => setLab(e.target.value)} aria-label="المختبر" className={`mb-2 ${field}`} data-testid="mandoob-lab">
        <option value="">اختر المختبر…</option>
        {me.labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
      {me.labs.length === 0 && <p className="mb-2 text-sm text-amber-800">لم تُسند إليك مختبرات بعد — راجع شركتك.</p>}
      <div className="mb-2 flex items-center gap-2 rounded-xl border border-line bg-surface px-3">
        <Search className="size-4 text-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن مادة أو جهاز…" aria-label="بحث المواد" className="w-full bg-transparent py-2.5 text-base outline-none" />
      </div>
      <ul className="flex flex-col gap-1.5" data-testid="mandoob-items">
        {shown.map((it) => {
          const qty = cart.get(it.id) ?? 0, p = priced(it);
          return (
            <li key={it.id} data-item={it.name} className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${qty ? "border-brand bg-brand-light/30" : "border-line bg-surface"}`}>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-medium">{it.name}</span>
                  <span className={`shrink-0 rounded-full px-1.5 text-[10px] font-semibold ${STOCK[stockOf(it)][1]}`} data-testid="item-stock" data-stock={stockOf(it)}>{STOCK[stockOf(it)][0]}</span>
                </div>
                <div className="text-[11px] text-muted">{it.device} · {money(p.price)}{p.pct ? ` −${p.pct}%` : ""}
                  {special(it) && <span className="ms-1 rounded bg-violet-50 px-1 text-violet-700" data-testid="item-special">سعر خاص للمختبر</span>}
                  {it.promo && <span className="ms-1 rounded bg-amber-50 px-1 text-amber-800" data-testid="item-promo">عرض: {it.promo.buy} + {it.promo.free} مجاناً</span>}
                </div>
              </div>
              {qty > 0 && <button type="button" onClick={() => setQty(it.id, qty - 1)} aria-label={`إنقاص ${it.name}`} className="grid size-10 place-items-center rounded-xl border border-line"><Minus className="size-4" /></button>}
              {qty > 0 && <input value={qty} onChange={(e) => setQty(it.id, Math.max(0, Math.round(Number(e.target.value) || 0)))} inputMode="numeric" aria-label={`كمية ${it.name}`} className="w-12 rounded-lg border border-line bg-surface py-2 text-center" />}
              <button type="button" onClick={() => setQty(it.id, qty + 1)} aria-label={`إضافة ${it.name}`} className="grid size-10 place-items-center rounded-xl bg-brand text-white"><Plus className="size-4" /></button>
            </li>
          );
        })}
      </ul>
      <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="ملاحظات للشركة (موعد التوصيل…)" aria-label="ملاحظات" className={`mt-3 ${field} text-sm`} />
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <div className="flex-1 leading-tight"><div className="text-[11px] text-muted">{lines.length} مادة</div><div className="font-bold tabular-nums" data-testid="mandoob-total">{money(total)} {CURRENCY}</div></div>
          <button type="button" disabled={busy} onClick={() => void send()} className="inline-flex items-center gap-2 rounded-2xl bg-brand px-5 py-3 font-semibold text-white disabled:opacity-60" data-testid="mandoob-send"><Send className="size-4" /> إرسال</button>
        </div>
      </div>
    </div>
  );
}
