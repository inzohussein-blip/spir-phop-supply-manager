"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarSearch, MessageCircle, FileSignature, UserX } from "lucide-react";
import { forecast, type Need } from "@/lib/supply/forecast";
import { getPrefs } from "@/lib/supply/prefs";
import { getSettings, getItems, priceFor } from "@/lib/supply/store";
import { saveQuote } from "@/lib/supply/quotes";
import { waLink } from "@/lib/whatsapp";

const group = (xs: Need[]) => {
  const m = new Map<string, Need[]>();
  for (const n of xs) m.set(n.lab_id, [...(m.get(n.lab_id) ?? []), n]);
  return [...m.values()];
};

/** «توقّع حاجة المختبرات»: labs expected to need their reagents soon, from how often they buy them. */
export default function StationForecastPage() {
  const prefs = getPrefs();
  const router = useRouter();
  const [span, setSpan] = useState(prefs.forecastDays);
  const f = useMemo(() => forecast(span, prefs.forecastMinOrders), [span, prefs.forecastMinOrders]);
  const [msg, setMsg] = useState("");
  if (!prefs.forecast) return <p className="text-sm text-muted">توقّع حاجة المختبرات مطفأ من الإعدادات.</p>;
  const s = getSettings();

  async function quoteFor(needs: Need[]) {
    const items = new Map(getItems().map((i) => [i.id, i]));
    const lines = needs.filter((n) => items.has(n.item_id)).map((n) => {
      const pr = priceFor(n.lab_id, items.get(n.item_id)!);
      return { itemId: n.item_id, qty: n.usual, unitPrice: pr.price, discountPct: pr.pct, isFree: false };
    });
    const r = await saveQuote({ labId: needs[0].lab_id, labName: needs[0].lab_name, labPhone: needs[0].phone, lines, validDays: prefs.quoteValidDays, notes: "حسب استهلاككم المعتاد" });
    if (r.ok) router.push(`/station?quote=${r.id}`); else setMsg(r.error ?? "تعذّر إنشاء العرض");
  }
  const text = (needs: Need[]) => `مرحباً ${needs[0].lab_name}، حسب طلباتكم السابقة قد تحتاجون قريباً:\n${needs.map((n) => `• ${n.item_name} (${n.usual})`).join("\n")}\nهل نجهّزها لكم؟ ${s.companyName}`;

  return (
    <div>
      <div className="mb-5">
        <h1 className="flex items-center gap-2 text-2xl font-bold"><CalendarSearch className="size-6" /> توقّع حاجة المختبرات</h1>
        <p className="mt-1 text-sm text-muted">من فواتير كل مختبر: كم يوماً تمضي عادةً بين طلبين للمادة نفسها، وكم يأخذ منها. يظهر هنا من يُتوقّع أن يطلب قريباً — ذكّره أو جهّز له عرض سعر بكمياته المعتادة.</p>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">خلال</span>
        {[3, 7, 14, 30].map((d) => <button key={d} onClick={() => setSpan(d)} className={`rounded-lg border px-3 py-1 ${span === d ? "border-brand bg-brand text-white" : "border-line bg-surface"}`}>{d} يوم</button>)}
        <span className="ms-auto text-xs text-muted">مادة طُلبت {prefs.forecastMinOrders} مرات على الأقل</span>
      </div>
      {msg && <p className="mb-3 text-sm text-red-600" role="status">{msg}</p>}
      <div className="flex flex-col gap-3" data-testid="forecast-list">
        {f.soon.length === 0 && <div className="rounded-2xl border border-line bg-surface p-6 text-center text-sm text-muted">لا مختبرات يُتوقّع أن تحتاج مواد خلال {span} يوم. تظهر التوقعات بعد أن يطلب المختبر المادة مرتين أو أكثر.</div>}
        {group(f.soon).map((needs) => (
          <div key={needs[0].lab_id} data-lab={needs[0].lab_name} className="rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-card)]">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <b>{needs[0].lab_name}</b>
              <div className="ms-auto flex gap-1">
                {needs[0].phone && <a href={waLink(needs[0].phone, text(needs), s.countryCode)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-green-600 px-3 py-1 text-xs font-semibold text-white"><MessageCircle className="size-3.5" /> تذكير واتساب</a>}
                {prefs.quotes && <button onClick={() => quoteFor(needs)} data-testid="forecast-quote" className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1 text-xs font-semibold text-white"><FileSignature className="size-3.5" /> عرض سعر بالكميات المعتادة</button>}
              </div>
            </div>
            <table className="w-full text-sm">
              <thead className="text-right text-xs text-muted"><tr><th className="py-1 font-medium">المادة</th><th className="py-1 font-medium">آخر طلب</th><th className="py-1 font-medium">يطلبها كل</th><th className="py-1 font-medium">الكمية المعتادة</th><th className="py-1 font-medium">المتوقّع</th></tr></thead>
              <tbody>
                {needs.map((n) => (
                  <tr key={n.item_id} data-item={n.item_name} className="border-t border-line">
                    <td className="py-1.5">{n.item_name}</td><td className="py-1.5 tabular-nums text-muted">{n.last}</td><td className="py-1.5 tabular-nums">{n.every} يوم</td><td className="py-1.5 tabular-nums">{n.usual}</td>
                    <td className={`py-1.5 tabular-nums font-semibold ${n.days < 0 ? "text-red-600" : n.days <= 2 ? "text-amber-700" : ""}`} data-testid="forecast-next">{n.next} · {n.days < 0 ? `تأخّر ${-n.days} يوم` : n.days === 0 ? "اليوم" : `بعد ${n.days} يوم`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      {f.lapsed.length > 0 && (
        <div className="mt-6 rounded-2xl border border-line bg-surface p-4" data-testid="forecast-lapsed">
          <div className="mb-2 flex items-center gap-2 text-sm font-bold"><UserX className="size-4 text-amber-600" /> انقطعوا عن الشراء <span className="text-xs font-normal text-muted">(مضى أكثر من ضعف المدة المعتادة)</span></div>
          <ul className="flex flex-col gap-1 text-sm">
            {f.lapsed.slice(0, 50).map((n) => <li key={`${n.lab_id}-${n.item_id}`} className="flex flex-wrap gap-2 rounded-lg bg-canvas px-2 py-1"><b>{n.lab_name}</b><span>{n.item_name}</span><span className="ms-auto text-xs text-muted">آخر طلب {n.last} · كان يطلبها كل {n.every} يوم</span></li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
