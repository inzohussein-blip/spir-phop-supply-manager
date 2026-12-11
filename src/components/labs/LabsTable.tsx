"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MessageCircle, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { Modal, field } from "@/components/ui/Modal";
import type { LabsApi } from "@/lib/supply/types";
import { money } from "@/lib/utils";
import { waLink } from "@/lib/whatsapp";

export interface LabRow {
  id: string;
  name: string;
  owner_name: string | null;
  phone: string | null;
  city: string | null;
  address: string | null;
  is_active: boolean;
  notes: string | null;
  sales_count: number;
  net_total: number;
  last_sale: string | null;
}

type Filter = "all" | "active" | "inactive";

export function LabsTable({ labs, canEdit, canDelete, countryCode, api, onChanged }: { labs: LabRow[]; canEdit: boolean; canDelete: boolean; countryCode: string; api: LabsApi; onChanged?: () => void }) {
  const router = useRouter();
  const refresh = onChanged ?? (() => router.refresh());
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<LabRow | "new" | null>(null);
  const [pending, start] = useTransition();

  const shown = useMemo(() => {
    const t = q.trim();
    return labs.filter(
      (l) =>
        (filter === "all" || (filter === "active") === l.is_active) &&
        (!t || [l.name, l.owner_name, l.phone, l.city, l.address].some((v) => v?.includes(t)))
    );
  }, [labs, q, filter]);

  function submit(formData: FormData) {
    start(async () => {
      const r = await api.save(formData);
      if (!r.ok) return void toast.error(r.error);
      toast.success("تم الحفظ");
      setEditing(null);
      refresh();
    });
  }

  const cur = editing && editing !== "new" ? editing : null;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-2.5 right-3 size-4 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالاسم أو الهاتف أو العنوان…" className={`${field} pr-9`} />
        </div>
        <div className="flex overflow-hidden rounded-lg border border-line text-sm">
          {(
            [
              ["all", "الكل"],
              ["active", "نشط"],
              ["inactive", "غير نشط"],
            ] as [Filter, string][]
          ).map(([k, label]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} className={`px-3 py-2 ${filter === k ? "bg-brand text-white" : "hover:bg-canvas"}`}>
              {label}
            </button>
          ))}
        </div>
        {canEdit && (
          <Button type="button" onClick={() => setEditing("new")}>
            <Plus className="size-4" /> إضافة مختبر
          </Button>
        )}
      </div>

      <Card className="data-table p-0">
        {shown.length === 0 ? (
          <EmptyState title="لا توجد مختبرات" hint={labs.length ? "غيّر البحث أو الفلتر" : "أضف أول مختبر لتبدأ البيع"} />
        ) : (
          <table className="text-sm">
            <thead className="border-b border-line text-right text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">المختبر</th>
                <th className="px-4 py-3 font-medium">الهاتف</th>
                <th className="px-4 py-3 font-medium">العنوان</th>
                <th className="px-4 py-3 font-medium">الحالة</th>
                <th className="px-4 py-3 font-medium">المبيعات</th>
                <th className="px-4 py-3 font-medium">آخر شراء</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {shown.map((l) => (
                <tr key={l.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3">
                    <div className="font-semibold">{l.name}</div>
                    {l.owner_name && <div className="text-xs text-muted">{l.owner_name}</div>}
                  </td>
                  <td className="px-4 py-3" dir="ltr">
                    {l.phone ? (
                      <span className="inline-flex items-center gap-1.5">
                        {l.phone}
                        <a href={waLink(l.phone, "", countryCode)} target="_blank" rel="noreferrer" aria-label="واتساب" className="text-green-600 hover:text-green-700">
                          <MessageCircle className="size-4" />
                        </a>
                      </span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted">{[l.city, l.address].filter(Boolean).join(" — ") || "—"}</td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      disabled={!canEdit || pending}
                      onClick={() => start(async () => { await api.setActive(l.id, !l.is_active); refresh(); })}
                      title={canEdit ? "اضغط لتغيير الحالة" : undefined}
                    >
                      <Badge tone={l.is_active ? "brand" : "neutral"}>{l.is_active ? "نشط" : "غير نشط"}</Badge>
                    </button>
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {money(l.net_total)} <span className="text-xs text-muted">({l.sales_count} فاتورة)</span>
                  </td>
                  <td className="px-4 py-3 text-muted">{l.last_sale ?? "—"}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      {canEdit && (
                        <button type="button" onClick={() => setEditing(l)} aria-label="تعديل" className="grid size-8 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink">
                          <Pencil className="size-4" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          aria-label="حذف"
                          onClick={() => {
                            if (!confirm(`حذف «${l.name}»؟ فواتيره تبقى باسمه.`)) return;
                            start(async () => { await api.remove(l.id); refresh(); });
                          }}
                          className="grid size-8 place-items-center rounded-lg text-muted hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={cur ? `تعديل ${cur.name}` : "إضافة مختبر"}>
        <form action={submit} key={cur?.id ?? "new"} className="grid gap-3 sm:grid-cols-2">
          {cur && <input type="hidden" name="id" value={cur.id} />}
          <label className="text-sm font-medium sm:col-span-2">
            اسم المختبر *
            <input name="name" required defaultValue={cur?.name ?? ""} className={`mt-1 ${field}`} />
          </label>
          <label className="text-sm font-medium">
            المسؤول / صاحب المختبر
            <input name="owner_name" defaultValue={cur?.owner_name ?? ""} className={`mt-1 ${field}`} />
          </label>
          <label className="text-sm font-medium">
            رقم الهاتف
            <input name="phone" dir="ltr" inputMode="tel" defaultValue={cur?.phone ?? ""} placeholder="07XXXXXXXXX" className={`mt-1 ${field}`} />
          </label>
          <label className="text-sm font-medium">
            العنوان
            <input name="city" placeholder="المحافظة / المنطقة" defaultValue={cur?.city ?? ""} className={`mt-1 ${field}`} />
          </label>
          <label className="text-sm font-medium">
            الحالة
            <select name="is_active" defaultValue={cur && !cur.is_active ? "0" : "1"} className={`mt-1 ${field}`}>
              <option value="1">نشط</option>
              <option value="0">غير نشط</option>
            </select>
          </label>
          <label className="text-sm font-medium sm:col-span-2">
            تفاصيل العنوان
            <input name="address" placeholder="الحي، أقرب نقطة دالة" defaultValue={cur?.address ?? ""} className={`mt-1 ${field}`} />
          </label>
          <label className="text-sm font-medium sm:col-span-2">
            ملاحظات
            <textarea name="notes" rows={2} defaultValue={cur?.notes ?? ""} className={`mt-1 ${field}`} />
          </label>
          <div className="flex gap-2 sm:col-span-2">
            <Button disabled={pending}>{pending ? "جارٍ الحفظ…" : "حفظ"}</Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
              إلغاء
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
