"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PackagePlus, Store, Globe, Link2, Plus, Trash2, Search, Save } from "lucide-react";
import { cn } from "@/lib/utils";
import { itemRows, getLabs } from "@/lib/supply/store";
import { expiringSoon } from "@/lib/supply/analytics";
import { getPrefs } from "@/lib/supply/prefs";
import { GOVERNORATES } from "@/lib/governorates";
import {
  getOrder, saveOrder, getPlatforms, getOrdersSettings, priceForeign, platformFromUrl, deliveryFeeFor, platformOf, parseNum,
  SOURCES, CHANNELS, CURRENCIES, type OrderSource, type Channel, type OrderLine, type Platform,
} from "@/lib/orders/store";
import { PageTitle, Panel, RatesNote, iqd, inp, btn, btnGhost } from "@/components/orders/ui";

/** A stock product's nearest expiry, when within the warning days (expired: negative days). */
const ExpiryTag = ({ days }: { days?: number }) => days == null ? null : (
  <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-semibold", days < 0 ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800")} data-testid="expiry-tag">
    {days < 0 ? "منتهي الصلاحية" : days === 0 ? "ينتهي اليوم" : `ينتهي خلال ${days} يوم`}
  </span>
);

/** `foreignText`: the supplier's price as typed (so «12.» can become «12.99»). */
type Line = Partial<OrderLine> & { key: string; kind: OrderLine["kind"]; name: string; qty: number; unitPrice: number; priceSet?: boolean; foreignText?: string };
const key = () => Math.random().toString(36).slice(2);
const SOURCE_ICON = { stock: Store, supplier: Globe, link: Link2 };

/** «طلب جديد» (and editing one, `?id=`): the customer, the products (from the stock or from a supplier), delivery and deposit. */
export default function NewOrderPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [id, setId] = useState<string | undefined>();
  const [source, setSource] = useState<OrderSource>("stock");
  const [channel, setChannel] = useState<Channel>("instagram");
  const [date, setDate] = useState("");
  const [c, setC] = useState({ name: "", phone: "", city: "", address: "" });
  const [lines, setLines] = useState<Line[]>([]);
  const [cartUrl, setCartUrl] = useState("");
  const [fee, setFee] = useState<number | null>(null);
  const [discount, setDiscount] = useState(0);
  const [deposit, setDeposit] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [items, setItems] = useState<ReturnType<typeof itemRows>>([]);
  const [customers, setCustomers] = useState<{ name: string; phone?: string; city?: string }[]>([]);
  const [expiry, setExpiry] = useState<Map<string, number>>(new Map());

  useEffect(() => {
    // The order to edit and this device's lists are read once the page is on screen.
    const edit = new URLSearchParams(window.location.search).get("id");
    const src = new URLSearchParams(window.location.search).get("source");
    /* eslint-disable react-hooks/set-state-in-effect */
    setPlatforms(getPlatforms().filter((p) => p.active));
    setItems(itemRows().filter((i) => i.is_active));
    const soon = new Map<string, number>();
    for (const r of expiringSoon(getPrefs().expiryWarnDays)) if (!soon.has(r.item_id)) soon.set(r.item_id, r.days);
    setExpiry(soon);
    setCustomers(getLabs().map((l) => ({ name: l.name, phone: l.phone, city: l.city })));
    if (src === "supplier" || src === "link") setSource(src);
    const o = edit ? getOrder(edit) : undefined;
    if (o) {
      setId(o.id); setSource(o.source); setChannel(o.channel); setDate(o.date);
      setC({ name: o.customer.name, phone: o.customer.phone, city: o.customer.city, address: o.customer.address });
      setLines(o.lines.map((l) => ({ ...l, key: l.id, priceSet: true })));
      setCartUrl(o.cartUrl ?? ""); setFee(o.deliveryFee); setDiscount(o.discount); setDeposit(o.deposit); setNotes(o.notes);
    }
    setReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const s = useMemo(() => getOrdersSettings(), []);
  // A supplier line's price follows its supplier's price, currency and the exchange rate (until typed by hand).
  const priced = (l: Line): Line => {
    if (l.kind !== "ext" || !l.foreignPrice || !l.currency) return l;
    const calc = priceForeign(l.foreignPrice, l.currency, platformOf(l.platformId), s);
    return { ...l, unitCost: calc.cost, rate: calc.rate, unitPrice: l.priceSet ? l.unitPrice : calc.price };
  };
  const set = (k: string, v: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === k ? priced({ ...l, ...v }) : l)));
  const remove = (k: string) => setLines((ls) => ls.filter((l) => l.key !== k));
  const addStock = (it: (typeof items)[number]) => {
    setLines((ls) => {
      const have = ls.find((l) => l.kind === "stock" && l.itemId === it.id);
      if (have) return ls.map((l) => (l === have ? { ...l, qty: l.qty + 1 } : l));
      return [...ls, { key: key(), kind: "stock", itemId: it.id, name: it.name, qty: 1, unitPrice: Math.round(it.price * (1 - (it.discount_pct || 0) / 100)), unitCost: it.cost }];
    });
    setQ("");
  };
  const addExt = () => {
    const p = platforms[0];
    setLines((ls) => [...ls, { key: key(), kind: "ext", name: "", url: "", qty: 1, unitPrice: 0, unitCost: 0, platformId: p?.id, currency: p?.currency ?? "USD" }]);
  };

  const found = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? items.filter((i) => i.name.toLowerCase().includes(t) || (i.device_name ?? "").toLowerCase().includes(t)).slice(0, 8) : [];
  }, [q, items]);

  const itemsTotal = lines.reduce((a, l) => a + l.qty * l.unitPrice, 0);
  const costTotal = lines.reduce((a, l) => a + l.qty * (l.unitCost ?? 0), 0);
  const deliveryFee = fee ?? deliveryFeeFor(c.city, s);
  const total = itemsTotal - Math.min(itemsTotal, discount) + deliveryFee;
  const suggestedDeposit = source === "stock" ? 0 : Math.round((total * s.depositPct) / 100 / 250) * 250;
  const dep = deposit ?? suggestedDeposit;

  function save() {
    setErr("");
    const r = saveOrder({
      id, source, channel, date, customer: c, cartUrl, deliveryFee, discount, deposit: dep, notes,
      lines: lines.map((l) => ({ ...l, id: l.id ?? l.key })),
    });
    if (!r.ok) { setErr(r.error ?? "تعذّر الحفظ"); return; }
    router.push(`/orders/view?id=${r.id}`);
  }

  if (!ready) return null;
  return (
    <div>
      <PageTitle icon={<PackagePlus />} title={id ? "تعديل الطلب" : "طلب جديد"} subtitle="اختر نوع الطلب، ثم الزبون والمنتجات. السعر من المورّد يُحسب بالدينار تلقائياً من سعر الصرف والشحن والهامش." />

      {source !== "stock" && <RatesNote s={s} />}
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {(Object.keys(SOURCES) as OrderSource[]).map((k) => {
          const Icon = SOURCE_ICON[k];
          return (
            <button key={k} type="button" onClick={() => setSource(k)} data-testid={`source-${k}`}
              className={cn("flex items-start gap-3 rounded-2xl border p-4 text-right transition", source === k ? "border-rose-500 bg-rose-50 ring-2 ring-rose-200 dark:bg-rose-950/30" : "border-line bg-surface hover:bg-canvas")}>
              <Icon className={cn("mt-0.5 size-6", source === k ? "text-rose-600" : "text-muted")} />
              <span><span className="block font-bold">{SOURCES[k].label}</span><span className="text-xs text-muted">{SOURCES[k].hint}</span></span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-4">
          <Panel title="الزبون">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium">الاسم *
                <input value={c.name} list="ord-customers" onChange={(e) => {
                  const v = e.target.value; const hit = customers.find((x) => x.name === v);
                  setC({ ...c, name: v, ...(hit ? { phone: hit.phone ?? c.phone, city: hit.city ?? c.city } : {}) });
                }} className={`mt-1 ${inp}`} aria-label="اسم الزبون" />
              </label>
              <datalist id="ord-customers">{customers.map((x) => <option key={x.name} value={x.name} />)}</datalist>
              <label className="text-sm font-medium">الهاتف<input value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} dir="ltr" inputMode="tel" className={`mt-1 ${inp}`} aria-label="هاتف الزبون" /></label>
              <label className="text-sm font-medium">المحافظة
                <input value={c.city} list="ord-cities" onChange={(e) => setC({ ...c, city: e.target.value })} className={`mt-1 ${inp}`} aria-label="المحافظة" />
              </label>
              <datalist id="ord-cities">{GOVERNORATES.map((g) => <option key={g} value={g} />)}</datalist>
              <label className="text-sm font-medium">العنوان<input value={c.address} onChange={(e) => setC({ ...c, address: e.target.value })} className={`mt-1 ${inp}`} aria-label="العنوان" /></label>
              <label className="text-sm font-medium">القناة
                <select value={channel} onChange={(e) => setChannel(e.target.value as Channel)} className={`mt-1 ${inp}`} aria-label="القناة">
                  {(Object.keys(CHANNELS) as Channel[]).map((k) => <option key={k} value={k}>{CHANNELS[k]}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">التاريخ<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`mt-1 ${inp}`} /></label>
            </div>
          </Panel>

          {source === "link" && (
            <Panel title="رابط السلة" icon={<Link2 className="size-4 text-rose-600" />}>
              <input value={cartUrl} onChange={(e) => setCartUrl(e.target.value)} dir="ltr" placeholder="https://…" className={inp} aria-label="رابط السلة" data-testid="cart-url" />
              <p className="mt-1 text-xs text-muted">الرابط الذي أرسله الزبون (سلة كاملة أو قائمة). أضف منتجاته أدناه بأسعارها لتحسب المبلغ — أو احفظ الطلب الآن وسعّره لاحقاً.</p>
            </Panel>
          )}

          <Panel title="المنتجات" actions={<button type="button" onClick={addExt} className={btnGhost} data-testid="add-ext"><Globe className="size-4" /> منتج من مورّد / رابط</button>}>
            <div className="relative mb-3">
              <div className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3">
                <Search className="size-4 text-muted" />
                <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && found[0]) { e.preventDefault(); addStock(found[0]); } }}
                  placeholder="أضف من المخزن: ابحث عن منتج أو قسم…" className="w-full bg-transparent py-2 text-sm outline-none" data-testid="stock-search" />
              </div>
              {found.length > 0 && (
                <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-72 overflow-auto rounded-xl border border-line bg-surface shadow-lg">
                  {found.map((it) => (
                    <li key={it.id}><button type="button" onClick={() => addStock(it)} className="flex w-full items-center gap-2 px-3 py-2 text-right text-sm hover:bg-canvas">
                      <span className="flex-1 truncate">{it.name} <span className="text-xs text-muted">{it.device_name}</span> <ExpiryTag days={expiry.get(it.id)} /></span>
                      <span className={cn("text-xs", it.quantity > 0 ? "text-muted" : "text-red-600")}>المتوفر {it.quantity}</span>
                      <span className="tabular-nums">{iqd(it.price)}</span>
                    </button></li>
                  ))}
                </ul>
              )}
            </div>

            {lines.length === 0 ? <p className="py-6 text-center text-sm text-muted">لا منتجات بعد.</p> : (
              <div className="flex flex-col gap-3">
                {lines.map((l, i) => (
                  <div key={l.key} className="rounded-xl border border-line p-3" data-testid="order-line">
                    <div className="mb-2 flex items-center gap-2 text-xs">
                      <span className={cn("rounded-full px-2 py-0.5 font-semibold", l.kind === "stock" ? "bg-emerald-100 text-emerald-800" : "bg-violet-100 text-violet-800")}>{l.kind === "stock" ? "من المخزن" : "من مورّد"}</span>
                      <span className="text-muted">#{i + 1}</span>
                      <button type="button" onClick={() => remove(l.key)} className="ms-auto text-red-600" aria-label={`حذف السطر ${i + 1}`}><Trash2 className="size-4" /></button>
                    </div>
                    {l.kind === "stock" ? (
                      <div className="grid gap-2 sm:grid-cols-[1fr_90px_130px_1fr]">
                        <div className="self-center font-medium">{l.name} {l.itemId && <ExpiryTag days={expiry.get(l.itemId)} />}</div>
                        <label className="text-xs text-muted">العدد<input value={l.qty} onChange={(e) => set(l.key, { qty: Math.max(1, Number(e.target.value) || 1) })} inputMode="numeric" className={`mt-1 ${inp}`} aria-label={`عدد السطر ${i + 1}`} /></label>
                        <label className="text-xs text-muted">السعر (د.ع)<input value={l.unitPrice} onChange={(e) => set(l.key, { unitPrice: Number(e.target.value) || 0 })} inputMode="numeric" className={`mt-1 ${inp}`} aria-label={`سعر السطر ${i + 1}`} /></label>
                        <label className="text-xs text-muted">الخيار (اللون، المقاس…)<input value={l.options ?? ""} onChange={(e) => set(l.key, { options: e.target.value })} className={`mt-1 ${inp}`} /></label>
                      </div>
                    ) : (
                      <div className="grid gap-2">
                        <div className="grid gap-2 sm:grid-cols-[2fr_1fr]">
                          <label className="text-xs text-muted">رابط المنتج
                            <input value={l.url ?? ""} dir="ltr" placeholder="https://www.amazon.com/…" aria-label={`رابط السطر ${i + 1}`} className={`mt-1 ${inp}`}
                              onChange={(e) => { const url = e.target.value; const p = platformFromUrl(url); set(l.key, { url, ...(p ? { platformId: p.id, currency: p.currency } : {}) }); }} />
                          </label>
                          <label className="text-xs text-muted">المورّد
                            <select value={l.platformId ?? ""} onChange={(e) => { const p = platforms.find((x) => x.id === e.target.value); set(l.key, { platformId: p?.id, currency: p?.currency ?? l.currency }); }} className={`mt-1 ${inp}`} aria-label={`مورّد السطر ${i + 1}`}>
                              <option value="">—</option>
                              {platforms.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                          </label>
                        </div>
                        <div className="grid gap-2 sm:grid-cols-[2fr_1fr]">
                          <label className="text-xs text-muted">اسم المنتج<input value={l.name} onChange={(e) => set(l.key, { name: e.target.value })} className={`mt-1 ${inp}`} aria-label={`اسم السطر ${i + 1}`} /></label>
                          <label className="text-xs text-muted">الخيار (اللون، المقاس…)<input value={l.options ?? ""} onChange={(e) => set(l.key, { options: e.target.value })} className={`mt-1 ${inp}`} /></label>
                        </div>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                          <label className="text-xs text-muted">العدد<input value={l.qty} onChange={(e) => set(l.key, { qty: Math.max(1, Number(e.target.value) || 1) })} inputMode="numeric" className={`mt-1 ${inp}`} aria-label={`عدد السطر ${i + 1}`} /></label>
                          <label className="text-xs text-muted">سعر الموقع<input value={l.foreignText ?? l.foreignPrice ?? ""} onChange={(e) => { const n = parseNum(e.target.value); set(l.key, { foreignText: e.target.value, foreignPrice: n > 0 ? n : undefined, priceSet: false }); }} inputMode="decimal" dir="ltr" className={`mt-1 ${inp}`} aria-label={`سعر الموقع للسطر ${i + 1}`} /></label>
                          <label className="text-xs text-muted">العملة
                            <select value={l.currency ?? "USD"} onChange={(e) => set(l.key, { currency: e.target.value, priceSet: false })} className={`mt-1 ${inp}`}>
                              {CURRENCIES.map((x) => <option key={x.code} value={x.code}>{x.code}</option>)}
                            </select>
                          </label>
                          <label className="text-xs text-muted">الكلفة (د.ع)<input value={l.unitCost ?? 0} onChange={(e) => set(l.key, { unitCost: Number(e.target.value) || 0 })} inputMode="numeric" className={`mt-1 ${inp}`} aria-label={`كلفة السطر ${i + 1}`} /></label>
                          <label className="text-xs text-muted">سعر البيع (د.ع)<input value={l.unitPrice} onChange={(e) => set(l.key, { unitPrice: Number(e.target.value) || 0, priceSet: true })} inputMode="numeric" className={`mt-1 ${inp}`} aria-label={`سعر السطر ${i + 1}`} /></label>
                        </div>
                        {l.foreignPrice && l.currency && !(s.rates[l.currency] > 0) ? <p className="text-[11px] font-semibold text-red-600">لا سعر صرف لـ {l.currency} — أضفه من «المورّدون وأسعار الصرف».</p> : null}
                        {l.foreignPrice && l.currency ? <p className="text-[11px] text-muted">سعر الصرف: 1 {l.currency} = {(l.rate ?? s.rates[l.currency] ?? 0).toLocaleString("en-US")} د.ع · الربح للقطعة: <b>{iqd(l.unitPrice - (l.unitCost ?? 0))}</b></p> : null}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="ملاحظات">
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={inp} aria-label="ملاحظات الطلب" />
          </Panel>
        </div>

        <div className="flex flex-col gap-4">
          <Panel title="المبلغ" className="xl:sticky xl:top-4">
            <dl className="grid grid-cols-[1fr_auto] gap-y-2 text-sm">
              <dt className="text-muted">المنتجات</dt><dd className="tabular-nums">{iqd(itemsTotal)}</dd>
              <dt className="self-center text-muted">الخصم</dt><dd><input value={discount} onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))} inputMode="numeric" className={`${inp} w-32 py-1`} aria-label="الخصم" /></dd>
              <dt className="self-center text-muted">التوصيل</dt><dd><input value={deliveryFee} onChange={(e) => setFee(Math.max(0, Number(e.target.value) || 0))} inputMode="numeric" className={`${inp} w-32 py-1`} aria-label="أجرة التوصيل" /></dd>
              <dt className="border-t border-line pt-2 font-bold">المجموع</dt><dd className="border-t border-line pt-2 font-bold tabular-nums" data-testid="order-total">{iqd(total)}</dd>
              <dt className="self-center text-muted">العربون</dt><dd><input value={dep} onChange={(e) => setDeposit(Math.max(0, Number(e.target.value) || 0))} inputMode="numeric" className={`${inp} w-32 py-1`} aria-label="العربون" /></dd>
              <dt className="text-muted">عند الاستلام</dt><dd className="tabular-nums">{iqd(Math.max(0, total - dep))}</dd>
              <dt className="text-muted">الكلفة</dt><dd className="tabular-nums text-muted">{iqd(costTotal)}</dd>
              <dt className="text-muted">الربح المتوقع</dt><dd className={cn("font-semibold tabular-nums", itemsTotal - discount - costTotal < 0 ? "text-red-600" : "text-emerald-700")}>{iqd(itemsTotal - Math.min(itemsTotal, discount) - costTotal)}</dd>
            </dl>
            {source !== "stock" && <p className="mt-2 text-[11px] text-muted">العربون المقترح {s.depositPct}% من المجموع (من الإعدادات).</p>}
            {err && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" data-testid="order-error">{err}</p>}
            <button type="button" onClick={save} className={`${btn} mt-4 w-full`} data-testid="order-save"><Save className="size-4" /> {id ? "حفظ التعديل" : "حفظ الطلب"}</button>
            {!id && <button type="button" onClick={addExt} className={`${btnGhost} mt-2 w-full xl:hidden`}><Plus className="size-4" /> منتج من مورّد</button>}
          </Panel>
        </div>
      </div>
    </div>
  );
}
