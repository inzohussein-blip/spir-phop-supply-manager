import Link from "next/link";
import { Card, StatTile, Badge } from "@/components/ui/primitives";
import { HBarList } from "@/components/charts/HBarList";
import { LineChart } from "@/components/charts/LineChart";
import { money, CURRENCY } from "@/lib/utils";
import { Building2, Package, Wallet, TrendingUp, BadgePercent, Gift } from "lucide-react";

/** Everything the statistics board shows, computed by the admin panel (SQL) or a station (device data). */
export interface StatsData {
  totals: { sales: number; net: number; profit: number; discount: number; free: number; kits: number; free_kits: number };
  labs: { total: number; active: number; buying: number };
  byDevice: { label: string; sub: string | null; kits: number; profit: number }[];
  byKind: { label: string; kits: number; profit: number }[];
  byLab: { id: string; name: string; sales: number; kits: number; net: number; last_sale: string | null }[];
  /** Last 12 months, oldest first ("YYYY-MM"). */
  months: { m: string; net: number; profit: number }[];
  low: { id: string; name: string; quantity: number; device: string | null }[];
}

const compact = (v: number) => (Math.abs(v) >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}K` : String(Math.round(v)));

/** Last 12 month keys ending with `now`'s month. */
export function lastMonths(now: string): string[] {
  const out: string[] = [];
  const d = new Date(`${now.slice(0, 7)}-01T00:00:00Z`);
  for (let i = 11; i >= 0; i--) {
    const x = new Date(d);
    x.setUTCMonth(d.getUTCMonth() - i);
    out.push(x.toISOString().slice(0, 7));
  }
  return out;
}

/** The statistics board (tiles, per-device and per-type charts, monthly trend, active labs, low stock). */
export function StatsBoard({ data, posHref, inventoryHref }: { data: StatsData; posHref: (labId: string) => string; inventoryHref: string }) {
  const t = data.totals;
  const ls = data.labs;
  const byDevice = data.byDevice;
  const byKind = data.byKind;
  const byLab = data.byLab;
  const low = data.low;
  const months = data.months.map((x) => x.m);
  const tm = new Map(data.months.map((x) => [x.m, x]));
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatTile label="المختبرات الفعّالة" value={ls.active} hint={`من ${ls.total} مختبر · ${ls.buying} اشترى في الفترة`} icon={<Building2 className="size-5" />} />
        <StatTile label="الكتات المبيوعة" value={t.kits} hint={`منها ${t.free_kits} مجاني · ${t.sales} فاتورة`} icon={<Package className="size-5" />} tone="neutral" />
        <StatTile label="صافي المبيعات" value={money(t.net)} hint={CURRENCY} icon={<Wallet className="size-5" />} tone="neutral" />
        <StatTile label="صافي الأرباح" value={money(t.profit)} hint={CURRENCY} icon={<TrendingUp className="size-5" />} tone={t.profit < 0 ? "danger" : "brand"} />
        <StatTile label="الخصومات الممنوحة" value={money(t.discount)} hint={CURRENCY} icon={<BadgePercent className="size-5" />} tone="warn" />
        <StatTile label="قيمة المواد المجانية" value={money(t.free)} hint={CURRENCY} icon={<Gift className="size-5" />} tone="neutral" />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="mb-1 font-semibold">الكتات المبيوعة لكل جهاز</div>
          <p className="mb-4 text-xs text-muted">عدد الكتات (مع المجانية) — نوع الجهاز بجانب اسمه</p>
          <HBarList data={byDevice.map((r) => ({ label: r.label, sub: r.sub ?? undefined, value: r.kits }))} empty="لا مبيعات في هذه الفترة" />
        </Card>
        <Card>
          <div className="mb-1 font-semibold">الكتات المبيوعة حسب نوع الجهاز</div>
          <p className="mb-4 text-xs text-muted">مجموع كتات كل الأجهزة من النوع نفسه</p>
          <HBarList data={byKind.map((r) => ({ label: r.label, value: r.kits }))} empty="لا مبيعات في هذه الفترة" />
        </Card>
        <Card>
          <div className="mb-1 font-semibold">صافي الأرباح لكل جهاز</div>
          <p className="mb-4 text-xs text-muted">صافي المبيع ناقص الكلفة ({CURRENCY}) — المجاني يُحسب كلفةً</p>
          <HBarList data={byDevice.map((r) => ({ label: r.label, value: r.profit })).sort((a, b) => b.value - a.value)} format={money} empty="لا مبيعات في هذه الفترة" />
        </Card>
        <Card>
          <div className="mb-1 font-semibold">صافي الأرباح حسب نوع الجهاز</div>
          <p className="mb-4 text-xs text-muted">{CURRENCY}</p>
          <HBarList data={byKind.map((r) => ({ label: r.label, value: r.profit })).sort((a, b) => b.value - a.value)} format={money} empty="لا مبيعات في هذه الفترة" />
        </Card>
        <Card>
          <div className="mb-1 font-semibold">صافي المبيعات شهرياً</div>
          <p className="mb-2 text-xs text-muted">آخر 12 شهراً ({CURRENCY})</p>
          <LineChart id="net" data={months.map((m) => ({ label: m.slice(2), value: tm.get(m)?.net ?? 0 }))} formatValue={compact} ariaLabel="صافي المبيعات شهرياً" />
        </Card>
        <Card>
          <div className="mb-1 font-semibold">صافي الأرباح شهرياً</div>
          <p className="mb-2 text-xs text-muted">آخر 12 شهراً ({CURRENCY})</p>
          <LineChart id="profit" data={months.map((m) => ({ label: m.slice(2), value: Math.max(0, tm.get(m)?.profit ?? 0) }))} formatValue={compact} ariaLabel="صافي الأرباح شهرياً" color="#0f766e" />
        </Card>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card className="data-table p-0">
          <div className="px-5 pt-4 font-semibold">إحصائية المختبرات الفعّالة</div>
          <p className="px-5 pb-2 text-xs text-muted">أعلى 10 مختبرات نشطة حسب المبيعات في الفترة</p>
          <table className="text-sm">
            <thead className="border-b border-line text-right text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">المختبر</th>
                <th className="px-4 py-2.5 font-medium">الفواتير</th>
                <th className="px-4 py-2.5 font-medium">الكتات</th>
                <th className="px-4 py-2.5 font-medium">الصافي</th>
                <th className="px-4 py-2.5 font-medium">آخر شراء</th>
              </tr>
            </thead>
            <tbody>
              {byLab.map((l) => (
                <tr key={l.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-2.5 font-medium">
                    <Link href={posHref(l.id)} className="hover:text-brand-dark hover:underline" title="بيع لهذا المختبر">{l.name}</Link>
                  </td>
                  <td className="px-4 py-2.5 tabular-nums">{l.sales}</td>
                  <td className="px-4 py-2.5 tabular-nums">{l.kits}</td>
                  <td className="px-4 py-2.5 font-semibold tabular-nums">{money(l.net)}</td>
                  <td className="px-4 py-2.5 text-muted">{l.last_sale ?? "—"}</td>
                </tr>
              ))}
              {byLab.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-muted">لا توجد مختبرات نشطة</td></tr>
              )}
            </tbody>
          </table>
        </Card>
        <Card>
          <div className="mb-3 font-semibold">مواد قاربت على النفاد</div>
          {low.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">كل المواد متوفرة</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {low.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0" dir="auto">
                    <span className="font-medium">{i.name}</span>
                    {i.device && <span className="block text-xs text-muted">{i.device}</span>}
                  </span>
                  <Badge tone={i.quantity <= 0 ? "danger" : "warn"}>{i.quantity <= 0 ? "نفد" : `متبقٍ ${i.quantity}`}</Badge>
                </li>
              ))}
            </ul>
          )}
          <Link href={inventoryHref} className="mt-3 block text-center text-sm text-brand-dark hover:underline">إلى المخزن ←</Link>
        </Card>
      </div>
    </>
  );
}
