"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";
import { field } from "@/components/ui/Modal";
import { LetterDoc, type LetterData, type LetterItem } from "@/components/docs/LetterDoc";
import { GOVERNORATES } from "@/lib/governorates";
import type { AppSettings } from "@/lib/settings-shared";

/** Something to pick for an item line: its name, and its serial number when known. */
export interface ItemPick { label: string; serial?: string | null; unit?: string | null }

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <fieldset className="flex flex-col gap-3 rounded-xl border border-line p-3">
    <legend className="px-1 text-xs font-bold text-muted">{title}</legend>
    {children}
  </fieldset>
);

/**
 * The letter's fields beside a live preview of the printed page. `extended` (the letters station)
 * adds what someone at a checkpoint or a store will ask about, as in Spir-Margin: the validity
 * period, from which governorate to which, the destination and purpose, the bearer's phone, the
 * driver and vehicle, and the items with quantity and serial number.
 */
export function LetterForm({
  s, existing, defaultDate, save, viewBase, recipients = [], materialsList = [], people = [], extended = false, picks = [], defaults, qr = false,
}: {
  s: AppSettings;
  existing: (LetterData & { id: string }) | null;
  defaultDate: string;
  save: (f: FormData) => Promise<{ ok: boolean; id?: string; error?: string }>;
  /** Where a saved letter opens: `${viewBase}/${id}`. */
  viewBase: string;
  /** Suggestions from the other stations: suppliers, stock items, staff (people who collect). */
  recipients?: string[];
  materialsList?: string[];
  people?: string[];
  extended?: boolean;
  /** Items and devices to pick for a line (the sales station's items, the installed devices). */
  picks?: ItemPick[];
  /** A new letter's validity end and starting governorate (the letters station's settings). */
  defaults?: { validTo?: string | null; fromGov?: string };
  qr?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [v, setV] = useState<LetterData>(
    existing ?? {
      letter_no: "", letter_date: defaultDate, recipient: "", authorized_name: "", authorized_id: "", authorized_title: "", materials: "", notes: "",
      ...(extended ? { valid_from: defaultDate, valid_to: defaults?.validTo ?? null, from_gov: defaults?.fromGov || null, items: [] } : {}),
    }
  );
  const [items, setItems] = useState<LetterItem[]>(() => (existing?.items?.length ? existing.items : [{ desc: "", qty: 1, unit: "", serial: "" }]));
  const set = (k: keyof LetterData) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });
  const setItem = (i: number, patch: Partial<LetterItem>) => setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const shownItems = items.filter((x) => x.desc.trim() && Number(x.qty) > 0);

  function submit(fd: FormData) {
    if (extended) fd.set("items", JSON.stringify(shownItems));
    start(async () => {
      const r = await save(fd);
      if (!r.ok || !r.id) return void toast.error(r.error ?? "تعذّر الحفظ");
      toast.success("تم حفظ كتاب التخويل");
      router.push(`${viewBase}/${r.id}`);
    });
  }
  const input = (k: keyof LetterData, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="text-sm font-medium">
      {label}
      <input name={k} value={(v[k] as string | null | undefined) ?? ""} onChange={set(k)} className={`mt-1 ${field}`} {...extra} />
    </label>
  );
  const gov = (k: "from_gov" | "to_gov", label: string) => (
    <label className="text-sm font-medium">
      {label}
      <select name={k} value={v[k] ?? ""} onChange={set(k)} aria-label={label} className={`mt-1 ${field}`}>
        <option value="">—</option>
        {GOVERNORATES.map((g) => <option key={g} value={g}>{g}</option>)}
      </select>
    </label>
  );

  return (
    <div className="grid gap-4 xl:grid-cols-[420px_minmax(0,1fr)]">
      <Card className="h-fit">
        <form action={submit} className="flex flex-col gap-3" data-testid="letter-form">
          {existing && <input type="hidden" name="id" value={existing.id} />}
          <div className="grid grid-cols-2 gap-2">
            {input("letter_no", "العدد", { placeholder: "تلقائي" })}
            {input("letter_date", "التاريخ", { type: "date" })}
          </div>
          <label className="text-sm font-medium">
            الجهة (المذخر / الشركة / السيطرة) *
            <input name="recipient" required value={v.recipient} onChange={set("recipient")} placeholder="مذخر …" list="letter-recipients" className={`mt-1 ${field}`} />
            {recipients.length > 0 && <datalist id="letter-recipients">{recipients.map((r) => <option key={r} value={r} />)}</datalist>}
          </label>

          {extended && (
            <Section title="الطريق والمدة">
              <div className="grid grid-cols-2 gap-2">
                {gov("from_gov", "من محافظة")}
                {gov("to_gov", "إلى محافظة")}
              </div>
              {input("destination", "الوجهة (المختبر / المستشفى)")}
              {input("purpose", "الغرض", { placeholder: "استلام، توصيل، نصب، صيانة، إرجاع…" })}
              <div className="grid grid-cols-2 gap-2">
                {input("valid_from", "صالح من", { type: "date" })}
                {input("valid_to", "صالح لغاية", { type: "date" })}
              </div>
            </Section>
          )}

          <Section title="حامل الكتاب">
            <label className="text-sm font-medium">
              اسم الشخص المخوَّل *
              <input name="authorized_name" required value={v.authorized_name} onChange={set("authorized_name")} list="letter-people" className={`mt-1 ${field}`} />
              {people.length > 0 && <datalist id="letter-people">{people.map((r) => <option key={r} value={r} />)}</datalist>}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {input("authorized_id", "رقم الهوية", { dir: "ltr" })}
              {input("authorized_title", "الصفة / الوظيفة", { placeholder: "مندوب" })}
            </div>
            {extended && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {input("phone", "الهاتف", { dir: "ltr", inputMode: "tel" })}
                  {input("driver", "السائق")}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {input("vehicle", "المركبة")}
                  {input("plate", "رقم اللوحة", { dir: "ltr" })}
                </div>
              </>
            )}
          </Section>

          {extended ? (
            <Section title="المواد والأجهزة">
              {picks.length > 0 && (
                <datalist id="letter-picks">{picks.map((p, i) => <option key={i} value={p.label} />)}</datalist>
              )}
              <ul className="flex flex-col gap-2" data-testid="letter-lines">
                {items.map((it, i) => (
                  <li key={i} className="grid grid-cols-[1fr_4rem_2rem] gap-1.5 rounded-lg bg-canvas p-2">
                    <input value={it.desc} list="letter-picks" aria-label={`المادة ${i + 1}`} placeholder="المادة أو الجهاز" className={field}
                      onChange={(e) => { const p = picks.find((x) => x.label === e.target.value); setItem(i, { desc: e.target.value, ...(p?.serial ? { serial: p.serial } : {}), ...(p?.unit ? { unit: p.unit } : {}) }); }} />
                    <input value={it.qty} inputMode="decimal" aria-label={`الكمية ${i + 1}`} onChange={(e) => setItem(i, { qty: Number(e.target.value) || 0 })} className={`${field} text-center`} />
                    <button type="button" onClick={() => setItems(items.length > 1 ? items.filter((_, j) => j !== i) : [{ desc: "", qty: 1, unit: "", serial: "" }])} aria-label={`حذف السطر ${i + 1}`} className="grid place-items-center rounded-lg text-muted hover:text-red-600"><Trash2 className="size-4" /></button>
                    <input value={it.unit ?? ""} aria-label={`الوحدة ${i + 1}`} placeholder="الوحدة (كت، جهاز…)" onChange={(e) => setItem(i, { unit: e.target.value })} className={`${field} text-xs`} />
                    <input value={it.serial ?? ""} dir="ltr" aria-label={`الرقم التسلسلي ${i + 1}`} placeholder="Serial" onChange={(e) => setItem(i, { serial: e.target.value })} className={`col-span-2 ${field} text-xs`} />
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => setItems([...items, { desc: "", qty: 1, unit: "", serial: "" }])} className="inline-flex w-fit items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs hover:bg-canvas"><Plus className="size-3.5" /> إضافة سطر</button>
            </Section>
          ) : (
            <label className="text-sm font-medium">
              المواد المطلوب استلامها (سطر لكل مادة)
              <textarea name="materials" rows={4} value={v.materials ?? ""} onChange={set("materials")} className={`mt-1 ${field}`} />
              {materialsList.length > 0 && (
                <select value="" onChange={(e) => { const m = e.target.value; if (m) setV({ ...v, materials: [v.materials?.trim(), m].filter(Boolean).join("\n") }); }} aria-label="إضافة مادة من المخزن" className={`mt-1 ${field} text-xs`}>
                  <option value="">+ إضافة مادة من المخزن…</option>
                  {materialsList.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              )}
            </label>
          )}
          <label className="text-sm font-medium">
            ملاحظات إضافية
            <textarea name="notes" rows={2} value={v.notes ?? ""} onChange={set("notes")} className={`mt-1 ${field}`} />
          </label>
          <Button disabled={pending} className="justify-center">{pending ? "جارٍ الحفظ…" : "حفظ وإصدار الكتاب"}</Button>
        </form>
      </Card>
      <div className="overflow-x-auto pb-4">
        <div className="origin-top-right" style={{ zoom: 0.85 }}>
          <LetterDoc s={s} qr={qr} letter={{ ...v, items: extended ? shownItems : undefined, letter_no: v.letter_no || "—", recipient: v.recipient || "…", authorized_name: v.authorized_name || "…" }} />
        </div>
      </div>
    </div>
  );
}
