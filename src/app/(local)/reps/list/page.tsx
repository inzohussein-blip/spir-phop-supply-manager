"use client";

import { useMemo, useState } from "react";
import { Plus, Trash2, KeyRound, Copy, Pencil, Users } from "lucide-react";
import { deleteRep, getReps, isShortCode, renewCode, repCode, saveRep, type Rep } from "@/lib/reps/store";
import { getLabs } from "@/lib/supply/store";
import { QrCode } from "@/components/station/QrCode";
import { field } from "@/components/ui/Modal";

const card = "rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]";
const EMPTY = { id: "", name: "", phone: "", rate: "0", labs: [] as string[], notes: "", active: true, target: "", bonusRate: "" };

/** «المندوبون»: each rep's details, commission rate, labs, and the code for «مندوب» on their phone. */
export default function RepsList() {
  const [reps, setReps] = useState<Rep[]>(getReps);
  const labs = useMemo(() => getLabs().filter((l) => l.is_active !== false).sort((a, b) => a.name.localeCompare(b.name, "ar")), []);
  const [f, setF] = useState(EMPTY);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [code, setCode] = useState<{ rep: Rep; code: string | null } | null>(null);
  const reload = () => setReps(getReps());
  const shownLabs = labs.filter((l) => !q.trim() || l.name.includes(q.trim()));

  function save() {
    const r = saveRep({ id: f.id || undefined, name: f.name, phone: f.phone, rate: Number(f.rate) || 0, labs: f.labs, notes: f.notes, active: f.active, target: Number(String(f.target).replace(/,/g, "")) || 0, bonusRate: Number(f.bonusRate) || 0 });
    if (!r.ok) return setErr(r.error ?? "");
    setErr(""); setF(EMPTY); reload();
  }
  const edit = (r: Rep) => setF({ id: r.id, name: r.name, phone: r.phone, rate: String(r.rate), labs: r.labs, notes: r.notes, active: r.active, target: r.target ? String(r.target) : "", bonusRate: r.bonusRate ? String(r.bonusRate) : "" });
  const link = (c: string) => `${typeof location !== "undefined" ? location.origin : ""}/mandoob?c=${encodeURIComponent(c)}`;

  return (
    <div className="flex flex-col gap-4">
    <div>
      <h1 className="flex items-center gap-2 text-2xl font-bold"><Users className="size-6 text-brand" /> المندوبون</h1>
      <p className="mt-1 text-sm text-muted">بيانات كل مندوب ونسبة عمولته والمختبرات التي يخدمها، ورمز دخوله إلى «مندوب».</p>
    </div>
    <div className="grid gap-4 lg:grid-cols-[400px_minmax(0,1fr)]">
      <section className={card} data-testid="rep-form">
        <div className="mb-3 font-bold">{f.id ? "تعديل مندوب" : "مندوب جديد"}</div>
        <div className="grid gap-3">
          <label className="text-sm">الاسم<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-label="اسم المندوب" className={`mt-1 ${field}`} /></label>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm">الهاتف<input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} dir="ltr" inputMode="tel" aria-label="هاتف المندوب" className={`mt-1 ${field}`} /></label>
            <label className="text-sm">العمولة %<input value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} inputMode="decimal" aria-label="عمولة المندوب" className={`mt-1 ${field}`} /></label>
            <label className="text-sm">هدف الشهر (صافي المبيعات)<input value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} inputMode="numeric" placeholder="بلا هدف" aria-label="هدف المندوب" className={`mt-1 ${field}`} /></label>
            <label className="text-sm">العمولة بعد بلوغ الهدف %<input value={f.bonusRate} onChange={(e) => setF({ ...f, bonusRate: e.target.value })} inputMode="decimal" placeholder="نفس النسبة" aria-label="عمولة بعد الهدف" className={`mt-1 ${field}`} /></label>
          </div>
          <div className="text-sm">
            مختبراته ({f.labs.length})
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث عن مختبر…" aria-label="بحث المختبرات" className={`mt-1 ${field}`} />
            <div className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-line p-2">
              {labs.length === 0 && <p className="text-xs text-muted">أضف المختبرات من محطة البيع أولاً.</p>}
              {shownLabs.map((l) => (
                <label key={l.id} className="flex items-center gap-2 py-0.5 text-sm">
                  <input type="checkbox" checked={f.labs.includes(l.id)} aria-label={`مختبر ${l.name}`} onChange={(e) => setF({ ...f, labs: e.target.checked ? [...f.labs, l.id] : f.labs.filter((x) => x !== l.id) })} /> {l.name}
                </label>
              ))}
            </div>
          </div>
          <label className="text-sm">ملاحظات<input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className={`mt-1 ${field}`} /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} aria-label="المندوب فعّال" /> فعّال (غير الفعّال لا يستطيع الدخول)</label>
          {err && <p className="text-xs text-red-600" role="alert">{err}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={save} className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white" data-testid="rep-save"><Plus className="size-4" /> {f.id ? "حفظ" : "إضافة"}</button>
            {f.id && <button type="button" onClick={() => setF(EMPTY)} className="rounded-lg border border-line px-3 py-2 text-sm">إلغاء</button>}
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className={card}>
          <div className="mb-3 font-bold">المندوبون ({reps.length})</div>
          {reps.length === 0 ? <p className="text-sm text-muted">لا مندوبين بعد.</p> : (
            <ul className="flex flex-col gap-2" data-testid="reps-list">
              {reps.map((r) => (
                <li key={r.id} data-rep={r.name} className="flex flex-wrap items-center gap-2 rounded-xl bg-canvas px-3 py-2 text-sm">
                  <b>{r.name}</b>
                  {!r.active && <span className="rounded-full bg-surface px-2 text-[11px] text-muted">موقوف</span>}
                  <span className="text-xs text-muted" dir="ltr">{r.phone}</span>
                  <span className="text-xs">عمولة {r.rate}%</span>
                  <span className="text-xs text-muted">{r.labs.length} مختبر</span>
                  <div className="ms-auto flex gap-1">
                    <button type="button" onClick={async () => setCode({ rep: r, code: await repCode(r) })} className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs" data-testid="rep-code"><KeyRound className="size-3.5" /> رمز الدخول</button>
                    <button type="button" onClick={() => edit(r)} aria-label={`تعديل ${r.name}`} className="rounded-lg border border-line px-2 py-1"><Pencil className="size-3.5" /></button>
                    <button type="button" onClick={() => { if (confirm(`حذف ${r.name}؟`)) { deleteRep(r.id); reload(); } }} aria-label={`حذف ${r.name}`} className="rounded-lg border border-line px-2 py-1 text-red-600"><Trash2 className="size-3.5" /></button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {code && (
          <div className={card} data-testid="rep-code-box">
            <div className="mb-2 font-bold">رمز دخول {code.rep.name} إلى «مندوب»</div>
            {!code.code ? (
              <p className="text-sm text-amber-800">رمز الدخول يحتاج حاسوباً مفعّلاً برمز شركتك (نافذة المندوب تعمل مع الموقع المربوط بالإنترنت).</p>
            ) : (
              <div className="flex flex-wrap items-start gap-4">
                <QrCode text={link(code.code)} className="size-32" />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="mb-2 text-xs text-muted">يفتح المندوب الرابط من هاتفه (أو يمسح الرمز)، أو يكتب الرمز في نافذة «مندوب». بعد أي تعديل هنا اضغط «نشر للمندوبين» في «الطلبات».</p>
                  {isShortCode(code.rep.secret) ? (
                    <div className="rounded-2xl border-2 border-brand bg-brand-light/40 p-4 text-center">
                      <div className="font-mono text-3xl font-extrabold tracking-widest text-brand-dark" dir="ltr" data-testid="rep-code-text">{code.code}</div>
                    </div>
                  ) : (
                    <>
                      <code className="block break-all rounded-lg bg-canvas p-2 text-xs" dir="ltr" data-testid="rep-code-text">{code.code}</code>
                      <p className="mt-1 text-xs text-amber-800">رمز قديم طويل — «رمز جديد» يعطيه رمزاً قصيراً مثل رمز الشركة.</p>
                    </>
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" onClick={() => void navigator.clipboard?.writeText(code.code!)} className="inline-flex items-center gap-1 rounded-lg bg-brand px-2 py-1 text-xs font-semibold text-white"><Copy className="size-3.5" /> نسخ الرمز</button>
                    <button type="button" onClick={() => void navigator.clipboard?.writeText(link(code.code!))} className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs"><Copy className="size-3.5" /> نسخ الرابط</button>
                    <button type="button" onClick={async () => { if (confirm("رمز جديد؟ يتوقف الرمز القديم بعد النشر.")) { renewCode(code.rep.id); reload(); const rep = getReps().find((x) => x.id === code.rep.id)!; setCode({ rep, code: await repCode(rep) }); } }} className="rounded-lg border border-line px-2 py-1 text-xs">رمز جديد</button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
    </div>
  );
}
