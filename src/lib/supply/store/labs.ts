"use client";

/** Labs and devices. Part of lib/supply/store (see store.ts). */

import { writeLS, newId } from "@/lib/local/util";
import { K, getDevices, getItems, getLabs } from "./base";
import { type Res, t } from "./internal";

// ── Labs ─────────────────────────────────────────────────────────────────────
export async function saveLab(f: FormData): Promise<Res> {
  const id = t(f, "id", 60);
  const name = t(f, "name", 120);
  if (!name) return { ok: false, error: "اسم المختبر مطلوب" };
  const v = {
    name,
    owner_name: t(f, "owner_name", 120) || undefined,
    phone: t(f, "phone", 40) || undefined,
    city: t(f, "city", 80) || undefined,
    address: t(f, "address", 200) || undefined,
    is_active: f.get("is_active") !== "0",
    notes: t(f, "notes", 500) || undefined,
  };
  const labs = getLabs();
  writeLS(K.labs, id ? labs.map((l) => (l.id === id ? { ...l, ...v } : l)) : [...labs, { id: newId(), created_at: Date.now(), ...v }]);
  return { ok: true };
}
export async function setLabActive(id: string, active: boolean): Promise<void> {
  writeLS(K.labs, getLabs().map((l) => (l.id === id ? { ...l, is_active: active } : l)));
}
/** Remove a lab. Its invoices stay (they keep the lab's name). */
export async function deleteLab(id: string): Promise<void> {
  writeLS(K.labs, getLabs().filter((l) => l.id !== id));
}

// ── Devices ──────────────────────────────────────────────────────────────────
export async function saveDevice(f: FormData): Promise<Res> {
  const id = t(f, "id", 60);
  const name = t(f, "name", 120);
  if (!name) return { ok: false, error: "اسم الجهاز مطلوب" };
  const devices = getDevices();
  if (devices.some((d) => d.id !== id && d.name.toLowerCase() === name.toLowerCase())) return { ok: false, error: "يوجد جهاز بهذا الاسم" };
  const v = { name, kind: t(f, "kind", 120) || undefined, notes: t(f, "notes", 300) || undefined };
  writeLS(K.devices, id ? devices.map((d) => (d.id === id ? { ...d, ...v } : d)) : [...devices, { id: newId(), ...v }]);
  return { ok: true };
}
/** Remove a device; its items stay, without a device. */
export async function deleteDevice(id: string): Promise<void> {
  writeLS(K.devices, getDevices().filter((d) => d.id !== id));
  writeLS(K.items, getItems().map((i) => (i.deviceId === id ? { ...i, deviceId: undefined } : i)));
}
