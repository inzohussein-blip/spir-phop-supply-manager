"use client";

import { useState } from "react";
import { Settings, Percent, Truck, ShieldCheck, MessageCircle, RotateCcw } from "lucide-react";
import { SettingsLayout } from "@/components/SettingsLayout";
import { PinCard } from "@/components/local/PinGate";
import { ThemeCard } from "@/components/local/LocalTheme";
import { THEME_KEYS } from "@/lib/local/theme";
import { getOrdersSettings, saveOrdersSettings, STAGES, DEFAULT_MESSAGES, MESSAGE_WORDS, type OrdersSettings, type OrderStatus } from "@/lib/orders/store";
import { inp, btn } from "@/components/orders/ui";

/** «إعدادات الطلبات أونلاين»: the margin and rounding of supplier prices, the deposit, the delivery fees. */
export default function OrdersSettingsPage() {
  const [v, setV] = useState<OrdersSettings>(getOrdersSettings);
  const [msg, setMsg] = useState("");
  const num = (k: keyof OrdersSettings) => ({
    value: String(v[k] ?? ""), inputMode: "decimal" as const, className: `mt-1 ${inp}`,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => { setV({ ...v, [k]: Number(e.target.value) || 0 }); setMsg(""); },
  });
  const save = () => { saveOrdersSettings({ marginPct: v.marginPct, roundTo: v.roundTo, depositPct: v.depositPct, deliveryBaghdad: v.deliveryBaghdad, deliveryOther: v.deliveryOther, homeCity: v.homeCity }); setV(getOrdersSettings()); setMsg("حُفظت الإعدادات."); };
  const saveBtn = <div className="mt-4 flex items-center gap-2"><button type="button" onClick={save} className={btn} data-testid="orders-settings-save">حفظ</button>{msg && <span className="text-xs text-brand-dark">{msg}</span>}</div>;
  return (
    <SettingsLayout reset="orders" title="إعدادات الطلبات أونلاين" icon={<Settings className="size-6" />}
      sections={[
        {
          id: "pricing", label: "التسعير والعربون", hint: "هامش الربح والتقريب والعربون", icon: <Percent />,
          content: (
            <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm">هامش الربح على منتجات المورّدين %<input {...num("marginPct")} aria-label="هامش الربح" /></label>
                <label className="text-sm">تقريب السعر إلى (د.ع)<input {...num("roundTo")} aria-label="التقريب" /></label>
                <label className="text-sm">العربون على طلبات المورّدين والروابط %<input {...num("depositPct")} aria-label="نسبة العربون" /></label>
              </div>
              <p className="mt-2 text-xs text-muted">سعر البيع = (سعر الموقع × سعر الصرف + الشحن + الكمرك) × (1 + الهامش)، مقرَّباً للأعلى. أسعار الصرف وشحن كل مورّد من «المورّدون وأسعار الصرف».</p>
              {saveBtn}
            </div>
          ),
        },
        {
          id: "delivery", label: "التوصيل", hint: "أجرة التوصيل على الزبون", icon: <Truck />,
          content: (
            <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm">مدينة المتجر<input value={v.homeCity} onChange={(e) => { setV({ ...v, homeCity: e.target.value }); setMsg(""); }} className={`mt-1 ${inp}`} aria-label="مدينة المتجر" /></label>
                <label className="text-sm">التوصيل داخل المدينة (د.ع)<input {...num("deliveryBaghdad")} aria-label="توصيل المدينة" /></label>
                <label className="text-sm">التوصيل للمحافظات (د.ع)<input {...num("deliveryOther")} aria-label="توصيل المحافظات" /></label>
              </div>
              <p className="mt-2 text-xs text-muted">تُكتب تلقائياً في الطلب حسب محافظة الزبون، ويمكن تغييرها في كل طلب.</p>
              {saveBtn}
            </div>
          ),
        },
        {
          id: "messages", label: "رسائل واتساب", hint: "نص الرسالة للزبون في كل مرحلة", icon: <MessageCircle />,
          content: (
            <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]" data-testid="orders-messages">
              <p className="mb-3 text-xs text-muted">الرسالة التي تُفتح في واتساب عند «إبلاغ الزبون». اكتبها بأسلوب صفحتك؛ الكلمات بين القوسين تُستبدل من الطلب: {MESSAGE_WORDS.map((w) => <span key={w.word} className="me-2 inline-block" title={w.hint}><code className="rounded bg-canvas px-1">{w.word}</code> {w.hint}</span>)}. وللطلبات الواصلة من صفحة الطلب يُضاف رابط التتبّع تلقائياً.</p>
              <div className="flex flex-col gap-3">
                {STAGES.map((st) => {
                  const k = st.id as OrderStatus;
                  const custom = v.messages[k] !== undefined && v.messages[k] !== DEFAULT_MESSAGES[k];
                  return (
                    <label key={k} className="text-sm">
                      <span className="flex items-center gap-2 font-medium">{st.label}{custom && <button type="button" onClick={() => { const m = { ...v.messages }; delete m[k]; setV({ ...v, messages: m }); setMsg(""); }} className="inline-flex items-center gap-1 text-xs font-normal text-muted underline"><RotateCcw className="size-3" /> الرسالة الأصلية</button>}</span>
                      <textarea value={v.messages[k] ?? DEFAULT_MESSAGES[k]} onChange={(e) => { setV({ ...v, messages: { ...v.messages, [k]: e.target.value } }); setMsg(""); }} rows={2} className={`mt-1 ${inp}`} aria-label={`رسالة ${st.label}`} />
                    </label>
                  );
                })}
              </div>
              <div className="mt-4 flex items-center gap-2"><button type="button" onClick={() => { const m = Object.fromEntries(Object.entries(v.messages).filter(([k, t]) => t && t.trim() && t !== DEFAULT_MESSAGES[k as OrderStatus])); saveOrdersSettings({ messages: m }); setV(getOrdersSettings()); setMsg("حُفظت الرسائل."); }} className={btn} data-testid="orders-messages-save">حفظ الرسائل</button>{msg && <span className="text-xs text-brand-dark">{msg}</span>}</div>
            </div>
          ),
        },
        {
          id: "look", label: "الأمان والمظهر", hint: "رمز الدخول والألوان", icon: <ShieldCheck />,
          content: (<><PinCard station="orders" /><ThemeCard storageKey={THEME_KEYS.orders} /></>),
        },
      ]}
    />
  );
}
