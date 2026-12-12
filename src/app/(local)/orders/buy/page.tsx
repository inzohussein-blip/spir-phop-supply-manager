"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plane, ExternalLink, Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import { todayYmd } from "@/lib/local/util";
import { getOrders, getPlatforms, setStatusMany, stageOf, type Order, type OrderStatus, type Platform } from "@/lib/orders/store";
import { PageTitle, Panel, StageBadge, iqd, inp, btn } from "@/components/orders/ui";

const STEPS: { from: OrderStatus; to: OrderStatus; title: string; hint: string; field?: "supplierRef" | "tracking" }[] = [
  { from: "confirmed", to: "ordered", title: "يجب طلبها من المورّد", hint: "طلبات مؤكَّدة لم تُشترَ بعد — اشترها من الموقع ثم علّمها «طُلب من المورّد» برقم طلب المورّد.", field: "supplierRef" },
  { from: "ordered", to: "shipped", title: "بانتظار الشحن", hint: "اشتُريت ولم يشحنها المورّد بعد — عند الشحن علّمها «في الشحن» برقم التتبع.", field: "tracking" },
  { from: "shipped", to: "arrived", title: "في الطريق إلى المستودع", hint: "عند وصولها علّمها «وصل المستودع»: تدخل منتجاتها المخزن بكلفتها." },
];

/** «الشراء من المورّدين»: what to buy from each site for the customers, and the shipments on the way. */
export default function BuyPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [ref, setRef] = useState("");
  const [eta, setEta] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const reload = () => setOrders(getOrders().filter((o) => o.source !== "stock"));
  // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data is read once the page is on screen
  useEffect(() => { reload(); setPlatforms(getPlatforms()); }, []);

  const pname = (id?: string) => platforms.find((p) => p.id === id)?.name ?? "بلا مورّد";
  /** Each order under the supplier of its first supplier line (an order with several suppliers shows under each). */
  const grouped = useMemo(() => STEPS.map((st) => {
    const list = orders.filter((o) => o.status === st.from);
    const by = new Map<string, Order[]>();
    for (const o of list) {
      const ids = [...new Set(o.lines.filter((l) => l.kind === "ext").map((l) => l.platformId ?? ""))];
      for (const id of ids.length ? ids : [""]) by.set(id, [...(by.get(id) ?? []), o]);
    }
    return { ...st, list, by: [...by.entries()].sort((a, b) => b[1].length - a[1].length) };
  }), [orders]);

  async function move(ids: string[], to: OrderStatus, field?: "supplierRef" | "tracking") {
    if (!ids.length) return;
    setBusy(true);
    const r = await setStatusMany(ids, to, { ...(field && ref.trim() ? { [field]: ref.trim() } : {}), ...(eta ? { eta } : {}) });
    setBusy(false); setSel(new Set()); setRef(""); setEta("");
    setMsg(`${r.done} طلب صار «${stageOf(to).label}».${r.errors.length ? ` تعذّر: ${r.errors.join("، ")}` : ""}`);
    reload();
  }
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const copyLinks = (list: Order[], pid: string) => {
    const text = list.flatMap((o) => o.lines.filter((l) => l.kind === "ext" && (l.platformId ?? "") === pid).map((l) => `${l.qty} × ${l.name}${l.options ? ` (${l.options})` : ""}${l.url ? `\n${l.url}` : ""}`)).join("\n\n");
    void navigator.clipboard?.writeText(text);
    setMsg("نُسخت روابط المنتجات — الصقها في الموقع أو أرسلها.");
  };

  return (
    <div>
      <PageTitle icon={<Plane />} title="الشراء من المورّدين" subtitle="ما يجب شراؤه من كل موقع لطلبات الزبائن، والشحنات في الطريق. حدّد عدة طلبات واشترها مرة واحدة." />
      {msg && <p className="mb-3 rounded-lg bg-brand-light px-3 py-2 text-sm text-brand-dark" data-testid="buy-msg">{msg}</p>}
      <div className="flex flex-col gap-5">
        {grouped.map((st) => (
          <Panel key={st.from} title={<>{st.title} <span className="text-sm font-normal text-muted">({st.list.length})</span></>} testid={`buy-${st.from}`}>
            <p className="mb-3 text-xs text-muted">{st.hint}</p>
            {st.list.length === 0 ? <p className="py-3 text-center text-sm text-muted">لا شيء هنا.</p> : (
              <>
                {st.by.map(([pid, list]) => {
                  const p = platforms.find((x) => x.id === pid);
                  const lines = list.flatMap((o) => o.lines.filter((l) => l.kind === "ext" && (l.platformId ?? "") === pid));
                  const foreign = lines.reduce((a, l) => a + (l.foreignPrice ?? 0) * l.qty, 0);
                  return (
                    <div key={pid} className="mb-4 rounded-xl border border-line">
                      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-canvas px-3 py-2 text-sm">
                        <b>{pname(pid)}</b>
                        <span className="text-xs text-muted">{lines.reduce((a, l) => a + l.qty, 0)} قطعة{foreign ? ` · ${foreign.toFixed(2)} ${p?.currency ?? ""}` : ""} · كلفة {iqd(lines.reduce((a, l) => a + l.qty * l.unitCost, 0))}</span>
                        {p?.url && <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-brand-dark underline">فتح الموقع <ExternalLink className="size-3" /></a>}
                        {st.from === "confirmed" && <button onClick={() => copyLinks(list, pid)} className="ms-auto inline-flex items-center gap-1 text-xs text-brand-dark underline"><Copy className="size-3" /> نسخ الروابط</button>}
                      </div>
                      <table className="w-full text-sm">
                        <tbody>
                          {list.map((o) => (
                            <tr key={`${pid}-${o.id}`} className="border-b border-line last:border-0 align-top">
                              <td className="w-8 px-3 py-2"><input type="checkbox" checked={sel.has(o.id)} onChange={() => toggle(o.id)} aria-label={`تحديد ${o.ref}`} className="size-4" /></td>
                              <td className="px-2 py-2"><Link href={`/orders/view?id=${o.id}`} className="font-mono text-xs text-brand-dark underline" dir="ltr">{o.ref}</Link><div className="text-xs">{o.customer.name}</div></td>
                              <td className="px-2 py-2 text-xs">
                                {o.lines.filter((l) => l.kind === "ext" && (l.platformId ?? "") === pid).map((l) => (
                                  <div key={l.id}>{l.qty} × {l.url ? <a href={l.url} target="_blank" rel="noreferrer" className="underline">{l.name}</a> : l.name}{l.options ? <span className="text-muted"> ({l.options})</span> : null}{l.foreignPrice ? <span className="text-muted" dir="ltr"> · {l.foreignPrice} {l.currency}</span> : null}</div>
                                ))}
                                {o.cartUrl && <a href={o.cartUrl} target="_blank" rel="noreferrer" className="text-brand-dark underline">رابط السلة</a>}
                              </td>
                              <td className="px-2 py-2 text-xs">{o.supplierRef && <div dir="ltr">#{o.supplierRef}</div>}{o.tracking && <div dir="ltr">{o.tracking}</div>}{o.eta && <div className={cn(o.eta < todayYmd() && "font-semibold text-red-600")}>يصل {o.eta}</div>}</td>
                              <td className="px-2 py-2"><StageBadge status={o.status} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })}
                <div className="flex flex-wrap items-end gap-2 rounded-xl bg-canvas p-3">
                  <span className="text-sm">المحدَّد هنا: <b className="tabular-nums">{st.list.filter((o) => sel.has(o.id)).length}</b></span>
                  {st.field && <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder={st.field === "supplierRef" ? "رقم طلب المورّد" : "رقم التتبع"} dir="ltr" className={`${inp} w-52`} aria-label={st.field === "supplierRef" ? "رقم طلب المورّد للمحدَّد" : "رقم التتبع للمحدَّد"} />}
                  {st.from !== "shipped" && <label className="text-xs text-muted">الوصول المتوقع<input type="date" value={eta} onChange={(e) => setEta(e.target.value)} className={`${inp} mt-1 w-40`} /></label>}
                  <button disabled={busy || !st.list.some((o) => sel.has(o.id))} onClick={() => move(st.list.filter((o) => sel.has(o.id)).map((o) => o.id), st.to, st.field)} className={btn} data-testid={`buy-move-${st.to}`}>
                    ← {stageOf(st.to).label}
                  </button>
                </div>
              </>
            )}
          </Panel>
        ))}
      </div>
    </div>
  );
}
