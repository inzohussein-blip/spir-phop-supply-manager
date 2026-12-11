"use client";

import { useMemo, useState } from "react";
import { Tags, BadgePercent, Trash2, Plus, Search } from "lucide-react";
import { field } from "@/components/ui/Modal";
import { deletePromo, getDevices, getItems, getLabPrices, getLabs, getPromos, savePromo, setLabPrice } from "@/lib/supply/store";
import { getPrefs } from "@/lib/supply/prefs";
import { money } from "@/lib/utils";

/** «الأسعار الخاصة والعروض»: each lab's own prices, and promotions (buy N, get M free). */
export default function StationPricingPage() {
  const prefs = getPrefs();
  const [tab, setTab] = useState<"labs" | "promos">(prefs.labPrices || !prefs.promos ? "labs" : "promos");
  return (
    <div>
      <div className="mb-5">
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Tags className="size-6" /> الأسعار الخاصة والعروض</h1>
        <p className="mt-1 text-sm text-muted">سعر وخصم خاص لكل مختبر يظهر تلقائياً في لوحة البيع عند اختياره، وعروض «اشترِ عدداً واحصل على مجاني» تُحسب تلقائياً.</p>
      </div>
      <div className="mb-4 flex overflow-hidden rounded-lg border border-line text-sm w-fit">
        <button onClick={() => setTab("labs")} className={`px-4 py-2 ${tab === "labs" ? "bg-brand text-white" : "hover:bg-canvas"}`}>الأسعار الخاصة بالمختبرات</button>
        <button onClick={() => setTab("promos")} className={`px-4 py-2 ${tab === "promos" ? "bg-brand text-white" : "hover:bg-canvas"}`}>العروض</button>
      </div>
      {tab === "labs" ? <LabPrices off={!prefs.labPrices} /> : <Promos off={!prefs.promos} />}
    </div>
  );
}

function LabPrices({ off }: { off: boolean }) {
  const labs = useMemo(() => getLabs().filter((l) => l.is_active).sort((a, b) => a.name.localeCompare(b.name, "ar")), []);
  const items = useMemo(() => getItems().filter((i) => i.is_active).sort((a, b) => a.name.localeCompare(b.name)), []);
  const [labId, setLabId] = useState(labs[0]?.id ?? "");
  const [q, setQ] = useState("");
  const [tick, setTick] = useState(0);
  const own = useMemo(() => new Map(getLabPrices().filter((x) => x.lab_id === labId).map((x) => [x.item_id, x])), [labId, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = items.filter((i) => !q.trim() || i.name.toLowerCase().includes(q.trim().toLowerCase()));
  const save = async (itemId: string, price: string, pct: string) => {
    const p = price.trim() === "" ? undefined : Number(price.replace(/,/g, ""));
    const d = pct.trim() === "" ? undefined : Number(pct);
    await setLabPrice(labId, itemId, p == null && d == null ? null : { price: p, discount_pct: d });
    setTick((n) => n + 1);
  };
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]" data-testid="lab-prices">
      {off && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">الأسعار الخاصة مطفأة من الإعدادات — تُحفظ هنا ولا تُطبَّق في لوحة البيع حتى تُفعَّل.</p>}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select value={labId} onChange={(e) => setLabId(e.target.value)} aria-label="المختبر" className={`${field} max-w-xs`}>
          {labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <div className="flex min-w-48 flex-1 items-center gap-2 rounded-lg border border-line px-3">
          <Search className="size-4 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن مادة…" className="w-full bg-transparent py-2 text-sm outline-none" />
        </div>
        <span className="text-xs text-muted">{own.size} سعر خاص</span>
      </div>
      {!labs.length ? <p className="py-6 text-center text-sm text-muted">لا مختبرات بعد.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-sm">
            <thead className="text-right text-xs text-muted"><tr className="border-b border-line"><th className="py-2 font-medium">المادة</th><th className="py-2 font-medium">سعر القائمة</th><th className="py-2 font-medium">خصم القائمة</th><th className="py-2 font-medium">السعر الخاص</th><th className="py-2 font-medium">الخصم الخاص %</th><th /></tr></thead>
            <tbody>
              {shown.map((i) => {
                const o = own.get(i.id);
                return (
                  <tr key={`${labId}-${i.id}-${tick}`} data-item={i.name} className={`border-b border-line last:border-0 ${o ? "bg-violet-50/40" : ""}`}>
                    <td className="py-2 pe-3 font-medium">{i.name}</td>
                    <td className="py-2 pe-3 tabular-nums text-muted">{money(i.price)}</td>
                    <td className="py-2 pe-3 tabular-nums text-muted">{i.discount_pct ? `${i.discount_pct}%` : "—"}</td>
                    <td className="py-2 pe-3"><input defaultValue={o?.price ?? ""} placeholder="—" inputMode="numeric" aria-label={`سعر خاص ${i.name}`} onBlur={(e) => { const row = e.currentTarget.closest("tr")!; void save(i.id, e.currentTarget.value, (row.querySelector("input[data-pct]") as HTMLInputElement).value); }} className={`${field} w-32`} /></td>
                    <td className="py-2 pe-3"><input data-pct defaultValue={o?.discount_pct ?? ""} placeholder="—" inputMode="decimal" aria-label={`خصم خاص ${i.name}`} onBlur={(e) => { const row = e.currentTarget.closest("tr")!; void save(i.id, (row.querySelector("input:not([data-pct])") as HTMLInputElement).value, e.currentTarget.value); }} className={`${field} w-24`} /></td>
                    <td className="py-2">{o && <button onClick={() => void setLabPrice(labId, i.id, null).then(() => setTick((n) => n + 1))} aria-label="إزالة السعر الخاص" className="grid size-7 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50"><Trash2 className="size-3.5" /></button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Promos({ off }: { off: boolean }) {
  const items = useMemo(() => getItems().filter((i) => i.is_active).sort((a, b) => a.name.localeCompare(b.name)), []);
  const devices = useMemo(() => getDevices(), []);
  const [tick, setTick] = useState(0);
  const list = useMemo(() => getPromos(), [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const [f, setF] = useState({ name: "", target: "", buy: "10", free: "1", from: "", to: "" });
  const [err, setErr] = useState("");
  const nameOf = (id?: string) => items.find((i) => i.id === id)?.name;
  const devOf = (id?: string) => devices.find((d) => d.id === id)?.name;
  async function add() {
    const [kind, id] = f.target.split(":");
    const r = await savePromo({ name: f.name, item_id: kind === "item" ? id : undefined, device_id: kind === "device" ? id : undefined, buy: Number(f.buy), free: Number(f.free), from: f.from || undefined, to: f.to || undefined, active: true });
    if (!r.ok) { setErr(r.error ?? ""); return; }
    setF({ name: "", target: "", buy: "10", free: "1", from: "", to: "" }); setErr(""); setTick((n) => n + 1);
  }
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]" data-testid="promos">
      {off && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">العروض مطفأة من الإعدادات — تُحفظ هنا ولا تُطبَّق حتى تُفعَّل.</p>}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
        <label className="text-xs text-muted lg:col-span-2">المادة أو الجهاز
          <select value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} aria-label="هدف العرض" className={`mt-1 ${field}`}>
            <option value="">اختر…</option>
            <optgroup label="مادة">{items.map((i) => <option key={i.id} value={`item:${i.id}`}>{i.name}</option>)}</optgroup>
            <optgroup label="كل مواد جهاز">{devices.map((d) => <option key={d.id} value={`device:${d.id}`}>{d.name}</option>)}</optgroup>
          </select>
        </label>
        <label className="text-xs text-muted">اشترِ<input value={f.buy} onChange={(e) => setF({ ...f, buy: e.target.value })} inputMode="numeric" aria-label="اشترِ" className={`mt-1 ${field}`} /></label>
        <label className="text-xs text-muted">مجاناً<input value={f.free} onChange={(e) => setF({ ...f, free: e.target.value })} inputMode="numeric" aria-label="مجاناً" className={`mt-1 ${field}`} /></label>
        <label className="text-xs text-muted">من<input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className={`mt-1 ${field}`} /></label>
        <label className="text-xs text-muted">إلى<input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className={`mt-1 ${field}`} /></label>
        <label className="text-xs text-muted">الاسم (اختياري)<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={`mt-1 ${field}`} /></label>
      </div>
      {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
      <button onClick={add} className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"><Plus className="size-4" /> إضافة العرض</button>
      <ul className="mt-4 flex flex-col gap-1.5">
        {list.length === 0 && <li className="py-4 text-center text-sm text-muted">لا عروض بعد.</li>}
        {list.map((p) => (
          <li key={p.id} className={`flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-sm ${p.active ? "bg-emerald-50/60" : "bg-canvas opacity-70"}`}>
            <BadgePercent className="size-4 text-emerald-700" />
            <b>{p.name}</b>
            <span className="text-muted">— {p.item_id ? nameOf(p.item_id) ?? "مادة محذوفة" : `كل مواد ${devOf(p.device_id) ?? "جهاز محذوف"}`} · اشترِ {p.buy} واحصل على {p.free} مجاناً{p.from || p.to ? ` · ${p.from || "…"} ← ${p.to || "…"}` : ""}</span>
            <label className="ms-auto inline-flex items-center gap-1 text-xs"><input type="checkbox" checked={p.active} onChange={async (e) => { await savePromo({ ...p, active: e.target.checked }); setTick((n) => n + 1); }} /> فعّال</label>
            <button onClick={async () => { await deletePromo(p.id); setTick((n) => n + 1); }} aria-label="حذف العرض" className="grid size-7 place-items-center rounded-lg text-red-600 hover:bg-red-100"><Trash2 className="size-3.5" /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}
