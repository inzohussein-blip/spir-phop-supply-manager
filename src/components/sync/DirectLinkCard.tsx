"use client";

import { useEffect, useRef, useState } from "react";
import { Link2, CheckCircle2, AlertTriangle, Loader2, RefreshCw, X, Share2 } from "lucide-react";
import { QrCode } from "@/components/station/QrCode";
import { card, btn } from "@/components/sync/parts";
import type { DirectLink, DirectState } from "@/lib/sync/direct";
import type { ImportResult } from "@/lib/local/fileSync";

const FAIL: Record<string, string> = {
  timeout: "لم يُمسح الرمز خلال 5 دقائق — ابدأ من جديد.",
  expired: "انتهت صلاحية الرمز — اطلب من الحاسوب رمزاً جديداً.",
  network: "تعذّر الاتصال المباشر: تأكد أن الجهازين على شبكة الواي فاي نفسها (بعض شبكات الضيوف تمنع اتصال الأجهزة ببعضها).",
  relay: "لا يوجد إنترنت للحظة الربط — جرّب بعد قليل، أو استعمل «إرسال ملف المزامنة» بالأسفل.",
};
const fmt = (r: ImportResult) => (r.ok ? `وصل ${r.added} جديد و${r.updated} معدّل${r.removed ? ` و${r.removed} محذوف` : ""}` : r.error ?? "تعذّر الإدخال");

/**
 * «ربط مباشر»: the computer shows a QR code, the phone scans it with its camera — then the two send
 * each other their records directly on the Wi-Fi, and keep doing so while this page stays open.
 * `joinId`: this device is the phone, opened from the code.
 */
export function DirectLinkCard({ joinId }: { joinId?: string }) {
  const [state, setState] = useState<DirectState>("idle");
  const [why, setWhy] = useState("");
  const [url, setUrl] = useState("");
  const [got, setGot] = useState<ImportResult | null>(null);
  const [sentAt, setSentAt] = useState(0);
  const link = useRef<DirectLink | null>(null);

  async function start(id?: string) {
    link.current?.close();
    setGot(null); setWhy(""); setSentAt(0);
    const m = await import("@/lib/sync/direct");
    const l = new m.DirectLink({
      state: (s, w) => { setState(s); if (w) setWhy(w); },
      received: (r) => setGot(r),
      sent: () => setSentAt(Date.now()),
    });
    link.current = l;
    try {
      if (id) await l.join(id);
      else {
        const pid = m.newPairId();
        setUrl(`${location.origin}/sync/phone#p=${pid}`);
        setState("waiting");
        await l.open(pid);
      }
    } catch { setState("failed"); setWhy("relay"); }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the phone joins as soon as the page is on screen
    if (joinId) void start(joinId);
    return () => link.current?.close();
  }, [joinId]);

  const linked = state === "linked";
  return (
    <div className={card} data-testid="direct-link" data-state={state}>
      <div className="mb-1 flex items-center gap-2 font-semibold"><Link2 className="size-5 text-brand-dark" /> ربط مباشر {joinId ? "بالحاسوب" : "بالموبايل"}</div>
      <p className="mb-3 text-sm text-muted">
        {joinId ? "يتصل هذا الموبايل بالحاسوب مباشرة على الواي فاي، وتتبادل البيانات بينهما." : "الحاسوب يعرض رمزاً، والموبايل يمسحه بالكاميرا: يتصلان مباشرة على شبكة الواي فاي نفسها وتتبادل البيانات بينهما دون أن تمر بالموقع. يحتاج إنترنت للحظة الربط فقط."}
      </p>

      {!joinId && (state === "idle" || state === "closed" || state === "failed") && (
        <button onClick={() => void start()} data-testid="direct-start" className={`${btn} bg-brand text-white hover:bg-brand-dark`}><Link2 className="size-4" /> {state === "idle" ? "بدء الربط" : "ربط من جديد"}</button>
      )}

      {!joinId && state === "waiting" && url && (
        <div className="flex flex-wrap items-center gap-5" data-testid="direct-qr" data-url={url}>
          <QrCode text={url} className="size-52 [image-rendering:pixelated]" />
          <ol className="list-decimal space-y-1.5 ps-5 text-sm">
            <li>افتح كاميرا الموبايل وامسح الرمز.</li>
            <li>افتح الرابط الذي يظهر (في Chrome).</li>
            <li>انتظر لحظة: يتصل الجهازان وتبدأ المزامنة.</li>
            <li className="text-muted">الرمز صالح 5 دقائق ولمرة واحدة.</li>
          </ol>
        </div>
      )}

      {(state === "connecting" || (joinId && state === "idle")) && <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="size-4 animate-spin" /> جارٍ الاتصال…</p>}

      {linked && (
        <div className="rounded-lg bg-brand-light/60 px-3 py-2 text-sm" data-testid="direct-linked">
          <div className="flex items-center gap-2 font-semibold text-brand-dark"><CheckCircle2 className="size-4" /> متصل مباشرة — تبادل الجهازان بياناتهما. بعد تعديلات جديدة امسح الرمز مرة أخرى، أو اضغط «مزامنة الآن» ما دامت الصفحة مفتوحة على الجهازين.</div>
          {got && <div className="mt-1 text-xs" data-testid="direct-received">{fmt(got)}</div>}
          {sentAt > 0 && <div className="mt-0.5 text-xs text-muted">أُرسلت بيانات هذا الجهاز {new Date(sentAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</div>}
          <div className="mt-2 flex gap-2">
            <button onClick={() => void link.current?.send(true)} className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs hover:bg-canvas"><RefreshCw className="size-3.5" /> مزامنة الآن</button>
            <button onClick={() => link.current?.close()} className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs hover:bg-canvas"><X className="size-3.5" /> إنهاء الربط</button>
          </div>
        </div>
      )}

      {state === "closed" && got && <p className="mt-2 text-sm text-muted">انتهى الربط. آخر ما وصل: {fmt(got)}.</p>}
      {state === "failed" && <p className="mt-2 flex items-start gap-1.5 text-sm text-amber-800" data-testid="direct-failed"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> {FAIL[why] ?? "تعذّر الربط — حاول مرة أخرى."}</p>}
    </div>
  );
}

/** «إرسال ملف المزامنة»: no internet and no local copy — the file goes by WhatsApp, Bluetooth or
 *  Nearby Share; the other device opens it in «المزامنة بملف». */
export function ShareSyncFileCard() {
  const [msg, setMsg] = useState("");
  async function share() {
    const fs = await import("@/lib/local/fileSync");
    const f = new File([JSON.stringify(await fs.exportSync())], fs.syncFileName(), { type: "application/json" });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.canShare?.({ files: [f] })) {
      try { await nav.share({ files: [f], title: f.name }); setMsg("أُرسل الملف — افتحه على الجهاز الآخر من «المزامنة بملف» ← «إدخال ملف»."); return; }
      catch (e) { if ((e as Error)?.name === "AbortError") return; }
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    setMsg("نُزّل الملف — أرسله للجهاز الآخر (واتساب أو بلوتوث أو كابل)، وافتحه هناك من «المزامنة بملف» ← «إدخال ملف».");
  }
  return (
    <div className={card} data-testid="share-sync-file">
      <div className="mb-1 font-semibold">بلا إنترنت: إرسال ملف المزامنة</div>
      <p className="mb-3 text-sm text-muted">يصنع ملفاً بكل بيانات هذا الجهاز ويرسله بالواتساب أو البلوتوث، ويُدخل على الجهاز الآخر فتندمج البيانات. كرّرها بالعكس ليصل ما في الجهاز الآخر إلى هنا.</p>
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => void share()} className={`${btn} border border-line hover:bg-canvas`}><Share2 className="size-4" /> إرسال ملف المزامنة</button>
        <a href="/sync/file" className="text-sm font-semibold text-brand-dark hover:underline">إدخال ملف وصل من جهاز آخر</a>
      </div>
      {msg && <p className="mt-2 text-xs text-brand-dark">{msg}</p>}
    </div>
  );
}
