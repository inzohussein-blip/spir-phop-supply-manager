"use client";

import { useRef, useState } from "react";
import { Download, FileSignature, HardDrive, RotateCcw, Upload } from "lucide-react";
import { DEFAULT_LETTER_BODY, downloadLettersBackup, getLetterSettings, importLettersBackup, letterSheetSettings, saveLetterSettings, type LetterSettings } from "@/lib/supply/letters";
import { LetterDoc, type LetterData } from "@/components/docs/LetterDoc";
import { GOVERNORATES } from "@/lib/governorates";
import { field } from "@/components/ui/Modal";

const SAMPLE: LetterData = {
  letter_no: "2026/7", letter_date: "2026-01-15", recipient: "مذخر الرافدين للمستلزمات الطبية", authorized_name: "علي حسن محمد",
  authorized_id: "199012345678", authorized_title: "مندوب", materials: null, notes: null,
  valid_from: "2026-01-15", valid_to: "2026-01-22", from_gov: "بغداد", to_gov: "البصرة", destination: "مختبر الشفاء", purpose: "توصيل ونصب",
  phone: "07701234567", driver: "حسين علي", vehicle: "كيا بونكو", plate: "بغداد 12345",
  items: [{ desc: "Mindray BS-240", qty: 1, unit: "جهاز", serial: "BS240-99812" }, { desc: "Glucose Kit", qty: 10, unit: "كت" }],
};

/** «كتب التخويل» in the sales station's settings: the letter's texts, a new letter's defaults, the
 *  check code (with a live preview), and the letters' own backup. */
export function LetterSettingsCards() {
  const [msg, setMsg] = useState("");
  const [v, setV] = useState<LetterSettings>(getLetterSettings);
  const [saved, setSaved] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const set = <K extends keyof LetterSettings>(k: K, val: LetterSettings[K]) => { setV({ ...v, [k]: val }); setSaved(""); };
  async function onImport(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f || !window.confirm("سيتم استبدال كل كتب التخويل بمحتوى الملف. متابعة؟")) return;
    try {
      setMsg((await importLettersBackup(JSON.parse(await f.text()))) ? "تمت الاستعادة بنجاح." : "الملف ليس نسخة احتياطية لكتب التخويل.");
      setV(getLetterSettings());
    } catch {
      setMsg("تعذّرت قراءة الملف.");
    }
  }
  const sheet = { ...letterSheetSettings(), letterTitle: v.title, letterBody: v.body, letterClosing: v.closing };
  const preview = (
    <div className="min-w-0 overflow-x-auto rounded-2xl border border-line bg-canvas p-3" data-testid="letter-preview">
      <div style={{ zoom: 0.7 }}><LetterDoc s={sheet} letter={SAMPLE} qr={v.qr} /></div>
    </div>
  );
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
          <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]" data-testid="letter-settings">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><FileSignature className="size-4" /> نص الكتاب</div>
            <div className="flex flex-col gap-3">
              <label className="text-sm">عنوان الكتاب<input value={v.title} onChange={(e) => set("title", e.target.value)} aria-label="عنوان الكتاب" className={`mt-1 ${field}`} /></label>
              <label className="text-sm">نص الكتاب
                <textarea value={v.body} onChange={(e) => set("body", e.target.value)} rows={6} aria-label="نص الكتاب" className={`mt-1 ${field}`} />
                <span className="mt-1 block text-[11px] leading-relaxed text-muted">
                  المتغيّرات: {"{name}"} الاسم، {"{title_line}"} الصفة، {"{id_line}"} الهوية، {"{recipient}"} الجهة، {"{route_line}"} الطريق والوجهة والغرض،
                  {" "}{"{validity_line}"} مدة السريان، {"{from}"} {"{to}"} المحافظتان، {"{destination}"} الوجهة، {"{purpose}"} الغرض، {"{valid_to}"} لغاية، {"{company}"} الشركة، {"{date}"} التاريخ، {"{number}"} العدد
                </span>
              </label>
              <button type="button" onClick={() => set("body", DEFAULT_LETTER_BODY)} className="inline-flex w-fit items-center gap-1 text-xs text-brand-dark underline"><RotateCcw className="size-3" /> النص الافتراضي</button>
              <label className="text-sm">الخاتمة<input value={v.closing} onChange={(e) => set("closing", e.target.value)} aria-label="الخاتمة" className={`mt-1 ${field}`} /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-sm">مدة الكتاب الجديد (يوم، 0 بلا نهاية)<input value={v.validDays} onChange={(e) => set("validDays", Number(e.target.value) || 0)} inputMode="numeric" aria-label="مدة الكتاب" className={`mt-1 ${field}`} /></label>
                <label className="text-sm">يبدأ من محافظة
                  <select value={v.fromGov} onChange={(e) => set("fromGov", e.target.value)} aria-label="محافظة البداية" className={`mt-1 ${field}`}>
                    <option value="">—</option>{GOVERNORATES.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </label>
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.qr} onChange={(e) => set("qr", e.target.checked)} aria-label="رمز التحقق" /> رمز QR للتحقق من صحة الكتاب</label>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { saveLetterSettings(v); setV(getLetterSettings()); setSaved("حُفظت الإعدادات."); }} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark" data-testid="letter-settings-save">حفظ</button>
                {saved && <span className="text-xs text-brand-dark">{saved}</span>}
              </div>
            </div>
          </div>
          <div className="rounded-2xl border border-line bg-surface p-5 text-sm text-muted shadow-[var(--shadow-card)]">
            شعار الشركة والترويسة والألوان والتوقيع والختم مشتركة مع كل المستندات وتُضبط من قسم <a href="/station/settings#report" className="font-semibold text-brand-dark underline">ترويسة الفاتورة</a>.
          </div>
          <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><HardDrive className="size-4" /> نسخة كتب التخويل وحدها</div>
            <p className="mb-3 text-xs text-muted">الكتب داخلة أيضاً في النسخة الاحتياطية الكاملة للمحطة؛ هذه نسخة للكتب فقط.</p>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => { downloadLettersBackup(); setMsg("تم التصدير."); }} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas"><Download className="size-4" /> تصدير نسخة كتب التخويل</button>
              <button onClick={() => file.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas"><Upload className="size-4" /> استعادة كتب التخويل من ملف</button>
              <input ref={file} type="file" accept="application/json,.json" onChange={onImport} className="hidden" aria-label="ملف نسخة كتب التخويل" />
            </div>
            {msg && <p className="mt-2 text-xs text-brand-dark">{msg}</p>}
          </div>
      </div>
      {preview}
    </div>
  );
}
