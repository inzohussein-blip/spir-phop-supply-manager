"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Archive, Download, RotateCcw, Undo2, Upload } from "lucide-react";
import { importStation, type StationData } from "@/app/actions/stationLink";
import { restoreSnapshot, setAutoBackup, snapshotNow, undoHistory } from "@/app/actions/history";

const ghost = "inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-canvas disabled:opacity-50";
const K = { labs: "station.labs.v1", devices: "station.devices.v1", items: "station.items.v1", sales: "station.sales.v1", payments: "station.payments.v1" } as const;

/** A station's backup («spir-supply-station»), a full backup («spir-supply-full») or a sync file
 *  («spir-sync») → the station's labs, devices, items, invoices and receipts. */
function parseStation(x: unknown): StationData | null {
  const o = x as { app?: string; data?: Record<string, string>; colls?: Record<string, Record<string, { d?: unknown; del?: 1 }>> };
  const list = (k: string): never[] => {
    if (o?.app === "spir-sync") return Object.values(o.colls?.[k] ?? {}).filter((e) => !e.del && e.d).map((e) => e.d) as never[];
    try { const v = JSON.parse(o?.data?.[k] ?? "[]"); return Array.isArray(v) ? v as never[] : []; } catch { return []; }
  };
  if (!o || !["spir-supply-station", "spir-supply-full", "spir-sync"].includes(String(o.app))) return null;
  return { labs: list(K.labs), devices: list(K.devices), items: list(K.items), sales: list(K.sales), payments: list(K.payments) };
}

export function StationImport() {
  const router = useRouter();
  const [data, setData] = useState<StationData | null>(null);
  const [name, setName] = useState("");
  const [opts, setOpts] = useState({ labs: true, items: true, sales: true });
  const [pending, start] = useTransition();
  const [done, setDone] = useState("");
  const live = data?.sales.filter((s) => s.status === "done" && !s.deleted_at) ?? [];
  return (
    <div data-testid="station-import">
      <label className="mb-3 flex cursor-pointer items-center gap-2 rounded-xl border-2 border-dashed border-line px-4 py-5 text-sm hover:border-brand">
        <Upload className="size-5 text-muted" /> <span className="font-semibold">{name || "اختر ملف محطة البيع (نسخة احتياطية أو ملف مزامنة)"}</span>
        <input type="file" accept="application/json,.json" className="hidden" data-testid="station-file" onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = ""; setDone("");
          if (!f) return;
          try { const d = parseStation(JSON.parse(await f.text())); if (!d) return void toast.error("الملف ليس من محطة البيع"); setData(d); setName(f.name); } catch { toast.error("تعذّرت قراءة الملف"); }
        }} />
      </label>
      {data && (
        <div className="grid gap-3">
          <div className="flex flex-wrap gap-4 text-sm" data-testid="station-summary">
            <span>المختبرات: <b>{data.labs.length}</b></span><span>المواد: <b>{data.items.length}</b></span>
            <span>الفواتير: <b data-testid="station-sales">{live.length}</b></span><span>سندات القبض: <b>{data.payments.length}</b></span>
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={opts.labs} onChange={(e) => setOpts({ ...opts, labs: e.target.checked })} /> المختبرات الجديدة</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={opts.items} onChange={(e) => setOpts({ ...opts, items: e.target.checked })} /> المواد الجديدة (بلا رصيد)</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={opts.sales} onChange={(e) => setOpts({ ...opts, sales: e.target.checked })} /> الفواتير وسندات القبض</label>
          </div>
          <p className="text-xs text-muted">ما أُدخل من قبل لا يتكرر. الفواتير تدخل سجلاً وحسابات للمختبرات، ولا تُنقص مخزن اللوحة.</p>
          <div><button type="button" disabled={pending} className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" data-testid="station-import-save"
            onClick={() => start(async () => {
              const r = await importStation(data, opts);
              if (!r.ok) return void toast.error(r.error ?? "تعذّر");
              const m = `أُضيف: ${r.labs} مختبر، ${r.items} مادة، ${r.sales} فاتورة، ${r.payments} سند قبض${r.skipped ? ` — ${r.skipped} موجود من قبل` : ""}`;
              setDone(m); toast.success(m); router.refresh();
            })}>إدخال إلى اللوحة</button></div>
          {done && <p className="rounded-lg bg-teal-50 px-3 py-2 text-sm text-brand-dark" data-testid="station-import-done">{done}</p>}
        </div>
      )}
    </div>
  );
}

export function UndoButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} className={ghost} data-testid="undo"
      onClick={() => { if (window.confirm("التراجع عن هذا التعديل؟")) start(async () => { const r = await undoHistory(id); if (!r.ok) toast.error(r.error ?? "تعذّر"); else toast.success(r.msg ?? "تم"); router.refresh(); }); }}>
      <Undo2 className="size-4" /> تراجع
    </button>
  );
}

/** Settings → the automatic backups kept in the panel: the schedule, «نسخة الآن», download, bring back. */
export function SnapshotsCard({ hours, keep, list }: { hours: number; keep: number; list: { id: string; at: string; kind: string; rows: number; bytes: number }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [h, setH] = useState(String(hours));
  const [k, setK] = useState(String(keep));
  const run = (fn: () => Promise<{ ok: boolean; error?: string; msg?: string }>) => start(async () => { const r = await fn(); if (!r.ok) toast.error(r.error ?? "تعذّر"); else toast.success(r.msg ?? "حُفظ"); router.refresh(); });
  return (
    <div data-testid="snapshots">
      <div className="mb-1 font-semibold">النسخ التلقائي داخل اللوحة</div>
      <p className="mb-3 text-xs leading-relaxed text-muted">تحفظ اللوحة نسخة كاملة مضغوطة من نفسها كل بضع ساعات أثناء استخدامها، وتُبقي آخر عدد منها. تُنزَّل أي نسخة ملفاً، أو تُستعاد بالدمج (يُضاف ما ينقص ولا يتغيّر ما هو موجود).</p>
      <div className="mb-3 flex flex-wrap items-end gap-2 text-sm">
        <label className="text-xs text-muted">كل
          <select value={h} onChange={(e) => setH(e.target.value)} aria-label="النسخ التلقائي كل" className="ms-1 rounded-lg border border-line bg-surface px-2 py-1">
            {[0, 6, 12, 24, 48, 168].map((x) => <option key={x} value={x}>{x === 0 ? "متوقف" : x === 168 ? "أسبوع" : `${x} ساعة`}</option>)}
          </select>
        </label>
        <label className="text-xs text-muted">والإبقاء على آخر
          <select value={k} onChange={(e) => setK(e.target.value)} aria-label="عدد النسخ المحفوظة" className="ms-1 rounded-lg border border-line bg-surface px-2 py-1">
            {[3, 5, 7, 14, 30].map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        <button type="button" disabled={pending} className={ghost} onClick={() => run(() => setAutoBackup(Number(h), Number(k)))}>حفظ</button>
        <button type="button" disabled={pending} className={`${ghost} ms-auto`} data-testid="snapshot-now" onClick={() => run(snapshotNow)}><Archive className="size-4" /> نسخة الآن</button>
      </div>
      {list.length === 0 ? <p className="text-xs text-muted">لا نسخ بعد.</p> : (
        <ul className="divide-y divide-line rounded-xl border border-line text-sm" data-testid="snapshot-list">
          {list.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2" data-snapshot={s.kind} data-id={s.id}>
              <span className="tabular-nums" dir="ltr">{s.at.slice(0, 16).replace("T", " ")}</span>
              <span className="text-xs text-muted">{s.kind === "auto" ? "تلقائية" : "يدوية"} · {s.rows.toLocaleString("en-US")} سجل · {Math.ceil(s.bytes / 1024)} KB</span>
              <a href={`/api/panel-backup?snap=${s.id}`} download className={`${ghost} ms-auto`}><Download className="size-4" /> تنزيل</a>
              <button type="button" disabled={pending} className={ghost} onClick={() => { if (window.confirm("دمج هذه النسخة في اللوحة؟ يُضاف ما ينقص فقط.")) run(() => restoreSnapshot(s.id)); }}><RotateCcw className="size-4" /> استعادة</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
