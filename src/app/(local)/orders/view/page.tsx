"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShoppingBag, ArrowLeft, Pencil, Trash2, MessageCircle, Printer, ExternalLink, Truck, Plane, Coins, FileText } from "lucide-react";
import { cn } from "@/lib/utils";
import { waLink } from "@/lib/whatsapp";
import { getSettings } from "@/lib/supply/store";
import {
  getOrder, nextStages, setStatus, setOrderInfo, setLineExpiry, setActualRate, parseNum, markCollected, markNotified, notifiedNow, deleteOrder, stageOf, statusMessage, remaining, invoiceRef,
  platformOf, getCouriers, SOURCES, CHANNELS, type Order, type OrderStatus, type Courier,
} from "@/lib/orders/store";
import { shopLink } from "@/lib/orders/shop";
import { PageTitle, Panel, StageBar, StageBadge, iqd, inp, btn, btnGhost } from "@/components/orders/ui";

/** One order: its way stage by stage, the supplier's and courier's numbers, the money, and a printable sheet. */
export default function OrderViewPage() {
  const router = useRouter();
  const [o, setO] = useState<Order | null | undefined>(undefined);
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  /** Just moved to a new stage: offer to tell the customer. */
  const [askTell, setAskTell] = useState(false);
  const reload = (id = o?.id) => setO(id ? getOrder(id) ?? null : null);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address bar and this device's data are read once the page is on screen
    setO(id ? getOrder(id) ?? null : null);
    setCouriers(getCouriers().filter((c) => c.active));
  }, []);

  if (o === undefined) return null;
  if (!o) return <div className="py-20 text-center text-muted">الطلب غير موجود. <Link href="/orders" className="text-brand-dark underline">كل الطلبات</Link></div>;

  const company = getSettings().companyName;
  const inv = invoiceRef(o);
  async function go(to: OrderStatus) {
    if ((to === "cancelled" || to === "returned") && !window.confirm(`${stageOf(to).label}: الطلب ${o!.ref}؟${o!.saleId ? " تُلغى فاتورته وتعود منتجاته للمخزن." : ""}`)) return;
    setBusy(true);
    const r = await setStatus(o!.id, to, note);
    setBusy(false); setNote("");
    setMsg(r.ok ? `صار الطلب: ${stageOf(to).label}` : r.error ?? "تعذّر");
    setAskTell(r.ok);
    reload();
  }
  const info = (v: Parameters<typeof setOrderInfo>[1]) => { setOrderInfo(o.id, v); reload(); };
  const wa = o.customer.phone ? waLink(o.customer.phone, statusMessage(o, company, shopLink())) : "";
  const told = () => { markNotified(o.id); setAskTell(false); reload(); };

  return (
    <div>
      <PageTitle icon={<ShoppingBag />} title={`الطلب ${o.ref}`} subtitle={`${SOURCES[o.source].label} · ${CHANNELS[o.channel]} · ${o.date}`}
        actions={<>
          <Link href="/orders" className={btnGhost}>كل الطلبات</Link>
          {!["out", "delivered", "returned", "cancelled"].includes(o.status) && <Link href={`/orders/new?id=${o.id}`} className={btnGhost} data-testid="order-edit"><Pencil className="size-4" /> تعديل</Link>}
          <button onClick={() => window.print()} className={btnGhost}><Printer className="size-4" /> طباعة</button>
        </>} />

      <Panel className="mb-4 print:hidden">
        <StageBar order={o} />
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة على المرحلة (اختياري)" className={`${inp} max-w-xs`} aria-label="ملاحظة المرحلة" />
          {nextStages(o).map((s) => (
            <button key={s} disabled={busy} onClick={() => go(s)} data-testid={`go-${s}`}
              className={cn(s === "cancelled" || s === "returned" ? "inline-flex items-center gap-1 rounded-lg border border-line px-3 py-2 text-sm text-red-600 hover:bg-red-50" : btn)}>
              {s !== "cancelled" && s !== "returned" && <ArrowLeft className="size-4" />}{stageOf(s).label}
            </button>
          ))}
          {o.status === "delivered" && !o.collected && <button disabled={busy} onClick={async () => { setBusy(true); const r = await markCollected(o.id); setBusy(false); setMsg(r.ok ? "سُجّل المبلغ دفعةً على الفاتورة." : r.error ?? ""); reload(); }} className={btn} data-testid="order-collect"><Coins className="size-4" /> استلمنا المبلغ</button>}
          {wa && <a href={wa} onClick={told} target="_blank" rel="noreferrer" className={cn(btnGhost, "text-emerald-700")} data-testid="order-tell"><MessageCircle className="size-4" /> إبلاغ الزبون{notifiedNow(o) ? " ✓" : ""}</a>}
        </div>
        {askTell && wa && !notifiedNow(o) && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900" data-testid="order-ask-tell">
            <MessageCircle className="size-4" /> أبلغ الزبون بمرحلة «{stageOf(o.status).label}» على واتساب؟
            <a href={wa} onClick={told} target="_blank" rel="noreferrer" className="ms-auto rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white">إرسال الرسالة</a>
            <button onClick={() => setAskTell(false)} className="text-xs text-emerald-800 underline">لاحقاً</button>
          </div>
        )}
        {o.status === "ready" && <p className="mt-2 text-xs text-muted">«مع المندوب» يحوّل الطلب إلى فاتورة آجلة في محطة البيع (يُخصم من المخزن، والعربون دفعة عليها).</p>}
        {msg && <p className="mt-3 rounded-lg bg-brand-light px-3 py-2 text-sm text-brand-dark" data-testid="order-msg">{msg}</p>}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-4">
          <Panel title="المنتجات" testid="order-lines">
            {o.cartUrl && <p className="mb-3 text-sm">رابط السلة: <a href={o.cartUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all text-brand-dark underline" dir="ltr">{o.cartUrl}<ExternalLink className="size-3" /></a></p>}
            <table className="w-full text-sm">
              <thead className="border-b border-line text-right text-muted"><tr><th className="py-2 font-medium">المنتج</th><th className="py-2 font-medium">المصدر</th><th className="py-2 font-medium">العدد</th><th className="py-2 font-medium">السعر</th><th className="py-2 font-medium">المجموع</th></tr></thead>
              <tbody>
                {o.lines.map((l) => (
                  <tr key={l.id} className="border-b border-line last:border-0 align-top">
                    <td className="py-2">
                      <div className="font-medium">{l.name}</div>
                      {l.options && <div className="text-xs text-muted">{l.options}</div>}
                      {l.url && <a href={l.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-brand-dark underline print:hidden" dir="ltr">الرابط <ExternalLink className="size-3" /></a>}
                    </td>
                    <td className="py-2 text-xs">{l.kind === "stock" ? "المخزن" : platformOf(l.platformId)?.name ?? "مورّد"}{l.foreignPrice && l.currency ? <div className="text-muted" dir="ltr">{l.foreignPrice} {l.currency}</div> : null}</td>
                    <td className="py-2 tabular-nums">{l.qty}</td>
                    <td className="py-2 tabular-nums">{iqd(l.unitPrice)}</td>
                    <td className="py-2 tabular-nums">{iqd(l.qty * l.unitPrice)}</td>
                  </tr>
                ))}
                {!o.lines.length && <tr><td colSpan={5} className="py-6 text-center text-muted">لا منتجات مسعّرة بعد — عدّل الطلب لإضافتها.</td></tr>}
              </tbody>
            </table>
            {o.notes && <p className="mt-3 rounded-lg bg-canvas px-3 py-2 text-sm">{o.notes}</p>}
          </Panel>

          {o.source !== "stock" && (
            <Panel title="الشراء والشحن" icon={<Plane className="size-4 text-violet-600" />} className="print:hidden">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm">رقم طلب المورّد<input defaultValue={o.supplierRef ?? ""} onBlur={(e) => info({ supplierRef: e.target.value })} className={`mt-1 ${inp}`} dir="ltr" aria-label="رقم طلب المورّد" /></label>
                <label className="text-sm">رقم التتبع<input defaultValue={o.tracking ?? ""} onBlur={(e) => info({ tracking: e.target.value })} className={`mt-1 ${inp}`} dir="ltr" aria-label="رقم التتبع" /></label>
                <label className="text-sm">الوصول المتوقع<input type="date" defaultValue={o.eta ?? ""} onChange={(e) => info({ eta: e.target.value })} className={`mt-1 ${inp}`} aria-label="الوصول المتوقع" /></label>
              </div>
              {(() => {
                const fx = o.lines.filter((l) => l.kind === "ext" && l.foreignPrice && l.currency && l.currency !== "IQD");
                if (!fx.length) return null;
                const cur = [...new Set(fx.map((l) => l.currency))];
                const used = [...new Set(fx.map((l) => l.rate).filter(Boolean))];
                return (
                  <div className="mt-3 rounded-lg bg-canvas px-3 py-2 text-sm" data-testid="order-actual-rate">
                    <div className="text-xs text-muted">سُعِّر الطلب على سعر صرف {used.map((r) => (r ?? 0).toLocaleString("en-US")).join(" / ") || "—"} د.ع لكل {cur.join("، ")}. إن اشتريت بسعر آخر اكتبه هنا لتُحسب الكلفة والربح الحقيقيان (سعر البيع للزبون لا يتغيّر).</div>
                    {!o.received && cur.length === 1 && (
                      <label className="mt-2 flex flex-wrap items-center gap-2 text-sm">سعر الصرف الفعلي عند الشراء (1 {cur[0]})
                        <input defaultValue="" placeholder={String(used[0] ?? "")} inputMode="decimal" dir="ltr" className={`${inp} w-32`} aria-label="سعر الصرف الفعلي"
                          onBlur={(e) => { if (!e.target.value.trim()) return; const r = setActualRate(o.id, parseNum(e.target.value)); setMsg(r.ok ? "أُعيد حساب الكلفة والربح بسعر الشراء الفعلي." : r.error ?? ""); e.target.value = ""; reload(); }} />
                      </label>
                    )}
                  </div>
                );
              })()}
              {o.lines.some((l) => l.kind === "ext") && (
                <div className="mt-3" data-testid="order-expiry">
                  <div className="mb-1 text-xs font-semibold text-muted">تاريخ انتهاء الصلاحية (للعناية بالبشرة والمواد التي تنتهي) — يدخل المخزن مع المنتج</div>
                  <ul className="flex flex-col gap-1 text-sm">
                    {o.lines.filter((l) => l.kind === "ext").map((l, i) => (
                      <li key={l.id} className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 truncate">{l.name}</span>
                        {o.received ? <span className="text-xs tabular-nums">{l.expiry ?? "—"}</span>
                          : <input type="date" defaultValue={l.expiry ?? ""} onChange={(e) => { setLineExpiry(o.id, l.id, e.target.value); reload(); }} className={`${inp} w-40`} aria-label={`صلاحية السطر ${i + 1}`} />}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {o.received && <p className="mt-2 text-xs text-emerald-700">دخلت منتجاته المخزن (قسم «طلبات خارجية») بكلفتها{o.lines.some((l) => l.expiry) ? " وتاريخ صلاحيتها" : ""}.</p>}
            </Panel>
          )}

          <Panel title="التوصيل" icon={<Truck className="size-4 text-teal-600" />} className="print:hidden">
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm">شركة التوصيل
                <select value={o.courierId ?? ""} onChange={(e) => { const c = couriers.find((x) => x.id === e.target.value); info({ courierId: e.target.value, ...(c && !o.courierFee ? { courierFee: o.customer.city && o.customer.city !== "بغداد" ? c.feeOther : c.feeBaghdad } : {}) }); }} className={`mt-1 ${inp}`} aria-label="شركة التوصيل">
                  <option value="">—</option>
                  {couriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label className="text-sm">رقم الوصل<input defaultValue={o.courierRef ?? ""} onBlur={(e) => info({ courierRef: e.target.value })} className={`mt-1 ${inp}`} dir="ltr" aria-label="رقم الوصل" /></label>
              <label className="text-sm">أجرة الشركة (علينا)<input defaultValue={o.courierFee ?? ""} onBlur={(e) => info({ courierFee: Number(e.target.value) || 0 })} inputMode="numeric" className={`mt-1 ${inp}`} aria-label="أجرة شركة التوصيل" /></label>
            </div>
            {!couriers.length && <p className="mt-2 text-xs text-muted">أضف شركات التوصيل من <Link href="/orders/delivery" className="underline">التوصيل والتحصيل</Link>.</p>}
          </Panel>

          <Panel title="سجل المراحل" className="print:hidden">
            <ol className="flex flex-col gap-1 text-sm">
              {[...o.history].reverse().map((h, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2"><StageBadge status={h.status} /><span className="text-xs text-muted tabular-nums">{new Date(h.at).toLocaleString("en-GB")}</span>{h.note && <span className="text-xs">— {h.note}</span>}{h.notified && <span className="text-xs text-emerald-700">✓ أُبلغ الزبون</span>}</li>
              ))}
            </ol>
          </Panel>
        </div>

        <div className="flex flex-col gap-4">
          <Panel title="الزبون">
            <div className="text-sm"><div className="font-bold">{o.customer.name}</div><div dir="ltr" className="text-right">{o.customer.phone}</div><div>{[o.customer.city, o.customer.address].filter(Boolean).join(" — ")}</div></div>
          </Panel>
          <Panel title="المبلغ">
            <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-sm">
              <dt className="text-muted">المنتجات</dt><dd className="tabular-nums">{iqd(o.itemsTotal)}</dd>
              {o.discount > 0 && <><dt className="text-muted">الخصم</dt><dd className="tabular-nums">− {iqd(o.discount)}</dd></>}
              <dt className="text-muted">التوصيل</dt><dd className="tabular-nums">{iqd(o.deliveryFee)}</dd>
              <dt className="border-t border-line pt-1.5 font-bold">المجموع</dt><dd className="border-t border-line pt-1.5 font-bold tabular-nums">{iqd(o.total)}</dd>
              <dt className="text-muted">العربون</dt><dd className="tabular-nums">{iqd(o.deposit)}</dd>
              <dt className="font-semibold">عند الاستلام</dt><dd className="font-semibold tabular-nums" data-testid="order-cod">{iqd(remaining(o))}</dd>
              <dt className="text-muted print:hidden">الربح</dt><dd className="tabular-nums text-emerald-700 print:hidden">{iqd(o.itemsTotal - o.discount - o.costTotal)}</dd>
            </dl>
            {o.collected && <p className="mt-2 text-xs text-emerald-700">حُصّل المبلغ {o.collected_at ? new Date(o.collected_at).toLocaleDateString("en-GB") : ""}.</p>}
            {inv && o.saleId && <Link href={`/station/invoice/${o.saleId}`} className={cn(btnGhost, "mt-3 w-full print:hidden")} data-testid="order-invoice"><FileText className="size-4" /> الفاتورة {inv}</Link>}
          </Panel>
          {!o.saleId && !o.received && (
            <button onClick={() => { if (!window.confirm(`حذف الطلب ${o.ref} نهائياً؟`)) return; const r = deleteOrder(o.id); if (r.ok) router.push("/orders"); else setMsg(r.error ?? ""); }} className="inline-flex items-center justify-center gap-1 rounded-lg border border-line px-3 py-2 text-sm text-red-600 hover:bg-red-50 print:hidden" data-testid="order-delete">
              <Trash2 className="size-4" /> حذف الطلب
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
