import Link from "next/link";
import { PageHeader, Card, Badge } from "@/components/ui/primitives";
import { DecideButtons } from "@/components/panel/ControlTools";
import { approvalsList, APPROVAL_KIND, APPROVAL_STATUS } from "@/lib/panel/control";
import { getCurrentUser } from "@/lib/auth/current-user";
import { money } from "@/lib/utils";

export const dynamic = "force-dynamic";
const FILTERS: [string, string][] = [["pending", "بانتظار المدير"], ["approved", "موافق عليها"], ["rejected", "مرفوضة"], ["failed", "تعذّر تنفيذها"], ["", "الكل"]];

/** «الموافقات»: an invoice past a user's limits (discount, a lab's credit limit), a return, a
 *  cancellation — the admin approves (the request then runs) or rejects; the others see theirs. */
export default async function ApprovalsPage(props: { searchParams: Promise<{ s?: string }> }) {
  const sp = await props.searchParams;
  const st = sp.s === undefined ? "pending" : FILTERS.some(([k]) => k === sp.s) ? sp.s : "pending";
  const user = await getCurrentUser();
  const admin = user?.role === "admin";
  const all = await approvalsList(st);
  const rows = admin ? all : all.filter((a) => a.requested_by === user?.id);
  return (
    <div data-testid="approvals">
      <PageHeader title="الموافقات" subtitle={admin ? "طلبات تتجاوز حدود المستخدمين: وافق فيُنفَّذ الطلب كما طُلب باسم صاحبه، أو ارفضه. الحدود لكل مستخدم في «المستخدمون»" : "طلباتك التي تحتاج موافقة المدير وما قُرّر فيها"} />
      <div className="mb-3 flex flex-wrap gap-1">
        {FILTERS.map(([k, label]) => <Link key={k || "all"} href={`/approvals?s=${k}`} className={`rounded-full border px-3 py-1 text-xs ${st === k ? "border-brand bg-brand text-white" : "border-line hover:bg-canvas"}`}>{label}</Link>)}
      </div>
      <Card className="data-table p-0">
        <table className="text-sm" data-testid="approvals-list">
          <thead><tr><th>#</th><th>الطلب</th><th>السبب</th><th>المبلغ</th><th>طلبه</th><th>الحالة</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-muted">لا طلبات هنا</td></tr>}
            {rows.map((a) => (
              <tr key={a.id} data-approval={a.approval_no} data-kind={a.kind}>
                <td className="font-mono text-xs">{a.approval_no}</td>
                <td><div className="font-medium">{a.title}</div><div className="text-[11px] text-muted">{APPROVAL_KIND[a.kind] ?? a.kind}</div></td>
                <td className="max-w-72 text-xs">{a.reason}</td>
                <td className="tabular-nums">{money(a.amount)}</td>
                <td className="text-xs">{a.requested_name ?? "—"}<div className="text-muted" dir="ltr">{a.created_at.slice(0, 16).replace("T", " ")}</div></td>
                <td data-testid="approval-status"><Badge tone={APPROVAL_STATUS[a.status]?.tone}>{APPROVAL_STATUS[a.status]?.label ?? a.status}</Badge>
                  {a.status !== "pending" && <div className="text-[11px] text-muted">{a.decided_name}{a.result && a.status === "failed" ? ` — ${a.result}` : ""}</div>}</td>
                <td>{admin && a.status === "pending" ? <DecideButtons id={a.id} /> : a.ref_id && a.status === "approved" && a.kind !== "return" ? <Link href={`/sales/${a.ref_id}`} className="text-xs text-brand-dark hover:underline">الفاتورة</Link> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
