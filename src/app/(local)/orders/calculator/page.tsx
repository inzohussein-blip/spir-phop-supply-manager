"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Calculator, PackagePlus } from "lucide-react";
import { getPlatforms, getOrdersSettings, priceForeign, parseNum, CURRENCIES, type Platform, type OrdersSettings } from "@/lib/orders/store";
import { PageTitle, Panel, RatesNote, iqd, inp, btn } from "@/components/orders/ui";

/** «حاسبة السعر»: from a site's price in its currency to the selling price in dinars, step by step. */
export default function CalculatorPage() {
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [s, setS] = useState<OrdersSettings | null>(null);
  const [pid, setPid] = useState("");
  const [price, setPrice] = useState("20");
  const [qty, setQty] = useState("1");
  const [currency, setCurrency] = useState("USD");
  const [margin, setMargin] = useState("");
  useEffect(() => {
    const p = getPlatforms().filter((x) => x.active);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data is read once the page is on screen
    setPlatforms(p); setS(getOrdersSettings());
    if (p[0]) { setPid(p[0].id); setCurrency(p[0].currency); }
  }, []);
  const plat = platforms.find((p) => p.id === pid);
  const r = useMemo(() => (s ? priceForeign(parseNum(price) > 0 ? parseNum(price) : 0, currency, plat, s, margin === "" ? s.marginPct : parseNum(margin) || 0) : null), [s, price, currency, plat, margin]);
  const n = Math.max(1, Number(qty) || 1);
  if (!s || !r) return null;
  return (
    <div>
      <PageTitle icon={<Calculator />} title="حاسبة السعر" subtitle="اكتب سعر المنتج في الموقع: تُحسب الكلفة بالدينار (سعر الصرف + الشحن + الكمرك) ثم سعر البيع بهامش الربح." />
      <RatesNote s={s} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="المنتج">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">المورّد
              <select value={pid} onChange={(e) => { setPid(e.target.value); const p = platforms.find((x) => x.id === e.target.value); if (p) setCurrency(p.currency); }} className={`mt-1 ${inp}`} aria-label="المورّد">
                <option value="">بلا مورّد (بدون شحن)</option>
                {platforms.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium">العملة
              <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={`mt-1 ${inp}`} aria-label="العملة">{CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.label}</option>)}</select>
            </label>
            <label className="text-sm font-medium">سعر القطعة في الموقع<input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" dir="ltr" className={`mt-1 ${inp}`} aria-label="سعر الموقع" data-testid="calc-price" /></label>
            <label className="text-sm font-medium">العدد<input value={qty} onChange={(e) => setQty(e.target.value)} inputMode="numeric" className={`mt-1 ${inp}`} /></label>
            <label className="text-sm font-medium">هامش الربح %<input value={margin} placeholder={String(s.marginPct)} onChange={(e) => setMargin(e.target.value)} inputMode="decimal" className={`mt-1 ${inp}`} aria-label="هامش الربح" /></label>
          </div>
          <p className="mt-3 text-xs text-muted">سعر الصرف: 1 {currency} = {(s.rates[currency] ?? 0).toLocaleString("en-US")} د.ع · التقريب إلى {s.roundTo.toLocaleString("en-US")} — من <Link href="/orders/platforms" className="underline">المورّدون وأسعار الصرف</Link> و<Link href="/orders/settings" className="underline">الإعدادات</Link>.</p>
        </Panel>
        <Panel title="النتيجة" testid="calc-result">
          <dl className="grid grid-cols-[1fr_auto] gap-y-2 text-sm">
            <dt className="text-muted">سعر المنتج بالدينار</dt><dd className="tabular-nums">{iqd(r.goods)}</dd>
            <dt className="text-muted">الشحن الدولي{plat ? ` (${plat.shipPct}% + ${plat.shipFlat.toLocaleString("en-US")})` : ""}</dt><dd className="tabular-nums">{iqd(r.ship)}</dd>
            <dt className="text-muted">الكمرك{plat ? ` (${plat.customsPct}%)` : ""}</dt><dd className="tabular-nums">{iqd(r.customs)}</dd>
            <dt className="border-t border-line pt-2 font-semibold">الكلفة للقطعة</dt><dd className="border-t border-line pt-2 font-semibold tabular-nums">{iqd(r.cost)}</dd>
            <dt className="text-lg font-bold">سعر البيع للقطعة</dt><dd className="text-lg font-bold tabular-nums text-rose-600" data-testid="calc-sell">{iqd(r.price)}</dd>
            <dt className="text-muted">الربح للقطعة</dt><dd className="tabular-nums text-emerald-700">{iqd(r.profit)}</dd>
            {n > 1 && <><dt className="border-t border-line pt-2 text-muted">لـ {n} قطع: البيع / الربح</dt><dd className="border-t border-line pt-2 tabular-nums">{iqd(r.price * n)} / {iqd(r.profit * n)}</dd></>}
          </dl>
          <Link href="/orders/new?source=supplier" className={`${btn} mt-4`}><PackagePlus className="size-4" /> طلب من مورّد</Link>
        </Panel>
      </div>
    </div>
  );
}
