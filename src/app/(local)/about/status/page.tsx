"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Activity, Server, KeyRound, HardDrive, DatabaseBackup, RefreshCw, CheckCircle2, AlertTriangle, XCircle, ArrowLeftRight } from "lucide-react";
import { evaluate, licenseContact, licenseSync, cachedEnabled, CONT_SILENCE_DAYS, type LicenseState } from "@/lib/license/client";
import { OfflineStatusLine } from "@/components/local/OfflineReady";
import { getAuto } from "@/lib/local/autoBackup";
import { companySyncOn } from "@/lib/sync/protocol";
import { lastBackupAt } from "@/lib/supply/store";

type Tone = "ok" | "warn" | "bad";
const fmt = (ms: number | null | undefined) => (ms ? new Date(ms).toLocaleDateString("en-CA") : "—");
const DAY = 86_400_000;

function Row({ icon, title, tone, children, testId }: { icon: React.ReactNode; title: string; tone: Tone; children: React.ReactNode; testId: string }) {
  const Mark = tone === "ok" ? CheckCircle2 : tone === "warn" ? AlertTriangle : XCircle;
  const color = tone === "ok" ? "text-green-700" : tone === "warn" ? "text-amber-700" : "text-red-700";
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-card)]" data-testid={testId} data-tone={tone}>
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-light text-brand-dark">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 font-semibold">{title} <Mark className={`size-4 ${color}`} /></div>
        <div className="mt-1 text-sm leading-6 text-muted">{children}</div>
      </div>
    </div>
  );
}

/** «حالة الخدمة»: what works on this device now, what has stopped, and why — and what to do instead. */
export default function ServiceStatusPage() {
  const [server, setServer] = useState<"checking" | "up" | "down">("checking");
  const [lic, setLic] = useState<LicenseState | null>(null);
  const [info, setInfo] = useState<{ now: number; contact: ReturnType<typeof licenseContact>; backupAt: number; backupMode: string; sync: string } | null>(null);
  const check = useCallback(async () => {
    setServer("checking");
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    try { const r = await fetch("/api/license", { cache: "no-store", signal: ctl.signal }); setServer(r.ok ? "up" : "down"); } catch { setServer("down"); }
    clearTimeout(t);
    setLic(await evaluate());
    const a = getAuto();
    setInfo({
      now: Date.now(),
      contact: licenseContact(),
      backupAt: Math.max(a.fullAt, lastBackupAt()),
      backupMode: a.mode,
      sync: licenseSync() && companySyncOn() ? "company" : companySyncOn() ? "hub" : "off",
    });
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data (browser storage, the server) is read once the page is on screen, never while rendering on the server
  useEffect(() => { void check(); }, [check]);

  const now = info?.now ?? 0;
  const licTone: Tone = !lic ? "warn" : lic.kind === "off" || (lic.kind === "ok" && !lic.extended && !info?.contact.keyChanged) ? "ok" : lic.kind === "ok" || lic.kind === "grace" ? "warn" : "bad";
  const licText = !lic ? "…"
    : lic.kind === "off" ? (cachedEnabled() ? "منظومة الرموز متوقفة على هذا الموقع." : "لا يحتاج هذا الموقع رمزاً (النسخة المحلية أو منظومة الرموز متوقفة).")
    : lic.kind === "ok" && lic.extended ? `يعمل بـ«ضمان الاستمرارية» حتى ${fmt(lic.until)} لأن المزوّد لم يردّ منذ ${fmt(info?.contact.at)}. اطلب منه التجديد أو رمز تجديد بلا إنترنت.`
    : lic.kind === "ok" && info?.contact.keyChanged ? "المزوّد غيّر مفتاح التوقيع: أدخل رمز الشركة مرة أخرى مع الإنترنت. الترخيص الحالي يبقى صالحاً حتى تاريخه."
    : lic.kind === "ok" ? `رمز «${lic.lab}» صالح حتى ${fmt(lic.until)} (${Math.max(0, Math.ceil((lic.until - now) / DAY))} يوم). يُتحقق منه على هذا الجهاز بلا إنترنت.`
    : lic.kind === "grace" ? `يعمل بالتفعيل السابق حتى ${fmt(lic.until)} — أدخل رمز الشركة قبل ذلك.`
    : lic.kind === "need" ? "هذا الجهاز لم يُفعَّل بعد."
    : lic.kind === "module_off" ? "الرمز صالح، وبعض المحطات غير مشمولة به."
    : "المحطات مقفلة على هذا الجهاز — افتح أي محطة لترى السبب وطريقة التجديد.";
  const contactAge = info?.contact.at ? Math.floor((now - info.contact.at) / DAY) : null;
  const backupAge = info?.backupAt ? Math.floor((now - info.backupAt) / DAY) : null;

  return (
    <div className="space-y-5" data-testid="service-status">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><Activity className="size-6" /> حالة الخدمة</h1>
          <p className="mt-1 text-sm text-muted">ما يعمل على هذا الجهاز الآن، وما توقف ولماذا، وما البديل.</p>
        </div>
        <button onClick={() => void check()} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-surface"><RefreshCw className={`size-4 ${server === "checking" ? "animate-spin" : ""}`} /> تحقق الآن</button>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Row icon={<Server className="size-5" />} title="موقع المزوّد" tone={server === "up" ? "ok" : server === "checking" ? "warn" : "warn"} testId="status-server">
          {server === "checking" ? "جارٍ التحقق…" : server === "up" ? "متصل ويعمل." : (
            <>لا يردّ الآن{typeof navigator !== "undefined" && !navigator.onLine ? " (لا يوجد إنترنت على هذا الجهاز)" : ""}. <b className="text-ink">المحطات تعمل كالمعتاد</b> من النسخة المحفوظة على هذا الجهاز، وبياناتك عليه.</>
          )}
          {contactAge != null && contactAge >= 1 && <> آخر ردّ موقّع من المزوّد قبل {contactAge} يوم{contactAge >= CONT_SILENCE_DAYS ? " — تواصل معه للتأكد." : "."}</>}
        </Row>
        <Row icon={<KeyRound className="size-5" />} title="ترخيص الجهاز" tone={licTone} testId="status-license">{licText}</Row>
        <Row icon={<HardDrive className="size-5" />} title="العمل بدون إنترنت" tone="ok" testId="status-offline"><OfflineStatusLine /></Row>
        <Row icon={<DatabaseBackup className="size-5" />} title="النسخة الاحتياطية" tone={backupAge == null ? "bad" : backupAge > 7 ? "warn" : "ok"} testId="status-backup">
          {backupAge == null ? "لم تُؤخذ نسخة احتياطية على هذا الجهاز بعد." : `آخر نسخة احتياطية قبل ${backupAge === 0 ? "أقل من يوم" : `${backupAge} يوم`} (${fmt(info?.backupAt)}).`}
          {" "}<Link href="/sync/backup" className="font-semibold text-brand-dark hover:underline">محطة المزامنة ← النسخ الاحتياطي</Link>
        </Row>
        <Row icon={<RefreshCw className="size-5" />} title="المزامنة بين حواسيب الشركة" tone="ok" testId="status-sync">
          {info?.sync === "company" ? "عبر قاعدة بيانات الشركة الخاصة — لا تمر بموقع المزوّد، فتستمر إن توقف."
            : info?.sync === "hub" ? "مشغّلة على هذا الحاسوب. إن توقف الموقع: المزامنة عبر خادم الشبكة المحلية أو بملف."
            : "غير مشغّلة على هذا الحاسوب. البدائل دائماً متاحة: بملف، أو عبر خادم الشبكة المحلية."}
          {" "}<Link href="/sync" className="font-semibold text-brand-dark hover:underline">محطة المزامنة</Link>
        </Row>
        <Row icon={<ArrowLeftRight className="size-5" />} title="النقل إلى نسخة أخرى" tone="ok" testId="status-move">
          إن توقف الموقع نهائياً: شغّل النسخة المحلية على حاسوب الشركة وانقل إليها بيانات هذا الجهاز بنقرة.{" "}
          <Link href="/sync/move" className="font-semibold text-brand-dark hover:underline">النقل إلى نسخة أخرى</Link>
        </Row>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
        <table className="w-full text-sm" data-testid="status-table">
          <thead className="bg-canvas text-xs text-muted"><tr><th className="p-3 text-start">يحتاج موقع المزوّد</th><th className="p-3 text-start">البديل إن توقف</th></tr></thead>
          <tbody className="[&_td]:border-t [&_td]:border-line [&_td]:p-3">
            <tr><td>تفعيل جهاز جديد</td><td>النسخة المحلية (لا تحتاج رمزاً)، أو عنوان المزوّد الجديد</td></tr>
            <tr><td>تجديد الرمز</td><td>«رمز تجديد بلا إنترنت» من المزوّد، أو «ضمان الاستمرارية» إن كان مفعّلاً لرمزك</td></tr>
            <tr><td>المزامنة التلقائية عبر الموقع</td><td>قاعدة بيانات الشركة الخاصة، أو خادم الشبكة المحلية، أو بملف</td></tr>
            <tr><td>رسائل المزوّد ورموز الدخول من المزوّد</td><td>تبقى آخر إعدادات وصلت، ويمكن تغيير رموز الدخول من إعدادات كل محطة</td></tr>
            <tr><td>لوحة الإدارة الكاملة على الإنترنت</td><td>لوحة الإدارة في النسخة المحلية على حاسوب الشركة</td></tr>
          </tbody>
        </table>
        <p className="border-t border-line p-3 text-xs text-muted">كل ما عدا ذلك — البيع والفواتير والحسابات والمخزن والمشتريات والكادر والمندوبون والدليل والطباعة — يعمل على هذا الجهاز دون الموقع.</p>
      </div>
    </div>
  );
}
