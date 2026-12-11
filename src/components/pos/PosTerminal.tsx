"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Gift, Minus, Plus, Search, ShoppingCart, Trash2, Building2, History, Star, PauseCircle, PlayCircle, X, AlertTriangle } from "lucide-react";
import { Button, Card, EmptyState } from "@/components/ui/primitives";
import { field } from "@/components/ui/Modal";
import type { SaleInput } from "@/lib/supply/types";

export type SaveSale = (input: SaleInput, label: string) => Promise<{ status: "synced"; id: string } | { status: "queued" } | { status: "error"; error: string }>;
import { money, CURRENCY, cn } from "@/lib/utils";

export interface PosLab {
  id: string;
  name: string;
  phone: string | null;
  city: string | null;
  is_active: boolean;
}

export interface PosItem {
  id: string;
  name: string;
  price: number;
  discount_pct: number;
  quantity: number;
  unit: string;
  device_name: string | null;
  /** The item's cost, to warn when a price goes under it. */
  cost?: number;
}

interface Line {
  key: number;
  item: PosItem;
  qty: number;
  price: number;
  pct: number;
  free: boolean;
  note: string;
  /** A free line added by a promotion (kept in step with its paid line). */
  promo?: boolean;
}

const cell = "w-full rounded-md border border-line bg-surface px-2 py-1 text-sm outline-none focus:border-brand tabular-nums";

function calc(l: Line) {
  // A free line counts at its price in the total and comes off again as a discount.
  if (l.free) { const v = Math.round(l.qty * l.price); return { gross: v, discount: v, total: 0, freeValue: v }; }
  const gross = Math.round(l.qty * l.price);
  const discount = Math.round((gross * l.pct) / 100);
  return { gross, discount, total: gross - discount, freeValue: 0 };
}

/** A saved invoice opened for editing (?edit=): its lab, lines and payment. */
export interface PosEdit {
  id: string; saleNo: number; labId: string; date: string; notes: string; pay: "cash" | "credit"; due: string; rep?: string;
  lines: { itemId: string; qty: number; price: number; pct: number; free: boolean; note: string }[];
}
export type UpdateSale = (id: string, input: SaleInput) => Promise<{ ok: boolean; id?: string; error?: string }>;
/** Save a quotation (the admin panel). */
export type SaveQuote = (input: SaleInput & { validDays?: number }) => Promise<{ ok: boolean; id?: string; error?: string }>;
/** An open quotation turned into an invoice (?quote=). */
export interface PosFromQuote { id: string; quoteNo: number; labId: string; notes: string; lines: PosEdit["lines"] }
/** A lab's own price / discount per item (lab → item → values). */
export type LabPriceMap = Record<string, Record<string, { price: number | null; pct: number | null }>>;
/** Buy `buy`, get `free` free — for an item, or every item of a device. */
export interface PosPromo { item_id: string | null; device_name: string | null; buy: number; free: number }

/** A lab's last invoice and the items it orders most (the admin panel reads them from the database). */
export interface PosHistory { last: { saleNo: number; lines: { itemId: string; qty: number; free: boolean; note: string }[] } | null; top: string[] }
export type LoadHistory = (labId: string) => Promise<PosHistory>;

/** An invoice put aside on this browser, to serve another lab first. */
interface PosDraft { id: string; at: number; labId: string; notes: string; rep: string; pay: "cash" | "credit"; mode?: "invoice" | "quote"; date?: string; due?: string; lines: { itemId: string; qty: number; price: number; pct: number; free: boolean; note: string }[] }
const DRAFTS = "pos.drafts.v1";
function readDrafts(): PosDraft[] {
  try { const v = JSON.parse(localStorage.getItem(DRAFTS) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
function writeDrafts(list: PosDraft[]) {
  try { localStorage.setItem(DRAFTS, JSON.stringify(list)); } catch { /* storage blocked: the list lives for this visit only */ }
}
/** Two discounts one after the other, as one percent. */
const compose = (a: number, b: number) => Math.round((100 - ((100 - a) * (100 - b)) / 100) * 100) / 100;
/** Unit price after the line's discount under the item's cost. */
const underCost = (l: Line) => !l.free && (l.item.cost ?? 0) > 0 && l.price * (1 - l.pct / 100) < (l.item.cost ?? 0);

function promoFor(promos: PosPromo[], item: PosItem) {
  return promos.find((p) => p.item_id === item.id) ?? promos.find((p) => !p.item_id && p.device_name && p.device_name === item.device_name);
}

export function PosTerminal({
  labs, items, initialLab, defaultDate, onSave, invoiceHref, edit, onUpdate, credit = false, creditDays = 30,
  onSaveQuote, fromQuote, quoteHref, quoteValidDays = 15, labPrices = {}, promos = [], startAsQuote = false, reps = [], loadHistory,
  belowCostPolicy = "warn", checkExpired,
}: {
  labs: PosLab[];
  items: PosItem[];
  initialLab: string;
  defaultDate: string;
  onSave: SaveSale;
  invoiceHref: (id: string) => string;
  edit?: PosEdit | null;
  onUpdate?: UpdateSale;
  /** Offer cash / credit (the admin panel). */
  credit?: boolean;
  creditDays?: number;
  onSaveQuote?: SaveQuote;
  fromQuote?: PosFromQuote | null;
  quoteHref?: (id: string) => string;
  quoteValidDays?: number;
  labPrices?: LabPriceMap;
  promos?: PosPromo[];
  startAsQuote?: boolean;
  /** Sales reps offered on the invoice (Settings → المندوبون). */
  reps?: string[];
  /** The lab's last invoice and usual items, offered once a lab is picked. */
  loadHistory?: LoadHistory;
  /** A price under the cost (Settings): asked, or refused. */
  belowCostPolicy?: "warn" | "block";
  /** The expired batches the sale would take from, asked about before saving (Settings). */
  checkExpired?: (lines: { itemId: string; qty: number }[]) => Promise<{ item: string; lot: string; expiry: string; qty: number }[]>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const byItem = new Map(items.map((i) => [i.id, i]));
  const [labId, setLabId] = useState(edit?.labId ?? fromQuote?.labId ?? (labs.some((l) => l.id === initialLab) ? initialLab : ""));
  const [mode, setMode] = useState<"invoice" | "quote">(startAsQuote && onSaveQuote && !edit && !fromQuote ? "quote" : "invoice");
  const [labQ, setLabQ] = useState("");
  const [q, setQ] = useState("");
  const [device, setDevice] = useState("");
  const [lines, setLines] = useState<Line[]>(() => (edit?.lines ?? fromQuote?.lines ?? []).filter((l) => byItem.has(l.itemId))
    .map((l, i) => ({ key: i + 1, item: byItem.get(l.itemId)!, qty: l.qty, price: l.price, pct: l.pct, free: l.free, note: l.note })));
  const [date, setDate] = useState(edit?.date ?? defaultDate);
  const [notes, setNotes] = useState(edit?.notes ?? fromQuote?.notes ?? "");
  const [seq, setSeq] = useState((edit?.lines.length ?? fromQuote?.lines.length ?? 0) + 1);
  const [pay, setPay] = useState<"cash" | "credit">(edit?.pay ?? "cash");
  const [due, setDue] = useState(edit?.due ?? "");
  const [paidNow, setPaidNow] = useState("");
  const [rep, setRep] = useState(edit?.rep ?? "");
  const [hist, setHist] = useState<(PosHistory & { labId: string }) | null>(null);
  const [allDisc, setAllDisc] = useState("");
  const [allDiscKind, setAllDiscKind] = useState<"pct" | "amount">("pct");
  const [drafts, setDrafts] = useState<PosDraft[]>([]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this browser's drafts are read once the page is on screen, never while rendering on the server
    setDrafts(readDrafts());
  }, []);
  useEffect(() => {
    if (!labId || !loadHistory || edit) return;
    let live = true;
    loadHistory(labId).then((h) => { if (live) setHist({ ...h, labId }); }).catch(() => {});
    return () => { live = false; };
  }, [labId, loadHistory, edit]);
  const history = hist && hist.labId === labId ? hist : null;
  const dueDefault = (() => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + creditDays); return d.toISOString().slice(0, 10); })();

  const lab = labs.find((l) => l.id === labId);
  const devices = useMemo(() => [...new Set(items.map((i) => i.device_name).filter(Boolean))] as string[], [items]);
  const labMatches = useMemo(() => {
    const t = labQ.trim();
    return labs.filter((l) => !t || l.name.includes(t) || (l.phone ?? "").includes(t) || (l.city ?? "").includes(t));
  }, [labs, labQ]);
  const itemMatches = useMemo(() => {
    const t = q.trim().toLowerCase();
    return items.filter((i) => (!device || i.device_name === device) && (!t || i.name.toLowerCase().includes(t) || (i.device_name ?? "").toLowerCase().includes(t)));
  }, [items, q, device]);

  const used = (id: string, except?: number) => lines.filter((l) => l.item.id === id && l.key !== except).reduce((a, l) => a + l.qty, 0);

  /** The lab's own price and discount for an item, else the list's. */
  const priceOf = (item: PosItem, forLab = labId) => {
    const lp = labPrices[forLab]?.[item.id];
    return { price: lp?.price ?? item.price, pct: lp?.pct ?? item.discount_pct, special: !!lp };
  };
  /** Promotion lines follow their paid lines: floor(qty / buy) × free, on a free line of their own. */
  const withPromos = (ls: Line[]): Line[] => {
    const base = ls.filter((l) => !l.promo);
    if (!promos.length) return base;
    const paid = new Map<string, { item: PosItem; qty: number; price: number }>();
    for (const l of base) if (!l.free) { const cur = paid.get(l.item.id); paid.set(l.item.id, { item: l.item, qty: (cur?.qty ?? 0) + l.qty, price: l.price }); }
    const extra: Line[] = [];
    let k = 900000;
    for (const { item, qty, price } of paid.values()) {
      const p = promoFor(promos, item);
      const n = p ? Math.floor(qty / p.buy) * p.free : 0;
      if (n > 0) extra.push({ key: k++, item, qty: n, price, pct: 0, free: true, note: `عرض ${p!.buy} + ${p!.free}`, promo: true });
    }
    return [...base, ...extra];
  };
  function add(item: PosItem, free = false) {
    // Same item, same kind (paid/free) → one more on that line.
    const same = lines.find((l) => l.item.id === item.id && l.free === free && !l.promo);
    if (same) return update(same.key, { qty: same.qty + 1 });
    const pr = priceOf(item);
    setLines((ls) => withPromos([...ls, { key: seq, item, qty: 1, price: pr.price, pct: free ? 0 : pr.pct, free, note: "" }]));
    setSeq((s) => s + 1);
  }
  function update(key: number, patch: Partial<Line>) {
    setLines((ls) => withPromos(ls.map((l) => (l.key === key ? { ...l, ...patch } : l))));
  }
  /** Another lab: its own prices on the lines already there. */
  function pickLab(id: string) {
    setLabId(id);
    if (!lines.length) return;
    setLines((ls) => withPromos(ls.map((l) => (l.free ? l : { ...l, price: priceOf(l.item, id).price, pct: priceOf(l.item, id).pct }))));
  }

  /** The lab's last invoice again, at today's prices (items still sold only). */
  function repeatLast() {
    const last = history?.last;
    if (!last) return;
    if (lines.length && !window.confirm("استبدال البنود الحالية ببنود آخر فاتورة لهذا المختبر؟")) return;
    let k = seq;
    const next: Line[] = [];
    for (const l of last.lines) {
      const item = byItem.get(l.itemId);
      if (!item || l.note.startsWith("عرض ")) continue;
      const pr = priceOf(item);
      next.push({ key: k++, item, qty: l.qty, price: pr.price, pct: l.free ? 0 : pr.pct, free: l.free, note: l.note });
    }
    setLines(withPromos(next)); setSeq(k);
    toast.info(`أُضيفت بنود الفاتورة ${last.saleNo} بأسعار اليوم`);
  }
  /** A discount on the whole invoice: on top of each paid line's own discount. */
  function applyAllDiscount() {
    const v = Number(allDisc.replace(/,/g, "")) || 0;
    if (v <= 0) return;
    const paidNet = lines.reduce((a, l) => a + calc(l).total, 0);
    const p = allDiscKind === "pct" ? Math.min(100, v) : paidNet > 0 ? Math.min(100, (v / paidNet) * 100) : 0;
    if (!p) return;
    setLines((ls) => withPromos(ls.map((l) => (l.free ? l : { ...l, pct: compose(l.pct, p) }))));
    setAllDisc("");
    toast.info(allDiscKind === "pct" ? `خصم ${v}% على كل المواد` : `خصم ${money(v)} موزّع على المواد`);
  }
  /** Enter in the search: the first match goes on the invoice (also what a barcode reader types). */
  function addFirstMatch() {
    const first = itemMatches.find((i) => i.quantity - used(i.id) > 0 || mode === "quote");
    if (!first) return void toast.error("لا توجد مادة مطابقة متوفرة");
    add(first); setQ("");
  }
  /** Put the invoice aside on this browser, and start a new one. */
  function holdDraft() {
    if (!labId && !lines.length) return;
    const d: PosDraft = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: Date.now(), labId, notes, rep, pay, mode, date, due,
      lines: lines.filter((l) => !l.promo).map((l) => ({ itemId: l.item.id, qty: l.qty, price: l.price, pct: l.pct, free: l.free, note: l.note })) };
    const list = [d, ...drafts].slice(0, 20);
    writeDrafts(list); setDrafts(list);
    setLabId(""); setLines([]); setNotes(""); setRep(""); setPay("cash"); setPaidNow(""); setQ("");
    toast.info("عُلّقت الفاتورة — تجدها في «فواتير معلّقة»");
  }
  function resumeDraft(d: PosDraft) {
    if (lines.length && !window.confirm("في السلة مواد — استبدالها بالفاتورة المعلّقة؟")) return;
    let k = seq;
    const next: Line[] = [];
    for (const l of d.lines) { const item = byItem.get(l.itemId); if (item) next.push({ key: k++, item, qty: l.qty, price: l.price, pct: l.pct, free: l.free, note: l.note }); }
    setLabId(labs.some((l) => l.id === d.labId) ? d.labId : ""); setNotes(d.notes); setRep(d.rep); setPay(d.pay);
    // A quotation comes back as a quotation (it must never be saved as an invoice that takes stock).
    setMode(d.mode === "quote" && onSaveQuote ? "quote" : "invoice");
    if (d.date) setDate(d.date);
    setDue(d.due ?? "");
    setLines(withPromos(next)); setSeq(k);
    dropDraft(d.id);
  }
  function dropDraft(id: string) {
    const list = drafts.filter((x) => x.id !== id);
    writeDrafts(list); setDrafts(list);
  }

  const totals = lines.reduce(
    (a, l) => {
      const c = calc(l);
      return { gross: a.gross + c.gross, discount: a.discount + c.discount, free: a.free + c.freeValue, net: a.net + c.total, kits: a.kits + l.qty };
    },
    { gross: 0, discount: 0, free: 0, net: 0, kits: 0 }
  );
  const over = mode === "invoice" && lines.some((l) => used(l.item.id) > l.item.quantity);

  const belowCost = mode === "invoice" ? lines.filter(underCost) : [];

  function save() {
    if (!lab) return void toast.error("اختر المختبر أولاً");
    if (!lines.length) return void toast.error("أضف مادة واحدة على الأقل");
    if (belowCost.length && belowCostPolicy === "block") return void toast.error(`لا يُحفظ: ${belowCost.map((l) => l.item.name).join("، ")} تُباع بأقل من كلفتها (الإعدادات: منع الحفظ)`);
    if (belowCost.length && !window.confirm(`سعر ${belowCost.map((l) => l.item.name).join("، ")} بعد الخصم أقل من الكلفة — حفظ الفاتورة رغم ذلك؟`)) return;
    const input: SaleInput = {
      labId: lab.id,
      date,
      notes,
      lines: lines.map((l) => ({ itemId: l.item.id, qty: l.qty, unitPrice: l.price, discountPct: l.pct, isFree: l.free, note: l.note })),
      ...(credit && pay === "credit" && mode === "invoice" ? { pay: "credit" as const, due_date: due || dueDefault, paid_now: Number(paidNow.replace(/,/g, "")) || 0 } : {}),
      ...(fromQuote ? { quote_id: fromQuote.id } : {}),
      ...(rep ? { rep } : {}),
    };
    start(async () => {
      if (mode === "invoice" && checkExpired) {
        const exp = await checkExpired(lines.map((l) => ({ itemId: l.item.id, qty: l.qty }))).catch(() => []);
        if (exp.length && !window.confirm(`تنبيه: ستُباع كمية من دفعات منتهية الصلاحية:\n${exp.map((x) => `• ${x.item} — لوت ${x.lot} (انتهت ${x.expiry}) × ${x.qty}`).join("\n")}\n\nمتابعة الحفظ؟`)) return;
      }
      if (mode === "quote" && onSaveQuote) {
        const qr = await onSaveQuote({ ...input, validDays: quoteValidDays });
        if (!qr.ok) return void toast.error(qr.error ?? "تعذّر الحفظ");
        toast.success("حُفظ عرض السعر");
        router.push(quoteHref ? quoteHref(qr.id!) : "/quotes");
        return;
      }
      if (edit && onUpdate) {
        const u = await onUpdate(edit.id, input);
        if (!u.ok) return void toast.error(u.error ?? "تعذّر الحفظ");
        toast.success("حُفظ تعديل الفاتورة");
        router.push(invoiceHref(edit.id));
        return;
      }
      const r = await onSave(input, `فاتورة — ${lab.name}`);
      if (r.status === "error") return void toast.error(r.error);
      if (r.status === "queued") {
        toast.info("لا يوجد اتصال — حُفظت الفاتورة على هذا الجهاز وتُرسل تلقائياً عند عودة الاتصال");
        setLines([]);
        setNotes("");
        return;
      }
      toast.success("تم حفظ الفاتورة");
      router.push(invoiceHref(r.id));
    });
  }

  return (
    <div className="grid gap-4 pb-20 xl:grid-cols-[minmax(0,1fr)_380px] xl:pb-0">
      <div className="flex min-w-0 flex-col gap-4">
        {drafts.length > 0 && !edit && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/50 px-3 py-2 text-sm" data-testid="pos-drafts">
            <span className="inline-flex items-center gap-1 font-semibold text-amber-800"><PauseCircle className="size-4" /> فواتير معلّقة</span>
            {drafts.map((d) => (
              <span key={d.id} className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-surface px-2 py-0.5 text-xs">
                <button type="button" onClick={() => resumeDraft(d)} data-testid="pos-draft-resume" className="inline-flex items-center gap-1 font-semibold text-brand-dark">
                  <PlayCircle className="size-3.5" /> {labs.find((l) => l.id === d.labId)?.name ?? "بدون مختبر"} · {d.lines.length} مادة
                </button>
                <button type="button" onClick={() => dropDraft(d.id)} aria-label="حذف الفاتورة المعلّقة" className="text-muted hover:text-red-600"><X className="size-3" /></button>
              </span>
            ))}
          </div>
        )}
        {/* ── 1. Lab ── */}
        <Card>
          <div className="mb-2 flex items-center gap-2 font-semibold">
            <span className="grid size-6 place-items-center rounded-full bg-brand text-xs text-white">1</span> المختبر
          </div>
          {lab ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand-light px-4 py-3" data-testid="pos-lab">
              <div className="flex items-center gap-2">
                <Building2 className="size-5 text-brand-dark" />
                <div>
                  <div className="font-bold text-brand-dark">{lab.name}</div>
                  <div className="text-xs text-muted">{[lab.city, lab.phone].filter(Boolean).join(" · ")}</div>
                </div>
              </div>
              <button type="button" onClick={() => setLabId("")} className="text-sm text-brand-dark underline">
                تغيير
              </button>
            </div>
          ) : (
            <>
              <input value={labQ} onChange={(e) => setLabQ(e.target.value)} placeholder="ابحث عن مختبر…" className={field} autoFocus />
              <div className="mt-2 grid max-h-56 gap-1.5 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                {labMatches.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => pickLab(l.id)}
                    className="rounded-lg border border-line px-3 py-2 text-right text-sm hover:border-brand hover:bg-brand-light"
                  >
                    <div className="font-semibold">{l.name}</div>
                    <div className="text-xs text-muted">
                      {l.city ?? ""} {!l.is_active && <span className="text-amber-600">· غير نشط</span>}
                    </div>
                  </button>
                ))}
                {labMatches.length === 0 && <p className="p-2 text-sm text-muted">لا يوجد مختبر — أضفه من «المختبرات»</p>}
              </div>
            </>
          )}
          {lab && history?.last && !edit && (
            <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="pos-lab-history">
              <button type="button" onClick={repeatLast} data-testid="pos-repeat" className="inline-flex items-center gap-1.5 rounded-lg border border-brand px-3 py-1.5 text-xs font-semibold text-brand-dark hover:bg-brand-light">
                <History className="size-3.5" /> كرّر آخر فاتورة ({history.last.saleNo})
              </button>
              {history.top.filter((id) => byItem.has(id)).map((id) => {
                const it = byItem.get(id)!;
                const n = lines.filter((l) => l.item.id === id && !l.free).reduce((a, l) => a + l.qty, 0);
                return (
                  <button key={id} type="button" onClick={() => add(it)} disabled={mode === "invoice" && it.quantity - used(id) <= 0} data-testid="pos-fav" data-name={it.name}
                    className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs disabled:opacity-40", n ? "border-brand bg-brand-light/60 text-brand-dark" : "border-line hover:bg-canvas")}>
                    <Star className="size-3" /> {it.name}{n ? ` · ${n}` : ""}
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        {/* ── 2. Items ── */}
        <Card>
          <div className="mb-2 flex items-center gap-2 font-semibold">
            <span className="grid size-6 place-items-center rounded-full bg-brand text-xs text-white">2</span> المواد
          </div>
          <div className="mb-2 flex flex-wrap gap-2">
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute top-2.5 right-3 size-4 text-muted" />
              <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && q.trim()) { e.preventDefault(); addFirstMatch(); } }} placeholder="ابحث عن مادة… (Enter يضيف أول نتيجة، ويصلح لقارئ الباركود)" className={`${field} pr-9`} data-testid="pos-item-search" />
            </div>
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {["", ...devices].map((d) => (
              <button
                key={d || "all"}
                type="button"
                onClick={() => setDevice(d)}
                className={cn("rounded-full border px-3 py-1 text-xs", device === d ? "border-brand bg-brand text-white" : "border-line hover:bg-canvas")}
              >
                {d || "كل الأجهزة"}
              </button>
            ))}
          </div>
          <div className="grid max-h-80 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
            {itemMatches.map((i) => {
              const left = i.quantity - used(i.id);
              return (
                <div key={i.id} data-testid="pos-item" data-name={i.name} className={cn("flex flex-col rounded-xl border border-line p-3", left <= 0 && "opacity-60")}>
                  <div className="font-semibold" dir="auto">{i.name}</div>
                  <div className="text-xs text-muted" dir="auto">{i.device_name ?? "—"}</div>
                  <div className="mt-1 flex items-center justify-between text-sm">
                    <span className="font-bold tabular-nums">
                      {money(i.price)} <span className="text-xs font-normal text-muted">{CURRENCY}</span>
                    </span>
                    <span className={cn("text-xs", left <= 0 ? "text-red-600" : "text-muted")}>متوفر {left}</span>
                  </div>
                  <div className="mt-2 flex gap-1.5">
                    <button type="button" onClick={() => add(i)} disabled={left <= 0} className="flex-1 rounded-lg bg-brand px-2 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
                      <Plus className="inline size-3.5" /> إضافة
                    </button>
                    <button type="button" onClick={() => add(i, true)} disabled={left <= 0} title="مادة مجانية" className="rounded-lg border border-green-300 px-2 py-1.5 text-xs font-semibold text-green-700 hover:bg-green-50 disabled:opacity-50">
                      <Gift className="inline size-3.5" /> Free
                    </button>
                  </div>
                </div>
              );
            })}
            {itemMatches.length === 0 && <p className="p-2 text-sm text-muted">لا توجد مواد — أدخلها من «المخزن والأسعار»</p>}
          </div>
        </Card>

        {/* ── Cart ── */}
        <Card className="data-table p-0">
          {lines.length === 0 ? (
            <EmptyState icon={<ShoppingCart className="size-6" />} title="السلة فارغة" hint="أضف المواد من الأعلى" />
          ) : (
            <table className="text-sm" data-testid="pos-cart">
              <thead className="border-b border-line text-right text-muted">
                <tr>
                  <th className="px-3 py-2.5 font-medium">المادة</th>
                  <th className="w-28 px-3 py-2.5 font-medium">الكمية</th>
                  <th className="w-28 px-3 py-2.5 font-medium">السعر</th>
                  <th className="w-20 px-3 py-2.5 font-medium">خصم %</th>
                  <th className="px-3 py-2.5 font-medium">Free</th>
                  <th className="px-3 py-2.5 font-medium">المجموع</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => {
                  const c = calc(l);
                  const short = used(l.item.id) > l.item.quantity;
                  return (
                    <tr key={l.key} data-testid="pos-line" data-name={l.item.name} data-free={l.free ? "1" : undefined} data-promo={l.promo ? "1" : undefined} className={cn("border-b border-line last:border-0", l.free && "bg-green-50/60")}>
                      <td className="px-3 py-2">
                        <div className="font-semibold" dir="auto">{l.item.name}</div>
                        <div className="text-xs text-muted" dir="auto">{l.item.device_name ?? ""}</div>
                        <input value={l.note} onChange={(e) => update(l.key, { note: e.target.value })} placeholder="ملاحظة…" className="mt-1 w-full border-0 bg-transparent p-0 text-xs text-muted outline-none" />
                        {short && mode === "invoice" && <div className="text-xs text-red-600">أكثر من المتوفر ({l.item.quantity})</div>}
                        {!l.free && labPrices[labId]?.[l.item.id] && <div className="text-[11px] font-semibold text-violet-700" data-testid="pos-special">سعر خاص بالمختبر</div>}
                        {mode === "invoice" && underCost(l) && <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600" data-testid="pos-below-cost"><AlertTriangle className="size-3" /> أقل من الكلفة ({money(l.item.cost ?? 0)})</div>}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => update(l.key, { qty: Math.max(1, l.qty - 1) })} className="grid size-8 place-items-center rounded border border-line sm:size-6" aria-label="أقل">
                            <Minus className="size-3" />
                          </button>
                          <input value={l.qty} onChange={(e) => update(l.key, { qty: Math.max(1, Math.round(Number(e.target.value) || 1)) })} inputMode="numeric" className={`${cell} w-12 text-center`} aria-label="الكمية" />
                          <button type="button" onClick={() => update(l.key, { qty: l.qty + 1 })} className="grid size-8 place-items-center rounded border border-line sm:size-6" aria-label="أكثر">
                            <Plus className="size-3" />
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <input value={l.price} onChange={(e) => update(l.key, { price: Math.max(0, Number(e.target.value.replace(/,/g, "")) || 0) })} inputMode="decimal" className={cell} aria-label="السعر" />
                      </td>
                      <td className="px-3 py-2">
                        <input value={l.free ? 0 : l.pct} disabled={l.free} onChange={(e) => update(l.key, { pct: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} inputMode="decimal" className={cell} aria-label="الخصم" />
                      </td>
                      <td className="px-3 py-2">
                        <label className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-green-700">
                          <input type="checkbox" checked={l.free} onChange={(e) => update(l.key, { free: e.target.checked })} className="size-4 accent-green-600" aria-label="مجاني" />
                          مجاني
                        </label>
                      </td>
                      <td className="px-3 py-2 font-bold tabular-nums">{l.free ? <span className="text-green-700">0</span> : money(c.total)}</td>
                      <td className="px-3 py-2">
                        <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label="حذف" className="grid size-7 place-items-center rounded-lg text-muted hover:bg-red-50 hover:text-red-600">
                          <Trash2 className="size-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
        {lines.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-dashed border-line px-3 py-2 text-xs" data-testid="pos-all-discount">
            <span className="font-semibold">خصم على الفاتورة كلها:</span>
            <input value={allDisc} onChange={(e) => setAllDisc(e.target.value)} inputMode="decimal" aria-label="خصم الفاتورة" className="w-24 rounded-md border border-line bg-surface px-2 py-1 tabular-nums outline-none focus:border-brand" />
            <div className="flex overflow-hidden rounded-md border border-line">
              {(["pct", "amount"] as const).map((k) => (
                <button key={k} type="button" onClick={() => setAllDiscKind(k)} className={cn("px-2 py-1", allDiscKind === k ? "bg-brand text-white" : "text-muted")}>{k === "pct" ? "%" : CURRENCY}</button>
              ))}
            </div>
            <button type="button" onClick={applyAllDiscount} disabled={!(Number(allDisc.replace(/,/g, "")) > 0)} data-testid="pos-all-discount-apply" className="rounded-md bg-brand px-2.5 py-1 font-semibold text-white disabled:opacity-40">تطبيق</button>
            <span className="text-muted">يُضاف فوق خصم كل مادة، ولا يمسّ المجاني</span>
          </div>
        )}
      </div>

      {/* ── Summary ── */}
      <div>
        <Card className="sticky top-20 flex flex-col gap-3">
          <div className="flex items-center gap-2 font-semibold">
            <span className="grid size-6 place-items-center rounded-full bg-brand text-xs text-white">3</span> {edit ? `تعديل الفاتورة ${edit.saleNo}` : fromQuote ? `فاتورة من عرض السعر ${fromQuote.quoteNo}` : mode === "quote" ? "عرض سعر" : "الفاتورة"}
          </div>
          {onSaveQuote && !edit && !fromQuote && (
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-line p-1 text-sm" data-testid="pos-mode">
              {(["invoice", "quote"] as const).map((k) => (
                <button key={k} type="button" onClick={() => setMode(k)} data-testid={`pos-mode-${k}`} className={cn("rounded-lg px-3 py-1.5 font-semibold", mode === k ? "bg-brand text-white" : "text-muted")}>{k === "invoice" ? "فاتورة" : "عرض سعر"}</button>
              ))}
            </div>
          )}
          {mode === "quote" && <p className="text-xs text-muted">عرض السعر لا يُخصم من المخزن، ويبقى صالحاً {quoteValidDays} يوماً.</p>}
          {credit && mode === "invoice" && (
            <div className="flex flex-col gap-2 rounded-xl border border-line p-2 text-sm" data-testid="pos-pay">
              <div className="grid grid-cols-2 gap-1">
                {(["cash", "credit"] as const).map((k) => (
                  <button key={k} type="button" onClick={() => setPay(k)} data-testid={`pos-pay-${k}`} className={cn("rounded-lg px-3 py-1.5 font-semibold", pay === k ? "bg-brand text-white" : "bg-canvas text-muted")}>{k === "cash" ? "نقدي" : "آجل"}</button>
                ))}
              </div>
              {pay === "credit" && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-muted">تاريخ الاستحقاق<input type="date" value={due || dueDefault} onChange={(e) => setDue(e.target.value)} className={`mt-1 ${field}`} data-testid="pos-due" /></label>
                  {!edit && <label className="text-xs text-muted">دفعة الآن<input value={paidNow} onChange={(e) => setPaidNow(e.target.value)} inputMode="numeric" className={`mt-1 ${field}`} data-testid="pos-paid-now" /></label>}
                </div>
              )}
            </div>
          )}
          <label className="text-sm font-medium">
            التاريخ
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`mt-1 ${field}`} data-testid="pos-date" />
          </label>
          {reps.length > 0 && (
            <label className="text-sm font-medium">
              المندوب
              <select value={rep} onChange={(e) => setRep(e.target.value)} className={`mt-1 ${field}`} data-testid="pos-rep">
                <option value="">—</option>{reps.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </label>
          )}
          <label className="text-sm font-medium">
            ملاحظات الفاتورة
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={`mt-1 ${field}`} />
          </label>
          <div className="rounded-xl border border-line text-sm">
            <Row label="عدد الكتات" value={String(totals.kits)} />
            <Row label="الإجمالي" value={money(totals.gross)} unit />
            <Row label="الخصم (من المجاني)" value={money(totals.discount)} unit tone="text-amber-600" />
            <Row label="منه المجاني بسعره" value={money(totals.free)} unit tone="text-green-700" />
            <div className="flex items-center justify-between border-t border-line px-4 py-3 text-lg font-bold text-brand-dark">
              <span>الصافي</span>
              <span className="tabular-nums" data-testid="pos-net">
                {money(totals.net)} <span className="text-xs font-normal">{CURRENCY}</span>
              </span>
            </div>
          </div>
          <Button type="button" onClick={save} disabled={pending || !lab || !lines.length || over} className="justify-center py-3 text-base" data-testid="pos-save">
            {pending ? "جارٍ الحفظ…" : edit ? "حفظ التعديل" : mode === "quote" ? "حفظ عرض السعر" : "حفظ وإصدار الفاتورة"}
          </Button>
          {!edit && (
            <button type="button" onClick={holdDraft} disabled={!labId && !lines.length} title="حفظها جانباً على هذا المتصفح لخدمة مختبر آخر" data-testid="pos-hold"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas disabled:opacity-40">
              <PauseCircle className="size-4" /> تعليق الفاتورة
            </button>
          )}
          {!lab && <p className="text-center text-xs text-muted">اختر المختبر لتفعيل الحفظ</p>}
          {over && <p className="text-center text-xs text-red-600">بعض الكميات أكثر من المتوفر في المخزن</p>}
        </Card>
      </div>

      {/* ── Phone: the total and the save button always at hand ── */}
      {lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-line bg-surface/95 px-4 py-2.5 backdrop-blur xl:hidden" data-testid="pos-mobile-bar">
          <div className="min-w-0 flex-1">
            <div className="text-xs text-muted">{totals.kits} كت · {lab?.name ?? "اختر المختبر"}</div>
            <div className="font-bold tabular-nums text-brand-dark">{money(totals.net)} <span className="text-xs font-normal">{CURRENCY}</span></div>
          </div>
          <Button type="button" onClick={save} disabled={pending || !lab || !lines.length || over} className="px-5 py-2.5">
            {pending ? "جارٍ الحفظ…" : edit ? "حفظ التعديل" : "حفظ"}
          </Button>
        </div>
      )}
    </div>
  );
}

function Row({ label, value, unit, tone }: { label: string; value: string; unit?: boolean; tone?: string }) {
  return (
    <div className="flex items-center justify-between px-4 py-2">
      <span className="text-muted">{label}</span>
      <span className={cn("font-semibold tabular-nums", tone)}>
        {value} {unit && <span className="text-xs font-normal text-muted">{CURRENCY}</span>}
      </span>
    </div>
  );
}
