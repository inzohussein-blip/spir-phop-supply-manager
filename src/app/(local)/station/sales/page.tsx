"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Printer, Trash2, ReceiptText, Search, Pencil, Download, Gift, PackageCheck } from "lucide-react";
import { getLabs, getSales, getSettings, saleRef, paidNote, setDelivered, trashSales, type Sale } from "@/lib/supply/store";
import { getPrefs, paperCss, PAPERS, printExtras, type Paper } from "@/lib/supply/prefs";
import { saleDues, DUE_LABEL } from "@/lib/supply/finance";
import { InvoiceDoc } from "@/components/docs/InvoiceDoc";
import { DocFrame } from "@/components/docs/DocActions";
import { money } from "@/lib/utils";
import { todayYmd } from "@/lib/local/util";

/** Rows drawn at first; more appear while scrolling (a company's list grows to thousands of invoices). */
const PAGE = 100;

/** «الفواتير المحفوظة»: search, date range, CSV, reprint, edit, and delete to the trash. */
export default function StationSalesPage() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [sel, setSel] = useState<Sale | null>(null);
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState<"all" | "done" | "cancelled">("all");
  const [payF, setPayF] = useState<"all" | "cash" | "credit" | "open" | "overdue">("all");
  const dues = useMemo(() => saleDues(), [sales]); // eslint-disable-line react-hooks/exhaustive-deps
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [paper, setPaper] = useState<Paper>("A4");
  const [delivery, setDelivery] = useState(false);
  const [delF, setDelF] = useState<"all" | "no" | "yes">("all");

  const refresh = () => setSales([...getSales()].sort((a, b) => b.created_at - a.created_at));
  // Device data is read once mounted.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { refresh(); const p = getPrefs(); setPaper(p.defaultPaper); setDelivery(p.deliveryStatus); }, []);

  const index = useMemo(() => sales.map((s) => ({
    s, hay: `${s.lab_name}\n${saleRef(s)}\n${s.rep ?? ""}\n${s.lines.map((l) => l.item_name).join(" ")}`.toLowerCase(),
  })), [sales]);
  // Typing stays smooth: the list follows the search box a moment later.
  const dq = useDeferredValue(q);
  const filtered = useMemo(() => {
    const term = dq.trim().toLowerCase();
    return index.filter(({ s, hay }) =>
      (!term || hay.includes(term)) && (!from || s.sale_date >= from) && (!to || s.sale_date <= to) && (status === "all" || s.status === status)
      && (!delivery || delF === "all" || (delF === "yes") === !!s.delivered_at)
      && (payF === "all" || (payF === "cash" ? s.pay !== "credit" : payF === "credit" ? s.pay === "credit" : payF === "open" ? (dues.get(s.id)?.remaining ?? 0) > 0 : !!dues.get(s.id)?.overdue))
    ).map((x) => x.s);
  }, [index, dq, from, to, status, payF, dues, delivery, delF]);

  const sig = `${dq}|${from}|${to}|${status}|${payF}|${delF}`;
  const [shownN, setShownN] = useState({ sig, n: PAGE });
  const limit = shownN.sig === sig ? shownN.n : PAGE;
  const rows = filtered.length > limit ? filtered.slice(0, limit) : filtered;
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = endRef.current;
    if (!el || rows.length >= filtered.length || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setShownN({ sig, n: limit + PAGE }); }, { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [rows.length, filtered.length, sig, limit]);

  const done = filtered.filter((s) => s.status === "done");
  const sum = done.reduce((a, s) => a + s.net_total, 0);

  const cell = (v: unknown) => `"${(v == null ? "" : String(v)).replace(/"/g, '""')}"`;
  /** The selected invoices (or all filtered) as CSV — one row per line. */
  function exportCsv() {
    const source = checked.size ? filtered.filter((s) => checked.has(s.id)) : filtered;
    if (!source.length) return;
    const head = ["التاريخ", "رقم الفاتورة", "الزبون", "المندوب", "الحالة", "المنتج", "القسم", "الكمية", "السعر", "الخصم %", "مجاني", "المجموع", "صافي الفاتورة"];
    const out = [head.map(cell).join(",")];
    for (const s of source) for (const l of s.lines) {
      out.push([s.sale_date, saleRef(s), s.lab_name, s.rep ?? "", s.status === "done" ? "صالحة" : "ملغاة", l.item_name, l.device_name ?? "", l.qty, l.unit_price, l.discount_pct, l.is_free ? "نعم" : "", l.line_total, s.net_total].map(cell).join(","));
    }
    const url = URL.createObjectURL(new Blob(["﻿" + out.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `invoices-${todayYmd()}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000); // let the download start first
  }

  async function remove(ids: string[]) {
    if (!ids.length) return;
    const paid = paidNote(ids);
    if (!window.confirm(`${ids.length === 1 ? "حذف هذه الفاتورة؟" : `حذف ${ids.length} فاتورة؟`} تُنقل إلى سلة المحذوفات وتعود منتجاتها إلى المخزن، ويمكن استرجاعها.${paid ? `\n\n${paid}` : ""}`)) return;
    const n = await trashSales(ids);
    if (n < ids.length) window.alert(`${ids.length - n} فاتورة عليها مرتجع لم تُحذف — احذف مرتجعها أولاً من «المرتجعات».`);
    refresh();
    setChecked((c) => { const n = new Set(c); ids.forEach((id) => n.delete(id)); return n; });
    if (sel && ids.includes(sel.id)) setSel(null);
  }
  const toggleCheck = (id: string) => setChecked((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allShownChecked = filtered.length > 0 && filtered.every((s) => checked.has(s.id));
  const toggleAll = () => setChecked((c) => {
    const n = new Set(c);
    if (allShownChecked) filtered.forEach((s) => n.delete(s.id)); else filtered.forEach((s) => n.add(s.id));
    return n;
  });

  const settings = sel ? getSettings() : null;
  const prefs = sel ? getPrefs() : null;
  const lab = sel ? getLabs().find((l) => l.id === sel.lab_id) : undefined;

  return (
    <div>
      <style>{paperCss(paper)}</style>
      <div className="no-print mb-5">
        <h1 className="flex items-center gap-2 text-2xl font-bold"><ReceiptText className="size-6" /> الفواتير المحفوظة</h1>
        <p className="mt-1 text-sm text-muted">محفوظة محلياً على هذا الجهاز — ابحث، عدّل، أعد الطباعة، أو احذف مجموعة.</p>
      </div>

      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        <div className="flex min-w-56 flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3">
          <Search className="size-4 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} data-testid="sales-search" placeholder="ابحث بالزبون أو رقم الفاتورة أو المنتج أو المندوب…" className="w-full bg-transparent py-2 text-sm outline-none" />
        </div>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="من تاريخ" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand" />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="إلى تاريخ" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand" />
        <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="الحالة" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand">
          <option value="all">كل الفواتير</option>
          <option value="done">الصالحة</option>
          <option value="cancelled">الملغاة</option>
        </select>
        <select value={payF} onChange={(e) => setPayF(e.target.value as typeof payF)} aria-label="الدفع" data-testid="sales-pay-filter" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand">
          <option value="all">نقدي وآجل</option>
          <option value="cash">النقدية</option>
          <option value="credit">الآجلة</option>
          <option value="open">غير المسددة</option>
          <option value="overdue">المتأخرة</option>
        </select>
        {delivery && (
          <select value={delF} onChange={(e) => setDelF(e.target.value as typeof delF)} aria-label="التسليم" data-testid="sales-delivery-filter" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand">
            <option value="all">المسلَّمة وغير المسلَّمة</option>
            <option value="no">لم تُسلَّم</option>
            <option value="yes">سُلِّمت</option>
          </select>
        )}
        {(q || from || to || status !== "all" || payF !== "all" || delF !== "all") && (
          <button onClick={() => { setQ(""); setFrom(""); setTo(""); setStatus("all"); setPayF("all"); setDelF("all"); }} className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas">مسح</button>
        )}
        <button onClick={exportCsv} disabled={!filtered.length} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas disabled:opacity-50">
          <Download className="size-4" /> تصدير CSV{checked.size ? ` (${checked.size})` : ""}
        </button>
        {delivery && checked.size > 0 && (
          <button onClick={() => { setDelivered([...checked].filter((id) => sales.find((x) => x.id === id)?.status === "done"), true); refresh(); setChecked(new Set()); }} data-testid="sales-deliver-selected" className="inline-flex items-center gap-1.5 rounded-lg border border-brand px-3 py-2 text-sm font-semibold text-brand-dark hover:bg-brand-light">
            <PackageCheck className="size-4" /> تأشير المحدَّد كمسلَّم ({checked.size})
          </button>
        )}
        {checked.size > 0 && (
          <button onClick={() => remove([...checked])} data-testid="sales-delete-selected" className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700">
            <Trash2 className="size-4" /> حذف المحدَّد ({checked.size})
          </button>
        )}
      </div>
      <div className="no-print mb-3 flex flex-wrap gap-3 text-xs text-muted">
        <span>النتائج: <b className="tabular-nums text-ink">{filtered.length}</b></span>
        <span>صافي الصالحة: <b className="tabular-nums text-brand-dark">{money(sum)}</b></span>
        {checked.size > 0 && <span>المحدَّد: <b className="tabular-nums">{checked.size}</b></span>}
      </div>

      <div className="no-print overflow-x-auto rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
        <table className="w-full min-w-[720px] text-sm" data-testid="sales-list">
          <thead className="border-b border-line text-right text-muted">
            <tr>
              <th className="px-4 py-3"><input type="checkbox" checked={allShownChecked} onChange={toggleAll} className="size-4 align-middle" aria-label="تحديد الكل" /></th>
              <th className="px-4 py-3 font-medium">التاريخ</th>
              <th className="px-4 py-3 font-medium">الرقم</th>
              <th className="px-4 py-3 font-medium">الزبون</th>
              <th className="px-4 py-3 font-medium">المنتجات</th>
              <th className="px-4 py-3 font-medium">الصافي</th>
              <th className="px-4 py-3 font-medium">الدفع</th>
              {delivery && <th className="px-4 py-3 font-medium">التسليم</th>}
              <th className="px-4 py-3 font-medium">إجراءات</th>
            </tr>
          </thead>
          <tbody>
            {!filtered.length && (
              <tr><td colSpan={delivery ? 9 : 8} className="px-4 py-8 text-center text-muted">{sales.length ? "لا نتائج مطابقة" : <>لا فواتير بعد — <Link href="/station" className="font-semibold text-brand-dark underline">فاتورة جديدة</Link></>}</td></tr>
            )}
            {rows.map((s) => {
              const kits = s.lines.reduce((a, l) => a + l.qty, 0);
              const free = s.lines.some((l) => l.is_free);
              return (
                <tr key={s.id} data-lab={s.lab_name} className={`border-b border-line last:border-0 hover:bg-canvas ${checked.has(s.id) ? "bg-brand-light/40" : ""} ${s.status !== "done" ? "opacity-60" : ""}`}>
                  <td className="px-4 py-3"><input type="checkbox" checked={checked.has(s.id)} onChange={() => toggleCheck(s.id)} className="size-4 align-middle" aria-label={`تحديد ${saleRef(s)}`} /></td>
                  <td className="whitespace-nowrap px-4 py-3 text-muted tabular-nums">{s.sale_date}</td>
                  <td className="px-4 py-3 font-mono text-xs" dir="ltr">{saleRef(s)}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{s.lab_name}</div>
                    {s.rep && <div className="text-[11px] text-muted">المندوب: {s.rep}</div>}
                  </td>
                  <td className="px-4 py-3 tabular-nums">{kits}{free && <Gift className="ms-1 inline size-3.5 text-emerald-600" aria-label="فيها مجاني" />}</td>
                  <td className="px-4 py-3 font-semibold tabular-nums">
                    {money(s.net_total)}
                    {s.status !== "done" && <span className="ms-1 rounded-full bg-red-50 px-1.5 text-[10px] font-semibold text-red-600">ملغاة</span>}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {s.pay === "credit" ? (() => { const d = dues.get(s.id); return d ? <span data-testid="sale-due" className={`whitespace-nowrap rounded-full px-2 py-0.5 font-semibold ${d.status === "paid" ? "bg-teal-50 text-brand-dark" : d.overdue ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}>آجل · {DUE_LABEL[d.status]}{d.remaining ? ` (${money(d.remaining)})` : ""}</span> : "آجل"; })() : <span className="text-muted">نقدي</span>}
                  </td>
                  {delivery && (
                    <td className="px-4 py-3 text-xs">
                      {s.status !== "done" ? <span className="text-muted">—</span> : (
                        <button onClick={() => { setDelivered([s.id], !s.delivered_at); refresh(); }} data-testid="sale-delivery" title={s.delivered_at ? "اضغط لإلغاء التسليم" : "اضغط عند تسليم المنتجات للزبون"}
                          className={`whitespace-nowrap rounded-full px-2 py-0.5 font-semibold ${s.delivered_at ? "bg-teal-50 text-brand-dark" : "bg-amber-50 text-amber-800"}`}>
                          {s.delivered_at ? `سُلِّمت ${new Date(s.delivered_at).toLocaleDateString("en-CA")}` : "لم تُسلَّم"}
                        </button>
                      )}
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      <button onClick={() => setSel(s)} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1 text-xs hover:bg-canvas"><Printer className="size-3.5" /> عرض/طباعة</button>
                      <Link href={`/station/invoice/${s.id}`} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1 text-xs hover:bg-canvas">PDF / واتساب</Link>
                      {s.status === "done" && <Link href={`/station?edit=${s.id}`} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1 text-xs hover:bg-canvas"><Pencil className="size-3.5" /> تعديل</Link>}
                      <button onClick={() => remove([s.id])} title="حذف الفاتورة" aria-label="حذف الفاتورة" className="grid size-7 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length < filtered.length && (
          <div ref={endRef} className="border-t border-line p-3 text-center">
            <button onClick={() => setShownN({ sig, n: limit + PAGE })} className="rounded-lg border border-line px-4 py-1.5 text-xs hover:bg-canvas">عرض المزيد ({filtered.length - rows.length} متبقية)</button>
          </div>
        )}
      </div>

      {sel && settings && prefs && (
        <>
          <div className="no-print mt-4 flex items-center justify-center gap-2">
            <div className="flex overflow-hidden rounded-lg border border-line text-sm">
              {PAPERS.map(([x, t]) => (
                <button key={x} onClick={() => setPaper(x)} className={`px-3 py-1.5 ${paper === x ? "bg-brand text-white" : "hover:bg-canvas"}`}>{t}</button>
              ))}
            </div>
            <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
              <Printer className="size-4" /> طباعة {paper === "80mm" ? "إيصال" : paper}
            </button>
          </div>
          <div className="mt-4">
            <DocFrame>
              <InvoiceDoc
                s={settings}
                showRep={prefs.showRep}
                x={{ ...printExtras(prefs, settings), receipt: paper === "80mm" }}
                sale={{ ...sel, lab_phone: lab?.phone ?? null, lab_address: [lab?.city, lab?.address].filter(Boolean).join(" - ") || null }}
              />
            </DocFrame>
          </div>
        </>
      )}
    </div>
  );
}
