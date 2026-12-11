import { query } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getSettings } from "@/lib/settings";
import { PageHeader, StatTile } from "@/components/ui/primitives";
import { LabsTable, type LabRow } from "@/components/labs/LabsTable";
import { deleteLab, saveLab, setLabActive } from "@/app/actions/labs";
import { Building2, CheckCircle2, CircleOff } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function LabsPage() {
  const user = await getCurrentUser();
  const labs = await query<LabRow>(
    `select l.id, l.name, l.owner_name, l.phone, l.city, l.address, l.is_active, l.notes,
            count(s.id)::int as sales_count,
            coalesce(sum(s.net_total), 0)::float as net_total,
            max(s.sale_date) as last_sale
       from labs l
       left join sales s on s.lab_id = l.id and s.status = 'done'
      group by l.id
      order by l.is_active desc, l.name`
  );
  const active = labs.filter((l) => l.is_active).length;
  const canEdit = user?.role === "admin" || user?.role === "sales";

  return (
    <div>
      <PageHeader title="قائمة المختبرات" subtitle="أسماء المختبرات وعناوينها وهواتفها وحالتها (نشط / غير نشط)" />
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <StatTile label="كل المختبرات" value={labs.length} icon={<Building2 className="size-5" />} tone="neutral" />
        <StatTile label="المختبرات الفعّالة" value={active} icon={<CheckCircle2 className="size-5" />} />
        <StatTile label="غير النشطة" value={labs.length - active} icon={<CircleOff className="size-5" />} tone="warn" />
      </div>
      <LabsTable labs={labs} canEdit={canEdit} canDelete={user?.role === "admin"} countryCode={(await getSettings()).countryCode} api={{ save: saveLab, setActive: setLabActive, remove: deleteLab }} />
    </div>
  );
}
