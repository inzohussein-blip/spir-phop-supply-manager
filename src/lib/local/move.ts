"use client";

/**
 * «النقل إلى نسخة أخرى»: this device's full backup handed to another address of the app (the
 * company's local copy on http://localhost:3000, or the provider's new address) in one click.
 * The data of a browser belongs to one address, so a new address starts empty; this opens it in a
 * new window and passes the backup with postMessage:
 *   sender ──open <target>/sync/move?receive=1──▶ receiver
 *   receiver ──{ready}──▶ opener (no data)
 *   sender ──{data: backup}──▶ that window only, at the target's address
 *   receiver shows where it came from and what it holds; brought in only when the user confirms.
 */
import { exportAll, importAll, isFullBackup, type FullBackup } from "./fullBackup";

export const MOVE_READY = "spir-move-ready";
export const MOVE_DATA = "spir-move-data";
export const MOVE_DONE = "spir-move-done";

/** The other address's origin (http/https only, not this one), or null. */
export function moveTarget(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `http://${v}`);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.origin === location.origin ? null : u.origin;
  } catch { return null; }
}

export type MoveStep = "opening" | "waiting" | "sent" | "done" | "refused" | "blocked" | "timeout";

/** Open the other address and hand it the backup; `step` reports progress. */
export function startMove(origin: string, step: (s: MoveStep) => void, waitMs = 180_000): () => void {
  const w = window.open(`${origin}/sync/move?receive=1`, "_blank");
  if (!w) { step("blocked"); return () => {}; }
  step("opening");
  let backup: Promise<FullBackup> | null = null;
  const onMsg = async (e: MessageEvent) => {
    if (e.source !== w || e.origin !== origin || !e.data || typeof e.data !== "object") return;
    if (e.data.type === MOVE_READY) {
      step("waiting");
      backup ??= exportAll(true);
      w.postMessage({ type: MOVE_DATA, backup: await backup }, origin);
      step("sent");
    } else if (e.data.type === MOVE_DONE) {
      stop();
      step(e.data.ok ? "done" : "refused");
    }
  };
  const timer = setTimeout(() => { stop(); step("timeout"); }, waitMs);
  const stop = () => { clearTimeout(timer); window.removeEventListener("message", onMsg); };
  window.addEventListener("message", onMsg);
  return stop;
}

export interface Arrived { from: string; backup: FullBackup; records: number; reply: (ok: boolean) => void }
/** The receiving window: tells its opener it is ready, and hands over what arrives (nothing is saved here). */
export function receiveMove(onArrive: (a: Arrived) => void): () => void {
  const opener = window.opener as Window | null;
  if (!opener) return () => {};
  const onMsg = (e: MessageEvent) => {
    if (e.source !== opener || !e.data || e.data.type !== MOVE_DATA || !isFullBackup(e.data.backup)) return;
    const from = e.origin;
    const backup = e.data.backup as FullBackup;
    onArrive({ from, backup, records: Object.keys(backup.data).length, reply: (ok) => { try { opener.postMessage({ type: MOVE_DONE, ok }, from); } catch { /* sender closed */ } } });
  };
  window.addEventListener("message", onMsg);
  // "ready" carries no data, so any opener may hear it; the backup is only ever sent to this address.
  const ping = () => { try { opener.postMessage({ type: MOVE_READY }, "*"); } catch { /* opener gone */ } };
  ping();
  const again = setInterval(ping, 2000);
  return () => { clearInterval(again); window.removeEventListener("message", onMsg); };
}

export const bringIn = (b: FullBackup) => importAll(b);
