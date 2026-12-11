"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { toast } from "sonner";
import { Bell, Check, X, Ban } from "lucide-react";
import { decideApproval, getNotifications, requestCancel, type Notice } from "@/app/actions/approvals";

export function DecideButtons({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (ok: boolean) => start(async () => {
    const r = await decideApproval(id, ok);
    if (!r.ok) toast.error(r.error ?? "تعذّر"); else toast.success(ok ? "تمت الموافقة ونُفّذ الطلب" : "رُفض الطلب");
    router.refresh();
  });
  return (
    <div className="flex gap-1.5">
      <button type="button" disabled={pending} data-testid="approve" onClick={() => go(true)} className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"><Check className="size-3.5" /> موافقة</button>
      <button type="button" disabled={pending} data-testid="reject" onClick={() => { if (window.confirm("رفض الطلب؟")) go(false); }} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs text-red-600 disabled:opacity-50"><X className="size-3.5" /> رفض</button>
    </div>
  );
}

/** «طلب إلغاء» for a user who cannot cancel: the admin decides in «الموافقات». */
export function RequestCancelButton({ saleId }: { saleId: string }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} data-testid="request-cancel" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
      onClick={() => {
        const reason = window.prompt("سبب طلب الإلغاء؟");
        if (reason === null) return;
        start(async () => { const r = await requestCancel(saleId, reason); if (!r.ok) toast.error(r.error ?? "تعذّر"); else toast.success(`أُرسل طلب الإلغاء رقم ${r.id} إلى المدير`); });
      }}>
      <Ban className="size-4" /> طلب إلغاء
    </button>
  );
}

/** The bell in the top bar: what needs attention, refreshed every minute and on each page. */
export function NotificationsBell() {
  const [items, setItems] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let alive = true;
    const load = () => getNotifications().then((x) => { if (alive) setItems(x); }).catch(() => undefined);
    load();
    const t = setInterval(load, 60_000);
    return () => { alive = false; clearInterval(t); };
  }, [path]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const total = items.reduce((a, x) => a + x.count, 0);
  const tone: Record<Notice["tone"], string> = { danger: "bg-red-500", warn: "bg-amber-500", info: "bg-sky-500", brand: "bg-brand" };
  return (
    <div className="relative" ref={box}>
      <button type="button" aria-label="التنبيهات" title="التنبيهات" data-testid="bell" onClick={() => setOpen((o) => !o)} className="relative grid size-9 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink">
        <Bell className="size-5" />
        {total > 0 && <span data-testid="bell-count" className="absolute -top-0.5 -end-0.5 grid min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-4 text-white">{total > 99 ? "99+" : total}</span>}
      </button>
      {open && (
        <div data-testid="bell-panel" className="absolute end-0 top-11 z-30 w-72 rounded-xl border border-line bg-surface p-2 shadow-lg">
          <div className="px-2 pb-1.5 pt-1 text-sm font-semibold">التنبيهات</div>
          {items.length === 0 ? <p className="px-2 py-4 text-center text-xs text-muted">لا شيء يحتاج انتباهك الآن</p> : (
            <ul>
              {items.map((x) => (
                <li key={x.key}>
                  <Link href={x.href} onClick={() => setOpen(false)} data-notice={x.key} className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-canvas">
                    <span className={`size-2 rounded-full ${tone[x.tone]}`} />
                    <span className="flex-1">{x.label}</span>
                    <span className="rounded-full bg-canvas px-2 text-xs font-semibold tabular-nums">{x.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
