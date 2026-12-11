import { query } from "@/lib/db";
import { PageHeader } from "@/components/ui/primitives";
import { DevicesTable, type DeviceRow } from "@/components/devices/DevicesTable";
import { deleteDevice, saveDevice } from "@/app/actions/devices";

export const dynamic = "force-dynamic";

export default async function DevicesPage() {
  const devices = await query<DeviceRow>(
    `select d.id, d.name, d.kind, d.notes,
            (select count(*)::int from items i where i.device_id = d.id) as items,
            coalesce((select sum(si.qty)::int from sale_items si join sales s on s.id = si.sale_id
                       join items i on i.id = si.item_id
                      where i.device_id = d.id and s.status = 'done'), 0) as kits_sold
       from devices d
      order by d.name`
  );
  return (
    <div className="max-w-4xl">
      <PageHeader title="الأقسام" subtitle="الأقسام التي تتبعها المنتجات، ونوع كل قسم (يُستخدم في الإحصائيات)" />
      <DevicesTable devices={devices} api={{ save: saveDevice, remove: deleteDevice }} />
    </div>
  );
}
