import { getSuppliers, type Purchase } from "@/lib/purchasing/store";

/**
 * A colour of its own for each supplier («مكتب»), so one office's purchases stand apart from another's.
 * Fixed by the supplier's place in the suppliers list (a new supplier takes a new colour; the others
 * keep theirs), hues spread by the golden angle so neighbours never look alike.
 */
export interface SupplierColor { bg: string; fg: string; edge: string }
const NONE: SupplierColor = { bg: "transparent", fg: "inherit", edge: "transparent" };

export function colorAt(index: number): SupplierColor {
  const h = Math.round((index * 137.508 + 200) % 360);
  return { bg: `hsl(${h} 85% 93%)`, fg: `hsl(${h} 65% 28%)`, edge: `hsl(${h} 65% 50%)` };
}

/** supplier id or lower-cased name → its colour. */
export function supplierColors(): (p: Pick<Purchase, "supplierId" | "supplierName">) => SupplierColor {
  const list = getSuppliers();
  const byId = new Map(list.map((s, i) => [s.id, colorAt(i)]));
  const byName = new Map(list.map((s, i) => [s.name.trim().toLowerCase(), colorAt(i)]));
  return (p) => (p.supplierId && byId.get(p.supplierId)) || byName.get((p.supplierName ?? "").trim().toLowerCase()) || (p.supplierName ? colorAt(list.length + [...(p.supplierName)].reduce((a, c) => a + c.charCodeAt(0), 0)) : NONE);
}
