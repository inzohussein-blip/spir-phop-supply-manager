"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImageUp, RotateCcw, Trash2 } from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";
import { field } from "@/components/ui/Modal";
import type { SettingsApi } from "@/lib/supply/types";
import { shrinkImage } from "@/lib/shrinkImage";
import { DEFAULT_SETTINGS, type AppSettings, type ImageKind } from "@/lib/settings-shared";
import { InvoiceDoc, type InvoiceData } from "@/components/docs/InvoiceDoc";
import { LetterDoc, type LetterData } from "@/components/docs/LetterDoc";
import { cn } from "@/lib/utils";

/** Images are saved on their own, as soon as they are chosen. */
function withoutImages(s: AppSettings): Record<string, unknown> {
  const rest: Record<string, unknown> = { ...s };
  delete rest.logo;
  delete rest.signature;
  delete rest.stamp;
  return rest;
}

const SAMPLE_INVOICE: InvoiceData = {
  sale_no: 1001,
  sale_date: "2026-01-15",
  lab_name: "مختبر الشفاء",
  lab_phone: "07701234567",
  lab_address: "بغداد - الكرادة",
  gross_total: 340000,
  discount_total: 21500,
  free_value: 50000,
  net_total: 318500,
  notes: null,
  status: "done",
  lines: [
    { item_name: "Glucose Kit", device_name: "Mindray BS-240", qty: 2, unit_price: 45000, discount_pct: 10, is_free: false, line_total: 81000, note: null },
    { item_name: "TSH Kit (100T)", device_name: "Maglumi 800", qty: 1, unit_price: 250000, discount_pct: 5, is_free: false, line_total: 237500, note: "تسليم الأسبوع القادم" },
    { item_name: "Urea Kit", device_name: "Mindray BS-240", qty: 1, unit_price: 50000, discount_pct: 0, is_free: true, line_total: 0, note: null },
  ],
};

const SAMPLE_LETTER: LetterData = {
  letter_no: "2026/7",
  letter_date: "2026-01-15",
  recipient: "مذخر الرافدين للمستلزمات الطبية",
  authorized_name: "علي حسن محمد",
  authorized_id: "199012345678",
  authorized_title: "مندوب",
  materials: "CBC Diluent 20L — 5 كارتون\nGlucose Kit — 10",
  notes: null,
};

type Tab = "identity" | "header" | "invoice" | "letter" | "look";
const TABS: [Tab, string][] = [
  ["identity", "الهوية والشعار"],
  ["header", "الترويسة"],
  ["invoice", "الفاتورة والتقرير"],
  ["letter", "كتاب التخويل"],
  ["look", "الألوان والمشاركة"],
];

/** `letter` false (the sales station): the authorization letter's texts live in its own station
 *  (محطة كتاب التخويل ← الإعدادات), so this page only shapes the letterhead they share. */
export function ReportCustomizer({ initial, api, onChanged, letter = true }: { initial: AppSettings; api: SettingsApi; onChanged?: () => void; letter?: boolean }) {
  const router = useRouter();
  const refresh = onChanged ?? (() => router.refresh());
  const [s, setS] = useState<AppSettings>(initial);
  const [tab, setTab] = useState<Tab>("identity");
  const [preview, setPreview] = useState<"invoice" | "letter">("invoice");
  const [pending, start] = useTransition();
  const dirty = JSON.stringify({ ...s, logo: "", signature: "", stamp: "" }) !== JSON.stringify({ ...initial, logo: "", signature: "", stamp: "" });

  const set = <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => setS((cur) => ({ ...cur, [k]: v }));
  const txt = (k: keyof AppSettings) => ({
    value: String(s[k] ?? ""),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(k, e.target.value as never),
  });

  function save() {
    start(async () => {
      const r = await api.save(withoutImages(s));
      if (!r.ok) return void toast.error(r.error ?? "تعذّر الحفظ");
      toast.success("حُفظت الإعدادات");
      refresh();
    });
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,480px)_minmax(0,1fr)]">
      <div>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {TABS.filter(([k]) => letter || k !== "letter").map(([k, label]) => (
            <button key={k} type="button" onClick={() => setTab(k)} className={cn("rounded-lg px-3 py-1.5 text-sm", tab === k ? "bg-brand font-semibold text-white" : "border border-line hover:bg-canvas")}>
              {label}
            </button>
          ))}
        </div>

        <Card className="flex flex-col gap-3">
          {tab === "identity" && (
            <>
              <F label="اسم الشركة"><input {...txt("companyName")} maxLength={120} className={field} data-testid="set-company" /></F>
              <F label="الاسم بالإنكليزية"><input {...txt("companyNameEn")} dir="ltr" className={field} /></F>
              <F label="سطر تحت الاسم (النشاط)"><input {...txt("tagline")} className={field} /></F>
              <div className="grid gap-3 sm:grid-cols-2">
                <F label="الهاتف"><input {...txt("phone")} dir="ltr" className={field} /></F>
                <F label="البريد الإلكتروني"><input {...txt("email")} dir="ltr" className={field} /></F>
              </div>
              <F label="العنوان"><input {...txt("address")} className={field} /></F>
              <ImageField api={api} refresh={refresh} kind="logo" label="شعار الشركة" hint="يظهر على كل المستندات وفي القائمة الجانبية" value={s.logo} onChange={(v) => set("logo", v)} />
            </>
          )}

          {tab === "header" && (
            <>
              <F label="الترويسة الفوقية (أسطر إضافية تحت اسم الشركة)" hint="مثال: رقم الإجازة، السجل التجاري، الوكالات">
                <textarea {...txt("headerText")} rows={3} className={field} />
              </F>
              <F label="الترويسة التحتية (أسفل كل صفحة)" hint="يُضاف تحته العنوان والهاتف والبريد تلقائياً">
                <textarea {...txt("footerText")} rows={3} className={field} />
              </F>
              <F label="موضع الشعار">
                <div className="flex gap-1.5">
                  {(
                    [
                      ["right", "يمين"],
                      ["center", "وسط"],
                      ["left", "يسار"],
                    ] as const
                  ).map(([k, label]) => (
                    <button key={k} type="button" onClick={() => set("logoPosition", k)} className={cn("flex-1 rounded-lg border px-3 py-1.5 text-sm", s.logoPosition === k ? "border-brand bg-brand-light font-semibold text-brand-dark" : "border-line")}>
                      {label}
                    </button>
                  ))}
                </div>
              </F>
              <F label={`حجم الشعار (${s.logoSize}px)`}>
                <input type="range" min={40} max={150} step={4} value={s.logoSize} onChange={(e) => set("logoSize", Number(e.target.value))} aria-label="حجم الشعار" className="w-full accent-[var(--color-brand)]" />
              </F>
              <F label="شكل الشعار">
                <div className="flex flex-wrap gap-1.5">
                  {([["plain", "كما هو"], ["rounded", "مستدير"], ["circle", "دائري"], ["framed", "إطار"]] as const).map(([k, label]) => (
                    <button key={k} type="button" onClick={() => set("logoShape", k)} className={cn("flex-1 rounded-lg border px-3 py-1.5 text-sm", s.logoShape === k ? "border-brand bg-brand-light font-semibold text-brand-dark" : "border-line")}>{label}</button>
                  ))}
                </div>
              </F>
              <F label="اسم الشركة ومعلوماتها">
                <div className="flex flex-wrap gap-1.5">
                  {([["follow", "مع الشعار"], ["right", "يمين"], ["center", "وسط"], ["left", "يسار"]] as const).map(([k, label]) => (
                    <button key={k} type="button" onClick={() => set("infoPosition", k)} className={cn("flex-1 rounded-lg border px-3 py-1.5 text-sm", s.infoPosition === k ? "border-brand bg-brand-light font-semibold text-brand-dark" : "border-line")}>{label}</button>
                  ))}
                </div>
              </F>
              <Toggle label="إظهار الشعار" checked={s.showLogo} onChange={(v) => set("showLogo", v)} />
            </>
          )}

          {tab === "invoice" && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <F label="عنوان الفاتورة"><input {...txt("invoiceTitle")} className={field} /></F>
                <F label="عنوان تقرير الحسابات"><input {...txt("reportTitle")} className={field} /></F>
              </div>
              <F label="الشروط (أسفل الفاتورة)"><textarea {...txt("terms")} rows={3} className={field} /></F>
              <div className="grid gap-2 sm:grid-cols-2">
                <Toggle label="عمود الجهاز" checked={s.showDevice} onChange={(v) => set("showDevice", v)} />
                <Toggle label="عمود وإجمالي الخصم" checked={s.showDiscount} onChange={(v) => set("showDiscount", v)} />
                <Toggle label="ملاحظات المواد" checked={s.showNotes} onChange={(v) => set("showNotes", v)} />
                <Toggle label="الشروط" checked={s.showTerms} onChange={(v) => set("showTerms", v)} />
                <Toggle label="التوقيع" checked={s.showSignature} onChange={(v) => set("showSignature", v)} />
                <Toggle label="الختم" checked={s.showStamp} onChange={(v) => set("showStamp", v)} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <F label="اسم الموقّع"><input {...txt("signatureName")} className={field} /></F>
                <F label="صفة الموقّع"><input {...txt("signatureTitle")} className={field} /></F>
              </div>
              <ImageField api={api} refresh={refresh} kind="signature" label="صورة التوقيع" value={s.signature} onChange={(v) => set("signature", v)} />
              <ImageField api={api} refresh={refresh} kind="stamp" label="صورة الختم" value={s.stamp} onChange={(v) => set("stamp", v)} />
            </>
          )}

          {tab === "letter" && (
            <>
              <F label="عنوان الكتاب"><input {...txt("letterTitle")} className={field} /></F>
              <F
                label="نص الكتاب"
                hint="المتغيّرات: {name} الاسم، {title_line} الصفة، {id_line} رقم الهوية، {recipient} الجهة، {company} الشركة، {date} التاريخ، {number} العدد"
              >
                <textarea {...txt("letterBody")} rows={5} className={field} />
              </F>
              <button type="button" onClick={() => set("letterBody", DEFAULT_SETTINGS.letterBody)} className="inline-flex w-fit items-center gap-1 text-xs text-brand-dark underline">
                <RotateCcw className="size-3" /> النص الافتراضي
              </button>
              <F label="الخاتمة"><input {...txt("letterClosing")} className={field} /></F>
            </>
          )}

          {tab === "look" && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Color label="اللون الرئيسي" value={s.primaryColor} onChange={(v) => set("primaryColor", v)} />
                <Color label="اللون الثانوي" value={s.accentColor} onChange={(v) => set("accentColor", v)} />
              </div>
              <F label={`حجم الخط: ${s.fontScale}%`}>
                <input type="range" min={90} max={120} step={5} value={s.fontScale} onChange={(e) => set("fontScale", Number(e.target.value))} className="w-full accent-[var(--color-brand)]" />
              </F>
              <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
                <F label="رمز الدولة"><input {...txt("countryCode")} dir="ltr" inputMode="numeric" className={field} /></F>
                <F label="رسالة المشاركة على واتساب" hint="{document} اسم المستند، {company} الشركة، {lab} المختبر">
                  <input {...txt("shareMessage")} className={field} />
                </F>
              </div>
            </>
          )}
        </Card>

        <div className="sticky bottom-0 mt-3 flex items-center gap-2 border-t border-line bg-canvas/95 py-3 backdrop-blur">
          <Button type="button" onClick={save} disabled={pending || !dirty} data-testid="settings-save">
            {pending ? "جارٍ الحفظ…" : "حفظ الإعدادات"}
          </Button>
          {dirty && (
            <Button type="button" variant="ghost" onClick={() => setS({ ...initial, logo: s.logo, signature: s.signature, stamp: s.stamp })}>
              تراجع
            </Button>
          )}
          <span className="text-xs text-muted">{dirty ? "تغييرات غير محفوظة" : "الصور تُحفظ فور رفعها"}</span>
        </div>
      </div>

      <div className="min-w-0">
        <div className="mb-2 flex items-center gap-2 text-sm">
          <span className="text-muted">معاينة:</span>
          {(
            [
              ["invoice", "الفاتورة"],
              ["letter", "كتاب التخويل"],
            ] as const
          ).filter(([k]) => letter || k !== "letter").map(([k, label]) => (
            <button key={k} type="button" onClick={() => setPreview(k)} className={cn("rounded-full px-3 py-1", preview === k ? "bg-brand text-white" : "border border-line")}>
              {label}
            </button>
          ))}
        </div>
        <div className="overflow-x-auto rounded-2xl border border-line bg-canvas p-3">
          <div style={{ zoom: 0.7 }}>
            {preview === "invoice" ? <InvoiceDoc s={s} sale={SAMPLE_INVOICE} /> : <LetterDoc s={s} letter={SAMPLE_LETTER} />}
          </div>
        </div>
      </div>
    </div>
  );
}

function F({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm font-medium">
      <span className="mb-1 block">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs font-normal text-muted">{hint}</span>}
    </label>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-sm">
      {label}
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-[var(--color-brand)]" />
    </label>
  );
}

function Color({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-sm">
      {label}
      <span className="flex items-center gap-2">
        <span dir="ltr" className="font-mono text-xs text-muted">{value}</span>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 cursor-pointer rounded border border-line bg-transparent" />
      </span>
    </label>
  );
}

function ImageField({ api, refresh, kind, label, hint, value, onChange }: { api: SettingsApi; refresh: () => void; kind: ImageKind; label: string; hint?: string; value: string; onChange: (v: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function save(dataUrl: string) {
    setBusy(true);
    const r = await api.image(kind, dataUrl);
    setBusy(false);
    if (!r.ok) return void toast.error(r.error ?? "تعذّر الحفظ");
    onChange(dataUrl);
    toast.success(dataUrl ? "حُفظت الصورة" : "أُزيلت الصورة");
    refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line p-3">
      <div className="grid size-16 shrink-0 place-items-center rounded-lg border border-line bg-white">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt={label} className="size-full object-contain p-1" />
        ) : (
          <ImageUp className="size-5 text-gray-400" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">{label}</div>
        {hint && <p className="text-xs text-muted">{hint}</p>}
        <div className="mt-1.5 flex gap-2">
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label={label}
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) await save(await shrinkImage(f, kind === "logo" ? 400 : 320).catch(() => ""));
            }}
          />
          <button type="button" disabled={busy} onClick={() => input.current?.click()} className="rounded-lg border border-line px-3 py-1 text-xs hover:bg-canvas disabled:opacity-50">
            {value ? "تغيير" : "رفع صورة"}
          </button>
          {value && (
            <button type="button" disabled={busy} onClick={() => save("")} className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-50">
              <Trash2 className="size-3" /> إزالة
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
