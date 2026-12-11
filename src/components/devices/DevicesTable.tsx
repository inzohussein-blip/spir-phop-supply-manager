"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button, Card, EmptyState } from "@/components/ui/primitives";
import { Modal, field } from "@/components/ui/Modal";
import type { DevicesApi } from "@/lib/supply/types";

export interface DeviceRow {
  id: string;
  name: string;
  kind: string | null;
  notes: string | null;
  items: number;
  kits_sold: number;
}

export function DevicesTable({ devices, api, onChanged }: { devices: DeviceRow[]; api: DevicesApi; onChanged?: () => void }) {
  const router = useRouter();
  const refresh = onChanged ?? (() => router.refresh());
  const [editing, setEditing] = useState<DeviceRow | "new" | null>(null);
  const [pending, start] = useTransition();
  const cur = editing && editing !== "new" ? editing : null;
  const kinds = [...new Set(devices.map((d) => d.kind).filter(Boolean))] as string[];

  function submit(fd: FormData) {
    start(async () => {
      const r = await api.save(fd);
      if (!r.ok) return void toast.error(r.error);
      setEditing(null);
      refresh();
    });
  }

  return (
    <>
      <div className="mb-3 flex justify-end">
        <Button type="button" onClick={() => setEditing("new")}>
          <Plus className="size-4" /> إضافة جهاز
        </Button>
      </div>
      <Card className="data-table p-0">
        {devices.length === 0 ? (
          <EmptyState title="لا توجد أجهزة" hint="أضف جهازاً، أو اكتب اسمه عند إدخال مادة في المخزن فيُنشأ تلقائياً" />
        ) : (
          <table className="text-sm">
            <thead className="border-b border-line text-right text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">الجهاز</th>
                <th className="px-4 py-3 font-medium">النوع</th>
                <th className="px-4 py-3 font-medium">المواد</th>
                <th className="px-4 py-3 font-medium">الكتات المبيوعة</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {devices.map((d) => (
                <tr key={d.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3">
                    <div className="font-semibold" dir="auto">{d.name}</div>
                    {d.notes && <div className="text-xs text-muted">{d.notes}</div>}
                  </td>
                  <td className="px-4 py-3">{d.kind || <span className="text-amber-600">حدّد النوع</span>}</td>
                  <td className="px-4 py-3 tabular-nums">{d.items}</td>
                  <td className="px-4 py-3 tabular-nums">{d.kits_sold}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button type="button" onClick={() => setEditing(d)} aria-label="تعديل" className="grid size-8 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink">
                        <Pencil className="size-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="حذف"
                        onClick={() => {
                          if (!confirm(`حذف الجهاز «${d.name}»؟ تبقى مواده بدون جهاز.`)) return;
                          start(async () => { await api.remove(d.id); refresh(); });
                        }}
                        className="grid size-8 place-items-center rounded-lg text-muted hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={cur ? `تعديل ${cur.name}` : "إضافة جهاز"}>
        <form action={submit} key={cur?.id ?? "new"} className="flex flex-col gap-3">
          {cur && <input type="hidden" name="id" value={cur.id} />}
          <label className="text-sm font-medium">
            اسم الجهاز *
            <input name="name" required dir="auto" defaultValue={cur?.name ?? ""} className={`mt-1 ${field}`} />
          </label>
          <label className="text-sm font-medium">
            نوع الجهاز
            <input name="kind" list="device-kinds" defaultValue={cur?.kind ?? ""} placeholder="Hematology، Chemistry، Hormones…" className={`mt-1 ${field}`} />
            <datalist id="device-kinds">
              {kinds.map((k) => <option key={k} value={k} />)}
            </datalist>
          </label>
          <label className="text-sm font-medium">
            ملاحظات
            <input name="notes" defaultValue={cur?.notes ?? ""} className={`mt-1 ${field}`} />
          </label>
          <div className="flex gap-2">
            <Button disabled={pending}>حفظ</Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(null)}>إلغاء</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
