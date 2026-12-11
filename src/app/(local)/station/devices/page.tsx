"use client";

import { PageHeader } from "@/components/ui/primitives";
import { DevicesTable } from "@/components/devices/DevicesTable";
import { deleteDevice, deviceRows, saveDevice } from "@/lib/supply/store";
import { useLocal } from "@/lib/supply/useLocal";

const api = { save: saveDevice, remove: deleteDevice };

export default function StationDevices() {
  const [devices, reload] = useLocal(deviceRows);
  if (!devices) return null;
  return (
    <div className="max-w-4xl">
      <PageHeader title="الأقسام" subtitle="الأقسام التي تتبعها المنتجات، ونوع كل قسم (يُستخدم في الإحصائيات)" />
      <DevicesTable devices={devices} api={api} onChanged={reload} />
    </div>
  );
}
