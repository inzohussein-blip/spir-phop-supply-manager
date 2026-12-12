"use client";

import { useEffect, useState } from "react";

const field = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm tabular-nums outline-none focus:border-brand";
const n = (s: string) => Number(String(s).replace(/,/g, "")) || 0;
const fmt = (v: number, d = 0) => (Number.isFinite(v) ? v.toLocaleString("en-US", { maximumFractionDigits: d }) : "—");

function Box({ title, hint, children, id }: { title: string; hint: string; children: React.ReactNode; id: string }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4" data-testid={id}>
      <h2 className="font-semibold">{title}</h2>
      <p className="mb-3 text-xs text-muted">{hint}</p>
      {children}
    </section>
  );
}
function In({ label, v, set, aria }: { label: string; v: string; set: (x: string) => void; aria?: string }) {
  return <label className="text-xs text-muted">{label}<input value={v} onChange={(e) => set(e.target.value)} inputMode="decimal" aria-label={aria ?? label} className={`mt-1 ${field}`} /></label>;
}
function Out({ label, value, strong, id }: { label: string; value: string; strong?: boolean; id?: string }) {
  return <div className="flex items-baseline justify-between gap-2 border-t border-line py-1.5 text-sm"><span className="text-muted">{label}</span><span data-testid={id} className={`tabular-nums ${strong ? "text-base font-bold text-brand-dark" : "font-semibold"}`}>{value}</span></div>;
}

/** Margin and markup: from cost and price, or the price for a wanted margin. */
function Margin() {
  const [cost, setCost] = useState("60000"), [price, setPrice] = useState("100000"), [want, setWant] = useState("30");
  const c = n(cost), p = n(price), w = n(want);
  return (
    <Box id="calc-margin" title="الهامش والربح" hint="الربح ونسبته من السعر (الهامش) ومن الكلفة (الزيادة)، والسعر اللازم لهامش تريده">
      <div className="grid grid-cols-3 gap-2"><In label="الكلفة" v={cost} set={setCost} aria="كلفة الهامش" /><In label="سعر البيع" v={price} set={setPrice} aria="سعر الهامش" /><In label="الهامش المطلوب %" v={want} set={setWant} /></div>
      <div className="mt-2">
        <Out label="الربح" value={fmt(p - c)} />
        <Out label="الهامش (من السعر)" value={p ? `${fmt(((p - c) / p) * 100, 1)}%` : "—"} id="margin-pct" strong />
        <Out label="الزيادة (من الكلفة)" value={c ? `${fmt(((p - c) / c) * 100, 1)}%` : "—"} />
        <Out label={`السعر لهامش ${fmt(w, 1)}%`} value={w < 100 ? fmt(c / (1 - w / 100)) : "—"} id="margin-price" />
      </div>
    </Box>
  );
}

/** A discount: the price after it, and the discount that reaches a target price. */
function Discount() {
  const [price, setPrice] = useState("100000"), [pct, setPct] = useState("10"), [target, setTarget] = useState("85000"), [cost, setCost] = useState("60000");
  const p = n(price), d = n(pct), t = n(target), c = n(cost);
  const after = p * (1 - d / 100);
  return (
    <Box id="calc-discount" title="الخصم" hint="السعر بعد الخصم، والخصم اللازم للوصول إلى سعر، وأقصى خصم قبل الخسارة">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><In label="السعر" v={price} set={setPrice} aria="سعر الخصم" /><In label="الخصم %" v={pct} set={setPct} aria="نسبة الخصم" /><In label="السعر المطلوب" v={target} set={setTarget} /><In label="الكلفة" v={cost} set={setCost} aria="كلفة الخصم" /></div>
      <div className="mt-2">
        <Out label="بعد الخصم" value={fmt(after)} id="discount-after" strong />
        <Out label="مقدار الخصم" value={fmt(p - after)} />
        <Out label={`الخصم للوصول إلى ${fmt(t)}`} value={p ? `${fmt(((p - t) / p) * 100, 2)}%` : "—"} />
        <Out label="أقصى خصم قبل الخسارة" value={p ? `${fmt(Math.max(0, ((p - c) / p) * 100), 1)}%` : "—"} />
        {after < c && <p className="mt-1 text-xs font-semibold text-red-600">السعر بعد الخصم أقل من الكلفة</p>}
      </div>
    </Box>
  );
}

/** Cost in another currency (with shipping and customs) → cost here → list price. */
function Landed() {
  const [rate, setRate] = useState("1310");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data (browser storage, address bar, media) is read once the page is on screen, never while rendering on the server
    try { const r = localStorage.getItem("tools.rate"); if (r) setRate(r); } catch { /* none */ }
  }, []);
  useEffect(() => { try { localStorage.setItem("tools.rate", rate); } catch { /* none */ } }, [rate]);
  const [usd, setUsd] = useState("40"), [ship, setShip] = useState("8"), [margin, setMargin] = useState("35"), [qty, setQty] = useState("1");
  const cost = n(usd) * n(rate) * (1 + n(ship) / 100);
  const price = n(margin) < 100 ? cost / (1 - n(margin) / 100) : 0;
  const round = Math.ceil(price / 250) * 250;
  return (
    <Box id="calc-landed" title="من الكلفة إلى السعر" hint="سعر المورّد بالدولار × سعر الصرف + الشحن والكمرك = الكلفة؛ ثم السعر بهامش تريده (يُقرَّب لأقرب 250). سعر الصرف يُحفظ على هذا الجهاز">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5"><In label="السعر بالدولار" v={usd} set={setUsd} /><In label="سعر الصرف" v={rate} set={setRate} /><In label="شحن وكمرك %" v={ship} set={setShip} /><In label="الهامش %" v={margin} set={setMargin} aria="هامش التسعير" /><In label="الكمية" v={qty} set={setQty} aria="كمية التسعير" /></div>
      <div className="mt-2">
        <Out label="كلفة الوحدة بالدينار" value={fmt(cost)} id="landed-cost" />
        <Out label="سعر البيع المقترح" value={fmt(round)} id="landed-price" strong />
        <Out label={`كلفة ${fmt(n(qty))} وحدة`} value={fmt(cost * n(qty))} />
      </div>
    </Box>
  );
}

/** Reagent use at a lab: tests a day against tests a kit (with controls and repeats). */
function Reagent() {
  const [perKit, setPerKit] = useState("100"), [perDay, setPerDay] = useState("15"), [days, setDays] = useState("26"), [waste, setWaste] = useState("10"), [stock, setStock] = useState("2");
  const useDay = n(perDay) * (1 + n(waste) / 100);
  const kitsMonth = n(perKit) ? (useDay * n(days)) / n(perKit) : 0;
  const lasts = useDay ? (n(stock) * n(perKit)) / useDay : 0;
  return (
    <Box id="calc-reagent" title="استهلاك المنتجات" hint="كم قطعة يحتاج الزبون شهرياً، وكم يكفيه ما عنده — مع نسبة للكنترول والإعادة">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5"><In label="فحوص القطعة" v={perKit} set={setPerKit} /><In label="فحوص يومياً" v={perDay} set={setPerDay} /><In label="أيام العمل/شهر" v={days} set={setDays} /><In label="كنترول وإعادة %" v={waste} set={setWaste} /><In label="القطع لديه" v={stock} set={setStock} /></div>
      <div className="mt-2">
        <Out label="الحاجة شهرياً" value={`${fmt(kitsMonth, 1)} قطعة`} id="reagent-month" strong />
        <Out label="يكفي ما لديه" value={`${fmt(lasts, 0)} يوم عمل`} />
        <Out label="اطلب الآن لتغطية شهر" value={`${fmt(Math.max(0, Math.ceil(kitsMonth - n(stock))))} قطعة`} />
      </div>
    </Box>
  );
}

/** A tax or fee: added to a price, or taken out of a price that includes it. */
function Vat() {
  const [amount, setAmount] = useState("100000"), [rate, setRate] = useState("15");
  const a = n(amount), r = n(rate) / 100;
  return (
    <Box id="calc-vat" title="الضريبة والرسوم" hint="إضافة نسبة إلى مبلغ، أو استخراجها من مبلغ يشملها">
      <div className="grid grid-cols-2 gap-2"><In label="المبلغ" v={amount} set={setAmount} aria="مبلغ الضريبة" /><In label="النسبة %" v={rate} set={setRate} aria="نسبة الضريبة" /></div>
      <div className="mt-2">
        <Out label="مع الضريبة" value={fmt(a * (1 + r))} id="vat-with" strong />
        <Out label="قيمة الضريبة المضافة" value={fmt(a * r)} />
        <Out label="بدونها (من مبلغ يشملها)" value={fmt(a / (1 + r))} />
        <Out label="الضريبة داخل المبلغ" value={fmt(a - a / (1 + r))} />
      </div>
    </Box>
  );
}

export function Calculators() {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Margin /><Discount /><Landed /><Reagent /><Vat />
    </div>
  );
}
