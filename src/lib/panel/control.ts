import "server-only";
import { query, queryOne } from "@/lib/db";
import { ensurePanel } from "./schema";

export const APPROVAL_KIND: Record<string, string> = { sale: "فاتورة تتجاوز الحد", return: "مرتجع", cancel: "إلغاء فاتورة" };
export const APPROVAL_STATUS: Record<string, { label: string; tone: "neutral" | "warn" | "brand" | "danger" | "info" }> = {
  pending: { label: "بانتظار المدير", tone: "warn" },
  approved: { label: "تمت الموافقة", tone: "brand" },
  rejected: { label: "مرفوض", tone: "danger" },
  failed: { label: "تعذّر التنفيذ", tone: "danger" },
};

export interface UserLimits { max_discount: number | null; can_return: boolean; can_over_limit: boolean }
/** A user's limits (none for an admin: the admin is the one who approves). */
export async function userLimits(userId: string): Promise<UserLimits> {
  await ensurePanel();
  const r = await queryOne<{ max_discount: number | null; can_return: boolean; can_over_limit: boolean }>(
    `select max_discount::float as max_discount, can_return, can_over_limit from app_users where id = $1`, [userId]);
  return { max_discount: r?.max_discount ?? null, can_return: r?.can_return ?? true, can_over_limit: r?.can_over_limit ?? false };
}

/** A request for the admin: what it is, why, and what to run once approved. */
export async function requestApproval(v: { kind: "sale" | "return" | "cancel"; title: string; reason: string; amount?: number; payload: unknown; userId: string; refId?: string | null }): Promise<number> {
  await ensurePanel();
  // The same request sent twice stays one request.
  const same = await queryOne<{ approval_no: number }>(
    `select approval_no from approvals where status = 'pending' and kind = $1 and requested_by = $2 and payload = $3::jsonb`, [v.kind, v.userId, JSON.stringify(v.payload)]);
  if (same) return same.approval_no;
  const r = await queryOne<{ approval_no: number }>(
    `insert into approvals (kind, title, reason, amount, payload, requested_by, ref_id) values ($1,$2,$3,$4,$5::jsonb,$6,$7) returning approval_no`,
    [v.kind, v.title.slice(0, 200), v.reason.slice(0, 400), Math.round(v.amount ?? 0), JSON.stringify(v.payload), v.userId, v.refId ?? null]);
  return r!.approval_no;
}

export async function approvalsList(status: string) {
  await ensurePanel();
  return query<{ id: string; approval_no: number; kind: string; title: string; reason: string | null; amount: number; status: string; result: string | null; ref_id: string | null;
    created_at: string; decided_at: string | null; requested_by: string | null; requested_name: string | null; decided_name: string | null }>(
    `select a.id, a.approval_no, a.kind, a.title, a.reason, a.amount::float, a.status, a.result, a.ref_id, a.requested_by, a.created_at::text, a.decided_at::text,
            r.full_name as requested_name, d.full_name as decided_name
       from approvals a left join app_users r on r.id = a.requested_by left join app_users d on d.id = a.decided_by
      where ($1 = '' or a.status = $1) order by a.created_at desc limit 200`, [status]);
}
