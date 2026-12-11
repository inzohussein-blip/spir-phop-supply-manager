"use client";

import { useRef, useState, type ReactNode } from "react";
import { Building2, Phone, Image as ImageIcon, PenLine, FileText, Columns3, Palette, Upload, Trash2 } from "lucide-react";
import { notifySaved } from "@/components/SettingsLayout";
import { SettingCard, Toggle, SubOptions } from "@/components/local/SettingsParts";
import { shrinkImage } from "@/lib/shrinkImage";
import { updateImage, updateSettings } from "@/lib/supply/store";
import type { AppSettings, ImageKind } from "@/lib/settings-shared";

/**
 * The sales station's letterhead, laid out like the lab station's settings: cards that save as soon
 * as something changes (text fields when you leave them) with «حُفظ ✓», instead of tabs and a save
 * button. Three parts, each its own section of the settings: the company, the letterhead and
 * signature, and the invoice colours.
 */
const inp = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand";

function useLetterhead(s: AppSettings, onChanged: () => void) {
  const [v, setV] = useState<AppSettings>(s);
  const savedRef = useRef<AppSettings>(s);
  /** Only the changed fields are written (the rest stays as stored), so cards in other sections never undo each other. */
  async function save(patch: Partial<AppSettings>) {
    setV((cur) => ({ ...cur, ...patch }));
    const r = await updateSettings(patch as Record<string, unknown>);
    if (r.ok) { savedRef.current = { ...savedRef.current, ...patch }; notifySaved(); onChanged(); }
  }
  /** A text setting: typed freely, saved when leaving the field. */
  const text = (k: keyof AppSettings) => ({
    value: String(v[k] ?? ""),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((cur) => ({ ...cur, [k]: e.target.value })),
    onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => { if (e.target.value !== String(savedRef.current[k] ?? "")) void save({ [k]: e.target.value } as Partial<AppSettings>); },
  });
  return { v, setV, save, text };
}

function F({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <span className="mt-1 block">{children}</span>
      {hint && <span className="mt-1 block text-xs font-normal text-muted">{hint}</span>}
    </label>
  );
}

function ImageChoice({ kind, label, hint, value, onSaved }: { kind: ImageKind; label: string; hint?: string; value: string; onSaved: (v: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState("");
  async function put(dataUrl: string) {
    const r = await updateImage(kind, dataUrl);
    if (!r.ok) return setMsg(r.error ?? "تعذّر الحفظ");
    setMsg(""); onSaved(dataUrl); notifySaved();
  }
  return (
    <div>
      <div className="text-sm font-medium">{label}</div>
      {hint && <p className="text-xs text-muted">{hint}</p>}
      <div className="mt-1 flex flex-wrap items-center gap-3">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt={label} className="size-14 rounded-lg border border-line bg-white object-contain p-1" />
        ) : (
          <span className="grid size-14 place-items-center rounded-lg border border-dashed border-line text-muted"><ImageIcon className="size-5" /></span>
        )}
        <button type="button" onClick={() => input.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas">
          <Upload className="size-4" /> {value ? "تغيير" : "رفع صورة"}
        </button>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" aria-label={label} className="hidden"
          onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) await put(await shrinkImage(f, kind === "logo" ? 400 : 320).catch(() => "")); }} />
        {value && (
          <button type="button" onClick={() => put("")} className="inline-flex items-center gap-1 text-xs text-red-600 hover:underline">
            <Trash2 className="size-3.5" /> إزالة
          </button>
        )}
      </div>
      {msg && <p className="mt-1 text-xs text-red-600">{msg}</p>}
    </div>
  );
}

/** «الشركة»: the name, the logo and how to reach the company (printed in the letterhead and footer). */
/** A row of buttons for one choice (the chosen one marked). */
function Choice<T extends string>({ label, value, options, onChange, testid }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; testid?: string }) {
  return (
    <div className="text-sm">
      <div className="mb-1 text-xs text-muted">{label}</div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label} data-testid={testid}>
        {options.map(([k, l]) => (
          <button key={k} type="button" onClick={() => onChange(k)} aria-pressed={value === k} data-value={k}
            className={`flex-1 whitespace-nowrap rounded-lg border px-3 py-2 text-sm font-medium ${value === k ? "border-brand bg-brand-light text-brand-dark" : "border-line hover:bg-canvas"}`}>{l}</button>
        ))}
      </div>
    </div>
  );
}

export function CompanyCards({ s, onChanged }: { s: AppSettings; onChanged: () => void }) {
  const { v, setV, text } = useLetterhead(s, onChanged);
  return (
    <>
      <SettingCard title="اسم الشركة وشعارها" icon={<Building2 />} desc="يظهر في رأس الفاتورة وعرض السعر والكشوف، والشعار أعلى القائمة الجانبية في كل المحطات. يُحفظ كل حقل عند الخروج منه." testid="company-identity">
        <F label="اسم الشركة"><input {...text("companyName")} maxLength={120} className={inp} data-testid="set-company" /></F>
        <div className="grid gap-3 2xl:grid-cols-2">
          <F label="الاسم بالإنكليزية"><input {...text("companyNameEn")} dir="ltr" className={`text-left ${inp}`} /></F>
          <F label="سطر تحت الاسم (النشاط)"><input {...text("tagline")} placeholder="عناية بالبشرة، مكياج، ملابس — توصيل لكل المحافظات" className={inp} /></F>
        </div>
        <ImageChoice kind="logo" label="شعار الشركة" hint="PNG أو JPG — يُصغَّر تلقائياً ويبقى على هذا الجهاز (ويُزامَن مع حواسيب الشركة)." value={v.logo} onSaved={(x) => { setV((c) => ({ ...c, logo: x })); onChanged(); }} />
      </SettingCard>

      <SettingCard title="معلومات التواصل" icon={<Phone />} desc="تُطبع أسفل كل صفحة، ويحملها رمز QR إن اخترت «بيانات التواصل»." testid="company-contact">
        <div className="grid gap-3 2xl:grid-cols-2">
          <F label="الهاتف" hint="أكثر من رقم؟ افصل بينها بفاصلة."><input {...text("phone")} dir="ltr" inputMode="tel" placeholder="07XX XXX XXXX" className={`text-left ${inp}`} /></F>
          <F label="البريد الإلكتروني"><input {...text("email")} dir="ltr" inputMode="email" className={`text-left ${inp}`} /></F>
        </div>
        <F label="العنوان"><input {...text("address")} placeholder="المدينة - الحي - أقرب نقطة دالة" className={inp} /></F>
      </SettingCard>
    </>
  );
}

/** «الترويسة والتوقيع»: the lines printed above and below, the logo's place, titles and terms, the
 *  columns, and the signature and stamp. */
export function LetterheadCards({ s, onChanged }: { s: AppSettings; onChanged: () => void }) {
  const { v, setV, save, text } = useLetterhead(s, onChanged);
  return (
    <>
      <SettingCard title="رأس الصفحة وأسفلها" icon={<FileText />} desc="أسطر إضافية تحت اسم الشركة، وسطر التذييل أسفل كل صفحة." testid="letterhead-lines">
        <F label="الترويسة الفوقية" hint="مثال: رقم الإجازة، السجل التجاري، الوكالات"><textarea {...text("headerText")} rows={3} className={inp} /></F>
        <F label="الترويسة التحتية (التذييل)" hint="يُضاف تحته العنوان والهاتف والبريد تلقائياً"><textarea {...text("footerText")} rows={2} className={inp} /></F>
        <Toggle checked={v.showLogo} onChange={(x) => save({ showLogo: x })} label="الشعار في رأس الصفحة" desc="موضعه وحجمه وشكله، واسم الشركة ومعلوماتها معه أو في مكان خاص بها." testid="set-show-logo" />
        {v.showLogo && (
          <SubOptions>
            <Choice label="موضع الشعار" value={v.logoPosition} testid="set-logo-pos" onChange={(k) => save({ logoPosition: k })}
              options={[["right", "يمين"], ["center", "وسط"], ["left", "يسار"]]} />
            <div className="text-sm">
              <div className="mb-1 flex items-center justify-between text-xs text-muted"><span>حجم الشعار</span><span className="tabular-nums" dir="ltr">{v.logoSize}px</span></div>
              <input type="range" min={40} max={150} step={4} value={v.logoSize} onChange={(e) => setV({ ...v, logoSize: Number(e.target.value) })} onMouseUp={() => save({ logoSize: v.logoSize })} onTouchEnd={() => save({ logoSize: v.logoSize })} onKeyUp={() => save({ logoSize: v.logoSize })}
                aria-label="حجم الشعار" data-testid="set-logo-size" className="w-full accent-[var(--color-brand)]" />
            </div>
            <Choice label="شكل الشعار" value={v.logoShape} testid="set-logo-shape" onChange={(k) => save({ logoShape: k })}
              options={[["plain", "كما هو"], ["rounded", "زوايا مستديرة"], ["circle", "دائري"], ["framed", "داخل إطار"]]} />
          </SubOptions>
        )}
        {/* The company's name and details: with the logo, or on a side of their own. */}
        <Choice label="اسم الشركة ومعلوماتها" value={v.infoPosition} testid="set-info-pos" onChange={(k) => save({ infoPosition: k })}
          options={[["follow", "مع الشعار"], ["right", "يمين"], ["center", "وسط"], ["left", "يسار"]]} />
        <p className="-mt-1 text-[11px] text-muted">«مع الشعار»: بجانبه أو تحته وتنتقل معه. غير ذلك: في مكانها مهما كان موضع الشعار (وإن كانا في المكان نفسه فتحته).</p>
      </SettingCard>

      <SettingCard title="العناوين والشروط" icon={<PenLine />} testid="letterhead-titles">
        <div className="grid gap-3 2xl:grid-cols-2">
          <F label="عنوان الفاتورة"><input {...text("invoiceTitle")} className={inp} /></F>
          <F label="عنوان كشف الحسابات"><input {...text("reportTitle")} className={inp} /></F>
        </div>
        <Toggle checked={v.showTerms} onChange={(x) => save({ showTerms: x })} label="الشروط أسفل الفاتورة" desc="مدة الضمان، الإرجاع، طريقة الدفع…" />
        {v.showTerms && <SubOptions><textarea {...text("terms")} rows={3} aria-label="الشروط" className={inp} /></SubOptions>}
      </SettingCard>

      <SettingCard title="أعمدة جدول المنتجات" icon={<Columns3 />} desc="ما يظهر في جدول الفاتورة المطبوعة (شكله من «الفاتورة المطبوعة»)." testid="letterhead-columns">
        <Toggle checked={v.showDevice} onChange={(x) => save({ showDevice: x })} label="عمود القسم" desc="القسم الذي تعمل عليه المنتج." testid="set-show-device" />
        <Toggle checked={v.showDiscount} onChange={(x) => save({ showDiscount: x })} label="عمود الخصم وإجماليه" />
        <Toggle checked={v.showNotes} onChange={(x) => save({ showNotes: x })} label="ملاحظات المنتجات" desc="عمود لملاحظة كل منتج إن كُتبت." />
      </SettingCard>

      <SettingCard title="التوقيع والختم" icon={<PenLine />} desc="أسفل الفاتورة وعرض السعر." testid="letterhead-signature">
        <Toggle checked={v.showSignature} onChange={(x) => save({ showSignature: x })} label="التوقيع" desc="صورة التوقيع واسم الموقّع وصفته." />
        {v.showSignature && (
          <SubOptions>
            <F label="اسم الموقّع"><input {...text("signatureName")} placeholder="مثلاً: المدير المفوض" className={inp} /></F>
            <F label="الصفة (اختياري)"><input {...text("signatureTitle")} className={inp} /></F>
            <div className="sm:col-span-2"><ImageChoice kind="signature" label="صورة التوقيع" value={v.signature} onSaved={(x) => { setV((c) => ({ ...c, signature: x })); onChanged(); }} /></div>
          </SubOptions>
        )}
        <Toggle checked={v.showStamp} onChange={(x) => save({ showStamp: x })} label="الختم" />
        {v.showStamp && (
          <SubOptions>
            <ImageChoice kind="stamp" label="صورة الختم" value={v.stamp} onSaved={(x) => { setV((c) => ({ ...c, stamp: x })); onChanged(); }} />
          </SubOptions>
        )}
      </SettingCard>
    </>
  );
}

/** The invoice's colours and text size (the station's own look is in «الأمان والمظهر»). */
export function InvoiceColorsCard({ s, onChanged }: { s: AppSettings; onChanged: () => void }) {
  const { v, setV, save } = useLetterhead(s, onChanged);
  const swatches = ["#0d9488", "#0e7490", "#1d4ed8", "#4f46e5", "#7c3aed", "#be123c", "#b45309", "#15803d", "#334155"];
  const color = (k: "primaryColor" | "accentColor", label: string) => (
    <div className="text-sm">
      <div className="mb-1 flex items-center justify-between font-medium">{label}<span dir="ltr" className="font-mono text-xs text-muted">{v[k]}</span></div>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={label}>
        {swatches.map((c) => (
          <button key={c} type="button" onClick={() => save({ [k]: c })} aria-label={`${label} ${c}`} aria-pressed={v[k].toLowerCase() === c}
            className={`size-7 rounded-full border-2 ${v[k].toLowerCase() === c ? "border-ink" : "border-transparent"}`} style={{ background: c }} />
        ))}
        <input type="color" value={v[k]} onChange={(e) => setV((cur) => ({ ...cur, [k]: e.target.value }))} onBlur={(e) => save({ [k]: e.target.value })} aria-label={`${label} — لون آخر`} className="h-7 w-9 cursor-pointer rounded border border-line bg-transparent" />
      </div>
    </div>
  );
  return (
    <SettingCard title="ألوان الفاتورة وحجم الخط" icon={<Palette />} desc="ألوان الترويسة وصف العناوين والإجمالي على الورق — الطباعة تبقى بخلفية بيضاء." testid="invoice-colors">
      {color("primaryColor", "اللون الرئيسي")}
      {color("accentColor", "اللون الثانوي")}
      <label className="text-xs text-muted">
        <span className="flex items-center justify-between">حجم خط الفاتورة <b className="tabular-nums text-ink" dir="ltr">{v.fontScale}%</b></span>
        <input type="range" min={90} max={120} step={5} value={v.fontScale} onChange={(e) => save({ fontScale: Number(e.target.value) })} aria-label="حجم خط الفاتورة" className="mt-1 w-full accent-[var(--color-brand)]" />
      </label>
    </SettingCard>
  );
}

/** The WhatsApp message and the country code (the board's WhatsApp button and the invoice page). */
export function ShareCard({ s, onChanged }: { s: AppSettings; onChanged: () => void }) {
  const { text } = useLetterhead(s, onChanged);
  return (
    <SettingCard title="رسالة واتساب" icon={<Phone />} desc="ترافق الفاتورة عند مشاركتها. {document} اسم المستند، {company} الشركة، {lab} الزبون." testid="share-card">
      <div className="grid gap-3 sm:grid-cols-[110px_1fr]">
        <F label="رمز الدولة"><input {...text("countryCode")} dir="ltr" inputMode="numeric" className={`text-left ${inp}`} /></F>
        <F label="نص الرسالة"><input {...text("shareMessage")} className={inp} /></F>
      </div>
    </SettingCard>
  );
}
