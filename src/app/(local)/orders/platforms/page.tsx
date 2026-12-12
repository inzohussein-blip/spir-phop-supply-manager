"use client";

import { useEffect, useState } from "react";
import { Globe, Plus, Pencil, Trash2, X, ExternalLink, Coins } from "lucide-react";
import { getPlatforms, savePlatform, deletePlatform, getOrdersSettings, saveOrdersSettings, CURRENCIES, type Platform } from "@/lib/orders/store";
import { PageTitle, Panel, inp, btn, btnGhost } from "@/components/orders/ui";

const empty = { name: "", country: "", currency: "USD", url: "", shipPct: "10", shipFlat: "2000", customsPct: "0", days: "14", notes: "" };

/** «المورّدون وأسعار الصرف»: the online suppliers (their currency, shipping and customs) and the exchange rates. */
export default function PlatformsPage() {
  const [list, setList] = useState<Platform[]>([]);
  const [rates, setRates] = useState<Record<string, string>>({});
  const [ratesAt, setRatesAt] = useState<number | undefined>();
  const [f, setF] = useState({ ...empty });
  const [editId, setEditId] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const reload = () => {
    setList(getPlatforms());
    const s = getOrdersSettings();
    setRates(Object.fromEntries(Object.entries(s.rates).map(([k, v]) => [k, String(v)])));
    setRatesAt(s.rates_at);
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data is read once the page is on screen
  useEffect(() => { reload(); }, []);

  function submit() {
    const r = savePlatform({ id: editId ?? undefined, name: f.name, country: f.country, currency: f.currency, url: f.url, shipPct: Number(f.shipPct), shipFlat: Number(f.shipFlat), customsPct: Number(f.customsPct), days: Number(f.days), notes: f.notes });
    if (!r.ok) { setErr(r.error ?? ""); return; }
    setF({ ...empty }); setEditId(null); setErr(""); reload();
  }
  function saveRates() {
    const clean = Object.fromEntries(Object.entries(rates).map(([k, v]) => [k, Number(v)]).filter(([, v]) => Number(v) > 0));
    saveOrdersSettings({ rates: clean as Record<string, number> });
    setMsg("حُفظت أسعار الصرف — الطلبات الجديدة تُسعَّر بها.");
    reload();
  }

  return (
    <div>
      <PageTitle icon={<Globe />} title="المورّدون وأسعار الصرف" subtitle="المواقع التي تشتري منها لزبائنك (أمازون، شي إن، علي بابا، أوليف يونغ…) بعملة كل موقع وكلفة شحنه، وأسعار الصرف بالدينار." />

      <Panel title="أسعار الصرف" icon={<Coins className="size-4 text-amber-600" />} className="mb-4" testid="rates">
        <p className="mb-3 text-xs text-muted">كم ديناراً تساوي وحدة واحدة من كل عملة — اكتب السعر الذي تشتري به فعلاً (سعر السوق عند التجار، لا سعر البنك المركزي)، فهو الذي يحدد كلفتك وربحك. {ratesAt ? `آخر تحديث: ${new Date(ratesAt).toLocaleString("en-GB")}.` : "حدّثها كلما تغيّر سعر الصرف."}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {CURRENCIES.filter((c) => c.code !== "IQD").map((c) => (
            <label key={c.code} className="text-sm">1 {c.code} <span className="text-xs text-muted">({c.label})</span>
              <input value={rates[c.code] ?? ""} onChange={(e) => { setRates({ ...rates, [c.code]: e.target.value }); setMsg(""); }} inputMode="decimal" dir="ltr" className={`mt-1 ${inp}`} aria-label={`سعر ${c.code}`} />
            </label>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-2"><button onClick={saveRates} className={btn} data-testid="rates-save">حفظ أسعار الصرف</button>{msg && <span className="text-xs text-brand-dark">{msg}</span>}</div>
      </Panel>

      <Panel title={editId ? "تعديل مورّد" : "إضافة مورّد"} className="mb-4" actions={editId && <button onClick={() => { setEditId(null); setF({ ...empty }); }} className="inline-flex items-center gap-1 text-xs text-muted"><X className="size-3.5" /> إلغاء</button>}>
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="text-sm font-medium">الاسم *<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={`mt-1 ${inp}`} aria-label="اسم المورّد" /></label>
          <label className="text-sm font-medium">البلد<input value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} className={`mt-1 ${inp}`} /></label>
          <label className="text-sm font-medium">العملة
            <select value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })} className={`mt-1 ${inp}`} aria-label="عملة المورّد">{CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.label}</option>)}</select>
          </label>
          <label className="text-sm font-medium">الموقع<input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} dir="ltr" placeholder="https://" className={`mt-1 ${inp}`} /></label>
          <label className="text-sm font-medium">الشحن الدولي %<input value={f.shipPct} onChange={(e) => setF({ ...f, shipPct: e.target.value })} inputMode="decimal" className={`mt-1 ${inp}`} aria-label="نسبة الشحن" /></label>
          <label className="text-sm font-medium">شحن لكل قطعة (د.ع)<input value={f.shipFlat} onChange={(e) => setF({ ...f, shipFlat: e.target.value })} inputMode="numeric" className={`mt-1 ${inp}`} /></label>
          <label className="text-sm font-medium">الكمرك %<input value={f.customsPct} onChange={(e) => setF({ ...f, customsPct: e.target.value })} inputMode="decimal" className={`mt-1 ${inp}`} /></label>
          <label className="text-sm font-medium">مدة الوصول (يوم)<input value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} inputMode="numeric" className={`mt-1 ${inp}`} /></label>
        </div>
        {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
        <button onClick={submit} className={`${btn} mt-3`} data-testid="platform-save"><Plus className="size-4" /> {editId ? "حفظ" : "إضافة"}</button>
      </Panel>

      <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
        <table className="w-full text-sm" data-testid="platforms-table">
          <thead className="border-b border-line text-right text-muted"><tr><th className="px-4 py-3 font-medium">المورّد</th><th className="px-4 py-3 font-medium">البلد</th><th className="px-4 py-3 font-medium">العملة</th><th className="px-4 py-3 font-medium">الشحن</th><th className="px-4 py-3 font-medium">الكمرك</th><th className="px-4 py-3 font-medium">المدة</th><th className="px-4 py-3 font-medium">فعّال</th><th /></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id} className="border-b border-line last:border-0">
                <td className="px-4 py-3 font-medium">{p.url ? <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">{p.name}<ExternalLink className="size-3 text-muted" /></a> : p.name}</td>
                <td className="px-4 py-3">{p.country || "—"}</td><td className="px-4 py-3" dir="ltr">{p.currency}</td>
                <td className="px-4 py-3 tabular-nums">{p.shipPct}% + {p.shipFlat.toLocaleString("en-US")}</td><td className="px-4 py-3 tabular-nums">{p.customsPct}%</td><td className="px-4 py-3 tabular-nums">{p.days} يوم</td>
                <td className="px-4 py-3"><input type="checkbox" checked={p.active} onChange={(e) => { savePlatform({ ...p, active: e.target.checked }); reload(); }} aria-label={`تفعيل ${p.name}`} className="size-4" /></td>
                <td className="px-4 py-3"><div className="flex justify-end gap-1">
                  <button onClick={() => { setEditId(p.id); setF({ name: p.name, country: p.country, currency: p.currency, url: p.url ?? "", shipPct: String(p.shipPct), shipFlat: String(p.shipFlat), customsPct: String(p.customsPct), days: String(p.days), notes: p.notes ?? "" }); window.scrollTo({ top: 0, behavior: "smooth" }); }} className={btnGhost} aria-label="تعديل"><Pencil className="size-4" /></button>
                  <button onClick={() => { if (window.confirm(`حذف «${p.name}»؟`)) { deletePlatform(p.id); reload(); } }} className={`${btnGhost} text-red-600`} aria-label="حذف"><Trash2 className="size-4" /></button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
