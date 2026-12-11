import { query } from "@/lib/db";
import { PageHeader, Card } from "@/components/ui/primitives";
import { Pager, pageOf } from "@/components/Pager";

export const dynamic = "force-dynamic";

const ACTION_LABEL: Record<string, string> = {
  "sale.created": "فاتورة بيع",
  "sale.cancelled": "إلغاء فاتورة",
  "lab.created": "إضافة مختبر",
  "lab.updated": "تعديل مختبر",
  "lab.deleted": "حذف مختبر",
  "item.created": "إدخال مادة",
  "item.updated": "تعديل مادة",
  "stock.in": "إدخال مخزني",
  "stock.adjust": "تسوية جرد",
  "letter.saved": "كتاب تخويل",
  "settings.updated": "حفظ الإعدادات",
  "user.created": "إضافة مستخدم",
  "user.role": "تغيير دور مستخدم",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function summarize(action: string, details: any): string {
  if (!details) return "";
  if (action === "sale.created") return `${details.lab ?? ""} — الصافي ${details.net ?? ""}`;
  if (action.startsWith("lab.") || action === "letter.saved") return details.name ?? details.recipient ?? "";
  if (action.startsWith("item.")) return `${details.name ?? ""}${details.price != null ? ` — ${details.price}` : ""}`;
  if (action.startsWith("stock.")) return `الكمية ${details.qty}`;
  if (action.startsWith("user.")) return details.username ?? details.role ?? "";
  return "";
}

const PAGE = 200;

interface AuditRow { action: string; entity: string | null; actor_name: string | null; details: unknown; created_at: string }

export default async function AuditPage(props: { searchParams: Promise<{ page?: string }> }) {
  const page = pageOf((await props.searchParams).page);
  const found = await query<AuditRow>(
    `select action, entity, actor_name, details, created_at
       from audit_log order by created_at desc limit ${PAGE + 1} offset ${(page - 1) * PAGE}`
  );
  const rows = found.slice(0, PAGE);

  return (
    <div>
      <PageHeader
        title="سجل التدقيق"
        subtitle="تتبّع غير قابل للتغيير لكل إجراء (من فعل ماذا ومتى)"
      />
      <Card className="p-0 data-table">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-right text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">الوقت</th>
              <th className="px-4 py-3 font-medium">الإجراء</th>
              <th className="px-4 py-3 font-medium">التفاصيل</th>
              <th className="px-4 py-3 font-medium">المستخدم</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-muted">
                  لا توجد أحداث مسجّلة بعد
                </td>
              </tr>
            )}
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-line last:border-0">
                <td className="px-4 py-3 text-muted whitespace-nowrap">
                  {String(r.created_at).slice(0, 19).replace("T", " ")}
                </td>
                <td className="px-4 py-3 font-medium">
                  {ACTION_LABEL[r.action] ?? r.action}
                </td>
                <td className="px-4 py-3 text-muted">
                  {summarize(r.action, r.details)}
                </td>
                <td className="px-4 py-3">{r.actor_name ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Pager page={page} hasMore={found.length > PAGE} path="/audit" />
    </div>
  );
}
