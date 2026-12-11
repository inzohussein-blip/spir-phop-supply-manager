import { query } from "@/lib/db";
import { PageHeader } from "@/components/ui/primitives";
import { InventoryMatrix, type ItemRow } from "@/components/inventory/InventoryMatrix";
import { addStock, deleteItem, saveItem, setItemActive } from "@/app/actions/inventory";

export const dynamic = "force-dynamic";

export default async function InventoryPage(props: { searchParams: Promise<{ q?: string }> }) {
  const q = String((await props.searchParams).q ?? "").slice(0, 80);
  const items = await query<ItemRow>(
    `select i.id, i.name, i.price::float, i.discount_pct::float, i.cost::float, i.quantity, i.unit, i.notes, i.is_active,
            d.name as device_name, d.kind as device_kind
       from items i left join devices d on d.id = i.device_id
      order by d.name nulls last, i.name`
  );
  const devices = await query<{ name: string }>(`select name from devices order by name`);
  return (
    <div>
      <PageHeader
        title="الإدخال المخزني والأسعار"
        subtitle="كل مادة مربوطة بالجهاز التابع لها: اسم المادة، الجهاز، السعر الأصلي، الخصم، والملاحظات — مع الكلفة والرصيد"
      />
      <InventoryMatrix initialQ={q} items={items} devices={devices.map((d) => d.name)} api={{ save: saveItem, addStock, setActive: setItemActive, remove: deleteItem }} />
    </div>
  );
}
