import "server-only";
import fs from "node:fs";
import path from "node:path";
import { randomInt } from "node:crypto";
import { importJWK, jwtVerify } from "jose";
import { localLicensePub } from "./env";
import type { LicenseModule } from "./modules";

/**
 * The company's local copy, activated without internet (a package from scripts/make-local-package.mjs,
 * built with the provider's public key). Each copy has an installation number, made once and kept
 * beside it; the provider signs an activation code for that number from /license, and this copy
 * checks it with the built-in key — no server of the provider's is ever asked.
 * The activation (and a renewal typed in later) is kept here too, so the company's other computers
 * that open this copy are activated with it at once.
 */
const DIR = () => process.env.LOCAL_LICENSE_DIR || process.cwd();
const INSTALL_FILE = () => path.join(DIR(), ".local-install-id");
const SAVED_FILE = () => path.join(DIR(), ".local-license.json");
// No 0/O or 1/I: read out over the phone.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** This copy's installation number («K7QM-2XRP-9FHD»), made on first use. */
export function installId(): string {
  try {
    const t = fs.readFileSync(INSTALL_FILE(), "utf8").trim();
    if (/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(t)) return t;
  } catch { /* first use */ }
  const raw = Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  const id = `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
  fs.writeFileSync(INSTALL_FILE(), id + "\n");
  return id;
}

export interface LocalSaved { token: string; renew?: string }
export function savedLocal(): LocalSaved | null {
  try {
    const v = JSON.parse(fs.readFileSync(SAVED_FILE(), "utf8")) as LocalSaved;
    return typeof v.token === "string" ? v : null;
  } catch { return null; }
}
function saveLocal(v: LocalSaved) {
  try { fs.writeFileSync(SAVED_FILE(), JSON.stringify(v)); } catch { /* read-only folder: each computer pastes the code */ }
}

async function verifyWithPub(token: string): Promise<Record<string, unknown> | null> {
  const pub = localLicensePub();
  if (!pub || !token || token.length > 4000) return null;
  try {
    const key = await importJWK(JSON.parse(pub), "ES256");
    const { payload } = await jwtVerify(token, key, { algorithms: ["ES256"] });
    return payload as Record<string, unknown>;
  } catch { return null; }
}

export type LocalCheck =
  | { ok: true; lid: string; lab: string; mods: LicenseModule[]; until: number }
  | { ok: false; error: "bad" | "other_install" | "expired" };

/** An activation code (and optionally a renewal) for this copy: signed with the built-in key, for this
 *  installation number, still in date. Kept on success, for the company's other computers. */
export async function checkLocal(token: string, renew?: string, keep = true): Promise<LocalCheck> {
  const p = await verifyWithPub(token.replace(/\s+/g, ""));
  if (!p || p.typ !== "local" || typeof p.lid !== "string" || typeof p.until !== "number" || !Array.isArray(p.mods)) return { ok: false, error: "bad" };
  if (p.ins !== installId()) return { ok: false, error: "other_install" };
  const r = renew ? await verifyWithPub(renew.replace(/\s+/g, "")) : null;
  const rn = r && r.typ === "renew" && r.lid === p.lid && typeof r.until === "number" ? r.until : 0;
  const until = Math.max(p.until, rn);
  if (until <= Date.now()) return { ok: false, error: "expired" };
  if (keep) {
    const prev = savedLocal();
    // A renewal stays while it belongs to the code kept (a new code for another lab drops it).
    const keepRenew = rn ? renew!.replace(/\s+/g, "") : prev?.renew && prev.token === token ? prev.renew : undefined;
    saveLocal({ token: token.replace(/\s+/g, ""), renew: keepRenew });
  }
  return { ok: true, lid: p.lid, lab: String(p.lab ?? ""), mods: p.mods as LicenseModule[], until };
}

/** The provider's contact line built into the package (shown on the activation window). */
export function packageContact(): string {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(process.cwd(), "local-package.json"), "utf8")) as { contact?: unknown };
    return typeof v.contact === "string" ? v.contact.slice(0, 300) : "";
  } catch { return ""; }
}
