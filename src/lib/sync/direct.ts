"use client";

/**
 * «مزامنة الموبايل» — a direct link between two of the company's devices (a computer and a phone) on
 * their own Wi-Fi: WebRTC, browser to browser, encrypted, no server in between for the records.
 *
 * - The computer opens the link and shows a QR code; the phone scans it with its camera. Before they
 *   can reach each other, each needs the other's short «connection card» (WebRTC's offer / answer):
 *   they swap them through the site (/api/pair) — a moment of internet, nothing else stored there.
 * - Once linked, each sends the other its sync file (the same as «المزامنة بملف»: every shared station
 *   record with when it changed), and each merges what it gets — the later change wins. «مزامنة الآن»
 *   sends again while the link is open (it closes with the page).
 */

import { exportSync, importSync, type ImportResult } from "@/lib/local/fileSync";

export type DirectState = "idle" | "waiting" | "connecting" | "linked" | "closed" | "failed";
export interface DirectEvents {
  state: (s: DirectState, why?: string) => void;
  received?: (r: ImportResult) => void;
  sent?: () => void;
}

const CHUNK = 16_000;
const GATHER_MS = 4000;
const WAIT_MS = 5 * 60_000;

export function newPairId(): string {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The description once its network addresses are all in (no trickling: one card each way). */
async function gathered(pc: RTCPeerConnection): Promise<string> {
  if (pc.iceGatheringState !== "complete") {
    await new Promise<void>((res) => {
      const t = setTimeout(res, GATHER_MS);
      pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); res(); } });
    });
  }
  return JSON.stringify({ type: pc.localDescription!.type, sdp: pc.localDescription!.sdp });
}

async function put(id: string, slot: "offer" | "answer", data: string) {
  const r = await fetch("/api/pair", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, slot, data }) });
  if (!r.ok) throw new Error("relay");
}
async function take(id: string, slot: "offer" | "answer", until: number, stop: () => boolean): Promise<string | null> {
  while (Date.now() < until && !stop()) {
    try {
      const d = await (await fetch(`/api/pair?id=${encodeURIComponent(id)}&slot=${slot}`, { cache: "no-store" })).json();
      if (typeof d.data === "string") return d.data;
    } catch { /* try again */ }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return null;
}

/** One open link: the channel, sending this device's records, merging the other's. */
export class DirectLink {
  private pc: RTCPeerConnection;
  private dc: RTCDataChannel | null = null;
  private inbox: string[] = [];
  private stopped = false;
  constructor(private ev: DirectEvents) {
    // Only this network's own addresses: no outside server is asked where the devices are.
    this.pc = new RTCPeerConnection({ iceServers: [] });
    this.pc.addEventListener("connectionstatechange", () => {
      const s = this.pc.connectionState;
      if (s === "failed") this.ev.state("failed", "network");
      else if ((s === "disconnected" || s === "closed") && !this.stopped) this.ev.state("closed");
    });
  }

  /** The computer: makes the card, leaves it at the site and waits for the phone's. */
  async open(id: string): Promise<void> {
    this.wire(this.pc.createDataChannel("spir-sync", { ordered: true }));
    await this.pc.setLocalDescription(await this.pc.createOffer());
    await put(id, "offer", await gathered(this.pc));
    this.ev.state("waiting");
    const answer = await take(id, "answer", Date.now() + WAIT_MS, () => this.stopped);
    if (this.stopped) return;
    if (!answer) { this.ev.state("failed", "timeout"); return; }
    this.ev.state("connecting");
    await this.pc.setRemoteDescription(JSON.parse(answer));
  }

  /** The phone: takes the computer's card, answers with its own. */
  async join(id: string): Promise<void> {
    this.ev.state("connecting");
    this.pc.addEventListener("datachannel", (e) => this.wire(e.channel));
    const offer = await take(id, "offer", Date.now() + 30_000, () => this.stopped);
    if (!offer) { this.ev.state("failed", "expired"); return; }
    await this.pc.setRemoteDescription(JSON.parse(offer));
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    await put(id, "answer", await gathered(this.pc));
  }

  /** Send this device's records now (`ask`: and the other device answers with its own — «مزامنة الآن»). */
  async send(ask = false): Promise<void> {
    const dc = this.dc;
    if (!dc || dc.readyState !== "open") return;
    const text = JSON.stringify(await exportSync());
    const n = Math.ceil(text.length / CHUNK);
    dc.send(JSON.stringify({ t: "begin", n, ask }));
    for (let i = 0; i < n; i++) {
      // Let the channel drain: a large file must not overflow its buffer.
      while (dc.bufferedAmount > 1_000_000) await new Promise((r) => setTimeout(r, 30));
      dc.send(text.slice(i * CHUNK, (i + 1) * CHUNK));
    }
    dc.send(JSON.stringify({ t: "end" }));
    this.ev.sent?.();
  }

  close() {
    this.stopped = true;
    try { this.dc?.close(); } catch { /* closed */ }
    try { this.pc.close(); } catch { /* closed */ }
    this.ev.state("closed");
  }

  private wire(dc: RTCDataChannel) {
    this.dc = dc;
    let expect = 0, ask = false;
    dc.addEventListener("open", () => {
      this.ev.state("linked");
      void this.send();
    });
    dc.addEventListener("close", () => { if (!this.stopped) this.ev.state("closed"); });
    dc.addEventListener("message", async (e) => {
      const m = String(e.data);
      if (m.startsWith("{\"t\":\"begin\"")) { const h = JSON.parse(m); expect = h.n; ask = !!h.ask; this.inbox = []; return; }
      if (m === "{\"t\":\"end\"}") {
        if (this.inbox.length !== expect) return;
        const r = await importSync(JSON.parse(this.inbox.join("")));
        this.inbox = [];
        this.ev.received?.(r);
        if (ask) void this.send();
        return;
      }
      this.inbox.push(m);
    });
  }
}
