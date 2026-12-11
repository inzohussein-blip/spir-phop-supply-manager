"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, EyeOff, PackagePlus, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { Modal, field } from "@/components/ui/Modal";
import type { InventoryApi } from "@/lib/supply/types";
import { money, num, CURRENCY } from "@/lib/utils";

export interface ItemRow {
  id: string;
  name: string;
  price: number;
  discount_pct: number;
  cost: number;
  quantity: number;
  unit: string;
  notes: string | null;
  is_active: boolean;
  device_name: string | null;
  device_kind: string | null;
}

const LOW = 3;
const cell = "w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm outline-none focus:border-brand";
const netPrice = (price: number, pct: number) => Math.round(price - (price * pct) / 100);
/** A number as typed in a box: "1,500" is 1500, as the save reads it (nothing typed: 0). */
const typedNumber = (v: string) => Number(String(v).replace(/[,،\s]/g, "")) || 0;

export function InventoryMatrix({ items, devices, api, onChanged, initialQ = "" }: { items: ItemRow[]; devices: string[]; api: InventoryApi; onChanged?: () => void; initialQ?: string }) {
  const router = useRouter();
  const refresh = onChanged ?? (() => router.refresh());
  const [pending, start] = useTransition();
  const [q, setQ] = useState(initialQ);
  const [device, setDevice] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  const [editing, setEditing] = useState<ItemRow | null>(null);
  const [stocking, setStocking] = useState<ItemRow | null>(null);
  const [draft, setDraft] = useState({ price: "", pct: "" });
  const entry = useRef<HTMLFormElement>(null);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return items.filter(
      (i) =>
        (showHidden || i.is_active) &&
        (!device || i.device_name === device) &&
        (!t || i.name.toLowerCase().includes(t) || (i.device_name ?? "").toLowerCase().includes(t) || (i.notes ?? "").includes(t))
    );
  }, [items, q, device, showHidden]);

  const stockValue = items.filter((i) => i.is_active).reduce((a, i) => a + Math.max(0, i.quantity) * i.cost, 0);

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, done?: () => void) {
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error ?? "تعذّر الحفظ");
      toast.success("تم الحفظ");
      done?.();
      refresh();
    });
  }

  return (
    <>
      {/* ── Entry row ── */}
      <Card className="mb-4">
        <div className="mb-3 flex items-center gap-2 font-semibold">
          <Plus className="size-4 text-brand" /> إدخال منتج جديد
        </div>
        <form
          ref={entry}
          data-testid="item-entry"
          action={(fd) =>
            run(() => api.save(fd), () => {
              entry.current?.reset();
              setDraft({ price: "", pct: "" });
              (entry.current?.elements.namedItem("name") as HTMLInputElement | null)?.focus();
            })
          }
          className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[2fr_1.5fr_1fr_0.7fr_1fr_1fr_0.7fr_1.5fr_auto]"
        >
          <label className="text-xs text-muted">
            اسم المنتج *
            <input name="name" required className={`mt-1 ${cell}`} placeholder="مثال: Fit Me Foundation" />
          </label>
          <label className="text-xs text-muted">
            اسم القسم
            <input name="device" list="inv-devices" className={`mt-1 ${cell}`} placeholder="اختر أو اكتب قسماً جديداً" />
          </label>
          <label className="text-xs text-muted">
            السعر الأصلي
            <input name="price" inputMode="decimal" className={`mt-1 ${cell}`} value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} />
          </label>
          <label className="text-xs text-muted">
            الخصم %
            <input name="discount_pct" inputMode="decimal" className={`mt-1 ${cell}`} value={draft.pct} onChange={(e) => setDraft({ ...draft, pct: e.target.value })} />
          </label>
          <div className="text-xs text-muted">
            بعد الخصم
            <div className="mt-1 rounded-md bg-canvas px-2 py-1.5 text-sm font-semibold text-ink tabular-nums">
              {money(netPrice(typedNumber(draft.price), typedNumber(draft.pct)))}
            </div>
          </div>
          <label className="text-xs text-muted">
            الكلفة (للأرباح)
            <input name="cost" inputMode="decimal" className={`mt-1 ${cell}`} />
          </label>
          <label className="text-xs text-muted">
            الكمية
            <input name="quantity" inputMode="numeric" className={`mt-1 ${cell}`} placeholder="0" />
          </label>
          <label className="text-xs text-muted">
            ملاحظات
            <input name="notes" className={`mt-1 ${cell}`} />
          </label>
          <div className="flex items-end">
            <Button disabled={pending} className="w-full justify-center">إضافة</Button>
          </div>
        </form>
        <datalist id="inv-devices">
          {devices.map((d) => <option key={d} value={d} />)}
        </datalist>
      </Card>

      {/* ── Filters ── */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-2.5 right-3 size-4 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث عن منتج…" className={`${field} pr-9`} />
        </div>
        <select value={device} onChange={(e) => setDevice(e.target.value)} className={`${field} w-auto`}>
          <option value="">كل الأقسام</option>
          {devices.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <button type="button" onClick={() => setShowHidden((v) => !v)} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas">
          {showHidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />} {showHidden ? "إخفاء الموقوفة" : "إظهار الموقوفة"}
        </button>
        <span className="text-sm text-muted">
          قيمة المخزن بالكلفة: <b className="text-ink tabular-nums">{money(stockValue)}</b> {CURRENCY}
        </span>
      </div>

      {/* ── Matrix ── */}
      <Card className="data-table p-0">
        {shown.length === 0 ? (
          <EmptyState title="لا توجد منتجات" hint="أدخل أول منتج من الأعلى" />
        ) : (
          <table className="text-sm">
            <thead className="border-b border-line text-right text-muted">
              <tr>
                <th className="px-3 py-3 font-medium">اسم المنتج</th>
                <th className="px-3 py-3 font-medium">اسم القسم</th>
                <th className="px-3 py-3 font-medium">السعر الأصلي</th>
                <th className="px-3 py-3 font-medium">الخصم</th>
                <th className="px-3 py-3 font-medium">بعد الخصم</th>
                <th className="px-3 py-3 font-medium">الكلفة</th>
                <th className="px-3 py-3 font-medium">الرصيد</th>
                <th className="px-3 py-3 font-medium">ملاحظات</th>
                <th className="px-3 py-3" />
              </tr>
            </thead>
            <tbody>
              {shown.map((i) => (
                <tr key={i.id} className={`border-b border-line last:border-0 ${i.is_active ? "" : "opacity-50"}`}>
                  <td className="px-3 py-2.5 font-semibold" dir="auto">{i.name}</td>
                  <td className="px-3 py-2.5">
                    <div dir="auto">{i.device_name ?? <span className="text-muted">—</span>}</div>
                    {i.device_kind && <div className="text-xs text-muted">{i.device_kind}</div>}
                  </td>
                  <td className="px-3 py-2.5 tabular-nums">{money(i.price)}</td>
                  <td className="px-3 py-2.5 tabular-nums">{i.discount_pct ? `${num(i.discount_pct)}%` : "—"}</td>
                  <td className="px-3 py-2.5 font-semibold tabular-nums">{money(netPrice(i.price, i.discount_pct))}</td>
                  <td className="px-3 py-2.5 tabular-nums text-muted">{money(i.cost)}</td>
                  <td className="px-3 py-2.5">
                    <Badge tone={i.quantity <= 0 ? "danger" : i.quantity <= LOW ? "warn" : "brand"}>
                      {i.quantity} {i.unit}
                    </Badge>
                  </td>
                  <td className="max-w-48 px-3 py-2.5 text-xs text-muted">{i.notes ?? ""}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex justify-end gap-1">
                      <button type="button" onClick={() => setStocking(i)} aria-label="إدخال كمية" title="إدخال كمية للمخزن" className="grid size-8 place-items-center rounded-lg text-brand hover:bg-brand-light">
                        <PackagePlus className="size-4" />
                      </button>
                      <button type="button" onClick={() => setEditing(i)} aria-label="تعديل" className="grid size-8 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink">
                        <Pencil className="size-4" />
                      </button>
                      {i.is_active ? (
                        <button
                          type="button"
                          aria-label="حذف"
                          onClick={() => {
                            if (!confirm(`حذف «${i.name}»؟ (المنتج المباع سابقاً تُوقف فقط)`)) return;
                            start(async () => {
                              const r = await api.remove(i.id);
                              if (r.hidden) toast.info("المنتج مباع سابقاً — أُوقفت بدل الحذف");
                              refresh();
                            });
                          }}
                          className="grid size-8 place-items-center rounded-lg text-muted hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      ) : (
                        <button type="button" onClick={() => start(async () => { await api.setActive(i.id, true); refresh(); })} className="rounded-lg px-2 text-xs text-brand hover:bg-brand-light">
                          تفعيل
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

      {/* ── Edit ── */}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={`تعديل ${editing?.name ?? ""}`} wide>
        {editing && (
          <form key={editing.id} action={(fd) => run(() => api.save(fd), () => setEditing(null))} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="id" value={editing.id} />
            <label className="text-sm font-medium">
              اسم المنتج *
              <input name="name" required defaultValue={editing.name} className={`mt-1 ${field}`} />
            </label>
            <label className="text-sm font-medium">
              اسم القسم
              <input name="device" list="inv-devices" defaultValue={editing.device_name ?? ""} className={`mt-1 ${field}`} />
            </label>
            <label className="text-sm font-medium">
              السعر الأصلي
              <input name="price" inputMode="decimal" defaultValue={editing.price} className={`mt-1 ${field}`} />
            </label>
            <label className="text-sm font-medium">
              الخصم %
              <input name="discount_pct" inputMode="decimal" defaultValue={editing.discount_pct} className={`mt-1 ${field}`} />
            </label>
            <label className="text-sm font-medium">
              الكلفة
              <input name="cost" inputMode="decimal" defaultValue={editing.cost} className={`mt-1 ${field}`} />
            </label>
            <label className="text-sm font-medium">
              الوحدة
              <input name="unit" defaultValue={editing.unit} className={`mt-1 ${field}`} />
            </label>
            <label className="text-sm font-medium sm:col-span-2">
              ملاحظات
              <input name="notes" defaultValue={editing.notes ?? ""} className={`mt-1 ${field}`} />
            </label>
            <p className="text-xs text-muted sm:col-span-2">الرصيد يتغيّر من «إدخال كمية» فقط، حتى يبقى سجل الحركة صحيحاً.</p>
            <div className="flex gap-2 sm:col-span-2">
              <Button disabled={pending}>حفظ</Button>
              <Button type="button" variant="ghost" onClick={() => setEditing(null)}>إلغاء</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* ── Stock entry ── */}
      <Modal open={!!stocking} onClose={() => setStocking(null)} title={`إدخال مخزني — ${stocking?.name ?? ""}`}>
        {stocking && (
          <form key={stocking.id} action={(fd) => run(() => api.addStock(fd), () => setStocking(null))} className="flex flex-col gap-3">
            <input type="hidden" name="item_id" value={stocking.id} />
            <p className="text-sm text-muted">
              الرصيد الحالي: <b className="text-ink">{stocking.quantity} {stocking.unit}</b>
            </p>
            <label className="text-sm font-medium">
              نوع الحركة
              <select name="kind" className={`mt-1 ${field}`}>
                <option value="in">إدخال (وصول بضاعة)</option>
                <option value="adjust">تسوية جرد (+ أو −)</option>
              </select>
            </label>
            <label className="text-sm font-medium">
              الكمية *
              <input name="qty" required inputMode="numeric" autoFocus className={`mt-1 ${field}`} />
            </label>
            <label className="text-sm font-medium">
              كلفة الوحدة الجديدة (اختياري)
              <input name="unit_cost" inputMode="decimal" placeholder={String(stocking.cost)} className={`mt-1 ${field}`} />
            </label>
            <label className="text-sm font-medium">
              ملاحظة
              <input name="note" placeholder="رقم وصل المورد…" className={`mt-1 ${field}`} />
            </label>
            <div className="flex gap-2">
              <Button disabled={pending}>حفظ</Button>
              <Button type="button" variant="ghost" onClick={() => setStocking(null)}>إلغاء</Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
