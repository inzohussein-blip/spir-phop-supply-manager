"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Save, IdCard, Package, ListOrdered, FlaskConical, Wrench, Network, Plus, Trash2, ArrowUp, ArrowDown, AlertTriangle,
  Lightbulb, ShieldCheck, X, History, type LucideIcon,
} from "lucide-react";
import {
  getDevice, getDevices, saveDevice, blankDevice, uid, getSettings, addMonths, today, stationMaterials,
  type GuideDevice, type StationMaterial,
} from "@/lib/guide/store";
import { ImagePicker } from "@/components/guide/ImagePicker";
import { RichTextarea } from "@/components/guide/RichText";

const inp = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand";
const KINDS = ["أمراض الدم (Hematology)", "الكيمياء الحيوية (Chemistry)", "المناعة والهرمونات (Immunology)", "الأملاح (Electrolytes)", "التخثر (Coagulation)", "تحليل الإدرار (Urinalysis)", "الغازات (Blood gas)", "أخرى"];
const SAMPLES = ["دم كامل (EDTA)", "مصل (Serum)", "بلازما (Citrate)", "بلازما (Heparin)", "إدرار (Urine)", "دم شرياني"];

function Section({ id, title, icon: Icon, children }: { id: string; title: string; icon: LucideIcon; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
      <div className="mb-4 flex items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-lg bg-brand-light text-brand-dark"><Icon className="size-4" /></span>
        <h2 className="text-base font-bold">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Editor() {
  const params = useSearchParams();
  const router = useRouter();
  const [t, setT] = useState<GuideDevice | null>(null);
  const [isNew, setIsNew] = useState(true);
  const [all, setAll] = useState<GuideDevice[]>([]);
  const [linkPick, setLinkPick] = useState("");
  const [err, setErr] = useState("");
  const [changeNote, setChangeNote] = useState("");

  useEffect(() => {
    const id = params.get("id");
    const existing = id ? getDevice(id) : null;
    const name = params.get("name") ?? "";
    const kind = params.get("kind") ?? undefined;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data (browser storage, address bar, media) is read once the page is on screen, never while rendering on the server
    setT(existing ?? { ...blankDevice(), name, kind, nextReview: addMonths(getSettings().reviewMonths ?? 12) });
    setIsNew(!existing);
    setAll(getDevices());
  }, [params]);

  const kinds = useMemo(() => Array.from(new Set([...all.map((x) => x.kind?.trim()).filter(Boolean) as string[], ...KINDS])), [all]);
  const tName = t?.name.trim() ?? "";
  const station: StationMaterial[] = useMemo(() => (tName ? stationMaterials(tName) : []), [tName]);
  if (!t) return null;

  const set = <K extends keyof GuideDevice>(k: K, v: GuideDevice[K]) => setT((cur) => (cur ? { ...cur, [k]: v } : cur));
  const move = <T,>(arr: T[], i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= arr.length) return arr;
    const n = [...arr]; [n[i], n[j]] = [n[j], n[i]]; return n;
  };

  function save() {
    if (!t!.name.trim()) { setErr("اسم الجهاز مطلوب."); document.getElementById("card")?.scrollIntoView({ behavior: "smooth" }); return; }
    const clean: GuideDevice = {
      ...t!,
      name: t!.name.trim(),
      steps: t!.steps.filter((s) => s.text.trim() || s.imageId),
      tips: t!.tips.map((x) => x.trim()).filter(Boolean),
      materials: t!.materials.filter((m) => m.name.trim()),
      tests: t!.tests.filter((x) => x.name.trim()),
      gallery: t!.gallery.filter((g) => g.imageId),
      troubles: (t!.troubles ?? []).filter((r) => r.problem.trim() || r.cause.trim() || r.fix.trim()),
      reviewedBy: t!.reviewedBy?.trim() || undefined,
    };
    saveDevice(clean, changeNote);
    router.push(`/guide/device/${clean.id}`);
  }

  const others = all.filter((x) => x.id !== t.id && !t.links.some((l) => l.id === x.id));

  return (
    <div className="pb-24">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{isNew ? "إضافة جهاز جديد" : `تعديل: ${t.name}`}</h1>
          <p className="mt-1 text-sm text-muted">كل الحقول اختيارية عدا الاسم. اكتب الاسم نفسه المستعمل في محطة البيع لتظهر مواده وأسعاره تلقائياً.</p>
        </div>
        <nav className="flex flex-wrap gap-1 text-xs">
          {[["card", "البطاقة"], ["materials", "المواد"], ["usage", "الاستعمال"], ["tests", "الفحوص"], ["maintenance", "الصيانة والصور"], ["links", "الربط"], ["doc", "الإصدار"]].map(([id, l]) => (
            <a key={id} href={`#${id}`} className="rounded-full border border-line bg-surface px-2.5 py-1 text-muted hover:text-ink">{l}</a>
          ))}
        </nav>
      </div>

      <div className="flex flex-col gap-4">
        {/* ── Card ── */}
        <Section id="card" title="البطاقة التعريفية" icon={IdCard}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm font-medium lg:col-span-2">اسم الجهاز *<input data-testid="guide-name" value={t.name} onChange={(e) => { set("name", e.target.value); setErr(""); }} placeholder="Sysmex XN-350" className={`mt-1 ${inp}`} /></label>
            <label className="text-sm font-medium">الاسم بالإنجليزي / الموديل<input dir="ltr" value={t.name_en ?? ""} onChange={(e) => set("name_en", e.target.value)} className={`mt-1 ${inp}`} /></label>
            <label className="text-sm font-medium">الاختصار<input dir="ltr" value={t.abbr ?? ""} onChange={(e) => set("abbr", e.target.value)} placeholder="XN-350" className={`mt-1 ${inp}`} /></label>
            <label className="text-sm font-medium">نوع الجهاز
              <input list="kinds" value={t.kind ?? ""} onChange={(e) => set("kind", e.target.value)} className={`mt-1 ${inp}`} />
              <datalist id="kinds">{kinds.map((c) => <option key={c} value={c} />)}</datalist>
            </label>
            <label className="text-sm font-medium">الشركة المصنّعة<input value={t.manufacturer ?? ""} onChange={(e) => set("manufacturer", e.target.value)} className={`mt-1 ${inp}`} /></label>
            <div className="text-sm font-medium sm:col-span-2">صورة الجهاز<div className="mt-1"><ImagePicker value={t.coverImageId} onChange={(v) => set("coverImageId", v)} label={t.name || "صورة جهاز"} size="size-16" /></div></div>
            <div className="text-sm font-medium sm:col-span-2">استخدام الجهاز<RichTextarea rows={3} value={t.purpose ?? ""} onChange={(v) => set("purpose", v)} className="mt-1" /></div>
            <div className="text-sm font-medium sm:col-span-2">مبدأ العمل<RichTextarea rows={3} value={t.summary ?? ""} onChange={(v) => set("summary", v)} className="mt-1" /></div>
            <div className="text-sm font-medium sm:col-span-2 lg:col-span-4">المواصفات الفنية<RichTextarea rows={3} value={t.specs ?? ""} onChange={(v) => set("specs", v)} placeholder="السرعة (عينة/ساعة)، حجم العينة، عدد البارامترات…" className="mt-1" /></div>
          </div>
          {err && <p className="mt-2 text-sm font-medium text-red-600">{err}</p>}
        </Section>

        {/* ── Materials ── */}
        <Section id="materials" title="مواد الجهاز" icon={Package}>
          <div className="mb-3 rounded-xl bg-canvas px-3 py-2 text-xs text-muted">
            {station.length > 0
              ? <>من محطة البيع: {station.map((m) => m.name).join("، ")} — تظهر في صفحة الجهاز مع السعر والمخزون.</>
              : <>لا مواد في محطة البيع مربوطة بجهاز بهذا الاسم. <Link href="/store/inventory" className="font-semibold text-brand-dark underline">أضفها من المشتريات والمخزن</Link> أو اكتب المواد هنا.</>}
          </div>
          <div className="flex flex-col gap-2">
            {t.materials.map((m) => {
              const upd = (k: "name" | "role" | "note", v: string) => set("materials", t.materials.map((x) => (x.id === m.id ? { ...x, [k]: v } : x)));
              return (
                <div key={m.id} className="grid gap-2 rounded-xl border border-line p-2 sm:grid-cols-[1.3fr_1fr_1.5fr_auto]">
                  <input value={m.name} onChange={(e) => upd("name", e.target.value)} placeholder="اسم المادة (Diluent…)" className={inp} dir="auto" />
                  <input value={m.role ?? ""} onChange={(e) => upd("role", e.target.value)} placeholder="الدور (كاشف، محلول غسيل…)" className={inp} />
                  <input value={m.note ?? ""} onChange={(e) => upd("note", e.target.value)} placeholder="ملاحظة (الحفظ، الثبات بعد الفتح…)" className={inp} />
                  <button type="button" onClick={() => set("materials", t.materials.filter((x) => x.id !== m.id))} className="grid size-9 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button>
                </div>
              );
            })}
            <button type="button" onClick={() => set("materials", [...t.materials, { id: uid(), name: "" }])} className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-dashed border-brand px-3 py-2 text-sm font-medium text-brand-dark hover:bg-brand-light">
              <Plus className="size-4" /> إضافة مادة
            </button>
          </div>
        </Section>

        {/* ── Usage ── */}
        <Section id="usage" title="طريقة الاستعمال خطوة بخطوة" icon={ListOrdered}>
          <div className="flex flex-col gap-3">
            {t.steps.map((s, i) => (
              <div key={s.id} className={`flex gap-3 rounded-xl border p-3 ${s.warn ? "border-red-200 bg-red-50/50" : "border-line"}`}>
                <div className="flex flex-col items-center gap-1">
                  <span className={`grid size-7 place-items-center rounded-full text-xs font-bold text-white ${s.warn ? "bg-red-600" : "bg-brand"}`}>{i + 1}</span>
                  <button type="button" title="أعلى" onClick={() => set("steps", move(t.steps, i, -1))} className="grid size-6 place-items-center rounded text-muted hover:bg-canvas"><ArrowUp className="size-3.5" /></button>
                  <button type="button" title="أسفل" onClick={() => set("steps", move(t.steps, i, 1))} className="grid size-6 place-items-center rounded text-muted hover:bg-canvas"><ArrowDown className="size-3.5" /></button>
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <RichTextarea rows={2} value={s.text} onChange={(v) => set("steps", t.steps.map((x) => (x.id === s.id ? { ...x, text: v } : x)))} placeholder={`الخطوة ${i + 1}…`} />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <ImagePicker value={s.imageId} onChange={(v) => set("steps", t.steps.map((x) => (x.id === s.id ? { ...x, imageId: v } : x)))} label={`${t.name} — خطوة ${i + 1}`} size="size-14" />
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1 text-xs text-red-700">
                        <input type="checkbox" checked={!!s.warn} onChange={(e) => set("steps", t.steps.map((x) => (x.id === s.id ? { ...x, warn: e.target.checked } : x)))} className="accent-red-600" />
                        <AlertTriangle className="size-3.5" /> خطوة تحذيرية
                      </label>
                      <button type="button" title="حذف الخطوة" onClick={() => set("steps", t.steps.filter((x) => x.id !== s.id))} className="grid size-8 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
            <button type="button" onClick={() => set("steps", [...t.steps, { id: uid(), text: "" }])} className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-dashed border-brand px-3 py-2 text-sm font-medium text-brand-dark hover:bg-brand-light">
              <Plus className="size-4" /> إضافة خطوة
            </button>
          </div>

          <div className="mt-6 flex items-center gap-2 text-sm font-bold"><Lightbulb className="size-4 text-amber-500" /> ملاحظات من الخبرة العملية</div>
          <p className="mb-2 text-xs text-muted">أخطاء شائعة، حيل، ما يسأل عنه العملاء عادةً…</p>
          <div className="flex flex-col gap-2">
            {t.tips.map((tip, i) => (
              <div key={i} className="flex gap-2">
                <RichTextarea rows={2} value={tip} onChange={(v) => set("tips", t.tips.map((x, j) => (j === i ? v : x)))} className="flex-1 border-r-4 border-r-amber-400" />
                <button type="button" onClick={() => set("tips", t.tips.filter((_, j) => j !== i))} className="grid size-9 shrink-0 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button>
              </div>
            ))}
            <button type="button" onClick={() => set("tips", [...t.tips, ""])} className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-dashed border-amber-400 px-3 py-2 text-sm font-medium text-amber-700 hover:bg-amber-50">
              <Plus className="size-4" /> إضافة ملاحظة
            </button>
          </div>

          <div className="mt-6 flex items-center gap-2 text-sm font-bold"><Wrench className="size-4 text-red-500" /> حل المشاكل</div>
          <p className="mb-2 text-xs text-muted">المشكلة ← السبب المحتمل ← الحل (مثال: رسالة خطأ ضغط ← أنبوب مسدود ← …).</p>
          <div className="flex flex-col gap-2">
            {(t.troubles ?? []).map((r) => {
              const upd = (k: "problem" | "cause" | "fix", v: string) => set("troubles", (t.troubles ?? []).map((x) => (x.id === r.id ? { ...x, [k]: v } : x)));
              return (
                <div key={r.id} className="grid gap-2 rounded-xl border border-line p-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                  <input value={r.problem} onChange={(e) => upd("problem", e.target.value)} placeholder="المشكلة" className={`${inp} border-r-4 border-r-red-400`} />
                  <input value={r.cause} onChange={(e) => upd("cause", e.target.value)} placeholder="السبب المحتمل" className={inp} />
                  <input value={r.fix} onChange={(e) => upd("fix", e.target.value)} placeholder="الحل" className={inp} />
                  <button type="button" onClick={() => set("troubles", (t.troubles ?? []).filter((x) => x.id !== r.id))} className="grid size-9 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button>
                </div>
              );
            })}
            <button type="button" onClick={() => set("troubles", [...(t.troubles ?? []), { id: uid(), problem: "", cause: "", fix: "" }])} className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-dashed border-red-300 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50">
              <Plus className="size-4" /> إضافة مشكلة وحلّها
            </button>
          </div>

          <label className="mt-6 block text-sm font-bold"><span className="inline-flex items-center gap-2"><ShieldCheck className="size-4 text-green-600" /> تعليمات السلامة لهذا الجهاز</span>
            <textarea rows={3} value={t.safety ?? ""} onChange={(e) => set("safety", e.target.value)} placeholder="اتركه فارغاً لاستعمال التعليمات العامة من الإعدادات. كل سطر = بند." className={`mt-1 font-normal ${inp}`} />
          </label>
        </Section>

        {/* ── Tests ── */}
        <Section id="tests" title="الفحوص التي يدعمها الجهاز" icon={FlaskConical}>
          <div className="flex flex-col gap-2">
            {t.tests.map((x) => {
              const upd = (k: "name" | "code" | "sample" | "note", v: string) => set("tests", t.tests.map((y) => (y.id === x.id ? { ...y, [k]: v } : y)));
              return (
                <div key={x.id} className="grid gap-2 rounded-xl border border-line p-2 sm:grid-cols-[1.4fr_0.7fr_1fr_1.4fr_auto]">
                  <input value={x.name} onChange={(e) => upd("name", e.target.value)} placeholder="اسم الفحص" className={inp} />
                  <input dir="ltr" value={x.code ?? ""} onChange={(e) => upd("code", e.target.value)} placeholder="WBC" className={inp} />
                  <input list="samples" value={x.sample ?? ""} onChange={(e) => upd("sample", e.target.value)} placeholder="العينة" className={inp} />
                  <input value={x.note ?? ""} onChange={(e) => upd("note", e.target.value)} placeholder="ملاحظة" className={inp} />
                  <button type="button" onClick={() => set("tests", t.tests.filter((y) => y.id !== x.id))} className="grid size-9 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button>
                </div>
              );
            })}
            <datalist id="samples">{SAMPLES.map((s) => <option key={s} value={s} />)}</datalist>
            <button type="button" data-testid="guide-add-test" onClick={() => set("tests", [...t.tests, { id: uid(), name: "" }])} className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-dashed border-brand px-3 py-2 text-sm font-medium text-brand-dark hover:bg-brand-light">
              <Plus className="size-4" /> إضافة فحص
            </button>
          </div>
        </Section>

        {/* ── Maintenance & gallery ── */}
        <Section id="maintenance" title="الصيانة ومعرض الصور" icon={Wrench}>
          <div className="text-sm font-medium">الصيانة (يومية / أسبوعية / شهرية)<RichTextarea rows={4} value={t.maintenance ?? ""} onChange={(v) => set("maintenance", v)} className="mt-1" /></div>
          <div className="mt-4 text-sm font-medium">معرض الصور (الجهاز، المواد، الشاشات، القطع)</div>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {t.gallery.map((g) => (
              <div key={g.id} className="flex items-start gap-2 rounded-xl border border-line p-2">
                <ImagePicker value={g.imageId} onChange={(v) => set("gallery", v ? t.gallery.map((x) => (x.id === g.id ? { ...x, imageId: v } : x)) : t.gallery.filter((x) => x.id !== g.id))} label={g.caption || t.name} size="size-16" />
                <input value={g.caption} onChange={(e) => set("gallery", t.gallery.map((x) => (x.id === g.id ? { ...x, caption: e.target.value } : x)))} placeholder="وصف الصورة" className={inp} />
              </div>
            ))}
            <GalleryAdd onAdd={(imageId) => set("gallery", [...t.gallery, { id: uid(), imageId, caption: "" }])} name={t.name} />
          </div>
        </Section>

        {/* ── Links ── */}
        <Section id="links" title="أجهزة مرتبطة" icon={Network}>
          <div className="flex flex-col gap-2">
            {t.links.map((l) => {
              const other = all.find((x) => x.id === l.id);
              return (
                <div key={l.id} className="grid gap-2 rounded-xl border border-line p-2.5 sm:grid-cols-[200px_1fr_auto] sm:items-center">
                  <span className="text-sm font-semibold">{other?.name ?? "جهاز محذوف"}</span>
                  <input value={l.note ?? ""} onChange={(e) => set("links", t.links.map((x) => (x.id === l.id ? { ...x, note: e.target.value } : x)))} placeholder="سبب الربط (بديل، يعمل معه، نفس المواد…)" className={inp} />
                  <button type="button" onClick={() => set("links", t.links.filter((x) => x.id !== l.id))} className="grid size-9 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50"><X className="size-4" /></button>
                </div>
              );
            })}
            <div className="flex flex-wrap gap-2">
              <select value={linkPick} onChange={(e) => setLinkPick(e.target.value)} className={`${inp} max-w-xs`}>
                <option value="">اختر جهازاً للربط…</option>
                {others.map((o) => <option key={o.id} value={o.id}>{o.name}{o.abbr ? ` (${o.abbr})` : ""}</option>)}
              </select>
              <button type="button" disabled={!linkPick} onClick={() => { set("links", [...t.links, { id: linkPick }]); setLinkPick(""); }} className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
                <Plus className="size-4" /> ربط
              </button>
            </div>
            <p className="text-xs text-muted">يظهر الربط في صفحة الجهازين: هنا تحت «يرتبط بـ»، وفي الجهاز الآخر تحت «أجهزة تشير إليه».</p>
          </div>
        </Section>

        {/* ── Document control ── */}
        <Section id="doc" title="ضبط الوثيقة (الإصدار والمراجعة)" icon={History}>
          <div className="mb-3 text-xs text-muted">
            الإصدار الحالي: <b dir="ltr">v{t.version ?? 1}</b> — يرتفع تلقائياً عند حفظ أي تعديل على المحتوى.
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm font-medium">راجعه واعتمده<input value={t.reviewedBy ?? ""} onChange={(e) => set("reviewedBy", e.target.value)} className={`mt-1 ${inp}`} /></label>
            <label className="text-sm font-medium">تاريخ المراجعة
              <div className="mt-1 flex gap-1"><input type="date" value={t.reviewedAt ?? ""} onChange={(e) => set("reviewedAt", e.target.value || undefined)} className={inp} />
                <button type="button" onClick={() => set("reviewedAt", today())} className="shrink-0 rounded-lg border border-line px-2 text-xs hover:bg-canvas">اليوم</button></div>
            </label>
            <label className="text-sm font-medium">المراجعة القادمة<input type="date" value={t.nextReview ?? ""} onChange={(e) => set("nextReview", e.target.value || undefined)} className={`mt-1 ${inp}`} /></label>
            <label className="text-sm font-medium">ملاحظة التغيير (اختياري)<input value={changeNote} onChange={(e) => setChangeNote(e.target.value)} placeholder="ما الذي تغيّر؟" className={`mt-1 ${inp}`} /></label>
          </div>
        </Section>
      </div>

      {/* Sticky save bar */}
      <div className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur md:start-72">
        <div className="mx-auto flex max-w-5xl items-center justify-end gap-2">
          <Link href={isNew ? "/guide" : `/guide/device/${t.id}`} className="rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas">إلغاء</Link>
          <button onClick={save} data-testid="guide-save" className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
            <Save className="size-4" /> حفظ الجهاز
          </button>
        </div>
      </div>
    </div>
  );
}

function GalleryAdd({ onAdd, name }: { onAdd: (id: string) => void; name: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-dashed border-line p-2 text-xs text-muted">
      <ImagePicker value={undefined} onChange={(v) => v && onAdd(v)} label={name || "صورة جهاز"} size="size-16" />
      <span>أضف صورة جديدة للمعرض</span>
    </div>
  );
}

export default function GuideEditPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted">جارٍ التحميل…</div>}>
      <Editor />
    </Suspense>
  );
}
