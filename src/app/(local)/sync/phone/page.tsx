"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Smartphone, CheckCircle2, AlertTriangle, Loader2, Wifi, RefreshCw } from "lucide-react";
import { QrCode } from "@/components/station/QrCode";
import { DirectLinkCard, ShareSyncFileCard } from "@/components/sync/DirectLinkCard";
import { card, btn } from "@/components/sync/parts";
import { PageHead } from "@/components/sync/ui";
import { companySyncOn } from "@/lib/sync/protocol";
import type { SyncStatus } from "@/lib/sync/client";

type Info = { hub: boolean; addresses?: string[]; port?: string };
const isLocalHost = (h: string) => h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";

/** Join this device to the company's network hub with its key, sync switched on. */
async function join(key: string) {
  const m = await import("@/lib/sync/client");
  if (m.hubKey() !== key) await m.setHubKey(key);
  if (!companySyncOn()) {
    await m.setCompanySync(true);
    const md = await import("@/lib/sync/media"); await md.backfillMedia(); await md.applyMedia();
  } else await m.syncNow();
}

/**
 * «مزامنة الموبايل»: the phone and the company's computer kept in step on the office Wi-Fi, no internet.
 * On the computer that runs the local copy: a QR code (its address and its network key) — the phone
 * scans it, opens the copy and is joined at once. On the phone (opened from that code): joined and
 * syncing, with its state. Everything else (the key, the address, «المزامنة التلقائية») is done here.
 */
export default function SyncPhonePage() {
  const [info, setInfo] = useState<Info | null>(null);
  const [mode, setMode] = useState<"computer" | "phone" | "direct" | null>(null);
  const [pair, setPair] = useState("");
  const [key, setKey] = useState("");
  const [typed, setTyped] = useState("");
  const [addr, setAddr] = useState("");
  const [st, setSt] = useState<SyncStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [here, setHere] = useState("3000");

  useEffect(() => {
    let alive = true;
    let off = () => {};
    (async () => {
      const m = await import("@/lib/sync/client");
      const upd = () => alive && setSt({ ...m.syncStatus() });
      window.addEventListener(m.SYNC_EVENT, upd);
      off = () => window.removeEventListener(m.SYNC_EVENT, upd);
      upd();
      // Opened from the computer's «ربط مباشر» code: this device joins the direct link.
      const p = new URLSearchParams(location.hash.slice(1)).get("p") ?? "";
      if (p) {
        history.replaceState(null, "", location.pathname);
        if (alive) { setPair(p); setMode("direct"); }
        return;
      }
      // Opened from the computer's office-network code: the key is in the address (after #, never sent to a server).
      const k = new URLSearchParams(location.hash.slice(1)).get("k") ?? "";
      if (k) {
        history.replaceState(null, "", location.pathname);
        if (alive) { setMode("phone"); setKey(k); }
        await join(k);
        return;
      }
      const d: Info = await fetch("/api/company-sync", { cache: "no-store" }).then((r) => r.json()).catch(() => ({ hub: false }));
      if (!alive) return;
      setInfo(d);
      setHere(location.port || "3000");
      setMode("computer");
      setKey(m.hubKey());
      // The address the phone opens: the one this page was opened with, unless it is this computer's own name.
      setAddr(isLocalHost(location.hostname) ? (d.addresses?.[0] ?? "") : location.hostname);
    })();
    return () => { alive = false; off(); };
  }, []);

  const state = st?.state ?? "off";
  const synced = companySyncOn() && state === "ok";
  const port = info?.port || here;
  const url = addr && key ? `http://${addr}:${port}/sync/phone#k=${encodeURIComponent(key)}` : "";
  const Status = (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-canvas px-3 py-2 text-sm" data-testid="phone-sync-state" data-state={companySyncOn() ? state : "off"}>
      {synced ? <CheckCircle2 className="size-4 text-brand-dark" /> : st?.error ? <AlertTriangle className="size-4 text-amber-700" /> : <Loader2 className="size-4 animate-spin text-muted" />}
      <span className={synced ? "font-semibold text-brand-dark" : st?.error ? "text-amber-800" : "text-muted"}>
        {!companySyncOn() ? "المزامنة غير مشغّلة على هذا الجهاز بعد." : synced ? "متصل ومتزامن — كل تعديل يصل للجهاز الآخر خلال ثوانٍ." : st?.error === "bad_hub_key" ? "المفتاح غير صحيح — امسح الرمز من جديد." : st?.error ? "تعذّر الوصول إلى الحاسوب — تأكد أنهما على شبكة الواي فاي نفسها وأن النسخة المحلية تعمل." : "جارٍ الاتصال…"}
      </span>
      {st?.lastSync ? <span className="text-xs text-muted">آخر مزامنة: {new Date(st.lastSync).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span> : null}
    </div>
  );

  return (
    <div className="space-y-5" data-testid="sync-phone">
      <PageHead icon={<Smartphone />} title="مزامنة الموبايل" sub="الموبايل وحاسوب الشركة على شبكة الواي فاي نفسها" />

      {mode === "direct" && <DirectLinkCard joinId={pair} />}
      {mode === "computer" && <DirectLinkCard />}

      {mode === null && <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="size-4 animate-spin" /> لحظة…</p>}

      {mode === "phone" && (
        <div className={card} data-testid="phone-joined">
          <div className="flex items-center gap-2 font-semibold"><Wifi className="size-5 text-brand-dark" /> رُبط هذا الموبايل بحاسوب الشركة</div>
          {Status}
          <p className="mt-3 text-sm text-muted">يعمل الموبايل الآن من حاسوب الشركة، ويبقى متزامناً ما دام على شبكة المكتب. افتح المحطات من القائمة، أو <Link href="/welcome" className="font-semibold text-brand-dark underline">الصفحة الرئيسية</Link>.</p>
          <p className="mt-2 text-xs text-muted">أضفه إلى الشاشة الرئيسية من قائمة المتصفح ← «إضافة إلى الشاشة الرئيسية» ليفتح بلمسة.</p>
        </div>
      )}

      {mode === "computer" && info?.hub && <h2 className="pt-2 text-sm font-semibold text-muted">على النسخة المحلية: مزامنة دائمة على شبكة المكتب (بلا إنترنت إطلاقاً)</h2>}
      {mode === "computer" && info?.hub && !key && (
        <div className={card} data-testid="phone-need-key">
          <div className="mb-2 font-semibold">مرة واحدة: مفتاح الشبكة المحلية</div>
          <p className="mb-3 text-sm text-muted">انسخه من نافذة تشغيل النسخة المحلية (السطر «Local network hub key» أو «مفتاح خادم الشبكة المحلية»).</p>
          <div className="flex flex-wrap gap-2">
            <input value={typed} onChange={(e) => setTyped(e.target.value)} dir="ltr" aria-label="مفتاح الشبكة المحلية" className="w-64 rounded-lg border border-line bg-surface px-3 py-2 font-mono text-sm outline-none focus:border-brand" />
            <button disabled={!typed.trim() || busy} onClick={async () => { setBusy(true); await join(typed.trim()); setKey(typed.trim()); setBusy(false); }} className={`${btn} bg-brand text-white hover:bg-brand-dark disabled:opacity-50`}>متابعة</button>
          </div>
        </div>
      )}

      {mode === "computer" && info?.hub && key && (
        <div className="grid gap-4 lg:grid-cols-[auto_1fr]">
          <div className={`${card} flex flex-col items-center`} data-testid="phone-qr" data-url={url}>
            {url ? <QrCode text={url} className="size-56 [image-rendering:pixelated]" /> : <div className="grid size-56 place-items-center text-sm text-muted">لا يوجد عنوان شبكة</div>}
            <div className="mt-2 text-sm font-semibold">امسحه بكاميرا الموبايل</div>
            {(info.addresses?.length ?? 0) > 1 && (
              <select value={addr} onChange={(e) => setAddr(e.target.value)} aria-label="عنوان الحاسوب" className="mt-2 rounded-lg border border-line bg-surface px-2 py-1 font-mono text-xs" dir="ltr">
                {info.addresses!.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            )}
            {addr && <div dir="ltr" className="mt-1 font-mono text-xs text-muted" data-testid="phone-address">http://{addr}:{port}</div>}
          </div>
          <div className={card}>
            <ol className="list-decimal space-y-2 ps-5 text-sm leading-7">
              <li>الموبايل على شبكة الواي فاي نفسها التي عليها هذا الحاسوب.</li>
              <li>افتح الكاميرا وامسح الرمز، ثم افتح الرابط: يتصل الموبايل ويبدأ المزامنة تلقائياً.</li>
              <li>لا يفتح؟ أول مرة يسأل Windows عن جدار الحماية: اختر «السماح» للشبكات الخاصة، أو اسمح للبرنامج Node.js من إعدادات جدار الحماية.</li>
            </ol>
            <div className="mt-4 border-t border-line pt-3">
              <div className="text-sm font-semibold">هذا الحاسوب</div>
              {Status}
              {!companySyncOn() && (
                <button onClick={async () => { setBusy(true); await join(key); setBusy(false); }} disabled={busy} className={`${btn} mt-3 bg-brand text-white hover:bg-brand-dark`} data-testid="phone-pc-on">
                  <RefreshCw className="size-4" /> تشغيل المزامنة على هذا الحاسوب
                </button>
              )}
            </div>
            <p className="mt-3 text-xs text-muted">الرمز يحمل مفتاح شبكة شركتك: لا تعرضه لغير موظفيها. والموبايل يعمل من الحاسوب ما دام على شبكة المكتب.</p>
          </div>
        </div>
      )}
      {(mode === "computer" || mode === "direct") && <ShareSyncFileCard />}
    </div>
  );
}
