"use client";

import { useEffect, useRef, useState } from "react";
import { DatabaseBackup, FolderOpen, Play, Download, Upload, RotateCcw, CalendarClock, Server } from "lucide-react";
import { getAuto, saveAuto, runBackup, noteFullBackup, chooseFolder, folderSupported, folderNeedsPermission, allowFolder, nextBackupAt, AUTO_EVENT, AUTO_EVERY, type AutoBackup, type AutoMode } from "@/lib/local/autoBackup";
import { exportAll, importAll, backupFileName } from "@/lib/local/fullBackup";

const STATION_SYNC = process.env.NEXT_PUBLIC_STATION_SYNC === "1";

const box = "rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]";
const fmt = (ms: number) => new Date(ms).toLocaleString("en-GB", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

/** «النسخ الاحتياطي» (in «محطة المزامنة»): the full backup of this device (every station + pictures) now,
 *  its automatic schedule (every 3 months by default) with its own options, and the local copy's backup. */
export function BackupWindow() {
  const [a, setA] = useState<AutoBackup | null>(null);
  const [perm, setPerm] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(0);
  const [dbList, setDbList] = useState<{ id: string; at: number; label: string; size: number }[] | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const load = () => { setA(getAuto()); setNowMs(Date.now()); void folderNeedsPermission().then(setPerm); };
    load();
    window.addEventListener(AUTO_EVENT, load);
    return () => window.removeEventListener(AUTO_EVENT, load);
  }, []);
  if (!a) return null;
  const set = (p: Partial<AutoBackup>) => { saveAuto(p); setA(getAuto()); };

  async function now() {
    setBusy(true);
    const err = await runBackup();
    setBusy(false);
    setMsg(err || "تمت النسخة الاحتياطية.");
    void folderNeedsPermission().then(setPerm);
  }
  async function exportFile() {
    const b = await exportAll(true);
    const url = URL.createObjectURL(new Blob([JSON.stringify(b)], { type: "application/json" }));
    const el = document.createElement("a");
    el.href = url; el.download = backupFileName(b.at);
    document.body.appendChild(el); el.click(); el.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    noteFullBackup();
    setMsg("نُزّلت النسخة الكاملة.");
  }
  async function importFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f || !window.confirm("ستُستبدل بيانات كل المحطات الموجودة في الملف ببيانات هذا الجهاز. متابعة؟")) return;
    try {
      const ok = await importAll(JSON.parse(await f.text()));
      setMsg(ok ? "تمت الاستعادة — سيُعاد التحميل." : "الملف ليس نسخة كاملة للمنظومة.");
      if (ok) setTimeout(() => window.location.reload(), 800);
    } catch { setMsg("تعذّرت قراءة الملف."); }
  }
  async function loadDb() {
    try { const m = await import("@/lib/sync/client"); setDbList(await m.listDbBackups()); } catch { setMsg("تعذّر الوصول إلى قاعدة بيانات الشركة."); }
  }
  async function restoreDb(id: string) {
    if (!window.confirm("استعادة هذه النسخة؟ تُستبدل بيانات المحطات على هذا الجهاز.")) return;
    try {
      const m = await import("@/lib/sync/client");
      const json = await m.fetchDbBackup(id);
      const ok = json ? await importAll(JSON.parse(json)) : false;
      setMsg(ok ? "تمت الاستعادة — سيُعاد التحميل." : "تعذّرت الاستعادة.");
      if (ok) setTimeout(() => window.location.reload(), 800);
    } catch { setMsg("تعذّرت الاستعادة."); }
  }

  const modes: [AutoMode, string, boolean][] = [
    ["off", "مطفأ", true],
    ["folder", "مجلد على الحاسوب", folderSupported()],
    ["download", "تنزيل تلقائي", true],
    ["db", "قاعدة بيانات الشركة", STATION_SYNC],
  ];
  const next = nextBackupAt(a);
  return (
    <div className="grid max-w-5xl gap-4 lg:grid-cols-2" data-testid="auto-backup">
      <div className={box}>
        <div className="mb-1 flex items-center gap-2 text-sm font-semibold"><DatabaseBackup className="size-4" /> نسخة كاملة الآن</div>
        <p className="mb-3 text-xs leading-6 text-muted">ملف واحد فيه كل المحطات على هذا الجهاز: البيع، الحسابات، الطلبات أونلاين، الدليل وصوره، المشتريات، الكادر، المندوبون. احفظه في فلاش أو بريدك أو حاسوب آخر.</p>
        <div className="flex flex-wrap gap-2">
          <button onClick={exportFile} data-testid="full-export" className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-dark"><Download className="size-4" /> تنزيل نسخة كاملة</button>
          <button onClick={() => file.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas"><Upload className="size-4" /> استعادة نسخة كاملة</button>
          <input ref={file} type="file" accept="application/json,.json" onChange={importFile} className="hidden" aria-label="ملف النسخة الكاملة" />
        </div>
        {msg && <p className="mt-2 text-xs text-brand-dark" role="status">{msg}</p>}
      </div>

      <div className={box}>
        <div className="mb-1 flex items-center gap-2 text-sm font-semibold"><CalendarClock className="size-4" /> النسخ التلقائي</div>
        <p className="mb-3 text-xs leading-6 text-muted">يعمل ما دامت أي محطة مفتوحة على هذا الجهاز. الافتراضي: ملف يُنزَّل تلقائياً كل 3 أشهر.</p>
        <div className="mb-1 text-xs font-semibold text-muted">أين تُحفظ</div>
        <div className="mb-3 flex flex-wrap gap-1">
          {modes.map(([k, l, ok]) => (
            <button key={k} type="button" disabled={!ok} onClick={() => set({ mode: k, lastError: "" })} data-testid={`auto-${k}`} className={`rounded-lg border px-3 py-1.5 text-xs disabled:opacity-40 ${a.mode === k ? "border-brand bg-brand text-white" : "border-line hover:bg-canvas"}`}>{l}</button>
          ))}
        </div>
        {a.mode !== "off" && (
          <div className="mb-3 grid gap-2 text-xs text-muted sm:grid-cols-2">
            <label className="flex items-center gap-1.5">الجدولة
              <select value={a.everyHours} onChange={(e) => set({ everyHours: Number(e.target.value) })} aria-label="جدولة النسخ" data-testid="auto-every" className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1">
                {(AUTO_EVERY.some(([h]) => h === a.everyHours) ? AUTO_EVERY : [...AUTO_EVERY, [a.everyHours, `كل ${a.everyHours < 24 ? `${a.everyHours} ساعة` : `${Math.round(a.everyHours / 24)} يوم`}`] as [number, string]]).map(([h, l]) => <option key={h} value={h}>{l}</option>)}
              </select>
            </label>
            {a.mode !== "download" && (
              <label className="flex items-center gap-1.5">الاحتفاظ بآخر
                <input type="number" min={1} max={100} defaultValue={a.keep} key={a.keep} onBlur={(e) => set({ keep: Number(e.target.value) })} aria-label="عدد النسخ المحفوظة" className="w-16 rounded-md border border-line bg-surface px-2 py-1 text-center" /> نسخة
              </label>
            )}
            {a.mode !== "db" && (
              <label className="flex items-center gap-1.5 sm:col-span-2"><input type="checkbox" checked={a.images} onChange={(e) => set({ images: e.target.checked })} aria-label="مع صور الدليل" data-testid="auto-images" /> مع صور دليل المنتجات (ملف أكبر)</label>
            )}
            {a.mode === "folder" && (
              <button onClick={async () => { if (await chooseFolder()) { setA(getAuto()); setPerm(false); } }} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 hover:bg-canvas sm:col-span-2"><FolderOpen className="size-3.5" /> {a.folderName ? `المجلد: ${a.folderName}` : "اختيار المجلد"}</button>
            )}
            {a.mode === "folder" && perm && (
              <button onClick={async () => { setPerm(!(await allowFolder())); }} className="rounded-md bg-amber-500 px-2 py-1 font-semibold text-white sm:col-span-2">السماح بالكتابة في المجلد</button>
            )}
          </div>
        )}
        <p className="mb-3 text-xs leading-6 text-muted" data-testid="auto-when">
          آخر نسخة تلقائية: <b>{a.lastAt ? fmt(a.lastAt) : "لم تُعمل بعد"}</b>
          {next && nowMs > 0 && <> · التالية: <b>{next <= nowMs ? "الآن (عند فتح أي محطة)" : fmt(next)}</b></>}
          {a.lastError && <span className="ms-1 font-medium text-red-600">— {a.lastError}</span>}
        </p>
        <div className="flex flex-wrap gap-2">
          {a.mode !== "off" && <button disabled={busy} onClick={now} className="inline-flex items-center gap-1.5 rounded-lg border border-brand px-3 py-2 text-sm font-semibold text-brand-dark hover:bg-brand-light"><Play className="size-4" /> نسخ الآن</button>}
          {a.mode === "db" && <button onClick={loadDb} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas"><RotateCcw className="size-4" /> النسخ في القاعدة</button>}
        </div>
        {dbList && (
          <ul className="mt-3 flex max-h-56 flex-col gap-1 overflow-y-auto text-xs">
            {dbList.length === 0 && <li className="text-muted">لا نسخ في القاعدة بعد.</li>}
            {dbList.map((b) => (
              <li key={b.id} className="flex items-center gap-2 rounded-lg bg-canvas px-2 py-1">
                <span className="flex-1">{fmt(b.at)} · {Math.max(1, Math.round(b.size / 1024))} KB</span>
                <button onClick={() => restoreDb(b.id)} className="rounded-md border border-line px-2 py-0.5 hover:bg-surface">استعادة</button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={`${box} lg:col-span-2`} data-testid="local-copy-backup">
        <div className="mb-1 flex items-center gap-2 text-sm font-semibold"><Server className="size-4" /> النسخة المحلية على حاسوب الشركة</div>
        <p className="text-xs leading-6 text-muted">
          إن كانت الشركة تشغّل النسخة المحلية (<span dir="ltr" className="font-mono">scripts\start-local.bat</span>)، فقاعدة لوحة الإدارة المحلية ومفاتيحها تُفحص وتُنسخ تلقائياً عند كل تشغيل
          إلى مجلد <span dir="ltr" className="font-mono">backups</span> بجانبها (آخر 10 نسخ). وإن تلفت القاعدة (انقطاع الكهرباء مثلاً) تُستعاد آخر نسخة سليمة تلقائياً عند التشغيل التالي. ويمكن نسخها يدوياً في أي وقت بـ <span dir="ltr" className="font-mono">scripts\backup-local.bat</span>.
          انقل ذلك المجلد إلى فلاش أو حاسوب آخر من حين لآخر.
        </p>
      </div>
    </div>
  );
}
