"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, X, Pin, Copy, ShoppingCart, PackagePlus, AlertTriangle, ArrowLeftRight } from "lucide-react";
import { addPurchase, ensureSupplier, getSuppliers, makePurchase, purchaseTotal, stockIn, updatePurchase, type Purchase, type PurchaseItem } from "@/lib/purchasing/store";
import { getDevices, getItems, ensureStockItem, setItemPricing, receiveStock, itemByGtin, setItemGtin, purchaseReceived, reverseReceipt } from "@/lib/supply/store";
import { getPrefs as getStationPrefs } from "@/lib/supply/prefs";
import { confirmLotExpiry } from "@/lib/supply/lotPrompt";
import { parseGs1 } from "@/lib/supply/gs1";
import { CameraScan } from "@/components/local/CameraScan";
import { toNumber } from "@/lib/digits";
import { money } from "@/lib/utils";

const inp = "w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-sm outline-none focus:border-brand";
const num = `${inp} tabular-nums text-left`;
const today = () => new Date().toLocaleDateString("en-CA");
const STICKY = "store.stickyDevice.v1";

export type EntryKind = "purchase" | "opening";
/** A line as typed (numbers kept as text, typed freely in English digits). */
interface Row { device: string; name: string; qty: string; expiry: string; lot: string; unit: string; sale: string; saleTouched?: boolean; gtin?: string }
const blank = (device = ""): Row => ({ device, name: "", qty: "1", expiry: "", lot: "", unit: "", sale: "" });
interface Known { id: string; name: string; device: string; cost: number; price: number; quantity: number }

/**
 * «إدخال مخزني» — the one entry into the shared stock, for the purchasing station and the sales
 * station alike:
 *  - «شراء من مورّد»: recorded as a purchase (supplier, his invoice number, paid or not), counted as
 *    spending and owed to the supplier, and brought into the stock;
 *  - «رصيد افتتاحي / تسوية»: into the stock only (not a purchase).
 * Each line: device · material · quantity · expiry · lot (optional) · purchase price · total · sale
 * price · profit %. A known material (same device and name) shows its balance, cost and sale price;
 * the new average cost is shown before saving; its sale price starts as the one in use and a change
 * is marked. A new material needs a sale price (suggested from the default margin in Settings). A
 * sale price below the purchase price warns or blocks (Settings). When a sale price changes, saving
 * first shows one summary — every price that changes, and the new materials — then does it all.
 */
export function PurchaseForm({ onSaved, accent = "amber", kind: kind0 = "purchase", allowPurchase = true, allowOpening = true, edit = null, onCancelEdit }: {
  onSaved?: (msg: string) => void; accent?: "amber" | "brand"; kind?: EntryKind; allowPurchase?: boolean; allowOpening?: boolean;
  /** A past purchase opened for editing (from the purchases log): saved in its place, its stock redone. */
  edit?: Purchase | null; onCancelEdit?: () => void;
}) {
  const [kind, setKind] = useState<EntryKind>(allowPurchase ? kind0 : "opening");
  const [date, setDate] = useState(today());
  const [supplier, setSupplier] = useState("");
  const [supplierRef, setSupplierRef] = useState("");
  const [paid, setPaid] = useState(false);
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [sticky, setSticky] = useState(true);
  const [lists, setLists] = useState<{ suppliers: string[]; devices: string[]; items: Known[] }>({ suppliers: [], devices: [], items: [] });
  const [prefs, setPrefs] = useState(() => getStationPrefs());
  const [err, setErr] = useState("");
  const [scan, setScan] = useState("");
  const purchase = kind === "purchase";
  const toStock = !purchase || prefs.purchasesLink;

  const loadLists = () => {
    const devs = getDevices();
    const dn = new Map(devs.map((d) => [d.id, d.name]));
    setLists({
      suppliers: getSuppliers().map((s) => s.name),
      devices: devs.map((d) => d.name).sort((a, b) => a.localeCompare(b)),
      items: getItems().filter((i) => i.is_active).map((i) => ({ id: i.id, name: i.name, device: dn.get(i.deviceId ?? "") ?? "", cost: i.cost, price: i.price, quantity: i.quantity })),
    });
  };
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data (browser storage, address bar, media) is read once the page is on screen, never while rendering on the server
    loadLists(); setPrefs(getStationPrefs());
    try { const v = localStorage.getItem(STICKY); if (v != null) setSticky(v === "1"); } catch { /* none */ }
    // Opened from a device's page («شراء مواد لهذا الجهاز»): its lines start with that device.
    const dev = new URLSearchParams(window.location.search).get("device");
    if (dev) setRows([blank(dev.slice(0, 120))]);
  }, []);

  // A purchase opened for editing fills the form: its supplier, date, lines and prices.
  useEffect(() => {
    if (!edit) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the form takes the purchase chosen in the log
    setKind("purchase"); setDate(edit.date); setSupplier(edit.supplierName ?? ""); setSupplierRef(edit.supplierRef ?? ""); setPaid(edit.paid); setNotes(edit.notes ?? ""); setErr("");
    setRows(edit.items.length ? edit.items.map((it) => ({ device: it.device ?? "", name: it.name, qty: String(it.qty), expiry: it.expiry ?? "", lot: it.lot ?? "", unit: String(it.unitPrice), sale: it.salePrice ? String(it.salePrice) : "", saleTouched: !!it.salePrice })) : [blank()]);
  }, [edit]);

  const lc = (s: string) => s.trim().toLowerCase();
  const known = (r: Pick<Row, "name" | "device">): Known | undefined => lists.items.find((x) => lc(x.name) === lc(r.name) && lc(x.device) === lc(r.device));
  const suggest = (unit: number) => (prefs.suggestMargin && unit > 0 ? String(Math.round(unit * (1 + prefs.defaultMargin / 100))) : "");

  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => {
    if (j !== i) return r;
    const next = { ...r, ...patch };
    if (patch.sale !== undefined) next.saleTouched = true;
    if (patch.name !== undefined || patch.device !== undefined) {
      // A material typed without its device: the device of the only material of that name.
      if (!next.device.trim() && next.name.trim()) {
        const same = lists.items.filter((x) => lc(x.name) === lc(next.name));
        if (same.length === 1) next.device = same[0].device;
      }
      const k = known(next);
      if (k) {
        if (!r.unit) next.unit = String(k.cost);
        if (!next.saleTouched) next.sale = String(k.price);
      } else if (!next.saleTouched) next.sale = suggest(toNumber(next.unit));
    }
    if (patch.unit !== undefined && !next.saleTouched && !known(next)) next.sale = suggest(toNumber(next.unit));
    return next;
  }));
  const addRow = (after?: number) => setRows((rs) => {
    const src = after != null ? rs[after] : rs[rs.length - 1];
    const row = blank(after != null || sticky ? src?.device ?? "" : "");
    if (after == null) return [...rs, row];
    return [...rs.slice(0, after + 1), row, ...rs.slice(after + 1)];
  });
  const removeRow = (i: number) => setRows((rs) => (rs.length > 1 ? rs.filter((_, j) => j !== i) : [blank(sticky ? rs[0].device : "")]));
  const keep = (v: boolean) => { setSticky(v); try { localStorage.setItem(STICKY, v ? "1" : "0"); } catch { /* none */ } };

  // A GS1 barcode (scanner or typed): the lot and expiry, and the material once its code is known.
  function onScan(raw = scan) {
    const g = parseGs1(raw);
    setScan("");
    if (!g) return setErr("تعذّرت قراءة الباركود — امسحه مرة أخرى أو اكتب اللوت والإكسباير يدوياً.");
    setErr("");
    const it = g.gtin ? itemByGtin(g.gtin) : undefined;
    const k = it ? lists.items.find((x) => x.id === it.id) : undefined;
    const patch: Partial<Row> = { ...(g.lot ? { lot: g.lot } : {}), ...(g.expiry ? { expiry: g.expiry } : {}), ...(g.gtin ? { gtin: g.gtin } : {}), ...(k ? { name: k.name, device: k.device, unit: String(k.cost), sale: String(k.price) } : {}) };
    setRows((rs) => {
      const same = rs.findIndex((r) => r.lot && r.lot === g.lot && (!k || r.name === k.name));
      if (same >= 0) return rs.map((r, j) => (j === same ? { ...r, qty: String(toNumber(r.qty) + 1) } : r));
      const last = rs[rs.length - 1];
      if (last && !last.name.trim() && !last.lot.trim()) return [...rs.slice(0, -1), { ...last, ...patch, qty: "1" }];
      return [...rs, { ...blank(sticky ? last?.device ?? "" : ""), ...patch, qty: "1" }];
    });
  }

  // The camera calls back later: through a ref kept on the latest reader (it sees the current lines).
  const scanRef = useRef(onScan);
  useEffect(() => { scanRef.current = onScan; });
  const scanCode = useCallback((raw: string) => scanRef.current(raw), []);

  const filled = rows.filter((r) => r.name.trim());
  const lines: PurchaseItem[] = useMemo(() => filled.filter((r) => toNumber(r.qty) > 0).map((r) => ({
    ...(r.device.trim() ? { device: r.device.trim() } : {}),
    name: r.name.trim(), qty: Math.round(toNumber(r.qty)), unitPrice: toNumber(r.unit),
    ...(r.lot.trim() ? { lot: r.lot.trim() } : {}), ...(r.expiry ? { expiry: r.expiry } : {}),
    ...(toNumber(r.sale) > 0 ? { salePrice: toNumber(r.sale) } : {}),
  })), [filled]);
  const total = purchaseTotal(lines);
  const btn = accent === "amber" ? "bg-amber-600 hover:bg-amber-700" : "bg-brand hover:bg-brand-dark";

  function save() {
    setErr("");
    if (!filled.length) return setErr("أضف مادة واحدة على الأقل.");
    const badQty = filled.find((r) => r.qty.trim() !== "" && !(toNumber(r.qty) >= 0));
    if (badQty) return setErr(`اكتب عدداً صحيحاً لـ ${badQty.name}`);
    if (purchase && lines.length && !supplier.trim()) return setErr("اكتب اسم المورّد — الشراء يُسجَّل باسمه (أو اختر «رصيد افتتاحي / تسوية»).");
    const noCost = purchase ? filled.find((r) => toNumber(r.qty) > 0 && !(toNumber(r.unit) > 0)) : undefined;
    if (noCost) return setErr(`اكتب سعر الشراء لـ ${noCost.name}`);
    // An opening balance of a material with no cost yet needs its purchase price: a kit with no cost
    // would count its whole sale price as profit in «الحسابات والإحصائيات».
    const noBase = !purchase ? filled.find((r) => toNumber(r.qty) > 0 && !(toNumber(r.unit) > 0) && !((known(r)?.cost ?? 0) > 0)) : undefined;
    if (noBase) return setErr(`اكتب سعر الشراء (الكلفة) لـ ${noBase.name} — بدونها يُحسب سعر بيعها كله ربحاً`);
    const newOnes = filled.filter((r) => !known(r));
    const noSale = newOnes.find((r) => !(toNumber(r.sale) > 0));
    if (noSale) return setErr(`اكتب سعر البيع للمادة الجديدة «${noSale.name}»`);
    const below = filled.filter((r) => toNumber(r.sale) > 0 && toNumber(r.unit) > 0 && toNumber(r.sale) < toNumber(r.unit));
    if (below.length && prefs.belowCostPolicy === "block") return setErr(`سعر البيع أقل من سعر الشراء: ${below.map((r) => r.name).join("، ")} — عدّله أو غيّر هذا من الإعدادات.`);
    const changes = filled.map((r) => ({ r, k: known(r) })).filter(({ r, k }) => k && r.sale.trim() !== "" && toNumber(r.sale) > 0 && toNumber(r.sale) !== k.price);

    // One summary before anything is written when a sale price changes (or is below cost): every
    // price that changes, with the new materials. A plain entry saves at once.
    if (changes.length || below.length) {
      const msg = [
        `تأكيد الإدخال المخزني — ${purchase ? `شراء من «${supplier.trim()}»` : "رصيد افتتاحي / تسوية"}${lines.length ? ` · الإجمالي ${money(total)}` : ""}`,
        ...(newOnes.length ? [``, `مواد جديدة (${newOnes.length}):`, ...newOnes.map((r) => `• ${r.name}${r.device.trim() ? ` (${r.device.trim()})` : ""} — سعر البيع ${money(toNumber(r.sale))}`)] : []),
        ...(changes.length ? [``, `تغيير أسعار البيع (${changes.length}):`, ...changes.map(({ r, k }) => `• ${r.name}: ${money(k!.price)} ← ${money(toNumber(r.sale))}`)] : []),
        ...(below.length ? [``, `تنبيه — سعر البيع أقل من سعر الشراء: ${below.map((r) => r.name).join("، ")}`] : []),
        ``, `حفظ؟`,
      ].join("\n");
      if (!window.confirm(msg)) return;
    }

    // Editing: what the purchase brought into the stock leaves it first, then the edited lines go in.
    if (edit && purchaseReceived(edit.id)) reverseReceipt(edit.id, "تعديل عملية شراء");
    // Items: the known ones (their new sale price), the new ones created with theirs.
    const idOf = new Map<Row, string>();
    if (toStock) for (const r of filled) {
      const k = known(r);
      const id = k ? k.id : ensureStockItem(r.name, r.device, toNumber(r.unit), toNumber(r.sale));
      if (!id) continue;
      idOf.set(r, id);
      if (k && toNumber(r.sale) > 0 && toNumber(r.sale) !== k.price) setItemPricing(id, { price: toNumber(r.sale) });
      if (r.gtin) setItemGtin(id, r.gtin);
    }
    // The lot that exists with another expiry: update it or keep it (asked once per line).
    const withLots = lines.map((l) => (l.lot && l.expiry ? { ...l, expiry: confirmLotExpiry({ name: l.name, device: l.device ?? "" }, l.lot, l.expiry) } : l));
    let n = 0;
    if (lines.length && purchase) {
      const sup = ensureSupplier(supplier);
      const items = withLots.map((l) => {
        const r = filled.find((x) => x.name.trim() === l.name && x.device.trim() === (l.device ?? ""));
        const id = r ? idOf.get(r) : undefined;
        return id ? { ...l, itemId: id } : l;
      });
      const v = { date, supplierId: sup?.id, supplierName: sup?.name, ...(supplierRef.trim() ? { supplierRef: supplierRef.trim().slice(0, 60) } : {}), items, total, paid, notes: notes.trim() || undefined };
      if (edit) {
        // The same purchase (its id, time and «ordered» state) with the new details.
        const p: Purchase = { ...v, id: edit.id, created_at: edit.created_at, ...(edit.ordered ? { ordered: true } : {}), ...(!v.supplierRef ? { supplierRef: undefined } : {}) };
        updatePurchase(p);
        n = toStock ? stockIn(p) : 0;
      } else {
        const p: Purchase = makePurchase(v);
        if (!addPurchase(p)) return setErr("تعذّر الحفظ: مساحة التخزين في المتصفح ممتلئة — خذ نسخة احتياطية من الإعدادات.");
        n = toStock ? stockIn(p) : 0;
      }
    } else if (lines.length) {
      n = receiveStock(withLots.map((l) => {
        const r = filled.find((x) => x.name.trim() === l.name && x.device.trim() === (l.device ?? ""));
        return { itemId: (r && idOf.get(r)) || "", qty: l.qty, ...(l.unitPrice > 0 ? { unitCost: l.unitPrice } : {}), ...(l.lot ? { lot: l.lot, expiry: l.expiry } : {}) };
      }).filter((x) => x.itemId), { note: notes.trim() ? `رصيد افتتاحي / تسوية — ${notes.trim().slice(0, 80)}` : "رصيد افتتاحي / تسوية" });
    }
    const parts = [
      lines.length ? (purchase ? `${edit ? "عُدّل الشراء" : "حُفظ الشراء"}${n ? ` ودخلت ${n} مادة إلى المخزن` : ""}` : `دخلت ${n} مادة إلى المخزن`) : "",
      newOnes.length && toStock ? `${newOnes.length} مادة جديدة` : "",
      changes.length && toStock ? `تغيّر سعر ${changes.length} مادة` : "",
    ].filter(Boolean);
    onSaved?.(`${parts.join(" · ") || "حُفظ."}.`);
    setRows([blank(sticky ? rows[rows.length - 1]?.device ?? "" : "")]); setNotes(""); setPaid(false); setSupplierRef("");
    if (edit) { setSupplier(""); setDate(today()); onCancelEdit?.(); }
    loadLists();
  }

  return (
    <div data-testid="purchase-form">
      {edit && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="purchase-editing">
          <span className="flex-1">تعديل عملية شراء <b dir="ltr">{edit.date}</b>{edit.supplierName ? <> — {edit.supplierName}</> : null}: عند الحفظ يخرج ما أدخلته إلى المخزن ويدخل المعدَّل مكانه.</span>
          <button type="button" data-testid="purchase-edit-cancel" onClick={() => { setRows([blank()]); setSupplier(""); setSupplierRef(""); setNotes(""); setPaid(false); setDate(today()); onCancelEdit?.(); }} className="rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs">إلغاء التعديل</button>
        </div>
      )}
      {allowPurchase && allowOpening && !edit && (
        <div className="mb-3 flex w-fit overflow-hidden rounded-lg border border-line text-sm" role="tablist" aria-label="نوع الإدخال">
          {([["purchase", "شراء من مورّد", ShoppingCart], ["opening", "رصيد افتتاحي / تسوية", PackagePlus]] as const).map(([k, l, Icon]) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} data-testid={`entry-kind-${k}`} onClick={() => setKind(k)} className={`inline-flex items-center gap-1.5 px-4 py-2 ${kind === k ? `${btn} font-semibold text-white` : "bg-surface hover:bg-canvas"}`}><Icon className="size-4" /> {l}</button>
          ))}
        </div>
      )}
      {purchase ? (
        <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr_0.9fr_auto]">
          <label className="text-sm font-medium">اسم المورّد *
            <input value={supplier} onChange={(e) => setSupplier(e.target.value)} list="pf-suppliers" placeholder="اكتب أو اختر — يُضاف إلى الموردين" aria-label="اسم المورّد" className={`mt-1 ${inp}`} />
            <datalist id="pf-suppliers">{lists.suppliers.map((s) => <option key={s} value={s} />)}</datalist>
          </label>
          <label className="text-sm font-medium">رقم فاتورة المورّد <span className="font-normal text-muted">(اختياري)</span>
            <input value={supplierRef} onChange={(e) => setSupplierRef(e.target.value)} dir="ltr" aria-label="رقم فاتورة المورّد" className={`mt-1 ${inp}`} />
          </label>
          <label className="text-sm font-medium">التاريخ<input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="تاريخ الشراء" className={`mt-1 ${inp}`} /></label>
          <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} className="size-4" /> مدفوعة</label>
        </div>
      ) : (
        <p className="rounded-lg bg-canvas px-3 py-2 text-xs text-muted">يدخل المخزن فقط — لا يُسجَّل شراءً ولا مصروفاً ولا ديناً لمورّد. للبضاعة المشتراة استعمل «شراء من مورّد».</p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <input value={scan} onChange={(e) => setScan(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onScan(); } }} placeholder="امسح باركود العلبة (GS1) — يملأ اللوت والإكسباير والمادة" aria-label="مسح باركود الشراء" data-testid="purchase-scan" dir="ltr" className={`${inp} max-w-md`} />
        <CameraScan onCode={scanCode} />
        <label className="ms-auto flex items-center gap-1.5 text-xs" title="السطر الجديد يأخذ جهاز السطر السابق">
          <input type="checkbox" checked={sticky} onChange={(e) => keep(e.target.checked)} aria-label="تثبيت الجهاز" /> <Pin className="size-3.5" /> تثبيت الجهاز للأسطر التالية
        </label>
      </div>
      <datalist id="pf-devices">{lists.devices.map((d) => <option key={d} value={d} />)}</datalist>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[1100px] text-sm" data-testid="purchase-lines">
          <thead className="text-right text-xs text-muted">
            <tr>
              <th className="w-8 pb-1 font-medium">ت</th><th className="min-w-36 pb-1 font-medium">الجهاز</th><th className="min-w-44 pb-1 font-medium">المادة *</th><th className="w-20 pb-1 font-medium">العدد</th>
              <th className="w-36 pb-1 font-medium">الإكسباير <span className="font-normal">(اختياري)</span></th><th className="w-28 pb-1 font-medium">اللوت <span className="font-normal">(اختياري)</span></th>
              <th className="w-28 pb-1 font-medium">سعر الشراء للواحد{purchase ? " *" : ""}</th><th className="w-28 pb-1 font-medium">المجموع</th>
              <th className="w-28 pb-1 font-medium">سعر البيع</th><th className="w-20 pb-1 font-medium" title="الربح على سعر الشراء">الربح %</th><th className="w-16" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const k = r.name.trim() ? known(r) : undefined;
              const qty = toNumber(r.qty), unit = toNumber(r.unit), sale = toNumber(r.sale);
              const opts = lists.items.filter((x) => !r.device.trim() || lc(x.device) === lc(r.device));
              const avg = k && qty > 0 && unit > 0 ? Math.round((Math.max(0, k.quantity) * k.cost + qty * unit) / (Math.max(0, k.quantity) + qty)) : null;
              const changed = !!k && r.sale.trim() !== "" && sale > 0 && sale !== k.price;
              const below = sale > 0 && unit > 0 && sale < unit;
              const profit = sale > 0 && unit > 0 ? Math.round(((sale - unit) / unit) * 1000) / 10 : null;
              // A line under another device: a dividing line with the device's name, so each device's
              // materials read as a group («فوجي» above, «أون كول» below).
              const newDevice = i > 0 && lc(r.device) !== lc(rows[i - 1].device);
              return (
                <Fragment key={i}>
                {newDevice && (
                  <tr data-testid="device-break" aria-hidden>
                    <td colSpan={11} className="pb-2 pt-1">
                      <div className="flex items-center gap-2 text-[11px] font-semibold text-brand-dark">
                        <span className="h-0.5 flex-1 rounded bg-brand/40" />
                        <span>{r.device.trim() || "بدون جهاز"}</span>
                        <span className="h-0.5 flex-1 rounded bg-brand/40" />
                      </div>
                    </td>
                  </tr>
                )}
                <tr data-row={i} className={`align-top ${changed ? "bg-amber-50/60" : ""}`}>
                  <td className="pe-1.5 pb-2 pt-2 text-center text-xs tabular-nums text-muted">{i + 1}</td>
                  <td className="pe-1.5 pb-2"><input value={r.device} onChange={(e) => set(i, { device: e.target.value })} list="pf-devices" placeholder="الجهاز" aria-label={`جهاز السطر ${i + 1}`} className={inp} /></td>
                  <td className="pe-1.5 pb-2">
                    <input value={r.name} onChange={(e) => set(i, { name: e.target.value })} list={`pf-items-${i}`} placeholder="المادة" aria-label={`مادة السطر ${i + 1}`} className={inp} />
                    <datalist id={`pf-items-${i}`}>{opts.map((x) => <option key={x.id} value={x.name}>{x.device}</option>)}</datalist>
                    {r.name.trim() && (k
                      ? <div className="mt-0.5 text-[10px] text-muted" data-testid="line-known">موجودة · الرصيد {k.quantity} · الكلفة {money(k.cost)} · البيع {money(k.price)}</div>
                      : <div className="mt-0.5 text-[10px] font-semibold text-emerald-700" data-testid="line-new">مادة جديدة — تُنشأ بسعر البيع المكتوب</div>)}
                  </td>
                  <td className="pe-1.5 pb-2"><input value={r.qty} onChange={(e) => set(i, { qty: e.target.value })} inputMode="numeric" dir="ltr" aria-label={`عدد السطر ${i + 1}`} className={num} /></td>
                  <td className="pe-1.5 pb-2"><input type="date" value={r.expiry} onChange={(e) => set(i, { expiry: e.target.value })} aria-label={`إكسباير السطر ${i + 1}`} className={inp} /></td>
                  <td className="pe-1.5 pb-2"><input value={r.lot} onChange={(e) => set(i, { lot: e.target.value })} dir="ltr" placeholder="LOT" aria-label={`لوت السطر ${i + 1}`} className={inp} /></td>
                  <td className="pe-1.5 pb-2">
                    <input value={r.unit} onChange={(e) => set(i, { unit: e.target.value })} inputMode="decimal" dir="ltr" placeholder="0" aria-label={`سعر السطر ${i + 1}`} className={num} />
                    {avg != null && avg !== k!.cost && <div className="mt-0.5 text-[10px] text-muted" data-testid="line-avg">الكلفة الجديدة (بالمعدّل): {money(avg)}</div>}
                  </td>
                  <td className="pe-1.5 pb-2 pt-2 font-semibold tabular-nums" data-testid="line-total">{money(qty * unit)}</td>
                  <td className="pe-1.5 pb-2">
                    <input value={r.sale} onChange={(e) => set(i, { sale: e.target.value })} inputMode="decimal" dir="ltr" placeholder={k ? String(k.price) : "0"} aria-label={`سعر بيع السطر ${i + 1}`} className={`${num} ${changed ? "border-amber-400" : ""} ${below ? "border-red-400 text-red-700" : ""}`} />
                    {changed && <div className="mt-0.5 flex items-center gap-1 text-[10px] font-semibold text-amber-800" data-testid="line-change"><ArrowLeftRight className="size-3" /> من {money(k!.price)} إلى {money(sale)}</div>}
                    {below && <div className="mt-0.5 flex items-center gap-1 text-[10px] font-semibold text-red-700" data-testid="line-below"><AlertTriangle className="size-3" /> أقل من سعر الشراء</div>}
                  </td>
                  <td className={`pe-1.5 pb-2 pt-2 tabular-nums ${profit != null && profit < 0 ? "text-red-600" : "text-muted"}`} data-testid="line-profit">{profit == null ? "—" : `${profit}%`}</td>
                  <td className="pb-2">
                    <div className="flex gap-1">
                      <button type="button" onClick={() => addRow(i)} title="مادة أخرى لنفس الجهاز" aria-label={`مادة أخرى لجهاز السطر ${i + 1}`} className="grid size-8 place-items-center rounded-lg border border-line text-muted hover:bg-canvas"><Copy className="size-3.5" /></button>
                      <button type="button" onClick={() => removeRow(i)} title="حذف السطر" aria-label={`حذف السطر ${i + 1}`} className="grid size-8 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50"><X className="size-4" /></button>
                    </div>
                  </td>
                </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <button type="button" onClick={() => addRow()} data-testid="purchase-add-row" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline"><Plus className="size-3.5" /> سطر جديد</button>
      <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ملاحظات (اختياري)" aria-label="ملاحظات الشراء" className={`mt-3 ${inp}`} />
      {err && <p className="mt-2 text-sm text-red-600" role="alert">{err}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <div className="text-sm">{purchase ? "إجمالي الشراء" : "قيمة الإدخال"}: <b className="tabular-nums text-amber-700" data-testid="purchase-total">{money(total)} د.ع</b></div>
        <span className="text-xs text-muted">
          {purchase && !toStock ? <span className="text-amber-700">إدخال المشتريات إلى المخزن متوقف من إعدادات محطة البيع</span>
            : `مادة موجودة لنفس الجهاز: يُضاف العدد وتصبح الكلفة بالمعدّل${prefs.suggestMargin ? ` · سعر البيع المقترح للمادة الجديدة: الشراء + ${prefs.defaultMargin}%` : ""}`}
        </span>
        <button type="button" onClick={save} data-testid="purchase-save" className={`ms-auto inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold text-white ${btn}`}><Plus className="size-4" /> {edit ? "حفظ التعديل" : purchase ? "حفظ الشراء" : "حفظ الإدخال"}</button>
      </div>
    </div>
  );
}
