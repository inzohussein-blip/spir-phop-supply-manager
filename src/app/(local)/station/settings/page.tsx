"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check, Download, HardDrive, Hash, Sparkles, Upload, ListCollapse, UsersRound, Table2, QrCode as QrCodeIcon, Printer, Smartphone, Plus, Pencil, Trash2, X, BellRing, type LucideIcon, Settings, FileText, ToggleRight, RefreshCw, ShieldCheck, FileSignature, History, Maximize2, Building2, Type, MessageCircle, PackageCheck,
  DatabaseBackup, HandCoins,
} from "lucide-react";
import { ColumnsEditor } from "@/components/docs/ColumnsEditor";
import { getAuto } from "@/lib/local/autoBackup";
import { SettingsLayout, notifySaved } from "@/components/SettingsLayout";
import { InvoicePreview } from "@/components/station/InvoicePreview";
import { ReceiptPreview } from "@/components/station/ReceiptPreview";
import { BoardPreview } from "@/components/station/BoardPreview";
import { OfflineStatusLine } from "@/components/local/OfflineReady";
import { CompanyCards, LetterheadCards, InvoiceColorsCard, ShareCard } from "@/components/station/LetterheadSettings";
import { SettingCard, Toggle as Switch } from "@/components/local/SettingsParts";
import { ThemeCard } from "@/components/local/LocalTheme";
import { PinCard } from "@/components/local/PinGate";
import { SyncPanel } from "@/components/local/SyncPanel";
import { InstallApp } from "@/components/local/InstallApp";
import { FeaturesSettings } from "@/components/station/FeaturesSettings";
import { LetterSettingsCards } from "@/components/letters/LetterSettingsCards";
import { AuditLog } from "@/components/station/AuditLog";
import { readLS } from "@/lib/local/util";
import { QrCode } from "@/components/station/QrCode";
import { THEME_KEYS } from "@/lib/local/theme";
import {
  downloadBackup, importPriceList, getDeviceTag, setDeviceTag, getSettings, hasData, importBackup, lastBackupAt, loadDemo, requestPersistentStorage,
  storageUsage, type StorageUsage,
} from "@/lib/supply/store";
import { getPrefs, savePrefs, qrPayload, REPORT_FONTS, LABEL_SIZES, RECEIPT_PAPERS, type StationPrefs, type LabelSize } from "@/lib/supply/prefs";
import { useLocal } from "@/lib/supply/useLocal";

const inp = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand";
const mb = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : `${(n / 1024 / 1024).toFixed(n >= 10 * 1024 * 1024 ? 0 : 1)} MB`);

/** A settings card (lab-station look: title with icon, one line on what it is for, then its options). */
function CardBox({ icon: Icon, title, hint, children, testId }: { icon: LucideIcon; title: string; hint?: string; children: React.ReactNode; testId?: string }) {
  return <SettingCard title={title} icon={<Icon />} desc={hint} testid={testId}>{children}</SettingCard>;
}
function Toggle({ on, onChange, label, hint, testId }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; testId?: string }) {
  return <Switch checked={on} onChange={onChange} label={label} desc={hint} testid={testId} />;
}
function Seg<T extends string>({ value, options, onChange, label, testId }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string; testId?: string }) {
  return (
    <div className="text-sm" data-testid={testId}>
      <div className="mb-1 text-xs text-muted">{label}</div>
      <div className="inline-flex flex-wrap overflow-hidden rounded-lg border border-line">
        {options.map(([v, l]) => (
          <button key={v} type="button" onClick={() => onChange(v)} aria-pressed={value === v} data-value={v} className={`px-3 py-1.5 text-xs ${value === v ? "bg-brand text-white" : "hover:bg-canvas"}`}>{l}</button>
        ))}
      </div>
    </div>
  );
}

export default function StationSettings() {
  const [s, reload] = useLocal(getSettings);
  const [p, setP] = useState<StationPrefs | null>(null);
  const [msg, setMsg] = useState("");
  const [priceMsg, setPriceMsg] = useState("");
  const [priceAddNew, setPriceAddNew] = useState(false);
  const [, setTick] = useState(0);
  const file = useRef<HTMLInputElement>(null);
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [tagSaved, setTagSaved] = useState(false);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [rep, setRep] = useState("");
  const [repEdit, setRepEdit] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    storageUsage().then(setUsage);
    // This device's letter and the station's options live in the browser: read once mounted.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTag(getDeviceTag()); setP(getPrefs()); setNow(Date.now());
    requestPersistentStorage().then(setPersisted);
  }, []);
  if (!s || !p) return null;
  // The station's own file, or a full backup of every station (sync station), whichever is later.
  const at = Math.max(lastBackupAt(), getAuto().fullAt);
  const since = at ? Math.floor((now - at) / 86_400_000) : null;
  const overdue = p.backupReminderDays > 0 && hasData() && (since === null || since >= p.backupReminderDays);

  /** Options save at once (like the lab station's). */
  function set(patch: Partial<StationPrefs>) {
    savePrefs(patch);
    setP(getPrefs());
    notifySaved();
  }
  function submitRep() {
    const v = rep.trim();
    if (!v) return;
    const reps = [...p!.reps];
    if (repEdit != null) reps[repEdit] = v; else if (!reps.includes(v)) reps.push(v);
    set({ reps });
    setRep(""); setRepEdit(null);
  }

  async function onImport(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f || !window.confirm("سيتم استبدال كل بيانات محطة البيع بمحتوى الملف. متابعة؟")) return;
    try {
      const ok = await importBackup(JSON.parse(await f.text()));
      setMsg(ok ? "تمت الاستعادة بنجاح." : "الملف ليس نسخة احتياطية لمحطة البيع.");
      if (ok) window.location.reload();
    } catch {
      setMsg("تعذّرت قراءة الملف.");
    }
  }

  // What is switched on in each section (shown beside its name, like the lab station's settings).
  const onCount = (xs: boolean[]) => { const n = xs.filter(Boolean).length; return n ? `${n} مفعّل` : null; };
  const boardOn = onCount([p.collapseGroups, p.hideOutOfStock, p.autoDate, p.printTime, p.boardPrintButton, p.boardWhatsApp, p.lastPrice, p.deliveryStatus, p.packLabel]);
  const printOn = onCount([p.qrOn, p.prePrinted, p.watermark, p.reportFont !== "plex", p.invoiceBarcode, p.fillPage]);
  const preview = <InvoicePreview s={s} p={p} />;
  const qr = qrPayload({ ...p, qrOn: true }, { name: s.companyName, phone: s.phone, address: s.address });

  return (
    <SettingsLayout reset="station"
      title="الإعدادات"
      icon={<Settings className="size-6" />}
      search
      intro={
        <>
          <p className="mb-4 text-sm text-muted">شكل الفاتورة والتقارير، شاشة البيع، المندوبون، الطباعة، والنسخ الاحتياطي — كلها على هذا الجهاز دون لمس الكود.</p>
            {overdue && (
              <div className="mb-4 flex max-w-4xl flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800" data-testid="backup-overdue">
                <BellRing className="size-4" />
                {since === null ? "لم تُنزَّل أي نسخة احتياطية بعد." : `مضى ${since} يوم على آخر نسخة احتياطية.`}
                <button onClick={() => { downloadBackup(); setNow(Date.now()); setTick((n) => n + 1); }} className="ms-auto rounded-lg border border-amber-400 px-3 py-1 text-xs font-semibold hover:bg-amber-100">تنزيل نسخة الآن</button>
              </div>
            )}
        </>
      }
      sections={[
        {
          id: "report", label: "الشركة", hint: "الاسم والشعار ومعلومات التواصل", icon: <Building2 />,
          aside: preview,
          content: <CompanyCards s={s} onChanged={reload} />,
        },
        {
          id: "letterhead", label: "الترويسة والتوقيع", hint: "رأس الصفحة والعناوين والأعمدة والتوقيع والختم", icon: <FileText />,
          aside: preview,
          content: (
            <>
              <LetterheadCards s={s} onChanged={reload} />
              <p className="text-xs text-muted" data-testid="letters-moved">
                نص كتاب التخويل وعنوانه وخاتمته ومدته في قسم <a href="/station/settings#letters" className="font-semibold text-brand-dark underline">كتب التخويل</a> — والترويسة والشعار والتوقيع والختم هنا تُستخدم فيه.
              </p>
            </>
          ),
        },
        {
          id: "letters", label: "كتب التخويل", hint: "نص الكتاب والمدة وQR ونسخة الكتب", icon: <FileSignature />,
          content: <LetterSettingsCards />,
        },
        {
          id: "features", label: "الميزات", hint: "ما تحتاجه شركتك وتطفئ الباقي", icon: <ToggleRight />,
          content: (
            <>
            <p className="mb-3 text-xs text-muted">شغّل ما تحتاجه شركتك وأطفئ الباقي — تختفي صفحات الميزة المطفأة من القائمة، وتبقى بياناتها محفوظة.</p>
            <FeaturesSettings p={p} set={set} />
            </>
          ),
        },
        {
          id: "board", label: "شاشة البيع", hint: "المواد والأزرار والتسليم والملصق والمندوبون", icon: <ListCollapse />, badge: boardOn,
          content: (
            <div className="grid max-w-3xl gap-4">
              <CardBox icon={ListCollapse} title="شاشة البيع" hint="كيف تظهر المواد في لوحة البيع المباشر." testId="prefs-board">
                <Toggle on={p.collapseGroups} onChange={(v) => set({ collapseGroups: v })} label="طيّ مجموعات الأجهزة" hint="تُفتح المجموعة عند الضغط عليها، والبحث يفتحها كلها" testId="pref-collapse" />
                <Toggle on={p.showStock} onChange={(v) => set({ showStock: v })} label="إظهار الرصيد على كل مادة" />
                <Toggle on={p.hideOutOfStock} onChange={(v) => set({ hideOutOfStock: v })} label="إخفاء المواد النافدة من المخزن" testId="pref-hide-out" />
                <Toggle on={p.warnZeroPrice} onChange={(v) => set({ warnZeroPrice: v })} label="تنبيه قبل طباعة مادة سعرها صفر وليست مجانية" />
                <Toggle on={p.autoDate} onChange={(v) => set({ autoDate: v })} label="تاريخ الفاتورة تلقائي (اليوم)" hint="يختفي حقل التاريخ من شاشة البيع — أطفئه لكتابة تاريخ آخر" testId="pref-auto-date" />
                <Toggle on={p.boardCost} onChange={(v) => set({ boardCost: v })} label="الكلفة والربح في شاشة البيع" hint="لكل سطر وللفاتورة كلها — على الشاشة فقط، لا تُطبع في الفاتورة" testId="pref-board-cost" />
                <Seg label="إدخال الكمية المجانية في بنود الفاتورة" testId="pref-free-input" value={p.freeInput}
                  options={[["column", "عمود صغير بجانب الكمية"], ["button", "زر 🎁 بجانب الكمية"], ["plus", "داخل الكمية (10+2)"], ["fold", "تحت المثلث مع التفاصيل"], ["row", "سطر ظاهر تحت كل مادة (القديم)"]]}
                  onChange={(v) => set({ freeInput: v })} />
                <Toggle on={p.mergeRepeat} onChange={(v) => set({ mergeRepeat: v })} label="اختيار مادة موجودة في الفاتورة يزيد كميتها" hint="عند الإيقاف (الافتراضي) يزيلها الاختيار الثاني من الفاتورة كما كان" testId="pref-merge-repeat" />
                <div className="flex flex-wrap items-end gap-3 py-1 text-sm" data-testid="prefs-discount-cap">
                  <label className="text-xs text-muted">الحد الأعلى للخصم على المادة (%)
                    <input type="number" min={0} max={100} value={p.maxDiscountPct} onChange={(e) => set({ maxDiscountPct: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))) })} aria-label="الحد الأعلى للخصم" data-testid="pref-max-discount" className={`mt-1 block w-24 ${inp}`} />
                  </label>
                  <Seg label="عند تجاوزه" value={p.discountCapPolicy} options={[["warn", "تنبيه قبل الحفظ"], ["block", "منع الحفظ (إلا لمن يملك صلاحية الأسعار)"]]} onChange={(v) => set({ discountCapPolicy: v })} />
                  <span className="basis-full text-[11px] text-muted">0 = بلا حد. «صلاحية الأسعار» من رموز الموظفين (الكادر).</span>
                </div>
                <Toggle on={p.lineSummary} onChange={(v) => set({ lineSummary: v })} label="شريط ملخص تحت بنود الفاتورة" hint="عدد المواد ومجموع الكميات والمجاني والخصومات (والربح إن كان ظاهراً)" testId="pref-line-summary" />
                <Toggle on={p.printTime} onChange={(v) => set({ printTime: v })} label="طباعة وقت الفاتورة بجانب التاريخ" testId="pref-print-time" />
                <Toggle on={p.lastPrice} onChange={(v) => set({ lastPrice: v })} label="آخر سعر بيع لهذا المختبر تحت كل مادة" hint="مع زر «اعتماده» إن اختلف عن سعر اليوم — لا يُطبع" testId="pref-last-price" />
                <div className="mt-2"><Seg label="الورق الافتراضي" testId="pref-paper" value={p.defaultPaper} options={[["A4", "A4"], ["A5", "A5"], ["80mm", "إيصال 80 ملم (طابعة حرارية)"]]} onChange={(v) => set({ defaultPaper: v })} /></div>
              </CardBox>
              <BoardPreview p={p} />

              <CardBox icon={UsersRound} title="المندوبون" hint="يظهر حقل «المندوب» في لوحة البيع عند إضافة اسم واحد على الأقل، ويُطبع في الفاتورة." testId="prefs-reps">
                <div className="flex gap-2">
                  <input value={rep} onChange={(e) => setRep(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submitRep(); }} placeholder="اسم المندوب" aria-label="اسم المندوب" className={inp} />
                  <button onClick={submitRep} className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
                    {repEdit != null ? <><Check className="size-4" /> حفظ</> : <><Plus className="size-4" /> إضافة</>}
                  </button>
                  {repEdit != null && <button onClick={() => { setRep(""); setRepEdit(null); }} className="grid size-9 shrink-0 place-items-center rounded-lg border border-line hover:bg-canvas" aria-label="إلغاء"><X className="size-4" /></button>}
                </div>
                {p.reps.length > 0 ? (
                  <ul className="mt-3 flex flex-col gap-1">
                    {p.reps.map((r, i) => (
                      <li key={r} className="flex items-center gap-2 rounded-lg bg-canvas px-3 py-1.5 text-sm">
                        <span className="flex-1 truncate">{r}</span>
                        {p.commissions && (
                          <label className="inline-flex items-center gap-1 text-xs text-muted">عمولة
                            <input type="number" min={0} max={100} step="0.5" defaultValue={p.repRates[r] ?? 0} key={`${r}-${p.repRates[r] ?? 0}`} onBlur={(e) => set({ repRates: { ...p.repRates, [r]: Number(e.target.value) || 0 } })} aria-label={`عمولة ${r}`} className="w-16 rounded-md border border-line bg-surface px-1.5 py-0.5 text-center tabular-nums" />%
                          </label>
                        )}
                        <button onClick={() => { setRep(r); setRepEdit(i); }} className="grid size-7 place-items-center rounded-md hover:bg-surface" aria-label={`تعديل ${r}`}><Pencil className="size-3.5" /></button>
                        <button onClick={() => set({ reps: p.reps.filter((_, j) => j !== i) })} className="grid size-7 place-items-center rounded-md text-red-600 hover:bg-red-50" aria-label={`حذف ${r}`}><Trash2 className="size-3.5" /></button>
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-3 text-xs text-muted">لا مندوبين بعد.</p>}
                {(() => {
                  // Staff from «محطة الكادر» on this device (read as they are — the staff station is not opened for it).
                  const staff = readLS<{ name: string; active?: boolean }[]>("roster.staff.v1", []).filter((x) => x.active !== false && x.name && !p.reps.includes(x.name));
                  return staff.length > 0 ? (
                    <button onClick={() => set({ reps: [...p.reps, ...staff.map((x) => x.name)].slice(0, 50) })} className="mt-2 text-xs text-brand-dark underline">إضافة موظفي «محطة الكادر» ({staff.length})</button>
                  ) : null;
                })()}
                <div className="mt-2"><Toggle on={p.showRep} onChange={(v) => set({ showRep: v })} label="طباعة اسم المندوب في الفاتورة" /></div>
              </CardBox>

              <CardBox icon={MessageCircle} title="الأزرار تحت بنود الفاتورة" hint="إضافةً لأزرار الحفظ والطباعة أعلى الشاشة." testId="prefs-board-buttons">
                <Toggle on={p.boardPrintButton} onChange={(v) => set({ boardPrintButton: v })} label="زر «طباعة» عريض تحت الإجمالي" testId="pref-print-button" />
                <Toggle on={p.boardWhatsApp} onChange={(v) => set({ boardWhatsApp: v })} label="زر «واتساب» بجانبه" hint="يحفظ الفاتورة ويرسلها ملف PDF إلى المختبر برسالة الفاتورة (نصها من «ترويسة الفاتورة»). على الهاتف تُرفق مباشرة، وعلى الحاسوب يُنزَّل الملف وتُفتح محادثة المختبر" testId="pref-whatsapp" />
                <Toggle on={p.boardPdf} onChange={(v) => set({ boardPdf: v })} label="زر «PDF» صغير بين الطباعة وواتساب" hint="يحفظ الفاتورة وينزّلها ملف PDF" testId="pref-board-pdf" />
              </CardBox>

              <ShareCard s={s} onChanged={reload} />

              <CardBox icon={PackageCheck} title="التسليم والملصق" hint="لمتابعة خروج الطلبات من المخزن إلى المختبرات." testId="prefs-delivery">
                <Toggle on={p.deliveryStatus} onChange={(v) => set({ deliveryStatus: v })} label="حالة تسليم الفاتورة" hint="عمود «التسليم» في الفواتير المحفوظة (لم تُسلَّم / سُلِّمت مع التاريخ)، وفلتر، وتأشير عدة فواتير دفعة واحدة" testId="pref-delivery" />
                <Toggle on={p.packLabel} onChange={(v) => set({ packLabel: v })} label="ملصق الطرد" hint="زر «ملصق الطرد» في صفحة الفاتورة: اسم المختبر وهاتفه، رقم الفاتورة باركود، والتاريخ — ملصق لكل كرتونة" testId="pref-pack-label" />
                {p.packLabel && (
                  <div className="mt-1 grid grid-cols-2 gap-2 ps-7">
                    <label className="text-xs text-muted">حجم الملصق
                      <select value={p.labelSize} onChange={(e) => set({ labelSize: e.target.value as LabelSize })} className={`mt-1 ${inp}`} data-testid="pref-label-size">
                        {(Object.keys(LABEL_SIZES) as LabelSize[]).map((k) => <option key={k} value={k}>{LABEL_SIZES[k].label}</option>)}
                      </select>
                    </label>
                    <label className="text-xs text-muted">عدد الملصقات الافتراضي
                      <select value={p.labelCopies} onChange={(e) => set({ labelCopies: Number(e.target.value) })} className={`mt-1 ${inp}`}>
                        {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </label>
                    <p className="col-span-2 text-[11px] text-muted">اختر طابعة الملصقات في نافذة الطباعة، واضبط الهوامش على «بلا» إن ظهرت.</p>
                  </div>
                )}
              </CardBox>
            </div>
          ),
        },
        {
          id: "print", label: "الفاتورة المطبوعة", hint: "الجدول والخط وQR والعلامة المائية وملء الصفحة", icon: <Printer />, badge: printOn,
          aside: preview,
          content: (
            <div className="grid max-w-3xl gap-4">
              <InvoiceColorsCard s={s} onChanged={reload} />
              <CardBox icon={Table2} title="جدول الفاتورة المطبوعة" hint="شكل جدول المواد في الفاتورة (الألوان من «ترويسة الفاتورة»، والخط من «خط الفاتورة» أدناه)." testId="prefs-table">
                <div className="flex flex-col gap-3">
                  <Seg label="نمط الجدول" value={p.tableLayout} options={[["striped", "مخطّط"], ["lines", "خطوط"], ["grid", "شبكة كاملة"], ["plain", "بدون خطوط"]]} onChange={(v) => set({ tableLayout: v })} />
                  <Seg label="ارتفاع الصفوف" value={p.density} options={[["compact", "مضغوط"], ["normal", "عادي"], ["relaxed", "واسع"]]} onChange={(v) => set({ density: v })} />
                  <Seg label="صف العناوين" value={p.headerFilled ? "filled" : "light"} options={[["filled", "ملوّن"], ["light", "فاتح"]]} onChange={(v) => set({ headerFilled: v === "filled" })} />
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.invoiceLots} onChange={(e) => set({ invoiceLots: e.target.checked })} aria-label="الإكسباير واللوت في الفاتورة" data-testid="pref-invoice-lots" /> عمودا «الإكسباير» و«اللوت» في الفاتورة المطبوعة {!p.lots && <span className="text-xs text-muted">(يحتاج ميزة «الدفعات وتواريخ الانتهاء»)</span>}</label>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.printPrevDebt} onChange={(e) => set({ printPrevDebt: e.target.checked })} aria-label="الديون السابقة تحت الإجمالي" data-testid="pref-prev-debt" /> الديون السابقة على المختبر مع الإجمالي (تُضاف إلى «المجموع»)</label>
                  <Seg label="نوع الخصم الافتراضي على المادة (في بنود الفاتورة، ويبقى الاثنان متاحين)" value={p.discountKind} options={[["amount", "مبلغ"], ["pct", "نسبة %"]]} onChange={(v) => set({ discountKind: v })} />
                  <Seg label="المجاني في الفاتورة المطبوعة" testId="pref-free-show" value={p.freeShow} options={[["line", "سطر مستقل «مجاني»"], ["column", "عمود «المجاني»"], ["plus", "في العدد (10 + 2)"]]} onChange={(v) => set({ freeShow: v })} />
                  <Seg label="عمود الخصم في الفاتورة المطبوعة" testId="pref-disc-show" value={p.discShow} options={[["auto", "كما كُتب"], ["amount", "المبلغ"], ["pct", "النسبة %"], ["both", "المبلغ والنسبة"], ["net", "السعر بعد الخصم"]]} onChange={(v) => set({ discShow: v })} />
                  <ColumnsEditor cols={p.invoiceCols} onChange={(v) => set({ invoiceCols: v })} />
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.printWords} onChange={(e) => set({ printWords: e.target.checked })} aria-label="المبلغ كتابةً" data-testid="pref-words" /> المبلغ كتابةً تحت المجموع («فقط … دينار عراقي لا غير»)</label>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.pageNumbers} onChange={(e) => set({ pageNumbers: e.target.checked })} aria-label="ترقيم الصفحات" data-testid="pref-page-numbers" /> ترقيم الصفحات في الفواتير الطويلة («صفحة 1 من 2») مع تكرار رأس الجدول في كل صفحة</label>
                  <Seg label="تقريب مجموع الفاتورة (إلى الأقل، والفرق يُحسب ضمن الخصم ويظهر «التقريب»)" testId="pref-round" value={String(p.roundTo) as "0" | "250" | "500" | "1000"} options={[["0", "بلا تقريب"], ["250", "250"], ["500", "500"], ["1000", "1,000"]]} onChange={(v) => set({ roundTo: Number(v) as 0 | 250 | 500 | 1000 })} />
                  <Seg label="هاتف المختبر في الفاتورة" value={p.invoicePhone} options={[["off", "مخفي"], ["auto", "تلقائي (إن وُجد)"], ["on", "ظاهر دائماً"]]} onChange={(v) => set({ invoicePhone: v })} />
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.freeInTotals} onChange={(e) => set({ freeInTotals: e.target.checked })} aria-label="المجاني في مربع الإجمالي" data-testid="pref-free-totals" /> المواد المجانية في مربع الإجمالي (بسعرها ثم تُخصم) — عند الإيقاف تظهر «مجاني» في سطرها فقط ولا تضيف ولا تخصم</label>
                  <div className="grid gap-2 ps-6 sm:grid-cols-2">
                    <label className="text-sm">اسم سطر المجاني
                      <input defaultValue={p.freeDiscLabel} list="free-disc-labels" onBlur={(e) => set({ freeDiscLabel: e.target.value })} aria-label="اسم سطر المجاني" data-testid="pref-free-label" className={`mt-1 ${inp}`} />
                      <datalist id="free-disc-labels"><option value="خصم المجاني" /><option value="كلفة المواد المجانية" /><option value="المبلغ المخصوم" /></datalist>
                    </label>
                    <label className="text-sm">اسم سطر الخصم
                      <input defaultValue={p.discLabel} list="disc-labels" onBlur={(e) => set({ discLabel: e.target.value })} aria-label="اسم سطر الخصم" data-testid="pref-disc-label" className={`mt-1 ${inp}`} />
                      <datalist id="disc-labels"><option value="خصم المدفوع" /><option value="الخصم" /><option value="خصم إضافي" /></datalist>
                    </label>
                    <span className="text-xs text-muted sm:col-span-2">في مربع الإجمالي (ولوحة البيع): سطر بقيمة المواد المجانية وحدها، ثم سطر الخصم بالنسبة أو المبلغ على المواد المدفوعة — لا يُجمعان.</span>
                  </div>
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid="print-headers-hint">إن ظهر رابط الصفحة والتاريخ أعلى أو أسفل الورقة: في نافذة الطباعة افتح «إعدادات إضافية» وألغِ «الرؤوس والتذييلات» (Headers and footers) — يحفظها المتصفح للمرات القادمة.</p>
                  {/* Mini preview */}
                  <table className="w-full overflow-hidden rounded-lg border border-line text-xs" style={{ borderCollapse: "collapse" }}>
                    <thead>
                      <tr style={p.headerFilled ? { background: s.primaryColor, color: "#fff" } : { background: "#f3f4f6", color: s.primaryColor, borderBottom: `2px solid ${s.primaryColor}` }}>
                        {["المادة", "الكمية", "المجموع"].map((h) => <th key={h} className="text-right" style={{ padding: "5px 8px" }}>{h}</th>)}
                      </tr>
                    </thead>
                    <tbody className="bg-white text-gray-800">
                      {[["CBC Diluent", 2, "300,000"], ["Glucose Kit", 5, "202,500"], ["TSH Kit", 1, "237,500"]].map((r, i) => (
                        <tr key={i} style={{ background: p.tableLayout === "striped" && i % 2 ? "#f9fafb" : "#fff" }}>
                          {r.map((c, j) => (
                            <td key={j} style={{
                              padding: p.density === "compact" ? "2px 8px" : p.density === "relaxed" ? "9px 8px" : "5px 8px",
                              borderBottom: p.tableLayout === "plain" ? "none" : "1px solid #e5e7eb",
                              ...(p.tableLayout === "grid" ? { border: "1px solid #d1d5db" } : {}),
                            }}>{c}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardBox>

              <CardBox icon={QrCodeIcon} title="رمز QR أسفل الفاتورة" hint="يمسحه المختبر بكاميرا الهاتف: بيانات التواصل، موقع الشركة على الخريطة، أو أي رابط." testId="prefs-qr">
                <Toggle on={p.qrOn} onChange={(v) => set({ qrOn: v })} label="طباعة رمز QR" testId="pref-qr" />
                <div className={`mt-2 flex flex-col gap-3 ${p.qrOn ? "" : "pointer-events-none opacity-50"}`}>
                  <Seg label="محتوى الرمز" value={p.qrContent} options={[["contact", "بيانات التواصل"], ["maps", "رابط الموقع"], ["custom", "نص أو رابط آخر"]]} onChange={(v) => set({ qrContent: v })} />
                  {p.qrContent === "contact" ? (
                    <p className="text-xs text-muted">يأخذ اسم الشركة وهاتفها وعنوانها من «ترويسة الفاتورة».</p>
                  ) : (
                    <input key={p.qrContent} defaultValue={p.qrText} onBlur={(e) => set({ qrText: e.target.value })} dir="ltr" placeholder={p.qrContent === "maps" ? "https://maps.google.com/…" : "https://…"} aria-label="نص الرمز" className={inp} />
                  )}
                  <input defaultValue={p.qrCaption} onBlur={(e) => set({ qrCaption: e.target.value })} placeholder="عبارة بجانب الرمز" aria-label="عبارة الرمز" className={inp} />
                  <Toggle on={p.qrLogo} onChange={(v) => set({ qrLogo: v })} label="الشعار في وسط الرمز" />
                  {qr && (
                    <div className="flex items-center gap-3 rounded-lg bg-white p-2">
                      <QrCode text={qr} logo={p.qrLogo && s.logo ? s.logo : undefined} className="size-20" />
                      <span className="text-xs text-gray-600">{p.qrCaption}</span>
                    </div>
                  )}
                </div>
              </CardBox>

              <CardBox icon={Maximize2} title="الطباعة في صفحة واحدة" hint="إذا خرج أسفل الفاتورة (المجاميع، التوقيع، التذييل) في ورقة ثانية." testId="prefs-fit">
                <Toggle on={p.fitPage} onChange={(v) => set({ fitPage: v })} label="تصغير الفاتورة تلقائياً لتبقى في صفحة واحدة" hint="عند الطباعة تُقاس الفاتورة، وإذا زادت قليلاً عن الصفحة تُصغَّر بقدر الزيادة فقط (حتى 60%). الفاتورة الطويلة جداً تُطبع على أكثر من صفحة ويتكرر رأس الجدول" testId="pref-fit-page" />
                <label className="mt-2 block text-sm">
                  <span className="flex items-center justify-between">هامش أمان الطابعة <b className="tabular-nums text-ink" dir="ltr">{p.printSafeMm} mm</b></span>
                  <input type="range" min={0} max={30} step={1} value={p.printSafeMm} onChange={(e) => set({ printSafeMm: Number(e.target.value) })} aria-label="هامش أمان الطابعة" data-testid="pref-print-safe" className="mt-1 w-full accent-[var(--color-brand)]" />
                  <span className="text-xs text-muted">إذا بقي سطر التذييل يخرج في ورقة ثانية فزِد الهامش (مثلاً 10–15 ملم): بعض الطابعات لا تطبع حتى حافة الورقة أو تضيف هوامشها. وفي نافذة الطباعة اختر الورق A4 والهوامش «بلا» والمقياس «افتراضي» أو 100%.</span>
                </label>
              </CardBox>

              <CardBox icon={Printer} title="خيارات إضافية للطباعة" testId="prefs-print">
                <Toggle on={p.prePrinted} onChange={(v) => set({ prePrinted: v })} label="ورق مطبوع مسبقاً (فيه الترويسة)" hint="لا تُطبع الترويسة والتذييل، وتُترك مساحتهما فارغة" testId="pref-preprinted" />
                {p.prePrinted && (
                  <div className="mb-2 grid grid-cols-2 gap-2 ps-7">
                    <label className="text-xs text-muted">المساحة العلوية (مم)<input type="number" min={0} max={120} defaultValue={p.prePrintedTop} onBlur={(e) => set({ prePrintedTop: Number(e.target.value) })} className={`mt-1 ${inp}`} /></label>
                    <label className="text-xs text-muted">المساحة السفلية (مم)<input type="number" min={0} max={80} defaultValue={p.prePrintedBottom} onBlur={(e) => set({ prePrintedBottom: Number(e.target.value) })} className={`mt-1 ${inp}`} /></label>
                  </div>
                )}
                <Toggle on={p.watermark} onChange={(v) => set({ watermark: v })} label="الشعار علامة مائية في وسط الصفحة" hint={s.logo ? undefined : "أضف الشعار أولاً من «ترويسة الفاتورة»"} testId="pref-watermark" />
                {p.watermark && (
                  <div className="mb-2 flex flex-col gap-2 ps-7">
                    <Seg label="حجم العلامة المائية" value={p.wmSize} options={[["small", "صغيرة"], ["medium", "متوسطة"], ["large", "كبيرة"]]} onChange={(v) => set({ wmSize: v })} />
                    <label className="text-xs text-muted">
                      <span className="flex items-center justify-between">وضوح العلامة المائية <b className="tabular-nums text-ink" dir="ltr">{p.wmOpacity}%</b></span>
                      <input type="range" min={2} max={20} step={1} value={p.wmOpacity} onChange={(e) => set({ wmOpacity: Number(e.target.value) })} className="mt-1 w-full accent-[var(--color-brand)]" aria-label="وضوح العلامة المائية" />
                    </label>
                  </div>
                )}
                <Toggle on={p.invoiceBarcode} onChange={(v) => set({ invoiceBarcode: v })} label="رقم الفاتورة باركود بجانب العنوان" hint="يُقرأ بقارئ الباركود للبحث عن الفاتورة أو مطابقتها عند التسليم" testId="pref-barcode" />
              </CardBox>

              <CardBox icon={Type} title="خط الفاتورة" hint="خط آخر للفاتورة وعرض السعر والكشوف. الخطوط مضمّنة في التطبيق فتعمل بلا إنترنت." testId="prefs-font">
                <div className="grid gap-2 sm:grid-cols-2">
                  {REPORT_FONTS.map(([id, name, family]) => (
                    <button key={id} type="button" onClick={() => set({ reportFont: id })} aria-pressed={p.reportFont === id} aria-label={name} data-testid={`font-${id}`}
                      className={`rounded-lg border px-3 py-2 text-start ${p.reportFont === id ? "border-brand bg-brand-light/50" : "border-line hover:bg-canvas"}`}>
                      <span className="block text-[11px] text-muted">{name}</span>
                      <span className="block text-base" style={{ fontFamily: family }}>فاتورة مبيعات 1234</span>
                    </button>
                  ))}
                </div>
              </CardBox>

              <CardBox icon={Maximize2} title="ملء الصفحة عند قلة المواد" hint="فاتورة فيها مواد قليلة: يكبر خط الجدول وتتسع أسطره فينزل إلى أسفل الورقة بدل أن يبقى صغيراً في أعلاها." testId="prefs-fill">
                <Toggle on={p.fillPage} onChange={(v) => set({ fillPage: v })} label="ملء الصفحة" testId="pref-fill" />
                {p.fillPage && (
                  <div className="flex flex-col gap-2 ps-7">
                    <Seg label="درجة التكبير" value={p.fillLevel} options={[["light", "خفيف"], ["medium", "متوسط"], ["full", "كامل"]]} onChange={(v) => set({ fillLevel: v })} />
                    <Toggle on={p.fillNotes} onChange={(v) => set({ fillNotes: v })} label="مربع «ملاحظات» بأسطر في الفراغ" hint="للكتابة باليد عند التسليم (حتى 10 مواد)" testId="pref-fill-notes" />
                  </div>
                )}
              </CardBox>

            </div>
          ),
        },
        {
          id: "receipt", label: "سند القبض", hint: "استمارة القبض: الورق والحقول والتواقيع", icon: <HandCoins />,
          aside: <ReceiptPreview s={s} p={p} />,
          content: (
            <div className="grid max-w-3xl gap-4">
              <p className="text-xs text-muted">سند القبض يُطبع بنفس ترويسة الفاتورة وشعارها وألوانها وخطها وعلامتها المائية والورق المطبوع مسبقاً (أقسام «الترويسة» و«الفاتورة المطبوعة»)، وله هنا خياراته الخاصة.</p>
              <CardBox icon={HandCoins} title="استمارة سند القبض" hint="تظهر المعاينة بجانبها مباشرة." testId="prefs-receipt">
                <div className="flex flex-col gap-3">
                  <Seg label="الورق" value={p.receiptPaper} options={RECEIPT_PAPERS} onChange={(v) => set({ receiptPaper: v })} testId="pref-receipt-paper" />
                  <label className="text-sm">عنوان السند
                    <input defaultValue={p.receiptTitle} onBlur={(e) => set({ receiptTitle: e.target.value })} aria-label="عنوان السند" className={`mt-1 ${inp}`} />
                  </label>
                  <Toggle on={p.receiptWords} onChange={(v) => set({ receiptWords: v })} label="المبلغ كتابةً (فقط … لا غير)" testId="pref-receipt-words" />
                  <Toggle on={p.receiptBalances} onChange={(v) => set({ receiptBalances: v })} label="«الطلب السابق» و«الطلب الحالي»" hint="رصيد المختبر قبل القبض وبعده، كما كان وقت كتابة السند" testId="pref-receipt-balances" />
                  <Toggle on={p.receiptTime} onChange={(v) => set({ receiptTime: v })} label="الوقت بجانب التاريخ" testId="pref-receipt-time" />
                  <Toggle on={p.receiptMethod} onChange={(v) => set({ receiptMethod: v })} label="طريقة الدفع (نقداً / حوالة / صك)" testId="pref-receipt-method" />
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-sm">التوقيع الأول
                      <input defaultValue={p.receiptSign1} onBlur={(e) => set({ receiptSign1: e.target.value })} aria-label="التوقيع الأول" placeholder="المستلم" className={`mt-1 ${inp}`} />
                    </label>
                    <label className="text-sm">التوقيع الثاني (اختياري)
                      <input defaultValue={p.receiptSign2} onBlur={(e) => set({ receiptSign2: e.target.value })} aria-label="التوقيع الثاني" placeholder="مثلاً: المحاسب" className={`mt-1 ${inp}`} />
                    </label>
                  </div>
                  <p className="text-xs text-muted">اسم المستلم يُكتب تحت التوقيع الأول من حقل «المستلم» في استمارة القبض.</p>
                </div>
              </CardBox>
            </div>
          ),
        },
        {
          id: "data", label: "الجهاز والبيانات", hint: "النسخ الاحتياطي وحرف الجهاز والتثبيت", icon: <HardDrive />, badge: overdue ? "نسخة متأخرة" : null,
          content: (
            <div className="grid max-w-5xl gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><HardDrive className="size-4" /> النسخ الاحتياطي</div>
                {usage && (
                  <div className="mb-3" data-testid="storage-usage">
                    <div className="mb-1 flex items-center justify-between text-xs text-muted">
                      <span>المساحة المستخدمة: <b className="tabular-nums">{usage.pct < 1 ? "أقل من 1%" : `${usage.pct}%`}</b> — {usage.sales} فاتورة ({Math.max(1, Math.round(usage.bytes / 1024))} KB)</span>
                      <span className="tabular-nums" dir="ltr">{mb(usage.used)} / {mb(usage.quota)}</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-canvas">
                      <div className={`h-full rounded-full ${usage.pct >= 80 ? "bg-red-500" : usage.pct >= 60 ? "bg-amber-500" : "bg-brand"}`} style={{ width: `${Math.max(2, usage.pct)}%` }} />
                    </div>
                    {!usage.large && <p className="mt-1 text-xs text-muted">هذا المتصفح يحفظ في المخزن الصغير (نحو 5 MB) — افتح المحطة في نافذة عادية لا خاصة.</p>}
                    {usage.pct >= 80 && <p className="mt-1 text-xs font-medium text-red-600">اقتربت المساحة من الحد — صدّر نسخة احتياطية.</p>}
                  </div>
                )}
                {persisted !== null && (
                  <div className={`mb-3 rounded-lg px-3 py-2 text-xs ${persisted ? "bg-brand-light text-brand-dark" : "bg-amber-50 text-amber-800"}`}>
                    {persisted ? (
                      <span className="font-medium">✓ الحفظ الدائم مفعّل — لن يحذف المتصفح بيانات المحطة تلقائياً.</span>
                    ) : (
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">الحفظ الدائم غير مفعّل بعد — ثبّت المحطة كتطبيق ثم أعد المحاولة.</span>
                        <button onClick={() => requestPersistentStorage().then(setPersisted)} className="rounded-md border border-amber-300 px-2 py-0.5 hover:bg-amber-100">إعادة المحاولة</button>
                      </span>
                    )}
                  </div>
                )}
                <p className="mb-3 text-xs text-muted">
                  آخر نسخة احتياطية: <b>{at ? new Date(at).toLocaleString("en-GB") : "لم تُنزَّل بعد"}</b>. البيانات محفوظة على هذا الجهاز فقط.
                </p>
                <label className="mb-3 flex items-center gap-2 text-xs text-muted">
                  التذكير بالنسخ كل
                  <select value={p.backupReminderDays} onChange={(e) => set({ backupReminderDays: Number(e.target.value) })} className="rounded-md border border-line bg-surface px-2 py-1 text-xs">
                    {[0, 1, 3, 7, 14, 30].map((d) => <option key={d} value={d}>{d === 0 ? "بدون تذكير" : `${d} يوم`}</option>)}
                  </select>
                </label>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => { downloadBackup(); setMsg("تم التصدير."); setNow(Date.now()); setTick((n) => n + 1); }} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas"><Download className="size-4" /> تصدير نسخة احتياطية</button>
                  <button onClick={() => file.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas"><Upload className="size-4" /> استعادة من ملف</button>
                  <input ref={file} type="file" accept="application/json,.json" onChange={onImport} className="hidden" aria-label="ملف النسخة الاحتياطية" />
                  {!hasData() && (
                    <button
                      data-testid="load-demo"
                      onClick={async () => { if (await loadDemo()) { setMsg("أُضيفت بيانات تجريبية: 3 مختبرات و3 أجهزة و6 مواد."); setTick((n) => n + 1); } }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-brand/40 px-3 py-2 text-sm text-brand-dark hover:bg-brand-light"
                    >
                      <Sparkles className="size-4" /> بيانات تجريبية
                    </button>
                  )}
                </div>
                {msg && <p className="mt-2 text-xs text-brand-dark">{msg}</p>}
                <div className="mt-4 border-t border-line pt-3" data-testid="price-list-import">
                  <div className="mb-1 text-sm font-semibold">قائمة أسعار من لوحة الإدارة</div>
                  <p className="mb-2 text-xs text-muted">ملف «قائمة الأسعار للمحطات» من لوحة الإدارة (ربط المحطات): المادة بنفس الاسم والجهاز تأخذ سعرها وخصمها وكلفتها، ورصيدها يبقى كما هو.</p>
                  <label className="mb-2 flex items-center gap-1.5 text-xs"><input type="checkbox" checked={priceAddNew} onChange={(e) => setPriceAddNew(e.target.checked)} aria-label="إضافة المواد الجديدة" /> إضافة المواد غير الموجودة (برصيد صفر)</label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas"><Upload className="size-4" /> اختيار ملف الأسعار
                    <input type="file" accept="application/json,.json" className="hidden" aria-label="ملف قائمة الأسعار" data-testid="price-list-file"
                      onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; try { const r = await importPriceList(JSON.parse(await f.text()), priceAddNew); setPriceMsg(r.ok ? `حُدّث سعر ${r.updated} مادة، وأُضيف ${r.added}.` : r.error ?? ""); } catch { setPriceMsg("تعذّرت قراءة الملف."); } }} />
                  </label>
                  {priceMsg && <p className="mt-2 text-xs text-brand-dark" data-testid="price-list-msg">{priceMsg}</p>}
                </div>
              </div>

              <div className="flex flex-col gap-4">
                {/* This device's letter in its invoice numbers (kept on this device only) */}
                <div id="device-tag" className="scroll-mt-20 rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]" data-testid="device-tag">
                  <div className="mb-1 flex items-center gap-2 text-sm font-semibold"><Hash className="size-4" /> حرف هذا الجهاز في رقم الفاتورة</div>
                  <p className="mb-3 text-xs text-muted">
                    اختياري، لشركة فيها أكثر من جهاز: لكل جهاز حرفه فلا يتكرر رقم الفاتورة حتى لو عملت الأجهزة بدون إنترنت في الوقت نفسه. يبقى على هذا الجهاز فقط.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <input value={tag ?? ""} onChange={(e) => { setTag(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 2)); setTagSaved(false); }}
                      dir="ltr" aria-label="حرف الجهاز" placeholder="A" className="w-20 rounded-lg border border-line bg-surface px-3 py-2 text-center font-mono text-sm uppercase outline-none focus:border-brand" />
                    <button onClick={() => { setDeviceTag(tag ?? ""); setTagSaved(true); }} className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-dark"><Check className="size-4" /> حفظ</button>
                    <span className="text-xs text-muted">مثال: <span dir="ltr" className="font-mono">{tag ? `${tag}-1001` : "1001"}</span></span>
                    {tagSaved && <span className="text-xs text-brand-dark">تم الحفظ.</span>}
                  </div>
                </div>
                <a href="/sync/backup" data-testid="backup-moved" className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)] hover:bg-canvas">
                  <DatabaseBackup className="mt-0.5 size-5 shrink-0 text-brand-dark" />
                  <span><span className="block text-sm font-semibold">النسخ الاحتياطي التلقائي والنسخة الكاملة</span>
                    <span className="mt-1 block text-xs leading-5 text-muted">في نافذة مستقلة: «محطة المزامنة» ← «النسخ الاحتياطي» — كل المحطات في ملف واحد، والجدولة (كل 3 أشهر افتراضياً) وخياراتها.</span></span>
                </a>
                <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
                  <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><Smartphone className="size-4" /> تثبيت المحطة كتطبيق</div>
                  <InstallApp />
                  <div className="mt-2"><OfflineStatusLine /></div>
                </div>
              </div>
            </div>
          ),
        },
        {
          id: "sync", label: "المزامنة", hint: "مع حواسيب الشركة", icon: <RefreshCw />,
          content: <SyncPanel />,
        },
        ...(p.staffLock ? [{
          id: "audit", label: "سجل النشاط", hint: "ما فعله كل موظف", icon: <History />,
          content: <AuditLog />,
        }] : []),
        {
          id: "look", label: "الأمان والمظهر", hint: "رمز الدخول والألوان", icon: <ShieldCheck />,
          content: (
            <>
              <PinCard station="station" />
              <ThemeCard storageKey={THEME_KEYS.station} />
            </>
          ),
        },
      ]}
    />
  );
}
