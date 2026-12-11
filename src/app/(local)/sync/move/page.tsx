"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, Download, Send, Inbox, CheckCircle2, AlertTriangle, Loader2, Upload } from "lucide-react";
import { exportAll, importAll, backupFileName } from "@/lib/local/fullBackup";
import { noteFullBackup } from "@/lib/local/autoBackup";
import { bringIn, moveTarget, receiveMove, startMove, type Arrived, type MoveStep } from "@/lib/local/move";
import { card, btn } from "@/components/sync/parts";
import { PageHead } from "@/components/sync/ui";

const STEP: Record<MoveStep, string> = {
  opening: "فُتحت النسخة الأخرى في نافذة جديدة…",
  waiting: "النسخة الأخرى جاهزة — تُجهَّز البيانات…",
  sent: "أُرسلت البيانات — اضغط «إدخال البيانات» في النافذة الجديدة.",
  done: "تم النقل: بيانات هذا الجهاز صارت في النسخة الأخرى.",
  refused: "لم تُدخل البيانات في النسخة الأخرى (أُلغي هناك).",
  blocked: "المتصفح منع فتح النافذة — اسمح بالنوافذ المنبثقة لهذا الموقع ثم أعد المحاولة.",
  timeout: "لم تردّ النسخة الأخرى. تأكد أن العنوان صحيح وأنها تعمل (وإن طلبت رمز الشركة ففعّلها أولاً)، ثم أعد المحاولة — أو استعمل الملف بالأسفل.",
};

/** «النقل إلى نسخة أخرى»: this device's data to the company's local copy or a new address, in one click (or by file). */
export default function SyncMovePage() {
  const [receiving, setReceiving] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data (browser storage, address bar, media) is read once the page is on screen, never while rendering on the server
    setReceiving(new URLSearchParams(location.search).get("receive") === "1" && !!window.opener);
  }, []);
  return receiving ? <Receive /> : <Sender />;
}

function Sender() {
  const [target, setTarget] = useState("http://localhost:3000");
  const [step, setStep] = useState<MoveStep | null>(null);
  const [msg, setMsg] = useState("");
  const stop = useRef<() => void>(() => {});
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the address bar is read once the page is on screen, never while rendering on the server
  useEffect(() => { setMounted(true); return () => stop.current(); }, []);
  const origin = mounted ? moveTarget(target) : null;
  const busy = step === "opening" || step === "waiting" || step === "sent";
  const good = step === "done";
  const bad = step === "refused" || step === "blocked" || step === "timeout";
  return (
    <div className="space-y-5" data-testid="move-page">
      <PageHead icon={<ArrowLeftRight />} title="النقل إلى نسخة أخرى" sub="بيانات هذا الجهاز كلها إلى النسخة المحلية للشركة أو إلى عنوان جديد للموقع" />
      <div className={card}>
        <p className="text-sm leading-7 text-muted">
          بيانات المتصفح مربوطة بعنوان الموقع، فالعنوان الجديد يبدأ فارغاً. اكتب عنوان النسخة الأخرى ثم «نقل الآن»: تُفتح في نافذة جديدة
          وتصلها بيانات كل المحطات مع الصور، ولا تُدخل إلا بعد موافقتك هناك. بيانات هذا الجهاز تبقى كما هي.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input value={target} onChange={(e) => { setTarget(e.target.value); setStep(null); }} dir="ltr" aria-label="عنوان النسخة الأخرى" data-testid="move-target"
            className="w-full max-w-sm rounded-lg border border-line bg-surface px-3 py-2.5 font-mono text-sm outline-none focus:border-brand" />
          <button disabled={!origin || busy} data-testid="move-start"
            onClick={() => { stop.current(); stop.current = startMove(origin!, setStep); }}
            className={`${btn} bg-brand text-white hover:bg-brand-dark disabled:opacity-50`}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} نقل الآن
          </button>
        </div>
        {mounted && !origin && target.trim() && <p className="mt-2 text-xs text-amber-700">اكتب عنواناً آخر غير هذا الموقع، مثل http://localhost:3000</p>}
        {step && (
          <p data-testid="move-step" className={`mt-3 flex items-start gap-1.5 text-sm ${good ? "text-green-700" : bad ? "text-amber-700" : "text-muted"}`}>
            {good ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : bad ? <AlertTriangle className="mt-0.5 size-4 shrink-0" /> : null}{STEP[step]}
          </p>
        )}
      </div>
      <div className={card}>
        <div className="mb-1 font-semibold">أو بملف</div>
        <p className="mb-3 text-sm text-muted">نزّل نسخة كاملة هنا، ثم افتح النسخة الأخرى ← «محطة المزامنة» ← «النقل إلى نسخة أخرى» ← «إدخال ملف».</p>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={async () => {
            const b = await exportAll(true);
            const url = URL.createObjectURL(new Blob([JSON.stringify(b)], { type: "application/json" }));
            const a = document.createElement("a"); a.href = url; a.download = backupFileName(b.at);
            document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
            noteFullBackup(); setMsg("نُزّلت النسخة الكاملة.");
          }} className={`${btn} border border-line hover:bg-canvas`}><Download className="size-4" /> تنزيل نسخة كاملة</button>
          <label className={`${btn} cursor-pointer border border-line hover:bg-canvas`}>
            <Upload className="size-4" /> إدخال ملف
            <input type="file" accept="application/json,.json" className="hidden" aria-label="ملف النسخة الكاملة" onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = "";
              if (!f || !window.confirm("تُستبدل بيانات المحطات على هذا الجهاز بما في الملف. متابعة؟")) return;
              try {
                const ok = await importAll(JSON.parse(await f.text()));
                setMsg(ok ? "أُدخلت البيانات — سيُعاد التحميل." : "الملف ليس نسخة كاملة للمنظومة.");
                if (ok) setTimeout(() => location.reload(), 800);
              } catch { setMsg("تعذّرت قراءة الملف."); }
            }} />
          </label>
          {msg && <span className="text-xs text-brand-dark">{msg}</span>}
        </div>
        <p className="mt-3 text-xs text-muted">ترخيص الجهاز لا يُنقل: إن كانت منظومة الرموز تعمل على العنوان الآخر فيُطلب فيه رمز الشركة. النسخة المحلية لا تطلبه.</p>
      </div>
    </div>
  );
}

function Receive() {
  const [got, setGot] = useState<Arrived | null>(null);
  const [state, setState] = useState<"wait" | "saving" | "done" | "no">("wait");
  useEffect(() => receiveMove(setGot), []);
  return (
    <div className="space-y-5" data-testid="move-receive">
      <PageHead icon={<Inbox />} title="استلام بيانات من نسخة أخرى" sub="تُدخل هنا فقط بعد موافقتك" />
      <div className={card}>
        {!got ? (
          <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="size-4 animate-spin" /> بانتظار البيانات من النافذة الأخرى…</p>
        ) : state === "done" ? (
          <p className="flex items-center gap-2 text-sm text-green-700" data-testid="move-received"><CheckCircle2 className="size-4" /> أُدخلت البيانات. يمكنك إغلاق النافذة الأخرى والعمل من هنا.</p>
        ) : state === "no" ? (
          <p className="text-sm text-muted">لم تُدخل البيانات.</p>
        ) : (
          <>
            <p className="text-sm leading-7" data-testid="move-arrived">
              وصلت بيانات من <b dir="ltr" className="font-mono">{got.from}</b> ({got.records} مجموعة بيانات{got.backup.images?.length ? ` و${got.backup.images.length} صورة` : ""}، بتاريخ <span dir="ltr">{new Date(got.backup.at).toLocaleString("en-GB")}</span>).
            </p>
            <p className="mt-1 text-sm text-amber-700">تحلّ محل بيانات المحطات الموجودة على هذا العنوان. لا تُدخلها إلا إذا كنت أنت من بدأ النقل.</p>
            <div className="mt-4 flex gap-2">
              <button data-testid="move-accept" disabled={state === "saving"} onClick={async () => { setState("saving"); const ok = await bringIn(got.backup); got.reply(ok); setState(ok ? "done" : "no"); }}
                className={`${btn} bg-brand text-white hover:bg-brand-dark disabled:opacity-60`}>إدخال البيانات</button>
              <button onClick={() => { got.reply(false); setState("no"); }} className={`${btn} border border-line hover:bg-canvas`}>إلغاء</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
