"use client";

import type { ReactNode } from "react";
import { Wallet, FileSignature, Undo2, Tags, BadgePercent, Percent, Truck, Layers, ClipboardCheck, ShoppingBasket, LayoutDashboard, LineChart, Trash2, Image as ImageIcon, Wrench, CalendarSearch, Smartphone, KeyRound } from "lucide-react";
import { StaffSettings } from "./StaffSettings";
import type { StationPrefs } from "@/lib/supply/prefs";

const num = "w-20 rounded-lg border border-line bg-surface px-2 py-1 text-center text-sm tabular-nums outline-none focus:border-brand";

function Feature({ icon: Icon, title, hint, on, onChange, testId, children }: { icon: typeof Wallet; title: string; hint: string; on: boolean; onChange: (v: boolean) => void; testId: string; children?: ReactNode }) {
  return (
    <div className={`rounded-xl border p-3 ${on ? "border-brand/40 bg-brand-light/20" : "border-line"}`}>
      <label className="flex cursor-pointer items-start gap-2.5">
        <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} data-testid={testId} className="mt-0.5 size-4 accent-[var(--color-brand)]" />
        <span className="flex-1 leading-tight">
          <span className="flex items-center gap-1.5 text-sm font-semibold"><Icon className="size-4 text-brand" /> {title}</span>
          <span className="mt-0.5 block text-[11px] text-muted">{hint}</span>
        </span>
      </label>
      {on && children && <div className="mt-2 flex flex-wrap items-center gap-2 ps-7 text-xs text-muted">{children}</div>}
    </div>
  );
}
function N({ label, value, onChange, min = 0, max = 365, suffix = "يوم" }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; suffix?: string }) {
  return (
    <label className="inline-flex items-center gap-1.5">{label}
      <input type="number" min={min} max={max} defaultValue={value} key={value} onBlur={(e) => onChange(Number(e.target.value))} aria-label={label} className={num} /> {suffix}
    </label>
  );
}

/** «الميزات»: every extra of the sales station switched on or off, with its options. */
export function FeaturesSettings({ p, set }: { p: StationPrefs; set: (patch: Partial<StationPrefs>) => void }) {
  return (
    <div className="grid max-w-5xl gap-3 lg:grid-cols-2" data-testid="prefs-features">
      <Feature icon={Wallet} title="البيع الآجل والتحصيل" hint="فاتورة نقدية أو آجلة، الدفعات وسندات القبض، رصيد كل مختبر، كشف الحساب، وتنبيه المتأخرات." on={p.credit} onChange={(v) => set({ credit: v })} testId="feat-credit">
        <N label="مدة السداد" value={p.creditDays} onChange={(v) => set({ creditDays: v })} />
      </Feature>
      <Feature icon={FileSignature} title="عروض الأسعار" hint="عرض سعر لا يُخصم من المخزن، يُطبع ويُرسل، ويتحوّل إلى فاتورة." on={p.quotes} onChange={(v) => set({ quotes: v })} testId="feat-quotes">
        <N label="صلاحية العرض" value={p.quoteValidDays} min={1} max={180} onChange={(v) => set({ quoteValidDays: v })} />
      </Feature>
      <Feature icon={Undo2} title="المرتجع الجزئي" hint="إرجاع بعض المواد من فاتورة: تعود للمخزن وتُخصم قيمتها من الرصيد أو تُعاد نقداً." on={p.returns} onChange={(v) => set({ returns: v })} testId="feat-returns" />
      <Feature icon={Tags} title="أسعار خاصة لكل مختبر" hint="سعر وخصم خاص يظهران تلقائياً عند اختيار المختبر في لوحة البيع." on={p.labPrices} onChange={(v) => set({ labPrices: v })} testId="feat-labprices" />
      <Feature icon={BadgePercent} title="العروض (اشترِ واحصل على مجاني)" hint="مثل 10 + 1: الكمية المجانية تُحسب تلقائياً في لوحة البيع." on={p.promos} onChange={(v) => set({ promos: v })} testId="feat-promos" />
      <Feature icon={Percent} title="عمولات المندوبين" hint="نسبة لكل مندوب (تُضبط في بطاقة المندوبين)، وتقرير العمولات في «التقارير المتقدمة»." on={p.commissions} onChange={(v) => set({ commissions: v })} testId="feat-commissions">
        <label className="inline-flex items-center gap-1.5">العمولة على
          <select value={p.commissionBase} onChange={(e) => set({ commissionBase: e.target.value as "net" | "profit" })} className="rounded-lg border border-line bg-surface px-2 py-1 text-sm">
            <option value="net">صافي المبيعات</option>
            <option value="profit">الربح</option>
          </select>
        </label>
      </Feature>
      <Feature icon={Truck} title="ربط المشتريات بالمخزن" hint="بنود «المشتريات» المربوطة بمادة تدخل مخزن محطة البيع بكلفتها (متوسط مرجّح)، وحذفها يُخرجها." on={p.purchasesLink} onChange={(v) => set({ purchasesLink: v })} testId="feat-purchases" />
      <Feature icon={Layers} title="الدفعات وتواريخ الانتهاء" hint="رقم دفعة وانتهاء عند الاستلام، والبيع من الأقرب انتهاءً أولاً (FEFO)." on={p.lots} onChange={(v) => set({ lots: v })} testId="feat-lots">
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={p.invoiceLots} onChange={(e) => set({ invoiceLots: e.target.checked })} className="size-4" /> عمودا الإكسباير واللوت في الفاتورة</label>
        <N label="التنبيه قبل الانتهاء بـ" value={p.expiryWarnDays} min={1} onChange={(v) => set({ expiryWarnDays: v })} />
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={p.warnExpiredSale} onChange={(e) => set({ warnExpiredSale: e.target.checked })} className="size-4" data-testid="pref-warnExpiredSale" /> تنبيه قبل بيع كمية من دفعة منتهية</label>
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={p.lotCost} onChange={(e) => set({ lotCost: e.target.checked })} className="size-4" data-testid="pref-lotCost" /> كلفة البيع حسب سعر شراء الدفعة (بدل معدّل المادة)</label>
      </Feature>
      <Feature icon={ClipboardCheck} title="الجرد الدوري" hint="عدّ فعلي يُقارن بالنظام وتُسجّل فروقاته، مع سجل ومحضر مطبوع." on={p.stocktake} onChange={(v) => set({ stocktake: v })} testId="feat-stocktake">
        <N label="التذكير كل" value={p.stocktakeEveryDays} onChange={(v) => set({ stocktakeEveryDays: v })} />
        <span className="basis-full text-xs text-muted">أعمدة إضافية في ورقة الجرد (الأساسية: الجهاز، المادة، ما تم بيعه، المجاني، المتبقي، العدد الفعلي، سعر البيع):</span>
        {([["countLots", "اللوت (سطر لكل دفعة)"], ["countExpiry", "الإكسباير"], ["countReceived", "الوارد"], ["countSaleDetails", "تاريخ البيع ولمن"], ["countValue", "قيمة المتبقي"], ["countCost", "الكلفة"]] as const).map(([k, l]) => (
          <label key={k} className="inline-flex items-center gap-1.5"><input type="checkbox" checked={p[k]} onChange={(e) => set({ [k]: e.target.checked })} className="size-4" data-testid={`pref-${k}`} /> {l}</label>
        ))}
      </Feature>
      <Feature icon={ShoppingBasket} title="اقتراح الشراء" hint="المواد التي تحتاج طلباً حسب الحد الأدنى ومعدّل البيع، وطلب شراء للمورّد." on={p.reorder} onChange={(v) => set({ reorder: v })} testId="feat-reorder">
        <N label="تغطية مبيعات" value={p.reorderCoverDays} min={7} max={180} onChange={(v) => set({ reorderCoverDays: v })} />
      </Feature>
      <a href="/accounts/settings#board" className="flex items-center gap-2 rounded-xl border border-dashed border-line p-3 text-xs text-muted hover:border-brand/40" data-testid="feat-moved">
        <LayoutDashboard className="size-4 text-brand" />
        <span className="flex-1"><b className="text-ink">اللوحة العامة والتقارير المتقدمة</b> انتقلتا إلى محطة «الحسابات والإحصائيات» — تُضبطان من إعداداتها.</span>
        <LineChart className="size-4 text-brand" />
      </a>
      <Feature icon={Trash2} title="التفريغ التلقائي لسلة المحذوفات" hint="الفواتير المحذوفة تُحذف نهائياً بعد المدة المحدّدة. أطفئه لتبقى حتى تُحذف يدوياً." on={p.trashDays > 0} onChange={(v) => set({ trashDays: v ? 30 : 0 })} testId="feat-trash">
        <N label="بعد" value={p.trashDays || 30} min={1} onChange={(v) => set({ trashDays: Math.max(1, v) })} />
      </Feature>
      <Feature icon={FileSignature} title="كتب التخويل" hint="كتاب رسمي لنقل المواد واستلامها: الطريق والسائق والمركبة والمواد، برمز QR — نصه من قسم «كتب التخويل» في الإعدادات." on={p.letters} onChange={(v) => set({ letters: v })} testId="feat-letters" />
      <Feature icon={Wrench} title="أجهزة المختبرات والصيانة" hint="الأجهزة المباعة لكل مختبر برقمها التسلسلي وضمانها، ومواعيد الصيانة مع التذكير، وبلاغات الأعطال." on={p.service} onChange={(v) => set({ service: v })} testId="feat-service">
        <N label="التذكير قبل الصيانة بـ" value={p.serviceWarnDays} min={1} max={90} onChange={(v) => set({ serviceWarnDays: v })} />
        <N label="الضمان الافتراضي" value={p.warrantyMonths} max={120} suffix="شهر" onChange={(v) => set({ warrantyMonths: v })} />
        <N label="صيانة كل" value={p.serviceMonths} max={60} suffix="شهر" onChange={(v) => set({ serviceMonths: v })} />
      </Feature>
      <Feature icon={CalendarSearch} title="توقّع حاجة المختبرات" hint="من تكرار طلبات كل مختبر: من سيحتاج مواده قريباً، مع تذكير واتساب وعرض سعر بالكميات المعتادة." on={p.forecast} onChange={(v) => set({ forecast: v })} testId="feat-forecast">
        <N label="من يحتاج خلال" value={p.forecastDays} min={1} max={60} onChange={(v) => set({ forecastDays: v })} />
        <N label="بعد طلبات عددها" value={p.forecastMinOrders} min={2} max={12} suffix="" onChange={(v) => set({ forecastMinOrders: v })} />
      </Feature>
      <a href="/reps/settings#order" className="flex items-center gap-2 rounded-xl border border-dashed border-line p-3 text-xs text-muted hover:border-brand/40" data-testid="feat-reporders-moved">
        <Smartphone className="size-4 text-brand" />
        <span className="flex-1"><b className="text-ink">طلب مندوب</b> انتقل إلى «محطة المندوب» — يُشغَّل من إعداداتها، وتصل طلباته إلى «عروض الأسعار» هنا.</span>
      </a>
      <Feature icon={KeyRound} title="دخول الموظفين والصلاحيات" hint="رمز دخول لكل موظف، وصلاحيات (حذف الفواتير، الأسعار، الإعدادات…)، وسجل بما فعله كل موظف. يعمل بعد إضافة المدير." on={p.staffLock} onChange={(v) => set({ staffLock: v })} testId="feat-staff">
        <N label="القفل بعد خمول" value={p.lockMinutes} max={240} suffix="دقيقة (0 أبداً)" onChange={(v) => set({ lockMinutes: v })} />
        <StaffSettings />
      </Feature>
      <Feature icon={ImageIcon} title="مزامنة الصور بين الأجهزة" hint="الشعار والتوقيع والختم وصور دليل الأجهزة تنتقل مع المزامنة إلى أجهزة الشركة الأخرى." on={p.mediaSync} onChange={(v) => set({ mediaSync: v })} testId="feat-media" />
    </div>
  );
}
