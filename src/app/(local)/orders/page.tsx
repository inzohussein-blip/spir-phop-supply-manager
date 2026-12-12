"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ShoppingBag, PackagePlus, Search, MessageCircle, ArrowLeft, RefreshCw, CalendarClock } from "lucide-react";
import { expiringSoon, type ExpiryRow } from "@/lib/supply/analytics";
import { getPrefs } from "@/lib/supply/prefs";
import { cn } from "@/lib/utils";
import { waLink } from "@/lib/whatsapp";
import { getSettings } from "@/lib/supply/store";
import {
  getOrders, ordersSummary, nextStages, setStatus, stageOf, statusMessage, markNotified, notifiedNow, remaining, SOURCES, CHANNELS, STAGES,
  type Order, type OrderStatus, type OrderSource,
} from "@/lib/orders/store";
import { getShopConfig, pullShopOrders, shopLink } from "@/lib/orders/shop";
import { PageTitle, Stat, StageBadge, iqd, btn, btnGhost, inp } from "@/components/orders/ui";

type Filter = "open" | "all" | OrderStatus;

/** «الطلبات»: every order with its stage, moved along with one click. */
export default function OrdersPage() {
  const [list, setList] = useState<Order[]>([]);
  const [filter, setFilter] = useState<Filter>("open");
  const [source, setSource] = useState<"" | OrderSource>("");
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  /** The order just moved: a WhatsApp message for its new stage. */
  const [tell, setTell] = useState<Order | null>(null);
  const [busy, setBusy] = useState("");
  const [shopOn, setShopOn] = useState(false);
  const [expiry, setExpiry] = useState<{ days: number; rows: ExpiryRow[] }>({ days: 0, rows: [] });
  const reload = () => setList(getOrders());

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data is read once the page is on screen
    reload();
    const cfg = getShopConfig();
    setShopOn(!!cfg.published_at);
    const days = getPrefs().expiryWarnDays;
    setExpiry({ days, rows: expiringSoon(days) });
    // The shop page's new orders come in by themselves (at most every 2 minutes).
    if (cfg.published_at && Date.now() - (cfg.pulled_at ?? 0) > 120000) void pullShopOrders().then((r) => { if (r.added) { reload(); setMsg(`وصل ${r.added} طلب من صفحة الطلب.`); } });
  }, []);

  const sum = useMemo(() => ordersSummary(list), [list]);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return list.filter((o) => (filter === "all" ? true : filter === "open" ? !["delivered", "returned", "cancelled"].includes(o.status) : o.status === filter))
      .filter((o) => !source || o.source === source)
      .filter((o) => !t || [o.ref, o.customer.name, o.customer.phone, o.customer.city, o.tracking ?? "", o.supplierRef ?? "", ...o.lines.map((l) => l.name)].some((x) => x.toLowerCase().includes(t)));
  }, [list, filter, source, q]);

  async function advance(o: Order, to: OrderStatus) {
    if ((to === "cancelled" || to === "returned") && !window.confirm(`${stageOf(to).label}: الطلب ${o.ref}؟${o.saleId ? " تُلغى فاتورته وتعود منتجاته للمخزن." : ""}`)) return;
    setBusy(o.id);
    const r = await setStatus(o.id, to);
    setBusy("");
    setMsg(r.ok ? `${o.ref}: ${stageOf(to).label}` : r.error ?? "تعذّر");
    const fresh = getOrders().find((x) => x.id === o.id);
    setTell(r.ok && fresh?.customer.phone ? fresh : null);
    reload();
  }
  async function pull() {
    setBusy("pull");
    const r = await pullShopOrders();
    setBusy("");
    setMsg(r.ok ? (r.added ? `وصل ${r.added} طلب جديد من صفحة الطلب.` : "لا طلبات جديدة من صفحة الطلب.") : `تعذّر جلب الطلبات (${r.error}).`);
    reload();
  }

  const company = getSettings().companyName;
  return (
    <div>
      <PageTitle icon={<ShoppingBag />} title="الطلبات" subtitle="طلبات الزبائن من المخزن ومن المورّدين الأونلاين وبالروابط — ومرحلة كل طلب حتى التسليم."
        actions={<>
          {shopOn && <button onClick={pull} disabled={busy === "pull"} className={btnGhost} data-testid="orders-pull"><RefreshCw className={cn("size-4", busy === "pull" && "animate-spin")} /> طلبات صفحة الطلب</button>}
          <Link href="/orders/new" className={btn} data-testid="orders-new"><PackagePlus className="size-4" /> طلب جديد</Link>
        </>} />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="طلبات مفتوحة" value={sum.open} hint={iqd(sum.openValue)} />
        <Stat label="جديدة" value={sum.count.new} tone={sum.count.new ? "text-amber-600" : ""} hint="تنتظر التأكيد" />
        <Stat label="تُطلب من المورّد" value={sum.toBuy} tone={sum.toBuy ? "text-violet-700" : ""} hint="مؤكَّدة ولم تُشترَ بعد" />
        <Stat label="في الطريق" value={sum.count.ordered + sum.count.shipped} hint={sum.late ? `${sum.late} متأخر عن موعده` : "من المورّدين"} tone={sum.late ? "text-red-600" : ""} />
        <Stat label="عند المندوبين" value={iqd(sum.cod)} hint="مبالغ الاستلام غير المحصّلة" />
      </div>

      {expiry.rows.length > 0 && (
        <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm" data-testid="orders-expiry">
          <div className="mb-2 flex flex-wrap items-center gap-2 font-bold text-amber-900"><CalendarClock className="size-4" /> صلاحية قريبة — بعها أولاً أو اعمل عليها عرضاً
            <Link href="/store/lots" className="ms-auto text-xs font-normal underline">كل الدفعات</Link></div>
          <ul className="flex flex-wrap gap-2">
            {expiry.rows.slice(0, 8).map((r) => (
              <li key={`${r.item_id}-${r.lot ?? ""}`} className={cn("rounded-full px-2.5 py-1 text-xs", r.days < 0 ? "bg-red-100 text-red-800" : "bg-white text-amber-900")}>
                {r.item}{r.lot ? ` (${r.lot})` : ""} × {r.qty} — {r.days < 0 ? `انتهت ${r.expiry}` : r.days === 0 ? "تنتهي اليوم" : `خلال ${r.days} يوم`}
              </li>
            ))}
            {expiry.rows.length > 8 && <li className="px-2 py-1 text-xs text-amber-900">+{expiry.rows.length - 8}</li>}
          </ul>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {([["open", "المفتوحة"], ...STAGES.map((s) => [s.id, s.label]), ["all", "الكل"]] as [Filter, string][]).map(([k, label]) => (
          <button key={k} onClick={() => setFilter(k)} className={cn("rounded-full px-3 py-1 text-sm", filter === k ? "bg-brand text-white" : "border border-line bg-surface")} data-testid={`filter-${k}`}>
            {label}{k !== "open" && k !== "all" && sum.count[k as OrderStatus] ? <span className="ms-1 tabular-nums opacity-70">{sum.count[k as OrderStatus]}</span> : null}
          </button>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="flex min-w-60 flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3">
          <Search className="size-4 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالرقم أو الزبون أو الهاتف أو المنتج أو رقم التتبع…" className="w-full bg-transparent py-2 text-sm outline-none" data-testid="orders-search" />
        </div>
        <select value={source} onChange={(e) => setSource(e.target.value as OrderSource | "")} aria-label="نوع الطلب" className={`${inp} w-auto`}>
          <option value="">كل الأنواع</option>
          {(Object.keys(SOURCES) as OrderSource[]).map((k) => <option key={k} value={k}>{SOURCES[k].label}</option>)}
        </select>
      </div>
      {msg && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-brand-light px-3 py-2 text-sm text-brand-dark">
          <span data-testid="orders-msg">{msg}</span>
          {tell && <a href={waLink(tell.customer.phone, statusMessage(tell, company, shopLink()))} onClick={() => { markNotified(tell.id); setTell(null); reload(); }} target="_blank" rel="noreferrer"
            className="ms-auto inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white" data-testid="orders-tell"><MessageCircle className="size-3.5" /> أبلغ {tell.customer.name} على واتساب</a>}
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
        <table className="w-full text-sm" data-testid="orders-table">
          <thead className="border-b border-line text-right text-muted">
            <tr>
              <th className="px-3 py-3 font-medium">الطلب</th><th className="px-3 py-3 font-medium">الزبون</th><th className="px-3 py-3 font-medium">النوع</th>
              <th className="px-3 py-3 font-medium">المنتجات</th><th className="px-3 py-3 font-medium">المبلغ</th><th className="px-3 py-3 font-medium">المرحلة</th><th className="px-3 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-muted">{list.length ? "لا طلبات بهذا البحث." : "لا طلبات بعد — أضف أول طلب من «طلب جديد»."}</td></tr>}
            {rows.map((o) => {
              const next = nextStages(o);
              return (
                <tr key={o.id} className="border-b border-line align-top last:border-0 hover:bg-canvas" data-testid="order-row">
                  <td className="px-3 py-3">
                    <Link href={`/orders/view?id=${o.id}`} className="font-mono font-semibold text-brand-dark underline" dir="ltr">{o.ref}</Link>
                    <div className="text-[11px] text-muted">{o.date} · {CHANNELS[o.channel]}</div>
                  </td>
                  <td className="px-3 py-3"><div className="font-medium">{o.customer.name}</div><div className="text-xs text-muted" dir="ltr">{o.customer.phone}</div><div className="text-xs text-muted">{o.customer.city}</div></td>
                  <td className="px-3 py-3 text-xs">{SOURCES[o.source].label}</td>
                  <td className="max-w-64 px-3 py-3 text-xs">
                    {o.lines.slice(0, 3).map((l) => <div key={l.id} className="truncate">{l.qty} × {l.name}</div>)}
                    {o.lines.length > 3 && <div className="text-muted">+{o.lines.length - 3}</div>}
                    {!o.lines.length && o.cartUrl && <div className="text-muted">سلة برابط</div>}
                  </td>
                  <td className="px-3 py-3 tabular-nums"><div className="font-semibold">{iqd(o.total)}</div>{o.deposit > 0 && <div className="text-[11px] text-muted">عربون {iqd(o.deposit)}</div>}{o.status === "out" && <div className="text-[11px] text-teal-700">عند الاستلام {iqd(remaining(o))}</div>}</td>
                  <td className="px-3 py-3"><StageBadge status={o.status} />{o.status === "delivered" && !o.collected && <div className="mt-1 text-[11px] text-amber-700">لم يُحصَّل</div>}</td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap justify-end gap-1">
                      {next.map((s) => (
                        <button key={s} disabled={busy === o.id} onClick={() => advance(o, s)} data-testid={`advance-${s}`}
                          className={cn("inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold", s === "cancelled" || s === "returned" ? "border border-line text-red-600 hover:bg-red-50" : "bg-brand text-white")}>
                          {s !== "cancelled" && s !== "returned" && <ArrowLeft className="size-3" />}{stageOf(s).label}
                        </button>
                      ))}
                      {o.customer.phone && <a href={waLink(o.customer.phone, statusMessage(o, company, shopLink()))} onClick={() => { markNotified(o.id); reload(); }} target="_blank" rel="noreferrer" title={notifiedNow(o) ? "أُبلغ الزبون بهذه المرحلة — إرسال مرة أخرى" : "إبلاغ الزبون على واتساب"} className={cn("grid size-7 place-items-center rounded-lg border", notifiedNow(o) ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-line text-emerald-600 hover:bg-emerald-50")}><MessageCircle className="size-4" /></a>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
