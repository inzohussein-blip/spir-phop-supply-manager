"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ScanSearch, Search, Printer, PackageCheck, ShoppingBag, Undo2, Trash2, ClipboardCheck } from "lucide-react";
import { getDevices, getItems, getLots, getMoves, getReturns, getSales, lotBalances, lotCosts, saleRef } from "@/lib/supply/store";
import { getPurchases } from "@/lib/purchasing/store";
import { getPrefs } from "@/lib/supply/prefs";
import { todayYmd } from "@/lib/local/util";
import { money } from "@/lib/utils";

interface Event { at: string; kind: "in" | "sale" | "free" | "return" | "dispose" | "adjust"; qty: number; who: string; href?: string; note?: string }
const KIND: Record<Event["kind"], [string, typeof PackageCheck, string]> = {
  in: ["وارد", PackageCheck, "text-emerald-700"], sale: ["بيع", ShoppingBag, "text-ink"], free: ["مجاني", ShoppingBag, "text-emerald-700"],
  return: ["مرتجع", Undo2, "text-sky-700"], dispose: ["إتلاف", Trash2, "text-red-700"], adjust: ["تسوية / جرد", ClipboardCheck, "text-muted"],
};
const day = (ms: number) => new Date(ms).toLocaleDateString("en-CA");

/**
 * «تتبّع اللوت»: where a batch came from and where it went — received (from which supplier), sold
 * or given free (to which labs, on which invoices), returned, written off or counted — with its
 * balance. For a supplier's recall: the labs that received the lot, printable.
 */
export default function LotTracePage() {
  const [q, setQ] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data (browser storage, address bar, media) is read once the page is on screen, never while rendering on the server
    setQ(new URLSearchParams(window.location.search).get("q") ?? "");
  }, []);
  const data = useMemo(() => {
    const items = new Map(getItems().map((i) => [i.id, i]));
    const devices = new Map(getDevices().map((d) => [d.id, d.name]));
    return { lots: getLots(), items, devices, bal: lotBalances(), cost: lotCosts(), moves: getMoves(), sales: getSales(), returns: getReturns(), purchases: new Map(getPurchases().map((p) => [p.id, p])) };
  }, []);
  const prefs = getPrefs();
  const today = todayYmd();
  const t = q.trim().toLowerCase();
  const found = t ? data.lots.filter((l) => l.lot.toLowerCase().includes(t) || (data.items.get(l.item_id)?.name ?? "").toLowerCase().includes(t)) : [];

  const trace = (lotId: string): Event[] => {
    const ev: Event[] = [];
    for (const m of data.moves) {
      if (m.lotId !== lotId) continue;
      if (m.kind === "in") {
        const p = m.purchaseId ? data.purchases.get(m.purchaseId) : undefined;
        ev.push({ at: p?.date ?? day(m.at), kind: "in", qty: m.qty, who: p?.supplierName ?? (p ? "مشتريات" : m.note ?? "إدخال مخزني"), note: m.unit_cost != null ? `بكلفة ${money(m.unit_cost)}` : undefined });
      } else if (m.kind === "adjust") {
        ev.push({ at: day(m.at), kind: m.dispose ? "dispose" : "adjust", qty: m.qty, who: m.note ?? "" });
      }
    }
    for (const s of data.sales) {
      if (s.status !== "done") continue;
      for (const l of s.lines) for (const x of l.lots ?? []) if (x.lot_id === lotId) ev.push({ at: s.sale_date, kind: l.is_free ? "free" : "sale", qty: -x.qty, who: s.lab_name, href: `/station/invoice/${s.id}`, note: `فاتورة ${saleRef(s)}` });
    }
    for (const r of data.returns) for (const l of r.lines) for (const x of l.lots ?? []) if (x.lot_id === lotId) ev.push({ at: r.date, kind: "return", qty: x.qty, who: r.lab_name, href: `/station/invoice/${r.sale_id}`, note: `مرتجع ${r.return_ref}` });
    return ev.sort((a, b) => a.at.localeCompare(b.at));
  };

  const all = useMemo(() => data.lots.map((l) => ({ ...l, balance: data.bal.get(l.id) ?? 0 })).sort((a, b) => (a.expiry ?? "9999").localeCompare(b.expiry ?? "9999")), [data]);

  return (
    <div>
      <div className="no-print mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><ScanSearch className="size-6" /> تتبّع اللوت</h1>
          <p className="mt-1 text-sm text-muted">من أين جاءت الدفعة وإلى أين ذهبت: الوارد ومن أي مورّد، والمبيع والمجاني ولأي مختبر وبأي فاتورة، والمرتجع والإتلاف والجرد — مع رصيدها. مفيد عند سحب دفعة معيبة.</p>
        </div>
        {found.length > 0 && <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas"><Printer className="size-4" /> طباعة</button>}
      </div>
      <div className="no-print mb-4 flex items-center gap-2 rounded-lg border border-line bg-surface px-3">
        <Search className="size-4 text-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="اكتب رقم اللوت أو اسم المادة…" aria-label="رقم اللوت" data-testid="lot-search" dir="auto" className="w-full bg-transparent py-2.5 text-sm outline-none" autoFocus />
      </div>

      {!t && (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
          <table className="w-full min-w-[640px] text-sm" data-testid="lots-all">
            <thead className="border-b border-line text-right text-muted"><tr><th className="px-4 py-3 font-medium">اللوت</th><th className="px-4 py-3 font-medium">المادة</th><th className="px-4 py-3 font-medium">الجهاز</th><th className="px-4 py-3 font-medium">الإكسباير</th><th className="px-4 py-3 font-medium">الرصيد</th></tr></thead>
            <tbody>
              {all.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-muted">لا دفعات بعد{prefs.lots ? "" : " — فعّل «الدفعات وتواريخ الانتهاء» من الإعدادات"}.</td></tr>}
              {all.map((l) => {
                const it = data.items.get(l.item_id);
                return (
                  <tr key={l.id} className="border-b border-line last:border-0 hover:bg-canvas">
                    <td className="px-4 py-2"><button onClick={() => setQ(l.lot)} className="font-semibold text-brand-dark hover:underline" dir="ltr">{l.lot}</button></td>
                    <td className="px-4 py-2">{it?.name ?? "—"}</td>
                    <td className="px-4 py-2 text-xs text-muted">{data.devices.get(it?.deviceId ?? "") ?? "—"}</td>
                    <td className={`px-4 py-2 tabular-nums ${l.expiry && l.expiry < today ? "font-semibold text-red-600" : ""}`}>{l.expiry ?? "—"}{l.expiry && l.expiry < today ? " (منتهية)" : ""}</td>
                    <td className="px-4 py-2 tabular-nums">{l.balance}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {t && found.length === 0 && <p className="rounded-xl border border-line bg-surface p-6 text-center text-sm text-muted">لا دفعة بهذا الرقم.</p>}
      <div className="flex flex-col gap-4">
        {found.map((l) => {
          const it = data.items.get(l.item_id);
          const ev = trace(l.id);
          const labs = [...new Set(ev.filter((e) => e.kind === "sale" || e.kind === "free").map((e) => e.who))];
          const sum = (k: Event["kind"]) => ev.filter((e) => e.kind === k).reduce((a, e) => a + Math.abs(e.qty), 0);
          const expired = !!l.expiry && l.expiry < today;
          return (
            <section key={l.id} className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]" data-testid="lot-trace" data-lot={l.lot}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-lg font-bold"><span dir="ltr">{l.lot}</span> — {it?.name ?? "مادة محذوفة"}</div>
                  <div className="text-xs text-muted">{data.devices.get(it?.deviceId ?? "") ?? "بدون جهاز"} · الإكسباير: <b className={expired ? "text-red-600" : ""}>{l.expiry ?? "—"}{expired ? " (منتهية)" : ""}</b>{data.cost.get(l.id) != null && ` · كلفة الدفعة ${money(data.cost.get(l.id)!)}`}</div>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">وارد {sum("in")}</span>
                  <span className="rounded-full bg-canvas px-2.5 py-1">مبيع {sum("sale")}</span>
                  <span className="rounded-full bg-canvas px-2.5 py-1">مجاني {sum("free")}</span>
                  {sum("return") > 0 && <span className="rounded-full bg-sky-50 px-2.5 py-1 text-sky-800">مرتجع {sum("return")}</span>}
                  {sum("dispose") > 0 && <span className="rounded-full bg-red-50 px-2.5 py-1 text-red-700">مُتلف {sum("dispose")}</span>}
                  <span className="rounded-full bg-brand-light px-2.5 py-1 font-semibold text-brand-dark" data-testid="lot-balance">الرصيد {data.bal.get(l.id) ?? 0}</span>
                </div>
              </div>
              <div className="mt-3 rounded-xl bg-canvas p-3 text-sm" data-testid="lot-labs">
                <b>وصلت إلى {labs.length} مختبر:</b> {labs.length ? labs.join("، ") : "—"}
              </div>
              <table className="mt-3 w-full text-sm">
                <thead className="text-right text-xs text-muted"><tr className="border-b border-line"><th className="py-2 font-medium">التاريخ</th><th className="py-2 font-medium">الحركة</th><th className="py-2 font-medium">الجهة</th><th className="py-2 font-medium">الكمية</th><th className="py-2 font-medium">تفاصيل</th></tr></thead>
                <tbody>
                  {ev.length === 0 && <tr><td colSpan={5} className="py-3 text-center text-muted">لا حركة.</td></tr>}
                  {ev.map((e, i) => {
                    const [label, Icon, tone] = KIND[e.kind];
                    return (
                      <tr key={i} className="border-b border-line last:border-0">
                        <td className="py-1.5 pe-3 tabular-nums text-xs text-muted">{e.at}</td>
                        <td className={`py-1.5 pe-3 ${tone}`}><span className="inline-flex items-center gap-1"><Icon className="size-3.5" /> {label}</span></td>
                        <td className="py-1.5 pe-3">{e.who}</td>
                        <td className={`py-1.5 pe-3 font-semibold tabular-nums ${e.qty < 0 ? "text-red-600" : "text-emerald-700"}`} dir="ltr" style={{ textAlign: "right" }}>{e.qty > 0 ? `+${e.qty}` : e.qty}</td>
                        <td className="py-1.5 text-xs text-muted">{e.href ? <Link href={e.href} className="text-brand-dark underline">{e.note}</Link> : e.note ?? ""}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          );
        })}
      </div>
    </div>
  );
}
