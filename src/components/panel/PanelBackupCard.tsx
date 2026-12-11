"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, Upload } from "lucide-react";

const btn = "inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas disabled:opacity-60";

/** «نسخة احتياطية للوحة»: the whole panel saved as a file on this computer, and a file brought in
 *  (merged: what the panel lacks is added, nothing it holds is changed). */
export function PanelBackupCard() {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function restore(f: File) {
    setBusy(true);
    try {
      const r = await fetch("/api/panel-backup", { method: "POST", headers: { "content-type": "application/json" }, body: await f.text() });
      const d = (await r.json().catch(() => ({}))) as { ok?: boolean; rows?: number; error?: string };
      if (!d.ok) toast.error(d.error ?? "تعذّر إدخال الملف");
      else { toast.success(`أُضيف ${d.rows ?? 0} سجل من الملف`); router.refresh(); }
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }
  return (
    <div data-testid="panel-backup">
      <div className="mb-1 font-semibold">نسخة احتياطية للوحة</div>
      <p className="mb-3 text-xs leading-relaxed text-muted">
        يُحفظ كل ما في اللوحة (المختبرات والمخزن والمبيعات والحسابات والمستخدمون) في ملف واحد. إدخال ملف يضيف ما ينقص اللوحة ولا يغيّر ما فيها — فيصلح أيضاً لجمع بيانات حاسوبين.
      </p>
      <div className="flex flex-wrap gap-2">
        <a href="/api/panel-backup" download className={btn} data-testid="panel-backup-download"><Download className="size-4" /> حفظ نسخة</a>
        <button type="button" disabled={busy} className={btn} onClick={() => file.current?.click()}><Upload className="size-4" /> إدخال نسخة</button>
        <input ref={file} type="file" accept="application/json,.json" hidden aria-label="ملف النسخة" data-testid="panel-backup-file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void restore(f); }} />
      </div>
    </div>
  );
}
