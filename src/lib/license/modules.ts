/** What a company code can switch on (shared by the server, the stations and the code manager). */
export const LICENSE_MODULES = [
  { id: "station", label: "محطة البيع", path: "/station" },
  { id: "accounts", label: "الحسابات والإحصائيات", path: "/accounts" },
  { id: "letters", label: "كتب التخويل (في محطة البيع)", path: "/station/letters" },
  { id: "guide", label: "الأجهزة والصيانة", path: "/guide" },
  { id: "purchasing", label: "المشتريات والمخزن", path: "/store" },
  { id: "roster", label: "محطة الكادر والدوام", path: "/roster" },
  { id: "admin", label: "لوحة الإدارة الكاملة", path: "/" },
] as const;

export type LicenseModule = (typeof LICENSE_MODULES)[number]["id"];
export const MODULE_IDS = LICENSE_MODULES.map((m) => m.id) as LicenseModule[];
/** A new code gets the local stations; the full admin panel is switched on per code. */
export const DEFAULT_MODULES: LicenseModule[] = ["station", "accounts", "letters", "guide", "purchasing", "roster"];
export const moduleLabel = (id: string) => LICENSE_MODULES.find((m) => m.id === id)?.label ?? id;
/** «محطة الإحصائيات» was merged into «الحسابات والإحصائيات»: a code that still carries "stats" opens it. */
const MERGED: Record<string, LicenseModule> = { stats: "accounts" };
export const cleanModules = (v: unknown): LicenseModule[] => {
  if (!Array.isArray(v)) return [...DEFAULT_MODULES];
  const ids = v.map((x) => MERGED[String(x)] ?? x);
  return MODULE_IDS.filter((id) => ids.includes(id));
};
/** Whether a device's signed modules open a station (a license signed before the merge may say "stats"). */
export const hasModule = (mods: readonly string[], module: LicenseModule) =>
  mods.includes(module) || Object.entries(MERGED).some(([old, now]) => now === module && mods.includes(old));

/** Signed license carried by a device (JWT payload, ES256). */
export interface LicensePayload {
  lid: string;      // license id
  lab: string;      // lab name
  dev: string;      // device id it is bound to
  mods: LicenseModule[];
  until: number;    // expiry, ms since epoch
  /** «ضمان الاستمرارية»: days past `until` the stations keep working when the server has been unreachable a long time. */
  cont?: number;
  iat?: number;
}

/** The admin-panel cookie (HS256, AUTH_SECRET) read by the middleware. */
export const ADMIN_LICENSE_COOKIE = "lab_lic_admin";
