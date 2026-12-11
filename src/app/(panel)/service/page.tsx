import Link from "next/link";
import { Card, PageHeader } from "@/components/ui/primitives";
import { query } from "@/lib/db";
import { getPanelPrefs } from "@/lib/panel/prefs";
import { units, serviceAlerts, daysTo } from "@/lib/panel/service";
import { UnitForm, ServiceDoneButton } from "@/components/panel/ServiceControls";
import { waLink } from "@/lib/whatsapp";
import { getSettings } from "@/lib/settings";
import { today } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** «أجهزة المختبرات والصيانة»: devices at the labs, their warranty and maintenance, and fault reports. */
export default async function ServicePage({ searchParams }: { searchParams: Promise<{ lab?: string }> }) {
  const { lab = "" } = await searchParams;
  const prefs = await getPanelPrefs();
  const [list, alerts, labs, models, sales, s] = await Promise.all([
    units(lab), serviceAlerts(prefs.serviceWarnDays),
    query<{ id: string; name: string }>(`select id, name from labs where is_active order by name`),
    query<{ name: string }>(`select name from devices order by name`),
    query<{ id: string; lab_id: string; label: string }>(`select id, lab_id::text, '#' || sale_no || ' · ' || sale_date as label from sales where status = 'done' order by created_at desc limit 100`),
    getSettings(),
  ]);
  const day = today();
  return (
    <div>
      <PageHeader title="أجهزة المختبرات والصيانة" subtitle="كل جهاز في مختبر برقمه التسلسلي وضمانه، ومواعيد صيانته مع التذكير، وبلاغات الأعطال وسجل الزيارات" />
      <Card className="mb-4"><div className="mb-2 font-semibold">تسجيل جهاز</div><UnitForm labs={labs} models={models.map((m) => m.name)} sales={sales} warrantyMonths={prefs.warrantyMonths} serviceMonths={prefs.serviceMonths} today={day} /></Card>
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="mb-2 font-semibold">الصيانة المستحقة ({prefs.serviceWarnDays} يوماً)</div>
          <ul className="flex flex-col gap-1.5 text-sm" data-testid="service-due">
            {alerts.due.length === 0 && <li className="text-muted">لا صيانة مستحقة.</li>}
            {alerts.due.map(({ unit: u, days }) => (
              <li key={u.id} className={`flex flex-wrap items-center gap-2 rounded-lg px-2 py-1.5 ${days < 0 ? "bg-red-50" : "bg-amber-50/60"}`}>
                <Link href={`/service/${u.id}`} className="font-medium underline">{u.lab_name}</Link><span>{u.model}</span>
                <span className="ms-auto text-xs">{u.next_service} · {days < 0 ? `متأخرة ${-days} يوم` : days === 0 ? "اليوم" : `بعد ${days} يوم`}</span>
                <ServiceDoneButton unitId={u.id} />
                {u.lab_phone && <a href={waLink(u.lab_phone, `مرحباً ${u.lab_name}، نذكّركم بموعد الصيانة الدورية لجهاز ${u.model}${u.serial ? ` (${u.serial})` : ""} بتاريخ ${u.next_service}. ${s.companyName}`, s.countryCode)} target="_blank" rel="noreferrer" className="rounded-lg bg-green-600 px-2 py-1 text-xs font-semibold text-white">واتساب</a>}
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <div className="mb-2 font-semibold">بلاغات الأعطال المفتوحة</div>
          <ul className="flex flex-col gap-1.5 text-sm" data-testid="tickets-open">
            {alerts.open.length === 0 && <li className="text-muted">لا بلاغات مفتوحة.</li>}
            {alerts.open.map((t) => <li key={t.id} className="flex gap-2 rounded-lg bg-red-50/60 px-2 py-1.5"><span className="font-mono text-xs">T{t.ticket_no}</span>{t.urgent && <span className="rounded bg-red-600 px-1 text-[10px] text-white">عاجل</span>}<Link href={`/service/${t.unit_id}`} className="flex-1 underline">{t.lab_name} · {t.model}: {t.problem}</Link><span className="text-xs text-muted">{t.opened}</span></li>)}
          </ul>
          {alerts.warranty.length > 0 && <p className="mt-2 text-xs text-muted">ضمان ينتهي قريباً: {alerts.warranty.map((u) => `${u.model} (${u.lab_name}) ${u.warranty_until}`).join("، ")}</p>}
        </Card>
      </div>
      <Card className="data-table p-0">
        <table className="text-sm" data-testid="units-list">
          <thead><tr><th>المختبر</th><th>الجهاز</th><th>التسلسلي</th><th>الضمان</th><th>الصيانة القادمة</th></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-muted">لا أجهزة مسجّلة</td></tr>}
            {list.map((u) => (
              <tr key={u.id} data-unit={u.model} className={u.active ? "" : "opacity-50"}>
                <td>{u.lab_name}</td>
                <td><Link href={`/service/${u.id}`} className="font-semibold text-brand-dark underline">{u.model}</Link>{u.open_tickets > 0 && <span className="ms-1 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{u.open_tickets} عطل</span>}</td>
                <td className="font-mono text-xs" dir="ltr">{u.serial || "—"}</td>
                <td className="text-xs">{u.warranty_until ? `${daysTo(u.warranty_until) < 0 ? "انتهى" : "حتى"} ${u.warranty_until}` : "—"}</td>
                <td className="tabular-nums" data-testid="unit-next">{u.next_service ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
