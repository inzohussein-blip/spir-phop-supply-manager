/**
 * What the shared screens (components/labs, devices, inventory, pos, letters, settings) need
 * to save: the admin panel passes its server actions, the local stations pass lib/supply/store.
 */

export interface SaleLineInput {
  itemId: string;
  qty: number;
  unitPrice: number;
  discountPct: number;
  /** The discount as an amount off the line (instead of the percentage). */
  discountAmount?: number;
  isFree: boolean;
  note?: string;
  /** A batch chosen by hand: taken from first, the rest first expiring first. */
  lotId?: string;
}

export interface SaleInput {
  labId: string;
  date?: string;
  notes?: string;
  /** Sales representative (optional). */
  rep?: string;
  /** Cash (default) or credit; a credit invoice's due date and first payment. */
  pay?: "cash" | "credit";
  due_date?: string;
  paid_now?: number;
  /** The quotation it came from. */
  quote_id?: string;
  /** Round the net down to this step (250, 500, 1000; none: as it is). */
  roundTo?: number;
  lines: SaleLineInput[];
}

export type Res = { ok: boolean; error?: string };

export interface LabsApi {
  save: (f: FormData) => Promise<Res>;
  setActive: (id: string, active: boolean) => Promise<void>;
  remove: (id: string) => Promise<void>;
}
export interface DevicesApi {
  save: (f: FormData) => Promise<Res>;
  remove: (id: string) => Promise<void>;
}
export interface InventoryApi {
  save: (f: FormData) => Promise<Res>;
  addStock: (f: FormData) => Promise<Res>;
  setActive: (id: string, active: boolean) => Promise<void>;
  remove: (id: string) => Promise<{ ok: boolean; hidden?: boolean }>;
}
export interface SettingsApi {
  save: (v: Record<string, unknown>) => Promise<Res>;
  image: (kind: string, dataUrl: string) => Promise<Res>;
}
