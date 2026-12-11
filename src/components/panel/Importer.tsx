"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { readSheet } from "@/lib/sheetRead";
import { xlsx } from "@/lib/xlsx";
import { existingNames, importRows, type ImportKind, type ImportRow } from "@/app/actions/importer";

type Field = keyof ImportRow;
const FIELDS: Record<ImportKind, { key: Field; label: string; names: string[] }[]> = {
  items: [
    { key: "name", label: "اسم المادة", names: ["اسم المادة", "المادة", "الاسم", "name", "item", "kit"] },
    { key: "device", label: "الجهاز", names: ["الجهاز", "جهاز", "device", "analyzer", "analyser"] },
    { key: "price", label: "السعر", names: ["السعر", "سعر البيع", "price", "sale price"] },
    { key: "cost", label: "الكلفة", names: ["الكلفة", "التكلفة", "كلفة", "cost"] },
    { key: "quantity", label: "الكمية", names: ["الكمية", "الرصيد", "quantity", "qty", "stock"] },
    { key: "discount", label: "الخصم %", names: ["الخصم", "خصم", "discount"] },
    { key: "min", label: "الحد الأدنى", names: ["الحد الأدنى", "حد الطلب", "min", "reorder"] },
    { key: "unit", label: "الوحدة", names: ["الوحدة", "unit"] },
  ],
  labs: [
    { key: "name", label: "اسم المختبر", names: ["اسم المختبر", "المختبر", "الاسم", "name", "lab"] },
    { key: "phone", label: "الهاتف", names: ["الهاتف", "رقم الهاتف", "الموبايل", "phone", "mobile", "tel"] },
    { key: "city", label: "العنوان", names: ["العنوان", "المدينة", "المحافظة", "city"] },
    { key: "address", label: "تفاصيل العنوان", names: ["تفاصيل العنوان", "address"] },
    { key: "owner", label: "المسؤول", names: ["المسؤول", "صاحب المختبر", "owner", "contact"] },
    { key: "notes", label: "ملاحظات", names: ["ملاحظات", "notes"] },
  ],
};
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** «الاستيراد من Excel»: a file in, its columns matched, a preview (new / already there / no name),
 *  then saved all at once. */
export function Importer() {
  const [kind, setKind] = useState<ImportKind>("items");
  const [rows, setRows] = useState<string[][]>([]);
  const [map, setMap] = useState<Partial<Record<Field, number>>>({});
  const [have, setHave] = useState<Set<string>>(new Set());
  const [update, setUpdate] = useState(false);
  const [fileName, setFileName] = useState("");
  const [pending, start] = useTransition();
  const [done, setDone] = useState("");
  const fields = FIELDS[kind];
  const head = rows[0] ?? [];

  function guess(h: string[], k: ImportKind) {
    const m: Partial<Record<Field, number>> = {};
    for (const f of FIELDS[k]) { const i = h.findIndex((c) => f.names.some((n) => norm(c) === norm(n))); if (i >= 0) m[f.key] = i; }
    for (const f of FIELDS[k]) if (m[f.key] == null) { const i = h.findIndex((c) => f.names.some((n) => norm(c).includes(norm(n)))); if (i >= 0 && !Object.values(m).includes(i)) m[f.key] = i; }
    return m;
  }
  async function load(file: File, k = kind) {
    setDone("");
    try {
      const r = await readSheet(file);
      if (r.length < 2) return void toast.error("الملف بلا صفوف بعد العناوين");
      setFileName(file.name); setRows(r); setMap(guess(r[0], k));
      setHave(new Set(await existingNames(k)));
    } catch { toast.error("تعذّر قراءة الملف — احفظه بصيغة xlsx أو csv"); }
  }
  async function switchKind(k: ImportKind) {
    setKind(k); setDone("");
    if (rows.length) { setMap(guess(rows[0], k)); setHave(new Set(await existingNames(k))); }
  }
  const data: (ImportRow & { _state: "new" | "have" | "bad" })[] = useMemo(() => rows.slice(1).map((r) => {
    const o = {} as ImportRow;
    for (const f of fields) { const i = map[f.key]; if (i != null) o[f.key] = r[i] ?? ""; }
    const key = kind === "labs" ? norm(o.name ?? "") : `${norm(o.name ?? "")}|${norm(o.device ?? "")}`;
    return { ...o, _state: !o.name?.trim() ? "bad" : have.has(key) ? "have" : "new" };
  }), [rows, map, fields, kind, have]);
  const count = (s: string) => data.filter((d) => d._state === s).length;

  function template() {
    const rowsT = kind === "items" ? [fields.map((f) => f.label), ["Glucose Kit", "Mindray BS-240", 25000, 18000, 10, 0, 3, "كت"]] : [fields.map((f) => f.label), ["مختبر النور", "07701234567", "بغداد", "الكرادة", "د. أحمد", ""]];
    const blob = new Blob([xlsx([{ name: kind === "items" ? "المواد" : "المختبرات", rows: rowsT }]) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${kind === "items" ? "items" : "labs"}-template.xlsx`; a.click(); URL.revokeObjectURL(a.href);
  }

  return (
    <div data-testid="importer">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(["items", "labs"] as ImportKind[]).map((k) => (
          <button key={k} type="button" onClick={() => switchKind(k)} data-testid={`import-kind-${k}`} className={`rounded-full border px-4 py-1.5 text-sm ${kind === k ? "border-brand bg-brand text-white" : "border-line hover:bg-canvas"}`}>{k === "items" ? "المواد والأسعار" : "المختبرات"}</button>
        ))}
        <button type="button" onClick={template} className="ms-auto inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-canvas"><Download className="size-4" /> نموذج فارغ</button>
      </div>
      <label className="mb-4 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line bg-canvas/50 px-4 py-8 text-center hover:border-brand">
        <FileSpreadsheet className="size-8 text-muted" />
        <span className="text-sm font-semibold">{fileName || "اختر ملف Excel (xlsx) أو CSV"}</span>
        <span className="text-xs text-muted">الصف الأول عناوين الأعمدة — تُطابَق تلقائياً ويمكنك تغييرها</span>
        <input type="file" accept=".xlsx,.csv,.txt" className="hidden" data-testid="import-file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ""; }} />
      </label>

      {rows.length > 1 && (
        <>
          <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {fields.map((f) => (
              <label key={f.key} className="text-xs text-muted">{f.label}{f.key === "name" && " *"}
                <select value={map[f.key] ?? ""} onChange={(e) => setMap((m) => ({ ...m, [f.key]: e.target.value === "" ? undefined : Number(e.target.value) }))} aria-label={`عمود ${f.label}`} className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-sm">
                  <option value="">— لا شيء —</option>{head.map((h, i) => <option key={i} value={i}>{h || `عمود ${i + 1}`}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div className="mb-2 flex flex-wrap items-center gap-3 text-sm" data-testid="import-summary">
            <span>جديد: <b data-testid="import-new">{count("new")}</b></span>
            <span>موجود: <b data-testid="import-have">{count("have")}</b></span>
            <span className="text-red-600">بلا اسم: <b>{count("bad")}</b></span>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={update} onChange={(e) => setUpdate(e.target.checked)} aria-label="تحديث الموجود" /> تحديث الموجود {kind === "items" ? "(السعر والكلفة والخصم — لا الكمية)" : "(الهاتف والعنوان)"}</label>
          </div>
          <div className="data-table mb-3 max-h-96 overflow-auto rounded-xl border border-line">
            <table className="text-sm" data-testid="import-preview">
              <thead><tr><th>#</th>{fields.filter((f) => map[f.key] != null).map((f) => <th key={f.key}>{f.label}</th>)}<th>الحالة</th></tr></thead>
              <tbody>
                {data.slice(0, 500).map((d, i) => (
                  <tr key={i} data-state={d._state} className={d._state === "bad" ? "bg-red-50" : d._state === "have" ? "bg-amber-50/50" : ""}>
                    <td className="text-muted">{i + 1}</td>
                    {fields.filter((f) => map[f.key] != null).map((f) => <td key={f.key}>{d[f.key]}</td>)}
                    <td className="text-xs">{d._state === "new" ? "جديد" : d._state === "have" ? (update ? "يُحدَّث" : "يُتخطّى") : "بلا اسم — يُتخطّى"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {map.name == null ? <p className="text-sm text-red-600">اختر عمود الاسم.</p> : (
            <button type="button" disabled={pending || (!count("new") && !(update && count("have")))} data-testid="import-save" className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              onClick={() => start(async () => {
                const r = await importRows(kind, data.filter((d) => d._state !== "bad").map(({ _state, ...x }) => { void _state; return x; }), update);
                if (!r.ok) return void toast.error(r.error ?? "تعذّر الاستيراد");
                const msg = `أُضيف ${r.added}، حُدّث ${r.updated}، تُخطّي ${r.skipped}`;
                setDone(msg); toast.success(msg); setRows([]); setFileName("");
              })}>
              <Upload className="size-4" /> استيراد {count("new") + (update ? count("have") : 0)} صفاً
            </button>
          )}
        </>
      )}
      {done && <p className="mt-3 rounded-lg bg-teal-50 px-3 py-2 text-sm text-brand-dark" data-testid="import-done">{done}</p>}
    </div>
  );
}
