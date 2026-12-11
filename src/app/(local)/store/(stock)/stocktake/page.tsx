"use client";

import { Fragment, useMemo, useState } from "react";
import { ClipboardCheck, Search, Save, Printer, History, SlidersHorizontal, FileText } from "lucide-react";
import { TableDoc } from "@/components/docs/TableDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { getCounts, getDevices, getItems, getLots, getMoves, getReturns, getSales, getSettings, lotBalances, saveCount, lastCountDate, type StockCount } from "@/lib/supply/store";
import { getPrefs, printExtras, savePrefs, type StationPrefs } from "@/lib/supply/prefs";
import { daysBetween } from "@/lib/supply/analytics";
import { todayYmd } from "@/lib/local/util";
import { toNumber } from "@/lib/digits";
import { money } from "@/lib/utils";

interface Sold { date: string; lab: string; qty: number; free: boolean }
interface Row {
  key: string; item_id: string; lot_id?: string; whole?: boolean; name: string; lot?: string; expiry?: string; device: string;
  system: number; unit: string; cost: number; price: number; sold: number; free: number; received: number; sales: Sold[];
}
type Extra = "countLots" | "countExpiry" | "countReceived" | "countSaleDetails" | "countValue" | "countCost";
const EXTRAS: [Extra, string][] = [
  ["countLots", "اللوت (سطر لكل دفعة)"], ["countExpiry", "الإكسباير"], ["countReceived", "الوارد"],
  ["countSaleDetails", "تاريخ البيع ولمن"], ["countValue", "قيمة المتبقي"], ["countCost", "الكلفة"],
];
const dayStart = (ymd: string) => new Date(`${ymd}T00:00:00`).getTime();

/**
 * «الجرد»: per device, each material with what was sold, what was given free and what remains in the
 * system, then the count actually on the shelf (optional) and the sale price. The figures cover a
 * period (since the last stocktake by default). Extra columns come from the settings (or the
 * «أعمدة إضافية» here): a row per batch, expiry, received, the sales (date and to whom), value, cost.
 * Differences become adjustments in the stock movements, and each count is kept with its record.
 */
export default function StationStocktakePage() {
  const [prefs, setPrefsState] = useState<StationPrefs>(() => getPrefs());
  const toggle = (k: Extra) => { savePrefs({ [k]: !prefs[k] }); setPrefsState(getPrefs()); };
  const byLot = prefs.lots && prefs.countLots;
  const last = lastCountDate();
  const [period, setPeriod] = useState<"last" | "all" | "custom">(last ? "last" : "all");
  const [from, setFrom] = useState(last ?? "");
  const [to, setTo] = useState(todayYmd());
  const range = useMemo((): [string, string] => (period === "all" ? ["", "9999-12-31"] : period === "last" ? [last ?? "", "9999-12-31"] : [from, to || "9999-12-31"]), [period, from, to, last]);
  const [tick, setTick] = useState(0);

  const rows = useMemo<Row[]>(() => {
    const [f, t] = range;
    const inRange = (ymd: string) => (!f || ymd >= f) && ymd <= t;
    const fromMs = f ? dayStart(f) : 0, toMs = t === "9999-12-31" ? Infinity : dayStart(t) + 86_400_000;
    const bal = lotBalances();
    const lots = getLots();
    const devices = new Map(getDevices().map((d) => [d.id, d.name]));
    const sales = getSales().filter((s) => s.status === "done" && inRange(s.sale_date));
    const returns = getReturns().filter((r) => inRange(r.date));
    const moves = getMoves().filter((m) => m.kind === "in" && m.at >= fromMs && m.at < toMs);
    // What a row's batch filter keeps of a line (all of it, its part of one batch, or its unbatched part).
    type Pick = { lot?: string; rest?: boolean };
    const part = (qty: number, ls: { lot_id: string; qty: number }[] | undefined, pk: Pick) =>
      pk.lot ? (ls ?? []).filter((x) => x.lot_id === pk.lot).reduce((a, x) => a + x.qty, 0)
        : pk.rest ? qty - (ls ?? []).reduce((a, x) => a + x.qty, 0) : qty;
    const figures = (itemId: string, pk: Pick) => {
      let sold = 0, free = 0;
      const list: Sold[] = [];
      for (const s of sales) for (const l of s.lines) {
        if (l.item_id !== itemId) continue;
        const q = part(Number(l.qty), l.lots, pk);
        if (!q) continue;
        if (l.is_free) free += q; else sold += q;
        list.push({ date: s.sale_date, lab: s.lab_name, qty: q, free: !!l.is_free });
      }
      for (const r of returns) for (const l of r.lines) if (l.item_id === itemId) sold -= part(Number(l.qty), l.lots, pk);
      const received = moves.filter((m) => m.itemId === itemId && (pk.lot ? m.lotId === pk.lot : pk.rest ? !m.lotId : true)).reduce((a, m) => a + m.qty, 0);
      return { sold, free, received, sales: list.sort((a, b) => b.date.localeCompare(a.date)) };
    };
    const out: Row[] = [];
    for (const i of getItems().filter((x) => x.is_active)) {
      const mine = lots.filter((l) => l.item_id === i.id && (bal.get(l.id) ?? 0) !== 0);
      const inLots = mine.reduce((a, l) => a + Math.max(0, bal.get(l.id) ?? 0), 0);
      const base = { item_id: i.id, name: i.name, device: devices.get(i.deviceId ?? "") ?? "بدون جهاز", unit: i.unit, cost: i.cost, price: i.price };
      if (byLot) {
        for (const l of mine) out.push({ ...base, key: `${i.id}:${l.id}`, lot_id: l.id, lot: l.lot, expiry: l.expiry, system: bal.get(l.id) ?? 0, ...figures(i.id, { lot: l.id }) });
        const rest = i.quantity - inLots;
        if (rest !== 0 || !mine.length) out.push({ ...base, key: i.id, lot: mine.length ? "بدون دفعة" : undefined, expiry: mine.length ? undefined : i.expiry, system: rest, ...figures(i.id, mine.length ? { rest: true } : {}) });
      } else {
        const exp = mine.map((l) => l.expiry).filter(Boolean).sort()[0] ?? i.expiry;
        out.push({ ...base, key: i.id, whole: mine.length > 0, lot: mine.length ? mine.map((l) => l.lot).join("، ") : undefined, expiry: exp, system: i.quantity, ...figures(i.id, {}) });
      }
    }
    return out.sort((a, b) => a.device.localeCompare(b.device) || a.name.localeCompare(b.name));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberate: re-run only on the listed values
  }, [tick, byLot, range]);

  const [counted, setCounted] = useState<Record<string, string>>({});
  const [q, setQ] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(todayYmd());
  const [msg, setMsg] = useState("");
  const [showExtras, setShowExtras] = useState(false);
  const counts = useMemo(() => [...getCounts()].sort((a, b) => b.created_at - a.created_at), [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sel, setSel] = useState<StockCount | null>(null);
  const [sheet, setSheet] = useState(false);
  const t = q.trim().toLowerCase();
  const shown = rows.filter((r) => !t || r.name.toLowerCase().includes(t) || r.device.toLowerCase().includes(t) || (r.lot ?? "").toLowerCase().includes(t));
  const groups = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of shown) m.set(r.device, [...(m.get(r.device) ?? []), r]);
    return [...m.entries()];
  }, [shown]);
  const entered = rows.filter((r) => counted[r.key]?.trim());
  const diffValue = entered.reduce((a, r) => a + (toNumber(counted[r.key]) - r.system) * r.cost, 0);
  const tot = shown.reduce((a, r) => ({ sold: a.sold + r.sold, free: a.free + r.free, system: a.system + r.system, value: a.value + r.system * r.price }), { sold: 0, free: 0, system: 0, value: 0 });

  async function save() {
    const r = await saveCount({ date, note, lines: entered.map((x) => ({ item_id: x.item_id, lot_id: x.lot_id, whole: x.whole, counted: toNumber(counted[x.key]) })) });
    if (!r.ok) { setMsg(r.error ?? ""); return; }
    setMsg(`حُفظ الجرد: ${entered.length} سطر، والفروقات أُضيفت إلى حركة المخزن.`);
    setCounted({}); setNote(""); setTick((n) => n + 1); setSheet(false);
    setSel(getCounts().find((c) => c.id === r.id) ?? null);
  }
  const s = getSettings();
  const lotCol = byLot;
  const cols = 9 + (lotCol ? 1 : 0) + (prefs.countExpiry ? 1 : 0) + (prefs.countReceived ? 1 : 0) + (prefs.countValue ? 1 : 0) + (prefs.countCost ? 1 : 0) + (prefs.countSaleDetails ? 1 : 0);
  const periodLabel = period === "all" ? "كل المدة" : period === "last" ? `منذ آخر جرد (${last})` : `${from || "البداية"} ← ${to || "اليوم"}`;

  return (
    <div>
      <div className="no-print mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><ClipboardCheck className="size-6" /> الجرد</h1>
          <p className="mt-1 text-sm text-muted">لكل جهاز موادّه: ما بيع، وما أُعطي مجاناً، والمتبقي في النظام. اكتب العدد الفعلي بالمخزن (اختياري — اترك الفارغ لما لم يُعدّ)، والفرق يُسجَّل تسويةً في حركة المخزن.</p>
          <p className="mt-1 text-xs text-muted">آخر جرد: <b>{last ?? "لم يُجرَ بعد"}</b>{last && ` (قبل ${daysBetween(last, todayYmd())} يوم)`}{prefs.stocktakeEveryDays > 0 && ` · التذكير كل ${prefs.stocktakeEveryDays} يوم`}</p>
        </div>
        <button onClick={() => { setSel(null); setSheet(true); }} data-testid="count-sheet" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas"><FileText className="size-4" /> طباعة ورقة الجرد</button>
      </div>

      <div className="no-print mb-3 flex flex-wrap items-center gap-2">
        <div className="flex min-w-56 flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3">
          <Search className="size-4 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالجهاز أو المادة أو اللوت…" className="w-full bg-transparent py-2 text-sm outline-none" />
        </div>
        <label className="flex items-center gap-1.5 text-sm">الفترة
          <select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)} aria-label="فترة البيع" data-testid="count-period" className="rounded-lg border border-line bg-surface px-2 py-2 text-sm">
            {last && <option value="last">منذ آخر جرد</option>}
            <option value="all">كل المدة</option>
            <option value="custom">من — إلى</option>
          </select>
        </label>
        {period === "custom" && <>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="من تاريخ" className="rounded-lg border border-line bg-surface px-2 py-2 text-sm" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="إلى تاريخ" className="rounded-lg border border-line bg-surface px-2 py-2 text-sm" />
        </>}
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="تاريخ الجرد" title="تاريخ الجرد" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm" />
        <button onClick={() => setShowExtras((v) => !v)} aria-expanded={showExtras} data-testid="count-extras-toggle" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas"><SlidersHorizontal className="size-4" /> أعمدة إضافية</button>
      </div>
      {showExtras && (
        <div className="no-print mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3 text-sm" data-testid="count-extras">
          {EXTRAS.filter(([k]) => k !== "countLots" || prefs.lots).map(([k, l]) => (
            <label key={k} className="flex items-center gap-1.5"><input type="checkbox" checked={prefs[k]} onChange={() => toggle(k)} aria-label={l} /> {l}</label>
          ))}
          <span className="text-xs text-muted">تُحفظ في الإعدادات (المزايا ← الجرد الدوري).</span>
        </div>
      )}
      {msg && <p className="no-print mb-3 text-sm text-brand-dark" role="status">{msg}</p>}

      <div className="no-print overflow-x-auto rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
        <table className="w-full min-w-[900px] text-sm" data-testid="count-list">
          <thead className="border-b border-line text-right text-muted">
            <tr>
              <th className="px-3 py-3 font-medium">الجهاز</th>
              <th className="px-3 py-3 font-medium">المادة</th>
              {lotCol && <th className="px-3 py-3 font-medium">اللوت</th>}
              {prefs.countExpiry && <th className="px-3 py-3 font-medium">الإكسباير</th>}
              {prefs.countReceived && <th className="px-3 py-3 font-medium">الوارد</th>}
              <th className="px-3 py-3 font-medium">ما تم بيعه</th>
              <th className="px-3 py-3 font-medium">ما أُعطي مجاناً</th>
              <th className="px-3 py-3 font-medium">المتبقي</th>
              <th className="px-3 py-3 font-medium">العدد الفعلي بالمخزن <span className="font-normal">(اختياري)</span></th>
              <th className="px-3 py-3 font-medium">الفرق</th>
              <th className="px-3 py-3 font-medium">سعر البيع</th>
              {prefs.countValue && <th className="px-3 py-3 font-medium">قيمة المتبقي</th>}
              {prefs.countCost && <th className="px-3 py-3 font-medium">الكلفة</th>}
              {prefs.countSaleDetails && <th className="px-3 py-3 font-medium">تاريخ البيع ولمن</th>}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={cols} className="px-4 py-8 text-center text-muted">لا مواد</td></tr>}
            {groups.map(([device, list]) => (
              <Fragment key={device}>
                {list.map((r, idx) => {
                  const c = counted[r.key];
                  const diff = c?.trim() ? toNumber(c) - r.system : null;
                  return (
                    <tr key={r.key} data-item={r.name} data-lot={r.lot ?? ""} className={`border-line hover:bg-canvas ${idx === list.length - 1 ? "border-b-2" : "border-b"} last:border-0`}>
                      {idx === 0 && <td rowSpan={list.length} className="border-e border-line bg-canvas/60 px-3 py-2 align-top font-semibold" data-testid="count-device">{device}<div className="text-[11px] font-normal text-muted">{list.length} مادة</div></td>}
                      <td className="px-3 py-2 font-medium">{r.name}</td>
                      {lotCol && <td className="px-3 py-2 text-xs" dir="ltr" style={{ textAlign: "right" }}>{r.lot ?? "—"}</td>}
                      {prefs.countExpiry && <td className="px-3 py-2 text-xs tabular-nums">{r.expiry ?? "—"}</td>}
                      {prefs.countReceived && <td className="px-3 py-2 tabular-nums text-emerald-700">{r.received || "—"}</td>}
                      <td className="px-3 py-2 tabular-nums" data-testid="count-sold">{r.sold}</td>
                      <td className="px-3 py-2 tabular-nums" data-testid="count-free">{r.free}</td>
                      <td className="px-3 py-2 font-semibold tabular-nums" data-testid="count-system">{r.system} {r.unit}</td>
                      <td className="px-3 py-2"><input value={c ?? ""} onChange={(e) => setCounted({ ...counted, [r.key]: e.target.value })} inputMode="numeric" dir="ltr" placeholder="—" aria-label={`معدود ${r.name}${r.lot && byLot ? ` ${r.lot}` : ""}`} className="w-24 rounded-lg border border-line bg-surface px-2 py-1.5 text-center text-sm tabular-nums outline-none focus:border-brand" /></td>
                      <td className={`px-3 py-2 font-semibold tabular-nums ${diff == null ? "text-muted" : diff < 0 ? "text-red-600" : diff > 0 ? "text-emerald-700" : ""}`} dir="ltr" style={{ textAlign: "right" }}>{diff == null ? "—" : diff > 0 ? `+${diff}` : diff}</td>
                      <td className="px-3 py-2 tabular-nums">{money(r.price)}</td>
                      {prefs.countValue && <td className="px-3 py-2 tabular-nums">{money(r.system * r.price)}</td>}
                      {prefs.countCost && <td className="px-3 py-2 tabular-nums text-muted">{money(r.cost)}</td>}
                      {prefs.countSaleDetails && (
                        <td className="max-w-64 px-3 py-2 text-[11px] text-muted" data-testid="count-sales">
                          {r.sales.length === 0 ? "—" : <>
                            {r.sales.slice(0, 3).map((x, j) => <div key={j}>{x.date} · {x.lab} × {x.qty}{x.free ? " (مجاني)" : ""}</div>)}
                            {r.sales.length > 3 && <div className="font-semibold">+{r.sales.length - 3} أخرى</div>}
                          </>}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
          {shown.length > 0 && (
            <tfoot className="border-t-2 border-line bg-canvas/60 font-semibold">
              <tr>
                <td className="px-3 py-2" colSpan={2 + (lotCol ? 1 : 0) + (prefs.countExpiry ? 1 : 0) + (prefs.countReceived ? 1 : 0)}>المجموع · {periodLabel}</td>
                <td className="px-3 py-2 tabular-nums">{tot.sold}</td>
                <td className="px-3 py-2 tabular-nums">{tot.free}</td>
                <td className="px-3 py-2 tabular-nums">{tot.system}</td>
                <td colSpan={3} />
                {prefs.countValue && <td className="px-3 py-2 tabular-nums">{money(tot.value)}</td>}
                {prefs.countCost && <td />}
                {prefs.countSaleDetails && <td />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <div className="no-print mt-3 flex flex-wrap items-center gap-2">
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة على الجرد (اختياري)" className="min-w-56 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm" />
        <span className="text-sm">قيمة الفروقات: <b className={`tabular-nums ${diffValue < 0 ? "text-red-600" : ""}`}>{money(diffValue)}</b></span>
        <button onClick={save} disabled={!entered.length} data-testid="count-save" className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"><Save className="size-4" /> حفظ الجرد ({entered.length})</button>
      </div>

      <div className="no-print mt-6 rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
        <div className="mb-3 flex items-center gap-2 text-sm font-bold"><History className="size-4 text-brand" /> سجل الجرد</div>
        {counts.length === 0 ? <p className="py-3 text-center text-sm text-muted">لا جرد بعد.</p> : (
          <ul className="flex flex-col gap-1.5">
            {counts.map((c) => {
              const v = c.lines.reduce((a, l) => a + l.value, 0);
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-canvas px-3 py-2 text-sm">
                  <b className="tabular-nums">{c.date}</b>
                  <span className="flex-1 text-muted">{c.lines.length} سطر · {c.lines.filter((l) => l.diff).length} فرق{c.note ? ` · ${c.note}` : ""}</span>
                  <b className={`tabular-nums ${v < 0 ? "text-red-600" : ""}`}>{money(v)}</b>
                  <button onClick={() => { setSheet(false); setSel(c); }} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-0.5 text-xs hover:bg-surface"><Printer className="size-3.5" /> طباعة</button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {sheet && !sel && (
        <div className="mt-4">
          <div className="no-print mb-3 flex justify-end"><DocActions fileName={`stocktake-sheet-${date}`} countryCode={s.countryCode} message={`ورقة جرد ${date}`} /></div>
          <DocFrame>
            <TableDoc
              s={s}
              x={printExtras(prefs, s)}
              title="ورقة جرد المخزن"
              meta={[["التاريخ", date], ["الفترة", periodLabel], ["عدد الأسطر", String(shown.length)]]}
              cols={[
                { key: "device", label: "الجهاز" }, { key: "item", label: "المادة" },
                ...(lotCol ? [{ key: "lot", label: "اللوت" }] : []), ...(prefs.countExpiry ? [{ key: "expiry", label: "الإكسباير", align: "center" as const }] : []),
                { key: "sold", label: "ما تم بيعه", align: "center" }, { key: "free", label: "مجاناً", align: "center" },
                { key: "system", label: "المتبقي", align: "center" }, { key: "counted", label: "العدد الفعلي", align: "center", width: 90 },
                { key: "price", label: "سعر البيع", money: true },
              ]}
              rows={shown.map((r, i) => ({ device: i === 0 || shown[i - 1].device !== r.device ? r.device : "", item: r.name, lot: r.lot ?? "", expiry: r.expiry ?? "", sold: r.sold, free: r.free, system: r.system, counted: counted[r.key] ?? "", price: r.price }))}
              notes={note || null}
            />
          </DocFrame>
        </div>
      )}

      {sel && (
        <div className="mt-4">
          <div className="no-print mb-3 flex justify-end"><DocActions fileName={`stocktake-${sel.date}`} countryCode={s.countryCode} message={`محضر جرد ${sel.date}`} /></div>
          <DocFrame>
            <TableDoc
              s={s}
              x={printExtras(prefs, s)}
              title="محضر جرد المخزن"
              meta={[["تاريخ الجرد", sel.date], ["عدد الأسطر", String(sel.lines.length)], ["الفروقات", String(sel.lines.filter((l) => l.diff).length)]]}
              cols={[{ key: "item", label: "المادة" }, { key: "lot", label: "الدفعة" }, { key: "system", label: "في النظام", align: "center" }, { key: "counted", label: "المعدود", align: "center" }, { key: "diff", label: "الفرق", align: "center" }, { key: "value", label: "قيمة الفرق", money: true }]}
              rows={sel.lines.map((l) => ({ item: l.item_name, lot: l.lot ?? "", system: l.system, counted: l.counted, diff: l.diff > 0 ? `+${l.diff}` : String(l.diff), value: l.value, _tone: l.diff < 0 ? "red" : l.diff > 0 ? "green" : undefined }))}
              totals={[["صافي قيمة الفروقات", sel.lines.reduce((a, l) => a + l.value, 0), "strong"]]}
              notes={sel.note}
            />
          </DocFrame>
        </div>
      )}
    </div>
  );
}
