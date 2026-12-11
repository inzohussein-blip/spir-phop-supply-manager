import { NextResponse, type NextRequest } from "next/server";
import { licensingEnabled, licenseRunning, attemptsBlocked, noteAttempt, isShortRepCode, repCodeOwner, normalizeCode } from "@/lib/license/server";
import { ipOf } from "@/lib/license/owner";
import { LabDbError, toLabError } from "@/lib/sync/pg";
import { parseRepCode, readState, repMatches, repStore } from "@/lib/reps/server";
import { hubOn } from "@/lib/sync/hub";
import { HUB_LID } from "@/lib/reps/hub";

/**
 * «مندوب»: a rep's phone window. The rep signs in with the code the company's «محطة المندوب» gave
 * them; they see only their own labs, the price list, their orders and their commission, and send
 * orders that reach the company's station. A code of another company, a stopped rep or a wrong
 * secret gets nothing.
 */
export const dynamic = "force-dynamic";
const json = (b: unknown, status = 200) => NextResponse.json(b, { status, headers: { "cache-control": "no-store" } });

export async function POST(req: NextRequest) {
  // The hosted site with company codes, or a company's local copy («خادم الشبكة المحلية», on its own network).
  const local = !licensingEnabled() && hubOn();
  if (!licensingEnabled() && !local) return json({ ok: false, error: "disabled" }, 400);
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* empty */ }
  const ip = ipOf(req.headers);
  if (await attemptsBlocked("login", `rep|${ip}`, 20)) return json({ ok: false, error: "too_many" }, 429);
  // A short code (XXXX-XXXX-XXXX) is looked up by its hash; a long one (older) carries its company.
  const typed = typeof b.code === "string" ? b.code : "";
  const owner = isShortRepCode(typed) ? await repCodeOwner(typed) : null;
  const c = owner ? { ...owner, secret: normalizeCode(typed) } : parseRepCode(b.code);
  const refuse = async () => { await noteAttempt("login", `rep|${ip}`); return json({ ok: false, error: "bad_code" }, 403); };
  if (!c || (local ? c.lid !== HUB_LID : !(await licenseRunning(c.lid)))) return refuse();
  try {
    const q = await repStore(c.lid);
    const state = await readState(q);
    const rep = state?.reps.find((r) => r.id === c.repId);
    if (!state || !repMatches(rep, c.secret)) return refuse();
    const labs = state.labs.filter((l) => rep!.labs.includes(l.id));
    const myOrders = async () => (await q.query(`select id, lab_name, lines, notes, total::float, status, ref, reason, created_at from rep_orders where rep_id = $1 order by created_at desc limit 50`, [rep!.id])).rows;
    // What the rep sent besides orders (visits, payments taken, fault tickets) and what became of it.
    const myEvents = async () => (await q.query(`select id, kind, lab_id, lab_name, data, status, reason, ref, created_at from rep_events where rep_id = $1 order by created_at desc limit 100`, [rep!.id])).rows;
    const addEvent = async (kind: string, lab: { id: string; name: string }, data: Record<string, unknown>) => {
      await q.query(`insert into rep_events (rep_id, rep_name, kind, lab_id, lab_name, data, cid) values ($1, $2, $3, $4, $5, $6::jsonb, $7) on conflict (rep_id, cid) do nothing`, [rep!.id, rep!.name, kind, lab.id, lab.name, JSON.stringify(data), cid]);
      return json({ ok: true, events: await myEvents() });
    };
    const labOf = () => labs.find((l) => l.id === String(b.labId ?? ""));
    // The phone's own id for what it sends: a copy sent again (the answer was lost, or it waited offline) is taken once.
    const cid = typeof b.cid === "string" && /^[\w-]{8,64}$/.test(b.cid) ? b.cid : null;

    if (b.op === "me") {
      const prices = Object.fromEntries(labs.map((l) => [l.id, state.prices[l.id] ?? {}]));
      const info = Object.fromEntries(labs.map((l) => [l.id, state.info?.[l.id] ?? null]));
      return json({
        ok: true, company: state.company, rep: { name: rep!.name, phone: rep!.phone, rate: rep!.rate, target: rep!.target ?? 0, bonusRate: rep!.bonusRate ?? 0, plan: rep!.plan ?? {} },
        labs, items: state.items, prices, info, allowLocation: !!state.allowLocation,
        commission: state.commissions[rep!.id] ?? null, orders: await myOrders(), events: await myEvents(), at: state.at,
      });
    }
    if (b.op === "order") {
      const lab = labs.find((l) => l.id === String(b.labId ?? ""));
      if (!lab) return json({ ok: false, error: "bad_lab" }, 400);
      const raw = Array.isArray(b.lines) ? b.lines.slice(0, 200) : [];
      const lines = raw.map((x) => x as { itemId?: unknown; qty?: unknown }).map((x) => {
        const it = state.items.find((i) => i.id === String(x.itemId ?? ""));
        const qty = Math.round(Number(x.qty));
        if (!it || !(qty > 0) || qty > 100000) return null;
        const p = state.prices[lab.id]?.[it.id] ?? { price: it.price, pct: it.pct };
        return { itemId: it.id, name: it.name, qty, price: p.price, pct: p.pct, total: Math.round(qty * p.price * (1 - p.pct / 100)) };
      }).filter(Boolean) as { total: number }[];
      if (!lines.length) return json({ ok: false, error: "no_lines" }, 400);
      const total = lines.reduce((a, l) => a + l.total, 0);
      const r = await q.query(`insert into rep_orders (rep_id, rep_name, lab_id, lab_name, lines, notes, total, cid) values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8) on conflict (rep_id, cid) do nothing returning id`,
        [rep!.id, rep!.name, lab.id, lab.name, JSON.stringify(lines), String(b.notes ?? "").trim().slice(0, 500) || null, total, cid]);
      return json({ ok: true, id: r.rows[0]?.id, orders: await myOrders() });
    }
    if (b.op === "orders") return json({ ok: true, orders: await myOrders() });
    if (b.op === "events") return json({ ok: true, events: await myEvents() });
    // A visit to one of the rep's labs: done or not, a note, and where (only when the company allows it).
    if (b.op === "visit") {
      const lab = labOf();
      if (!lab) return json({ ok: false, error: "bad_lab" }, 400);
      const loc = b.loc as { lat?: unknown; lng?: unknown } | undefined;
      const where = state.allowLocation && loc && Number.isFinite(Number(loc.lat)) && Number.isFinite(Number(loc.lng)) && Math.abs(Number(loc.lat)) <= 90 && Math.abs(Number(loc.lng)) <= 180
        ? { lat: Math.round(Number(loc.lat) * 1e5) / 1e5, lng: Math.round(Number(loc.lng) * 1e5) / 1e5 } : null;
      return addEvent("visit", lab, { done: b.done !== false, note: String(b.notes ?? "").trim().slice(0, 500), ...(where ? { loc: where } : {}) });
    }
    // Money taken from a lab: waits for the company to confirm it (then it is a receipt there).
    if (b.op === "payment") {
      const lab = labOf();
      if (!lab) return json({ ok: false, error: "bad_lab" }, 400);
      const amount = Math.round(Number(b.amount));
      if (!(amount > 0) || amount > 1e12) return json({ ok: false, error: "bad_amount" }, 400);
      const method = ["cash", "transfer", "cheque"].includes(String(b.method)) ? String(b.method) : "cash";
      return addEvent("payment", lab, { amount, method, note: String(b.notes ?? "").trim().slice(0, 300) });
    }
    // A fault on one of the lab's devices: it reaches the company's service list once confirmed.
    if (b.op === "ticket") {
      const lab = labOf();
      if (!lab) return json({ ok: false, error: "bad_lab" }, 400);
      const unit = state.info?.[lab.id]?.units.find((u) => u.id === String(b.unitId ?? ""));
      const problem = String(b.problem ?? "").trim().slice(0, 500);
      if (!unit) return json({ ok: false, error: "bad_unit" }, 400);
      if (!problem) return json({ ok: false, error: "no_problem" }, 400);
      return addEvent("ticket", lab, { unitId: unit.id, model: unit.model, problem, urgent: b.urgent === true });
    }
  } catch (e) {
    const err = e instanceof LabDbError ? e : toLabError(e);
    return json({ ok: false, error: err.code }, err.code === "needs_db" ? 409 : 502);
  }
  return json({ ok: false, error: "bad_request" }, 400);
}
