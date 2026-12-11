import Link from "next/link";
import { MessageCircle, ShoppingCart } from "lucide-react";
import { Card, PageHeader } from "@/components/ui/primitives";
import { ensurePanel } from "@/lib/panel/schema";
import { forecast, type Need } from "@/lib/panel/forecast";
import { getSettings } from "@/lib/settings";
import { waLink } from "@/lib/whatsapp";
import { today } from "@/lib/utils";

export const dynamic = "force-dynamic";

const WINDOWS = [7, 14, 30];
const dueText = (n: Need) => (n.days < 0 ? `متأخر ${-n.days} يوم` : n.days === 0 ? "اليوم" : `بعد ${n.days} يوم`);

/** «توقّع حاجة المختبرات»: which lab will need which item soon, from its buying rhythm. */
export default async function ForecastPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  await ensurePanel();
  const sp = await searchParams;
  const window = WINDOWS.includes(Number(sp.days)) ? Number(sp.days) : 7;
  const day = today();
  const [{ soon, lapsed }, s] = await Promise.all([forecast(day, window), getSettings()]);
  const table = (list: Need[], testId: string, lapsedList = false) => (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" data-testid={testId}>
        <thead className="text-xs text-muted"><tr className="border-b border-line text-start">
          <th className="p-2 text-start">المختبر</th><th className="p-2 text-start">المادة</th><th className="p-2">يشتري كل</th><th className="p-2">عادةً</th><th className="p-2">آخر شراء</th><th className="p-2">{lapsedList ? "المتوقع كان" : "المتوقع"}</th><th className="p-2" />
        </tr></thead>
        <tbody>
          {list.map((n) => (
            <tr key={`${n.lab_id}-${n.item_id}`} data-row={`${n.lab_name}|${n.item_name}`} className="border-b border-line/60">
              <td className="p-2 font-medium">{n.lab_name}</td>
              <td className="p-2">{n.item_name}</td>
              <td className="p-2 text-center tabular-nums">{n.every} يوم</td>
              <td className="p-2 text-center tabular-nums">{n.usual}</td>
              <td className="p-2 text-center tabular-nums">{n.last}</td>
              <td className={`p-2 text-center tabular-nums ${n.days < 0 ? "text-red-600" : n.days <= 2 ? "text-amber-700" : ""}`}>{n.next} · {dueText(n)}</td>
              <td className="p-2">
                <div className="flex justify-end gap-1">
                  <Link href={`/rep?lab=${n.lab_id}&item=${n.item_id}&qty=${n.usual}`} className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs hover:bg-canvas" data-testid="forecast-order"><ShoppingCart className="size-3.5" /> طلب</Link>
                  {n.phone && (
                    <a href={waLink(n.phone, `مرحباً ${n.lab_name}، نذكّركم بموعد طلب ${n.item_name} (${n.usual}) — ${s.companyName}`, s.countryCode)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs text-green-700 hover:bg-canvas"><MessageCircle className="size-3.5" /> تذكير</a>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <div>
      <PageHeader title="توقّع حاجة المختبرات" subtitle="من إيقاع شراء كل مختبر لكل مادة (مرتان على الأقل في يومين مختلفين): متى يحتاجها مرة أخرى وكم يأخذ عادةً" />
      <div className="mb-4 flex flex-wrap gap-2">
        {WINDOWS.map((w) => (
          <Link key={w} href={`/forecast?days=${w}`} className={`rounded-full px-3 py-1 text-sm ${w === window ? "bg-brand text-white" : "border border-line hover:bg-canvas"}`}>خلال {w} يوماً</Link>
        ))}
      </div>
      <Card className="mb-4">
        <div className="mb-2 font-semibold">يحتاجونها قريباً ({soon.length})</div>
        {soon.length ? table(soon, "forecast-soon") : <p className="text-sm text-muted">لا مختبرات متوقّع أن تطلب خلال {window} يوماً.</p>}
      </Card>
      <Card>
        <div className="mb-2 font-semibold">انقطعوا عن الشراء ({lapsed.length})</div>
        <p className="mb-2 text-xs text-muted">تجاوزوا ضعف مدتهم المعتادة دون شراء — ربما يشترون من غيرك.</p>
        {lapsed.length ? table(lapsed, "forecast-lapsed", true) : <p className="text-sm text-muted">لا أحد.</p>}
      </Card>
    </div>
  );
}
