"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw, Upload, Check, X, Wifi, WifiOff, Inbox } from "lucide-react";
import { acceptOrder, cachedOrders, getReps, lastPublished, publish, pullOrders, rejectOrder, type RepOrder } from "@/lib/reps/store";
import { money } from "@/lib/utils";

const card = "rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]";
const STATUS: Record<RepOrder["status"], [string, string]> = {
  new: ["جديد", "bg-sky-50 text-sky-700"], accepted: ["عرض سعر في محطة البيع", "bg-amber-50 text-amber-800"],
  done: ["تحوّل إلى فاتورة", "bg-teal-50 text-brand-dark"], rejected: ["مرفوض", "bg-canvas text-muted"],
};
const ERR: Record<string, string> = {
  no_code: "هذا الحاسوب غير مفعّل برمز الشركة ولا مربوط بالنسخة المحلية للشركة — فعّله برمزها، أو أدخل مفتاح الشبكة المحلية في «محطة المزامنة».",
  bad_hub_key: "مفتاح الشبكة المحلية على هذا الحاسوب غير صحيح — صحّحه من «محطة المزامنة» ← «المزامنة التلقائية».",
  needs_db: "شركتك لم تربط قاعدة بياناتها الخاصة بعد — تُربط من إعدادات لوحة الإدارة أو بمساعدة المزوّد.",
  unreachable: "لا اتصال بالخادم الآن — تُعرض آخر طلبات وصلت.",
  disabled: "هذا الخادم بلا منظومة رموز ولا خادم شبكة محلية — نافذة المندوب تعمل مع موقع المزوّد أو النسخة المحلية للشركة.",
};

const REFRESH_EVERY = 5 * 60_000;

/** «الطلبات»: what the reps sent from «مندوب», to accept (→ a quotation at the sales station) or refuse. */
export default function RepsOrders() {
  const [orders, setOrders] = useState<RepOrder[]>(cachedOrders);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [published, setPublished] = useState(lastPublished);
  const refresh = useCallback(async () => {
    const r = await pullOrders();
    setOrders(r.orders); setErr(r.ok ? "" : r.error ?? "db");
  }, []);
  useEffect(() => {
    // The reps' orders are fetched when the page opens, then every 5 minutes while it is on screen (a
    // hidden tab or a minimised window asks nothing; shown again after 5 minutes: at once). «تحديث»: now.
    let last = 0;
    const pull = () => { last = Date.now(); void refresh(); };
    const first = setTimeout(pull, 0);
    const t = setInterval(() => { if (document.visibilityState === "visible") pull(); }, REFRESH_EVERY);
    const shown = () => { if (document.visibilityState === "visible" && Date.now() - last >= REFRESH_EVERY) pull(); };
    document.addEventListener("visibilitychange", shown);
    return () => { clearTimeout(first); clearInterval(t); document.removeEventListener("visibilitychange", shown); };
  }, [refresh]);
  async function doPublish() {
    setBusy(true); setMsg("");
    const r = await publish();
    setBusy(false);
    if (r.ok) { setPublished(Date.now()); setMsg("نُشرت قائمة المندوبين والأسعار."); } else setErr(r.error ?? "db");
  }
  const fresh = orders.filter((o) => o.status === "new");
  const reps = getReps();
  return (
    <div className="flex max-w-5xl flex-col gap-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Inbox className="size-6 text-brand" /> طلبات المندوبين</h1>
        <p className="mt-1 text-sm text-muted">ما يرسله المندوبون من نافذة «مندوب» على هواتفهم: اقبله فيصير عرض سعر في محطة البيع، أو ارفضه.</p>
      </div>
      <section className={card} data-testid="reps-online">
        <div className="flex flex-wrap items-center gap-3">
          {err ? <WifiOff className="size-5 text-amber-600" /> : <Wifi className="size-5 text-brand" />}
          <div className="flex-1 text-sm">
            {err ? <span className="text-amber-800" data-testid="reps-error">{ERR[err] ?? "تعذّر الوصول إلى الطلبات."}</span>
              : <span>متصل — طلبات المندوبين تصل هنا من نافذة «مندوب» على هواتفهم.</span>}
            <div className="text-xs text-muted">آخر نشر للمندوبين والأسعار: {published ? new Date(published).toLocaleString("ar-IQ-u-nu-latn") : "لم يُنشر بعد"}</div>
          </div>
          <button type="button" disabled={busy} onClick={() => void doPublish()} className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white disabled:opacity-60" data-testid="reps-publish"><Upload className="size-4" /> نشر للمندوبين</button>
          <button type="button" onClick={() => void refresh()} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas" data-testid="reps-refresh"><RefreshCw className="size-4" /> تحديث</button>
        </div>
        {msg && <p className="mt-2 text-xs text-brand-dark">{msg}</p>}
        {reps.length === 0 && <p className="mt-2 text-xs text-muted">أضف مندوبيك من <Link href="/reps/list" className="underline">«المندوبون»</Link> ثم «نشر للمندوبين» ليستطيعوا الدخول من هواتفهم.</p>}
      </section>

      <section className={card}>
        <div className="mb-3 font-bold">طلبات جديدة ({fresh.length})</div>
        {orders.length === 0 ? <p className="text-sm text-muted">لا طلبات بعد.</p> : (
          <ul className="flex flex-col gap-2" data-testid="reps-orders">
            {orders.map((o) => (
              <li key={o.id} data-order={o.lab_name} className="rounded-xl border border-line p-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <b>{o.lab_name}</b>
                  <span className="text-muted">— {o.rep_name}</span>
                  <span className="text-xs text-muted">{new Date(o.created_at).toLocaleString("ar-IQ-u-nu-latn")}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[o.status][1]}`} data-testid="order-status">{STATUS[o.status][0]}{o.ref ? ` ${o.ref}` : ""}</span>
                  <b className="ms-auto tabular-nums">{money(o.total)}</b>
                </div>
                <ul className="mt-1 text-xs text-muted">{o.lines.map((l, i) => <li key={i}>{l.name} × {l.qty}{l.pct ? ` (−${l.pct}%)` : ""}</li>)}</ul>
                {o.notes && <p className="mt-1 text-xs">{o.notes}</p>}
                {o.status === "new" && (
                  <div className="mt-2 flex gap-2">
                    <button type="button" disabled={busy} data-testid="order-accept" className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white"
                      onClick={async () => { setBusy(true); const r = await acceptOrder(o); setBusy(false); if (!r.ok) setErr(r.error ?? ""); else setMsg(`صار عرض سعر ${r.ref} في محطة البيع ← عروض الأسعار.`); await refresh(); }}>
                      <Check className="size-3.5" /> قبول (عرض سعر)
                    </button>
                    <button type="button" disabled={busy} data-testid="order-reject" className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs"
                      onClick={async () => { const why = prompt("سبب الرفض (يراه المندوب):", ""); if (why !== null) { await rejectOrder(o, why); await refresh(); } }}>
                      <X className="size-3.5" /> رفض
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
