"use client";

import { useState } from "react";
import { Settings, Coins, ShieldCheck, Smartphone } from "lucide-react";
import { SettingsLayout } from "@/components/SettingsLayout";
import { getRepsSettings, saveRepsSettings, type RepsSettings } from "@/lib/reps/store";
import { field } from "@/components/ui/Modal";
import { PinCard } from "@/components/local/PinGate";
import { ThemeCard } from "@/components/local/LocalTheme";
import { THEME_KEYS } from "@/lib/local/theme";
import { getPrefs, savePrefs } from "@/lib/supply/prefs";

/** «إعدادات محطة المندوبين والتوصيل»: the commission base and how long an accepted order's quotation stays open. */
export default function RepsSettingsPage() {
  const [v, setV] = useState<RepsSettings>(getRepsSettings);
  const [msg, setMsg] = useState("");
  // «طلب مندوب» is kept with the sales station's settings (the orders arrive in its «عروض الأسعار»).
  const [orders, setOrders] = useState(() => getPrefs().repOrders);
  return (
    <SettingsLayout reset="reps"
      title="إعدادات محطة المندوبين والتوصيل"
      icon={<Settings className="size-6" />}
      sections={[
        {
          id: "commissions", label: "العمولات", hint: "أساس العمولة ومدة عرض السعر", icon: <Coins />,
          content: (
              <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]" data-testid="reps-settings">
                <div className="mb-3 flex items-center gap-2 font-bold"><Coins className="size-4 text-brand" /> العمولات وعروض الأسعار</div>
                <div className="grid gap-3">
                  <label className="text-sm">العمولة تُحسب على
                    <select value={v.base} onChange={(e) => { setV({ ...v, base: e.target.value as RepsSettings["base"] }); setMsg(""); }} aria-label="أساس العمولة" className={`mt-1 ${field}`}>
                      <option value="net">صافي المبيعات</option><option value="profit">الربح</option><option value="collected">المحصَّل (الدفعات المستلمة)</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.subtractReturns} onChange={(e) => { setV({ ...v, subtractReturns: e.target.checked }); setMsg(""); }} aria-label="طرح المرتجعات" className="size-4" /> تُطرح المرتجعات من مبيعات المندوب قبل العمولة</label>
                  <label className="text-sm">الزبون يحتاج زيارة إن لم يشترِ منذ (يوم)
                    <input value={v.dueDays} onChange={(e) => { setV({ ...v, dueDays: Number(e.target.value) || 30 }); setMsg(""); }} inputMode="numeric" aria-label="أيام الزيارة" className={`mt-1 ${field}`} />
                  </label>
                  <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={v.allowLocation} onChange={(e) => { setV({ ...v, allowLocation: e.target.checked }); setMsg(""); }} aria-label="موقع الزيارة" className="mt-0.5 size-4" />
                    <span>موقع الزيارة: يُحفظ مكان المندوب مع تسجيل الزيارة <span className="text-xs text-muted">(اختياري — يطلب الهاتف موافقة المندوب، ولا يُتتبع في غير ذلك)</span></span></label>
                  <label className="text-sm">صلاحية عرض السعر عند قبول طلب مندوب (يوم)
                    <input value={v.quoteValidDays} onChange={(e) => { setV({ ...v, quoteValidDays: Number(e.target.value) || 1 }); setMsg(""); }} inputMode="numeric" aria-label="صلاحية العرض" className={`mt-1 ${field}`} />
                  </label>
                  <p className="text-xs text-muted">
                    المندوبون ونسبهم تُنقل أيضاً إلى «محطة البيع» فيظهر اختيار المندوب عند البيع وتُحسب عمولته. نافذة «مندوب» على هاتف المندوب تعمل للشركة المفعّلة برمزها والمربوطة بقاعدة بياناتها الخاصة عبر الإنترنت.
                  </p>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => { saveRepsSettings(v); setV(getRepsSettings()); setMsg("حُفظت الإعدادات."); }} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white" data-testid="reps-settings-save">حفظ</button>
                    {msg && <span className="text-xs text-brand-dark">{msg}</span>}
                  </div>
                </div>
              </div>
          ),
        },
        {
          id: "order", label: "طلب مندوب", hint: "صفحة الهاتف لأخذ الطلبات", icon: <Smartphone />,
          content: (
            <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" checked={orders} onChange={(e) => { savePrefs({ repOrders: e.target.checked }); setOrders(getPrefs().repOrders); }} data-testid="feat-reporders" className="size-4" />
                طلبات المندوبين من الهاتف
              </label>
              <p className="mt-1 text-xs text-muted">صفحة «طلب مندوب»: يأخذ المندوب طلب الزبون ويرسله، فيصل إلى «عروض الأسعار» في محطة البيع لتحويله إلى فاتورة — على هذا الجهاز، أو على حواسيب الشركة الأخرى عبر المزامنة. لا يُخصم شيء من المخزن قبل التحويل.</p>
            </div>
          ),
        },
        {
          id: "look", label: "الأمان والمظهر", hint: "رمز الدخول والألوان", icon: <ShieldCheck />,
          content: (
            <>
              <PinCard station="reps" />
              <ThemeCard storageKey={THEME_KEYS.reps} />
            </>
          ),
        },
      ]}
    />
  );
}
