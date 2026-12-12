"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Boxes, Plus, AlertTriangle, CalendarClock, Search, History, PackagePlus, Pencil, Trash2, Eye, EyeOff, ShoppingCart } from "lucide-react";
import {
  addStock, deleteItem, getDevices, getItems, getMoves, getLots, itemLots, lotBalances, lowStock, nearestExpiry,
  saveItem, setItemActive, setItemStockInfo, disposeLot, type Item, type Move,
} from "@/lib/supply/store";
import { confirmLotExpiry } from "@/lib/supply/lotPrompt";
import { getPrefs } from "@/lib/supply/prefs";
import { daysUntil } from "@/lib/local/util";
import { toNumber } from "@/lib/digits";
import { Modal, field } from "@/components/ui/Modal";
import { PurchaseForm } from "@/components/purchasing/PurchaseForm";
import { PurchasesLog } from "@/components/purchasing/PurchasesLog";
import { useLicense } from "@/components/local/ActivationGate";
import { getPurchases, type Purchase } from "@/lib/purchasing/store";
import { can, STAFF_EVENT } from "@/lib/supply/staff";
import { money, num } from "@/lib/utils";

const inp = "w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-sm outline-none focus:border-brand";
const KIND: Record<Move["kind"], string> = { in: "إدخال", sale: "بيع", free: "مجاني", adjust: "تسوية", return: "إرجاع" };
const netPrice = (price: number, pct: number) => Math.round(price - (price * pct) / 100);


function Tile({ label, value, tone }: { label: string; value: string | number; tone?: "danger" | "warn" }) {
  const c = tone === "danger" ? "text-red-600" : tone === "warn" ? "text-amber-600" : "text-brand-dark";
  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-card)]">
      <div className="text-sm text-muted">{label}</div>
      <div className={`mt-1 text-2xl font-bold tabular-nums ${c}`}>{value}</div>
    </div>
  );
}

/**
 * «المشتريات والمخزن والأسعار» — one page for the purchasing station's purchases and stock and the
 * sales station's items and prices (at /store, /store/inventory and /station/items, each keeping its
 * own license, sign-in and permission gate). One entry, «إدخال مخزني» (PurchaseForm): bought from a
 * supplier, or an opening balance / adjustment — with the purchase and sale prices. Below, the stock
 * list (balance, batches, expiry, prices, minimum, quick receiving, edit) and the purchases log.
 */
export function StockBook({ mode: mode0 = "items", view: view0 = "stock" }: { mode?: "purchase" | "items"; view?: "stock" | "purchases" }) {
  // What this device may open here: purchases need the purchasing station, the stock and prices the
  // sales station (and, with staff sign-in on, the stock or prices permission).
  const buyLic = useLicense("purchasing").state;
  const stockLic = useLicense("station").state;
  const [perm, setPerm] = useState(() => can("stock") || can("prices"));
  useEffect(() => {
    const check = () => setPerm(can("stock") || can("prices"));
    window.addEventListener(STAFF_EVENT, check);
    return () => window.removeEventListener(STAFF_EVENT, check);
  }, []);
  const buyOk = buyLic?.kind !== "module_off";
  const stockOk = stockLic?.kind !== "module_off" && perm;
  const [purchases, setPurchases] = useState<Purchase[]>(() => getPurchases());
  const [viewSel, setView] = useState(view0);
  const view = !buyOk ? "stock" : !stockOk ? "purchases" : viewSel;
  // The station renders once its data is loaded (LocalDataGate), so the store can be read at once.
  const [items, setItems] = useState<Item[]>(() => getItems());
  const [moves, setMoves] = useState<Move[]>(() => getMoves());
  const [devList, setDevList] = useState(() => getDevices());
  const prefs = getPrefs();
  const lotsOn = prefs.lots;
  const reload = () => { setItems(getItems()); setMoves(getMoves()); setDevList(getDevices()); setPurchases(getPurchases()); };

  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [editBuy, setEditBuy] = useState<Purchase | null>(null);
  const devName = useMemo(() => new Map(devList.map((d) => [d.id, d.name])), [devList]);
  const devNames = useMemo(() => devList.map((d) => d.name).sort((a, b) => a.localeCompare(b)), [devList]);

  // ── The list ──
  const [q, setQ] = useState("");
  const [device, setDevice] = useState("");
  const [only, setOnly] = useState<"all" | "low" | "expiry">("all");
  const [showHidden, setShowHidden] = useState(false);
  const [recv, setRecv] = useState<Record<string, string>>({});
  const [recvLot, setRecvLot] = useState<Record<string, { lot: string; expiry: string }>>({});
  const [editing, setEditing] = useState<Item | null>(null);
  const [stocking, setStocking] = useState<Item | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [logItem, setLogItem] = useState("");
  const bal = useMemo(() => lotBalances(moves), [moves]);
  const allLots = useMemo(() => getLots(), [moves]); // eslint-disable-line react-hooks/exhaustive-deps

  const expiryOf = (i: Item) => nearestExpiry(i, bal, allLots);
  const expiryDays = (i: Item) => { const e = expiryOf(i); return e ? daysUntil(e) : null; };
  const soon = (i: Item) => { const d = expiryDays(i); return d != null && d <= prefs.expiryWarnDays; };
  const active = items.filter((i) => i.is_active);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return items
      .filter((i) => showHidden || i.is_active)
      .filter((i) => !device || devName.get(i.deviceId ?? "") === device)
      .filter((i) => !t || i.name.toLowerCase().includes(t) || (devName.get(i.deviceId ?? "") ?? "").toLowerCase().includes(t) || (i.notes ?? "").toLowerCase().includes(t))
      .filter((i) => only === "all" || (only === "low" ? lowStock(i) : soon(i)))
      .sort((a, b) => (devName.get(a.deviceId ?? "") ?? "").localeCompare(devName.get(b.deviceId ?? "") ?? "") || a.name.localeCompare(b.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, q, device, only, showHidden, devName]);

  const lowN = active.filter(lowStock).length;
  const soonN = active.filter(soon).length;
  const value = active.reduce((a, i) => a + Math.max(0, i.quantity) * i.cost, 0);
  const buyTotal = purchases.reduce((a, p) => a + Number(p.total || 0), 0);
  const unpaid = purchases.filter((p) => !p.paid && !p.ordered).reduce((a, p) => a + Number(p.total || 0), 0);

  async function receive(id: string) {
    const qty = Math.round(toNumber(recv[id] ?? ""));
    if (qty <= 0) return;
    const f = new FormData();
    f.set("item_id", id); f.set("qty", String(qty)); f.set("kind", "in"); f.set("note", "إدخال من صفحة المخزن");
    if (lotsOn && recvLot[id]?.lot.trim()) { f.set("lot", recvLot[id].lot.trim()); f.set("expiry", confirmLotExpiry(id, recvLot[id].lot, recvLot[id].expiry)); }
    const r = await addStock(f);
    setMsg(r.ok ? `أُضيفت ${qty} إلى «${items.find((i) => i.id === id)?.name}».` : r.error ?? "");
    setRecv((c) => ({ ...c, [id]: "" }));
    setRecvLot((c) => ({ ...c, [id]: { lot: "", expiry: "" } }));
    reload();
  }
  async function run(fn: () => Promise<{ ok: boolean; error?: string }>, done: () => void) {
    const r = await fn();
    if (!r.ok) return setErr(r.error ?? "تعذّر الحفظ");
    done(); reload();
  }

  const nameOf = new Map(items.map((i) => [i.id, i.name]));
  const disposed = moves.filter((m) => m.dispose).reduce((a, m) => ({ n: a.n - m.qty, value: a.value - m.qty * (m.unit_cost ?? 0) }), { n: 0, value: 0 });
  const log = showLog ? [...moves].filter((m) => !logItem || m.itemId === logItem).sort((a, b) => b.at - a.at).slice(0, 60) : [];

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><Boxes className="size-6" /> المشتريات والمخزن والأسعار</h1>
          <p className="mt-1 text-sm text-muted">صفحة واحدة للشراء من الموردين ولمنتجات محطة البيع وأسعارها ومخزنها: ما يُشترى يدخل المخزن بكلفته، وما يُباع يُخصم منه ويعود عند حذف الفاتورة.</p>
        </div>
        {buyOk && <Link href="/store/suppliers" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas"><ShoppingCart className="size-4" /> الموردون</Link>}
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="merged-tiles">
        {stockOk && <>
          <Tile label="المنتجات الفعّالة" value={active.length} />
          <Tile label="عند الحد الأدنى أو أقل" value={lowN} tone={lowN ? "danger" : undefined} />
          <Tile label={`تنتهي خلال ${prefs.expiryWarnDays} يوماً`} value={soonN} tone={soonN ? "warn" : undefined} />
          <Tile label="قيمة المخزن (بالكلفة)" value={money(value)} />
        </>}
        {buyOk && <>
          <Tile label="المشتريات (المصروف)" value={money(buyTotal)} />
          <Tile label="غير مدفوع للموردين" value={money(unpaid)} tone={unpaid > 0 ? "danger" : undefined} />
        </>}
      </div>

      {(buyOk || stockOk) && (
        <div className="mb-5 rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]" data-testid="item-entry">
          <div className="mb-3 flex items-center gap-1.5 text-sm font-bold"><Plus className="size-4 text-brand" /> إدخال مخزني</div>
          <PurchaseForm kind={mode0 === "items" && !buyOk ? "opening" : "purchase"} allowPurchase={buyOk} allowOpening={stockOk} onSaved={(m) => { setMsg(m); reload(); }} edit={editBuy} onCancelEdit={() => setEditBuy(null)} />
        </div>
      )}
      <datalist id="sb-devices">{devNames.map((d) => <option key={d} value={d} />)}</datalist>
      {err && <p className="mb-3 text-sm text-red-600" role="alert">{err}</p>}

      {msg && <p className="mb-3 text-sm text-brand-dark" role="status">{msg}</p>}

      {buyOk && stockOk && (
        <div className="mb-3 flex gap-1 border-b border-line text-sm" role="tablist" aria-label="العرض">
          {([["stock", `المخزن والأسعار (${active.length})`], ["purchases", `سجل المشتريات (${purchases.length})`]] as const).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} data-testid={`view-${k}`} onClick={() => setView(k)} className={`-mb-px border-b-2 px-4 py-2 ${view === k ? "border-brand font-semibold text-brand-dark" : "border-transparent text-muted hover:text-ink"}`}>{l}</button>
          ))}
        </div>
      )}
      {view === "purchases" && <PurchasesLog purchases={purchases} onChanged={reload} onMsg={setMsg} onEdit={buyOk ? (p) => { setEditBuy(p); setMsg(""); document.querySelector('[data-testid="item-entry"]')?.scrollIntoView({ behavior: "smooth", block: "start" }); } : undefined} />}
      {!stockOk && stockLic?.kind !== "module_off" && (
        <p className="mt-4 rounded-xl border border-line bg-surface p-4 text-sm text-muted">المخزن والأسعار يحتاجان صلاحية «المخزن» أو «الأسعار» — <Link href="/store/inventory" className="font-semibold text-brand-dark underline">سجّل الدخول لعرضهما</Link>.</p>
      )}
      {view === "stock" && <>

      {/* ── Filters ── */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex min-w-56 flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3">
          <Search className="size-4 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالمنتج أو القسم أو الملاحظة…" className="w-full bg-transparent py-2 text-sm outline-none" />
        </div>
        <select value={device} onChange={(e) => setDevice(e.target.value)} aria-label="القسم" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand">
          <option value="">كل الأقسام</option>
          {devNames.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <div className="flex overflow-hidden rounded-lg border border-line text-sm">
          {([["all", "الكل"], ["low", "النواقص"], ["expiry", "قرب الانتهاء"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setOnly(k)} className={`px-3 py-1.5 ${only === k ? "bg-brand text-white" : "hover:bg-canvas"}`}>{l}</button>
          ))}
        </div>
        <button type="button" onClick={() => setShowHidden((v) => !v)} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas">
          {showHidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />} {showHidden ? "إخفاء الموقوفة" : "إظهار الموقوفة"}
        </button>
      </div>

      {/* ── One list: the device, the material, its stock and its prices ── */}
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
        <table className="w-full min-w-[1040px] text-sm" data-testid="stock-list">
          <thead className="border-b border-line text-right text-muted">
            <tr>
              <th className="px-3 py-3 font-medium">ت</th>
              <th className="px-3 py-3 font-medium">القسم</th>
              <th className="px-3 py-3 font-medium">المنتج</th>
              <th className="px-3 py-3 font-medium">الرصيد</th>
              <th className="px-3 py-3 font-medium">الإكسباير</th>
              <th className="px-3 py-3 font-medium">الكلفة</th>
              <th className="px-3 py-3 font-medium">سعر البيع</th>
              <th className="px-3 py-3 font-medium">الحد الأدنى · الكارتون</th>
              <th className="px-3 py-3 font-medium">الحالة</th>
              <th className="px-3 py-3 font-medium">استلام كمية</th>
              <th className="px-3 py-3" />
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={11} className="px-4 py-8 text-center text-muted">{items.length ? "لا نتائج مطابقة" : "لا منتجات بعد — أدخل أول منتج من الأعلى"}</td></tr>}
            {list.map((i, idx) => {
              const d = expiryDays(i);
              const expired = d != null && d < 0;
              const near = d != null && d >= 0 && d <= prefs.expiryWarnDays;
              const low = lowStock(i);
              const lots = lotsOn ? itemLots(i.id, bal) : [];
              return (
                <tr key={i.id} data-item={i.name} className={`border-b border-line align-top last:border-0 hover:bg-canvas ${i.is_active ? "" : "opacity-50"}`}>
                  <td className="px-3 py-3 tabular-nums text-muted">{idx + 1}</td>
                  <td className="px-3 py-3" dir="auto">{devName.get(i.deviceId ?? "") ?? <span className="text-muted">—</span>}</td>
                  <td className="px-3 py-3">
                    <div className="font-semibold" dir="auto">{i.name}</div>
                    {i.notes && <div className="max-w-56 text-[11px] text-muted">{i.notes}</div>}
                    {lots.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1" data-testid="item-lots">
                        {lots.map((l) => {
                          const ld = l.expiry ? daysUntil(l.expiry) : null;
                          const expired = ld != null && ld < 0;
                          return (
                            <span key={l.id} data-lot={l.lot} className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] ${expired ? "bg-red-50 text-red-700" : ld != null && ld <= prefs.expiryWarnDays ? "bg-amber-50 text-amber-800" : "bg-canvas text-muted"}`}>
                              <Link href={`/store/lots?q=${encodeURIComponent(l.lot)}`} title="تتبّع اللوت" className="hover:underline">{l.lot}</Link> · {l.balance}{l.expiry ? ` · ${l.expiry}` : ""}{expired ? " · منتهية" : ""}
                              <button type="button" onClick={() => {
                                const n = window.prompt(`إتلاف من اللوت «${l.lot}» (${i.name}) — الكمية (المتوفر ${l.balance}):`, String(l.balance));
                                if (n == null) return;
                                const reason = window.prompt("سبب الإتلاف:", expired ? "منتهي الصلاحية" : "تالف");
                                if (reason == null) return;
                                const done = disposeLot(l.id, toNumber(n), reason);
                                setMsg(done ? `أُتلفت ${done} من «${i.name}» (لوت ${l.lot}) وسُجّلت خسارة بقيمة ${money(done * i.cost)}.` : "لا كمية للإتلاف.");
                                reload();
                              }} aria-label={`إتلاف لوت ${l.lot}`} data-testid="lot-dispose" title="إتلاف (منتهي أو تالف)" className={`rounded px-1 font-semibold ${expired ? "bg-red-600 text-white" : "hover:bg-red-50 hover:text-red-700"}`}>إتلاف</button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </td>
                  <td className={`px-3 py-3 tabular-nums ${low ? "font-bold text-red-600" : ""}`}>{i.quantity} {i.unit}</td>
                  <td className="px-3 py-3">
                    {lots.some((l) => l.expiry)
                      ? <span className={`text-sm tabular-nums ${expired ? "text-red-600" : near ? "text-amber-700" : ""}`} title="أقرب انتهاء من الدفعات">{expiryOf(i)}</span>
                      : <input type="date" value={i.expiry ?? ""} onChange={(e) => void setItemStockInfo(i.id, { expiry: e.target.value || null }).then(reload)} aria-label={`تاريخ انتهاء ${i.name}`} className={`${inp} w-36 ${expired ? "text-red-600" : near ? "text-amber-700" : ""}`} />}
                  </td>
                  <td className="px-3 py-3 tabular-nums text-muted">{money(i.cost)}</td>
                  <td className="px-3 py-3 tabular-nums">
                    <b>{money(netPrice(i.price, i.discount_pct))}</b>
                    {i.discount_pct ? <div className="text-[11px] text-muted">{money(i.price)} − {num(i.discount_pct)}%</div> : null}
                  </td>
                  <td className="px-3 py-3">
                    <input
                      key={`min-${i.id}-${i.min_qty ?? ""}`}
                      defaultValue={i.min_qty ?? ""}
                      placeholder="3"
                      inputMode="numeric"
                      aria-label={`الحد الأدنى لـ ${i.name}`}
                      onBlur={(e) => { const v = e.target.value.trim(); if (v !== String(i.min_qty ?? "")) void setItemStockInfo(i.id, { min_qty: v === "" ? null : toNumber(v) }).then(reload); }}
                      className={`${inp} w-16 text-center tabular-nums`}
                    />
                    {/* Pieces in a carton: the sales station can then sell it by the carton. */}
                    <input
                      key={`pack-${i.id}-${i.pack ?? ""}`}
                      defaultValue={i.pack ?? ""}
                      placeholder="كارتون"
                      title="عدد القطع في الكارتون (يمكن البيع بالكارتون في محطة البيع)"
                      inputMode="numeric"
                      aria-label={`قطع الكارتون لـ ${i.name}`}
                      data-testid="item-pack"
                      onBlur={(e) => { const v = e.target.value.trim(); if (v !== String(i.pack ?? "")) void setItemStockInfo(i.id, { pack: v === "" ? null : toNumber(v) }).then(reload); }}
                      className={`${inp} mt-1 w-16 text-center text-xs tabular-nums`}
                    />
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      {!i.is_active && <span className="rounded-full bg-canvas px-2 py-0.5 text-xs text-muted">موقوفة</span>}
                      {low && <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-600"><AlertTriangle className="size-3" /> {i.quantity <= 0 ? "نفد" : "نقص"}</span>}
                      {expired && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-600">منتهي</span>}
                      {near && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700"><CalendarClock className="size-3" /> {d === 0 ? "ينتهي اليوم" : `${d} يوم`}</span>}
                      {i.is_active && !low && !expired && !near && <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs text-brand-dark">جيد</span>}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    {lotsOn && (
                      <div className="mb-1 flex gap-1">
                        <input value={recvLot[i.id]?.lot ?? ""} onChange={(e) => setRecvLot((c) => ({ ...c, [i.id]: { lot: e.target.value, expiry: c[i.id]?.expiry ?? "" } }))} placeholder="اللوت" dir="ltr" aria-label={`دفعة ${i.name}`} className={`${inp} w-20 text-xs`} />
                        <input type="date" value={recvLot[i.id]?.expiry ?? ""} onChange={(e) => setRecvLot((c) => ({ ...c, [i.id]: { lot: c[i.id]?.lot ?? "", expiry: e.target.value } }))} aria-label={`انتهاء دفعة ${i.name}`} className={`${inp} w-32 text-xs`} />
                      </div>
                    )}
                    <div className="flex items-center gap-1">
                      <input value={recv[i.id] ?? ""} onChange={(e) => setRecv((c) => ({ ...c, [i.id]: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") void receive(i.id); }} inputMode="numeric" dir="ltr" placeholder="العدد" aria-label={`استلام ${i.name}`} className={`${inp} w-16 text-center`} />
                      <button onClick={() => void receive(i.id)} title="إضافة إلى الرصيد" aria-label={`إضافة إلى رصيد ${i.name}`} className="grid size-8 place-items-center rounded-lg border border-line hover:bg-canvas"><Plus className="size-4" /></button>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex justify-end gap-1">
                      <button type="button" onClick={() => setStocking(i)} aria-label="إدخال كمية" title="إدخال كمية أو تسوية جرد" className="grid size-8 place-items-center rounded-lg text-brand hover:bg-brand-light"><PackagePlus className="size-4" /></button>
                      <button type="button" onClick={() => setEditing(i)} aria-label="تعديل" className="grid size-8 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink"><Pencil className="size-4" /></button>
                      {i.is_active ? (
                        <button type="button" aria-label="حذف" onClick={async () => {
                          if (!confirm(`حذف «${i.name}»؟ (المنتج المباع سابقاً تُوقف فقط)`)) return;
                          const r = await deleteItem(i.id);
                          setMsg(r.hidden ? `«${i.name}» مباعة سابقاً — أُوقفت بدل الحذف.` : `حُذفت «${i.name}».`); reload();
                        }} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button>
                      ) : (
                        <button type="button" onClick={async () => { await setItemActive(i.id, true); reload(); }} className="rounded-lg px-2 text-xs text-brand hover:bg-brand-light">تفعيل</button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ── Movement log ── */}
      <div className="mt-6 rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => setShowLog((v) => !v)} data-testid="stock-moves-toggle" aria-expanded={showLog} className="flex items-center gap-2 text-sm font-bold hover:text-brand-dark"><History className="size-4 text-brand" /> حركة المخزن {showLog ? "▴" : "▾"}</button>
          {disposed.n > 0 && <span className="text-xs text-red-700" data-testid="disposed-total">المُتلف: {disposed.n} · خسارة {money(disposed.value)}</span>}
          {showLog && (
            <select value={logItem} onChange={(e) => setLogItem(e.target.value)} aria-label="منتج الحركة" className="rounded-lg border border-line bg-surface px-3 py-1.5 text-sm outline-none focus:border-brand">
              <option value="">كل المنتجات</option>
              {active.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          )}
        </div>
        {showLog && (log.length === 0 ? <p className="py-4 text-center text-sm text-muted">لا حركة بعد.</p> : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm" data-testid="stock-moves">
              <thead className="text-right text-xs text-muted"><tr className="border-b border-line"><th className="py-2 font-medium">الوقت</th><th className="py-2 font-medium">المنتج</th><th className="py-2 font-medium">النوع</th><th className="py-2 font-medium">الكمية</th><th className="py-2 font-medium">ملاحظة</th></tr></thead>
              <tbody>
                {log.map((m) => (
                  <tr key={m.id} className="border-b border-line last:border-0">
                    <td className="py-1.5 pe-3 text-xs text-muted tabular-nums">{new Date(m.at).toLocaleString("ar-IQ-u-nu-latn")}</td>
                    <td className="py-1.5 pe-3">{nameOf.get(m.itemId) ?? "منتج محذوف"}</td>
                    <td className="py-1.5 pe-3"><span className={`rounded-full px-2 py-0.5 text-xs ${m.dispose ? "bg-red-50 text-red-700" : "bg-canvas"}`}>{m.dispose ? "إتلاف" : KIND[m.kind]}</span></td>
                    <td className={`py-1.5 pe-3 font-semibold tabular-nums ${m.qty < 0 ? "text-red-600" : "text-emerald-700"}`} dir="ltr" style={{ textAlign: "right" }}>{m.qty > 0 ? `+${m.qty}` : m.qty}</td>
                    <td className="py-1.5 text-xs text-muted">{m.note ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>

      </>}

      {/* ── Edit ── */}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={`تعديل ${editing?.name ?? ""}`} wide>
        {editing && (
          <form key={editing.id} action={(fd) => void run(() => saveItem(fd), () => setEditing(null))} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="id" value={editing.id} />
            <label className="text-sm font-medium">اسم المنتج *<input name="name" required defaultValue={editing.name} className={`mt-1 ${field}`} /></label>
            <label className="text-sm font-medium">اسم القسم<input name="device" list="sb-devices" defaultValue={devName.get(editing.deviceId ?? "") ?? ""} className={`mt-1 ${field}`} /></label>
            <label className="text-sm font-medium">سعر البيع<input name="price" inputMode="decimal" dir="ltr" defaultValue={editing.price} className={`mt-1 ${field}`} /></label>
            <label className="text-sm font-medium">الخصم %<input name="discount_pct" inputMode="decimal" dir="ltr" defaultValue={editing.discount_pct} className={`mt-1 ${field}`} /></label>
            <label className="text-sm font-medium">الكلفة<input name="cost" inputMode="decimal" dir="ltr" defaultValue={editing.cost} className={`mt-1 ${field}`} /></label>
            <label className="text-sm font-medium">الوحدة<input name="unit" defaultValue={editing.unit} className={`mt-1 ${field}`} /></label>
            <label className="text-sm font-medium sm:col-span-2">ملاحظات<input name="notes" defaultValue={editing.notes ?? ""} className={`mt-1 ${field}`} /></label>
            <p className="text-xs text-muted sm:col-span-2">الرصيد يتغيّر من «إدخال كمية» أو الاستلام فقط، حتى يبقى سجل الحركة صحيحاً.</p>
            <div className="flex gap-2 sm:col-span-2">
              <button className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white">حفظ</button>
              <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-line px-4 py-2 text-sm">إلغاء</button>
            </div>
          </form>
        )}
      </Modal>

      {/* ── Stock entry / count adjustment ── */}
      <Modal open={!!stocking} onClose={() => setStocking(null)} title={`إدخال مخزني — ${stocking?.name ?? ""}`}>
        {stocking && (
          <form key={stocking.id} action={(fd) => void run(() => addStock(fd), () => setStocking(null))} className="flex flex-col gap-3">
            <input type="hidden" name="item_id" value={stocking.id} />
            <p className="text-sm text-muted">الرصيد الحالي: <b className="text-ink">{stocking.quantity} {stocking.unit}</b></p>
            <label className="text-sm font-medium">نوع الحركة
              <select name="kind" className={`mt-1 ${field}`}>
                <option value="in">إدخال (وصول بضاعة)</option>
                <option value="adjust">تسوية جرد (+ أو −)</option>
              </select>
            </label>
            <label className="text-sm font-medium">الكمية *<input name="qty" required inputMode="numeric" dir="ltr" autoFocus className={`mt-1 ${field}`} /></label>
            <label className="text-sm font-medium">كلفة الوحدة الجديدة (اختياري)<input name="unit_cost" inputMode="decimal" dir="ltr" placeholder={String(stocking.cost)} className={`mt-1 ${field}`} /></label>
            <label className="text-sm font-medium">ملاحظة<input name="note" placeholder="رقم وصل المورد…" className={`mt-1 ${field}`} /></label>
            <div className="flex gap-2">
              <button className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white">حفظ</button>
              <button type="button" onClick={() => setStocking(null)} className="rounded-lg border border-line px-4 py-2 text-sm">إلغاء</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
