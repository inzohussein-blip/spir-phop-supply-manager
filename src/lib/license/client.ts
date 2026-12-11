/**
 * Lab code on this device (client side). The signed license is verified offline on every open;
 * when online it is refreshed from the server at most every few hours (extension, station
 * changes, stop). Devices activated before lab codes existed keep working for 30 days.
 */
import { ACT_KEY, ACTIVATION_SCRIPT } from "@/lib/local/activation";
import { hasModule, type LicenseModule, type LicensePayload } from "./modules";
import type { DeviceSync } from "@/lib/sync/protocol";
import { applyPinOp, applyPinPolicy, type PinOp, type PinPolicy } from "@/lib/local/pin";

const DEVICE_KEY = "local.device.v1";
const LIC_KEY = "local.license.v1";
const GRACE_KEY = "local.license.grace.v1";
const SEEN_KEY = "local.license.seen.v1";
const ENABLED_KEY = "local.license.enabled";
const ENABLED_AT_KEY = "local.license.enabledAt";
/** How often a page asks the site whether codes are on (the answer is kept for offline opens). */
const ENABLED_EVERY = 24 * 3600_000;
const CONTACT_KEY = "local.license.contact";
const SIGNUP_KEY = "local.license.signup";
/** The provider's public key, kept from the activation: licenses, refusals and renewals signed with
 *  any other key are ignored — a server that is not the provider's (an empty new database, someone
 *  else on the same address) can neither lock this device nor replace its license. */
const PIN_KEY = "local.license.pin.v1";
/** The local copy (activated without internet): its installation number, as the copy reports it. */
const INSTALL_KEY = "local.license.install";
/** The provider's key built into a local-copy package (empty on the site). */
const LOCAL_PUB = (() => { try { return JSON.parse(process.env.LOCAL_LICENSE_PUB || "null") as JsonWebKey | null; } catch { return null; } })();

const DAY = 86_400_000;
/** Fired on the window when this device's license changes (activated, renewed, refreshed). */
export const LICENSE_EVENT = "spir-license-changed";
/** This app's version (set at build, next.config): sent with every check, shown in /license. */
export const APP_VERSION = process.env.LAB_VERSION ?? "";
/** The errors after which the server really refuses this device (anything else: try again later). */
const REFUSED = new Set(["not_found", "other_device", "stopped", "expired"]);
export const GRACE_DAYS = 30;
export const WARN_DAYS = 14;
const REFRESH_MS = 24 * 3600_000;
const CLOCK_SLACK = 12 * 3600_000;
/** «ضمان الاستمرارية» starts after this long without any signed answer from the server. */
export const CONT_SILENCE_DAYS = 14;

interface Stored {
  token: string;
  pub: JsonWebKey;
  checkedAt: number;
  /** Note from the provider, shown on the stations until dismissed. */
  message?: string;
  /** Set when the server said the code no longer works (stopped / deleted / moved / expired). */
  blocked?: { error: string; at: number };
  /** The app version last reported to the server — a new version reports at once. */
  version?: string;
  /** The lab's own database, when the code is linked to one (see lib/sync). */
  sync?: DeviceSync | null;
  /** Last signed answer from the provider's server (a license or a refusal). */
  contactAt?: number;
  /** A renewal typed in without internet («رمز تجديد بلا إنترنت»), signed by the provider. */
  renew?: string;
  /** Set when the server answered with a license signed by another key (ignored). */
  keyChanged?: number;
}

export type LicenseState =
  | { kind: "off" }
  | { kind: "ok"; lab: string; until: number; mods: LicenseModule[]; extended?: boolean }
  | { kind: "grace"; until: number }
  | { kind: "need" }
  | { kind: "locked"; reason: "expired" | "stopped" | "grace_over" | "clock" | "gone"; lab?: string; until?: number }
  | { kind: "module_off"; lab: string; module: LicenseModule };

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };
const readJson = <T,>(k: string): T | null => { try { return JSON.parse(read(k) ?? "null") as T; } catch { return null; } };

export function deviceId(): string {
  let id = read(DEVICE_KEY);
  if (!id) {
    id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    write(DEVICE_KEY, id);
  }
  return id;
}
function deviceLabel(): string {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const os = /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "جهاز";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "متصفح";
  return `${os} · ${br}`;
}

export const cachedContact = () => read(CONTACT_KEY) ?? "";
export const cachedEnabled = () => read(ENABLED_KEY) === "1";
/** Can a lab register itself here (the owner's «التسجيل الذاتي»)? */
export const cachedSignup = () => read(SIGNUP_KEY) === "1";

type StatusAnswer = { enabled?: unknown; contact?: unknown; signup?: unknown; off?: unknown; local?: { install?: unknown; token?: unknown; renew?: unknown } };
/** What the site said about lab codes, kept for offline opens (from /api/license or the daily check). */
async function applyEnabled(d: StatusAnswer | null): Promise<boolean> {
  if (!d || typeof d.enabled !== "boolean") return cachedEnabled();
  // The local copy: its installation number, and the activation another computer of the company made on it.
  if (LOCAL_PUB && d.local && typeof d.local.install === "string") {
    write(INSTALL_KEY, d.local.install);
    if (typeof d.local.token === "string") await adoptLocal(d.local.token, typeof d.local.renew === "string" ? d.local.renew : undefined);
  }
  // A device activated with the provider's key takes «codes off» only signed with it (and newer
  // than its license): an unsigned one from another server on the same address is ignored.
  if (!d.enabled && cachedEnabled()) {
    const s = readJson<Stored>(LIC_KEY);
    if (s && pinnedKey(s)) {
      const p = await verify(s);
      const off = await verifySigned(typeof d.off === "string" ? d.off : undefined, s);
      if (!off || off.typ !== "off" || Number(off.iat ?? 0) < Number(p?.iat ?? 0)) return true;
    }
  }
  write(ENABLED_KEY, d.enabled ? "1" : "0");
  write(ENABLED_AT_KEY, String(Date.now()));
  write(SIGNUP_KEY, d.signup === true ? "1" : "0");
  write(CONTACT_KEY, typeof d.contact === "string" ? d.contact : "");
  return d.enabled;
}

/** Whether lab codes are on (cached for offline opens). Asked of the site with the daily check (one
 *  request a day for everything), or at once when `force` (a button pressed). A server that is down
 *  or answers with an error changes nothing: the last answer keeps being used. */
export async function fetchEnabled(force = false): Promise<boolean> {
  if (!force) {
    if (read(ENABLED_KEY) !== null && Date.now() - Number(read(ENABLED_AT_KEY) ?? 0) < ENABLED_EVERY) return cachedEnabled();
    await dailyCheck();
    return cachedEnabled();
  }
  try {
    const r = await fetch("/api/license", { cache: "no-store" });
    return await applyEnabled(r.ok ? ((await r.json()) as StatusAnswer) : null);
  } catch {
    return cachedEnabled();
  }
}

const samePub = (a?: JsonWebKey | null, b?: JsonWebKey | null) => !!a && !!b && a.crv === b.crv && a.x === b.x && a.y === b.y;
/** The provider's key on this device: kept at activation (devices activated before this keep the key of their license). */
function pinnedKey(s?: Stored | null): JsonWebKey | null {
  const pin = readJson<JsonWebKey>(PIN_KEY);
  if (pin?.x) return pin;
  if (s?.pub?.x) { write(PIN_KEY, JSON.stringify(s.pub)); return s.pub; }
  return null;
}
/** A token signed with the provider's key (its payload), or null. */
async function verifySigned(token: string | undefined, s?: Stored | null): Promise<Record<string, unknown> | null> {
  const pub = pinnedKey(s);
  if (!token || !pub) return null;
  try {
    const { importJWK, jwtVerify } = await import("jose");
    const { payload } = await jwtVerify(token, await importJWK(pub as never, "ES256"), { algorithms: ["ES256"] });
    return payload as Record<string, unknown>;
  } catch {
    return null;
  }
}
async function verify(s: Stored): Promise<(LicensePayload & { local?: boolean }) | null> {
  const p = await verifySigned(s.token, s);
  // The local copy's activation: for its installation number (every computer that opens the copy).
  if (p && p.typ === "local") {
    return LOCAL_PUB && typeof p.lid === "string" && p.ins === read(INSTALL_KEY) ? ({ ...(p as unknown as LicensePayload), dev: deviceId(), local: true }) : null;
  }
  // Refusals and renewals are signed with the same key: never taken for a license.
  return p && !p.typ && typeof p.lid === "string" && typeof p.dev === "string" ? (p as unknown as LicensePayload) : null;
}
/** The end date a valid renewal typed in on this device moves the license to (0: none). */
async function renewal(s: Stored, p: LicensePayload): Promise<{ until: number; iat: number }> {
  const r = await verifySigned(s.renew, s);
  return r && r.typ === "renew" && r.lid === p.lid && typeof r.until === "number" ? { until: r.until, iat: Number(r.iat ?? 0) * 1000 } : { until: 0, iat: 0 };
}

/** Remember the latest time seen, so turning the clock back cannot extend a period. */
function clockNow(): { now: number; rolledBack: boolean } {
  const real = Date.now();
  const seen = Number(read(SEEN_KEY) ?? 0);
  if (real > seen) write(SEEN_KEY, String(real));
  return { now: Math.max(real, seen), rolledBack: seen - real > CLOCK_SLACK };
}

/** The state of this device for a station (or the Welcome page when no module is given). */
export async function evaluate(module?: LicenseModule): Promise<LicenseState> {
  if (!cachedEnabled()) return { kind: "off" };
  if (!read(ACT_KEY)) { try { new Function(ACTIVATION_SCRIPT)(); } catch { /* ignore */ } }
  const { now, rolledBack } = clockNow();
  const s = readJson<Stored>(LIC_KEY);
  if (s) {
    const p = await verify(s);
    if (p && p.dev === deviceId()) {
      const rn = await renewal(s, p);
      const until = Math.max(p.until, rn.until);
      if (rolledBack) return { kind: "locked", reason: "clock", lab: p.lab, until };
      // A renewal newer than an «expired» answer opens the device again.
      if (s.blocked && !(s.blocked.error === "expired" && rn.iat > s.blocked.at && until > now)) {
        const reason = s.blocked.error === "expired" ? "expired" : s.blocked.error === "stopped" ? "stopped" : "gone";
        return { kind: "locked", reason, lab: p.lab, until };
      }
      // «ضمان الاستمرارية» (the owner's choice per code, signed in the license): past the end date, the
      // server has not answered for a long time — the provider may be gone — so the stations keep working a while.
      const cont = Math.max(0, Number(p.cont) || 0) * DAY;
      const extended = until <= now && !!cont && now - (s.contactAt ?? s.checkedAt) >= CONT_SILENCE_DAYS * DAY && now < until + cont;
      if (until <= now && !extended) return { kind: "locked", reason: "expired", lab: p.lab, until };
      if (module && !hasModule(p.mods, module)) return { kind: "module_off", lab: p.lab, module };
      return extended ? { kind: "ok", lab: p.lab, until: until + cont, mods: p.mods, extended: true } : { kind: "ok", lab: p.lab, until, mods: p.mods };
    }
  }
  // Activated before lab codes (or by the old shared code): 30 days, counted from the first open after the update.
  const act = read(ACT_KEY);
  if (act === "legacy" || act === "activated" || act === "grace") {
    let start = Number(read(GRACE_KEY) ?? 0);
    if (!start && act !== "grace") { start = Date.now(); write(GRACE_KEY, String(start)); }
    write(ACT_KEY, "grace");
    const until = start + GRACE_DAYS * DAY;
    if (rolledBack) return { kind: "locked", reason: "clock" };
    if (!start || until <= now) return { kind: "locked", reason: "grace_over" };
    if (module === "admin") return { kind: "module_off", lab: "", module };
    return { kind: "grace", until };
  }
  return { kind: "need" };
}

/** Keep a license from the server. `activation`: the lab typed its code here, so the key it comes
 *  with becomes this device's provider key; a background refresh signed with another key is ignored. */
function store(d: { token: string; pub: JsonWebKey; now?: number; message?: string; sync?: DeviceSync | null; pin?: PinOp | null; pins?: PinPolicy | null }, activation = false): boolean {
  const prev = readJson<Stored>(LIC_KEY);
  const pin = pinnedKey(prev);
  if (!activation && pin && !samePub(pin, d.pub)) {
    if (prev) write(LIC_KEY, JSON.stringify({ ...prev, keyChanged: Date.now() } satisfies Stored));
    return false;
  }
  if (activation || !pin) write(PIN_KEY, JSON.stringify(d.pub));
  // A renewal typed in earlier stays while it reaches further than the new license.
  const keepRenew = !activation && prev?.renew ? prev.renew : undefined;
  write(LIC_KEY, JSON.stringify({ token: d.token, pub: d.pub, checkedAt: Date.now(), contactAt: Date.now(), message: d.message || "", version: APP_VERSION, sync: d.sync ?? null, renew: keepRenew } satisfies Stored));
  write(ACT_KEY, "activated");
  applyPinOp(d.pin); // the owner's single «رمز دخول المحطات» change, once
  applyPinPolicy(d.pins); // the owner's «رموز الدخول (PIN)»: hidden or shown, and each station's PINs
  if (d.now) write(SEEN_KEY, String(d.now)); // the server's clock resets a wrongly set one
  // Every card and gate on the page reads the new license at once (no reload needed).
  try { window.dispatchEvent(new Event(LICENSE_EVENT)); } catch { /* not in a browser */ }
  return true;
}

export type ActivateResult = { ok: true } | { ok: false; error: string; lab?: string };

/** Enter a lab code on this device (also used to renew with a new code). */
export async function activateCode(code: string): Promise<ActivateResult> {
  try {
    const r = await fetch("/api/license/activate", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, device: deviceId(), label: deviceLabel(), version: APP_VERSION }),
    });
    const d = await r.json().catch(() => ({}));
    if (d.ok) { store(d, true); return { ok: true }; }
    return { ok: false, error: d.error ?? "error", lab: d.lab };
  } catch {
    return { ok: false, error: "offline" };
  }
}

/** Refresh from the server when online (at most every few hours unless forced, or at once after
 *  an app update so the owner sees the new version). A server that is down, slow or answering
 *  with an error changes nothing — only a real refusal (stopped, expired, moved, deleted) locks. */
export async function refreshLicense(force = false, maxAge = REFRESH_MS): Promise<void> {
  const s = readJson<Stored>(LIC_KEY);
  if (!s || (!force && Date.now() - s.checkedAt < maxAge && s.version === APP_VERSION)) return;
  // The usual refresh rides on the daily check (one request a day); a button, or the automatic sync
  // (its own shorter age), asks at once.
  // (A new app version is reported at once — in that same daily request.)
  if (!force && maxAge === REFRESH_MS) { await dailyCheck(s.version !== APP_VERSION); return; }
  const p = await verify(s);
  if (!p) return;
  // The local copy has no provider server to ask: it refreshes the admin-panel cookie it gives.
  if (p.local) { await postLocal(s.token, s.renew); write(LIC_KEY, JSON.stringify({ ...s, checkedAt: Date.now(), version: APP_VERSION } satisfies Stored)); return; }
  try {
    const r = await fetch("/api/license/check", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lid: p.lid, device: deviceId(), version: APP_VERSION }),
    });
    const d = await r.json().catch(() => null);
    if (d) await applyCheck(r.status, d, s, p);
  } catch { /* offline — try again next time */ }
}

/** The site's answer about this device's license: re-signed (kept), or a refusal — taken only when
 *  signed with the provider's key, for this code and device, newer than the license held (an unsigned
 *  «not found» from an empty new database or another server is ignored). */
async function applyCheck(status: number, d: Record<string, unknown>, s: Stored, p: LicensePayload) {
  if (d.ok === true && typeof d.token === "string" && d.pub) store(d as Parameters<typeof store>[0]);
  else if ((status === 403 || status === 404) && REFUSED.has(String(d.error))) {
    const proof = await verifySigned(typeof d.proof === "string" ? d.proof : undefined, s);
    if (proof && proof.typ === "refusal" && proof.lid === p.lid && proof.dev === deviceId() && proof.error === d.error && Number(proof.iat ?? 0) >= Number(p.iat ?? 0)) {
      write(LIC_KEY, JSON.stringify({ ...s, checkedAt: Date.now(), contactAt: Date.now(), blocked: { error: String(d.error), at: Date.now() } } satisfies Stored));
    }
  }
}

// ── The daily check: the one request a device makes to the site in a day ──────────────────────
const DAILY_AT_KEY = "local.daily.at";
/** The site's build, as the daily check last heard it (the saved copy compares itself with it). */
export const SITE_BUILD_KEY = "local.siteBuild";
export const DAILY_EVENT = "spir-daily";
const DAILY_EVERY = 24 * 3600_000;
let dailyRun: Promise<boolean> | null = null;
/** Once a day (or when `force`): the site's build, whether codes are on, and this device's license —
 *  one request (/api/daily) for what were three, each asked on every station opened. Offline or the
 *  site down: nothing changes, and it is asked again on the next opening. */
export function dailyCheck(force = false): Promise<boolean> {
  // Due when any of its answers is a day old: the build's, the codes' (enabledAt), the license's (checkedAt).
  const old = (at: unknown) => Date.now() - Number(at ?? 0) >= DAILY_EVERY;
  const held = readJson<Stored>(LIC_KEY);
  const due = old(read(DAILY_AT_KEY)) || (read(ENABLED_KEY) !== null && old(read(ENABLED_AT_KEY))) || (!!held && old(held.checkedAt));
  if (!force && !due) return Promise.resolve(true);
  if (typeof navigator !== "undefined" && navigator.onLine === false) return Promise.resolve(false);
  dailyRun ??= (async () => {
    try {
      // Inside the try: a saved license that fails to read or verify answers false (asked again next
      // time), never a rejected promise that would leave «تحديث التطبيق» spinning.
      const s = readJson<Stored>(LIC_KEY);
      const p = s ? await verify(s).catch(() => null) : null;
      const site = p && !p.local && p.dev === deviceId() ? { lid: p.lid, device: deviceId() } : {};
      const r = await fetch("/api/daily", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...site, version: APP_VERSION }) });
      if (!r.ok) return false;
      // The site's own answer (JSON with its build): a stopped hosting's page is not one, and changes nothing.
      const d = (await r.json()) as StatusAnswer & { build?: unknown; license?: (Record<string, unknown> & { status?: number }) | null };
      if (typeof d?.build !== "string" || typeof d.enabled !== "boolean") return false;
      await applyEnabled(d);
      if (s && p && d.license) {
        await applyCheck(Number(d.license.status) || 200, d.license, s, p);
        // Asked today, whatever the answer (an unsigned refusal changes nothing): not again until tomorrow.
        const now = readJson<Stored>(LIC_KEY);
        if (now && now.checkedAt < Date.now() - 60_000) write(LIC_KEY, JSON.stringify({ ...now, checkedAt: Date.now(), version: APP_VERSION } satisfies Stored));
      } else if (s && p?.local) await refreshLicense(true);
      write(DAILY_AT_KEY, String(Date.now()));
      if (typeof d.build === "string" && d.build) {
        write(SITE_BUILD_KEY, d.build);
        try { window.dispatchEvent(new CustomEvent(DAILY_EVENT, { detail: d.build })); } catch { /* not in a browser */ }
      }
      return true;
    } catch { return false; /* offline, or not the site answering — asked again on the next opening */ }
  })().finally(() => { dailyRun = null; });
  return dailyRun;
}

export type RenewResult = { ok: true; until: number } | { ok: false; error: "bad" | "other" | "old" | "none" };
/** «رمز تجديد بلا إنترنت»: a renewal the owner sent (signed with the provider's key), typed in on this device. */
export async function applyRenewal(text: string): Promise<RenewResult> {
  const s = readJson<Stored>(LIC_KEY);
  const p = s ? await verify(s) : null;
  if (!s || !p || p.dev !== deviceId()) return { ok: false, error: "none" };
  const r = await verifySigned(text.replace(/\s+/g, ""), s);
  if (!r || r.typ !== "renew" || typeof r.until !== "number") return { ok: false, error: "bad" };
  if (r.lid !== p.lid) return { ok: false, error: "other" };
  const cur = Math.max(p.until, (await renewal(s, p)).until);
  if (r.until <= cur) return { ok: false, error: "old" };
  write(LIC_KEY, JSON.stringify({ ...s, renew: text.replace(/\s+/g, "") } satisfies Stored));
  if (p.local) await postLocal(s.token, text.replace(/\s+/g, ""));
  try { window.dispatchEvent(new Event(LICENSE_EVENT)); } catch { /* not in a browser */ }
  return { ok: true, until: r.until };
}
/** When the server last gave a signed answer, and whether it has since answered with another key. */
export function licenseContact(): { at: number | null; keyChanged: number | null } {
  const s = readJson<Stored>(LIC_KEY);
  return { at: s ? s.contactAt ?? s.checkedAt : null, keyChanged: s?.keyChanged ?? null };
}

/** The provider's current note for this lab (empty when none). */
export function providerMessage(): string {
  return readJson<Stored>(LIC_KEY)?.message?.trim() ?? "";
}

/** When this device last heard from the server about its code (null: never / no code). */
export function licenseCheckedAt(): number | null {
  const s = readJson<Stored>(LIC_KEY);
  return s?.checkedAt ?? null;
}

/** The lab's database this code is linked to (set in /license, or by the lab from its settings). */
export function licenseSync(): DeviceSync | null {
  const s = readJson<Stored>(LIC_KEY);
  return s && !s.blocked ? s.sync ?? null : null;
}
/** Who this device is to the server (for the lab-database calls): its code's id and device id. */
/** This device's signed license, as the server's sync endpoints ask for it (null: none valid here). */
export async function licenseProof(): Promise<{ lid: string; device: string; token: string } | null> {
  const s = readJson<Stored>(LIC_KEY);
  if (!s || s.blocked) return null;
  const p = await verify(s);
  return p && p.dev === deviceId() ? { lid: p.lid, device: p.dev, token: s.token } : null;
}
export async function licenseIdentity(): Promise<{ lid: string; device: string } | null> {
  const s = readJson<Stored>(LIC_KEY);
  if (!s || s.blocked) return null;
  const p = await verify(s);
  return p && p.dev === deviceId() ? { lid: p.lid, device: p.dev } : null;
}

// ── The local copy, activated without internet ───────────────────────────────
/** Is this the company's local copy built with the provider's key (activation by a code typed in)? */
export const localMode = () => !!LOCAL_PUB && cachedEnabled() && !!read(INSTALL_KEY);
/** The local copy's installation number (the company sends it to the provider to get its code). */
export const localInstall = () => read(INSTALL_KEY) ?? "";

/** Tell the local copy (it keeps the activation for the company's other computers and gives the
 *  admin-panel cookie). Its answer changes nothing here: the device checks the code itself. */
async function postLocal(token: string, renew?: string): Promise<void> {
  try {
    await fetch("/api/license/local", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, renew }) });
  } catch { /* the copy is this computer or the company's network: next time */ }
}

export type LocalActivateResult = { ok: true } | { ok: false; error: "bad" | "other_install" | "expired" };
/** Check an activation code against the built-in key and this copy's installation number. */
async function checkLocalCode(token: string): Promise<{ lid: string; until: number } | LocalActivateResult> {
  if (!LOCAL_PUB) return { ok: false, error: "bad" };
  try {
    const { importJWK, jwtVerify } = await import("jose");
    const { payload: p } = await jwtVerify(token, await importJWK(LOCAL_PUB as never, "ES256"), { algorithms: ["ES256"] });
    if (p.typ !== "local" || typeof p.lid !== "string" || typeof p.until !== "number") return { ok: false, error: "bad" };
    if (p.ins !== read(INSTALL_KEY)) return { ok: false, error: "other_install" };
    return { lid: p.lid, until: p.until };
  } catch { return { ok: false, error: "bad" }; }
}
/** The code the provider sent for this copy («رمز التفعيل بلا إنترنت»), typed in on this device. */
export async function activateLocal(text: string): Promise<LocalActivateResult> {
  const token = text.replace(/\s+/g, "");
  const c = await checkLocalCode(token);
  if ("ok" in c) return c;
  if (c.until <= Date.now()) return { ok: false, error: "expired" };
  store({ token, pub: LOCAL_PUB! }, true);
  await postLocal(token);
  return { ok: true };
}
/** Another computer activated this copy: take the same activation here (and its renewal), unless this
 *  device already holds it or a code reaching further. */
async function adoptLocal(token: string, renew?: string): Promise<void> {
  const s = readJson<Stored>(LIC_KEY);
  if (s && s.token === token && (s.renew === renew || !renew)) return;
  const c = await checkLocalCode(token);
  if ("ok" in c) return;
  const cur = s ? await verify(s) : null;
  if (cur && cur.lid !== c.lid && Math.max(cur.until, (await renewal(s!, cur)).until) > Math.max(c.until, Date.now())) return;
  if (!s || s.token !== token) store({ token, pub: LOCAL_PUB! }, true);
  if (renew) {
    const now = readJson<Stored>(LIC_KEY)!;
    const r = await verifySigned(renew, now);
    if (r && r.typ === "renew" && r.lid === c.lid) write(LIC_KEY, JSON.stringify({ ...now, renew } satisfies Stored));
  }
}
