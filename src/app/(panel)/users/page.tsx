import { query } from "@/lib/db";
import { createUser, setUserRole, setUserActive, setUserLimits } from "@/app/actions/users";
import { ensurePanel } from "@/lib/panel/schema";
import { PageHeader, Card, Button } from "@/components/ui/primitives";
import { ROLE_LABEL } from "@/lib/nav";

export const dynamic = "force-dynamic";

const field = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand";
const roleLabel: Record<string, string> = ROLE_LABEL;

export default async function UsersPage() {
  await ensurePanel();
  const users = await query<{ id: string; username: string; full_name: string; role: string; is_active: boolean; max_discount: number | null; can_return: boolean; can_over_limit: boolean }>(
    `select id, username, full_name, role, is_active, max_discount::float as max_discount, can_return, can_over_limit from app_users order by created_at`
  );

  return (
    <div className="max-w-4xl">
      <PageHeader title="المستخدمون" subtitle="حسابات الموظفين وأدوارهم وحدودهم — ما يتجاوز حدود المستخدم (خصم أكبر، دين فوق سقف المختبر، مرتجع) يُرسل إلى المدير في «الموافقات»" />

      <Card className="mb-4">
        <div className="mb-3 text-sm font-semibold">إضافة مستخدم</div>
        <form action={createUser} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <input name="full_name" placeholder="الاسم" required className={field} />
          <input name="username" placeholder="اسم المستخدم" required className={field} />
          <input name="password" type="password" placeholder="كلمة المرور" required className={field} />
          <select name="role" className={field} defaultValue="sales">
            <option value="sales">مبيعات — البيع والمختبرات والمخزن</option>
            <option value="accountant">محاسب — التقارير والإحصائيات</option>
            <option value="rep">مندوب — «طلب مندوب» فقط (طلباته باسمه وبأسعار الشركة)</option>
            <option value="admin">مدير — كل شيء</option>
          </select>
          <div className="lg:col-span-4"><Button>إضافة</Button></div>
        </form>
      </Card>

      <Card className="p-0 data-table">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-right text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">الاسم</th>
              <th className="px-4 py-3 font-medium">المستخدم</th>
              <th className="px-4 py-3 font-medium">الدور</th>
              <th className="px-4 py-3 font-medium">الحالة</th>
              <th className="px-4 py-3 font-medium">الحدود والموافقات</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-line last:border-0">
                <td className="px-4 py-3 font-medium">{u.full_name}</td>
                <td className="px-4 py-3 font-mono text-xs text-muted">{u.username}</td>
                <td className="px-4 py-3">
                  <form action={setUserRole} className="flex items-center gap-1">
                    <input type="hidden" name="user_id" value={u.id} />
                    <select name="role" defaultValue={u.role} className="rounded-lg border border-line bg-surface px-2 py-1 text-xs">
                      {Object.entries(roleLabel).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                    <button className="rounded-lg bg-brand-light px-2 py-1 text-xs font-semibold text-brand-dark">حفظ</button>
                  </form>
                </td>
                <td className="px-4 py-3">
                  <form action={setUserActive}>
                    <input type="hidden" name="user_id" value={u.id} />
                    <input type="hidden" name="active" value={u.is_active ? "0" : "1"} />
                    <button className={`rounded-full px-2 py-0.5 text-xs ${u.is_active ? "bg-teal-50 text-brand-dark" : "bg-gray-100 text-gray-500"}`}>
                      {u.is_active ? "نشط" : "معطّل"}
                    </button>
                  </form>
                </td>
                <td className="px-4 py-3">
                  {u.role === "admin" ? <span className="text-xs text-muted">بلا حدود — يوافق على الطلبات</span> : u.role === "rep" ? <span className="text-xs text-muted">—</span> : (
                    <form action={setUserLimits} className="flex flex-wrap items-center gap-2 text-xs" data-testid="user-limits" data-user={u.username}>
                      <input type="hidden" name="user_id" value={u.id} />
                      <label className="flex items-center gap-1">أقصى خصم<input name="max_discount" defaultValue={u.max_discount ?? ""} inputMode="decimal" placeholder="—" aria-label="أقصى خصم" className="w-14 rounded-md border border-line bg-surface px-1.5 py-0.5 text-center" />%</label>
                      <label className="flex items-center gap-1"><input type="checkbox" name="can_return" defaultChecked={u.can_return} aria-label="المرتجعات" /> مرتجعات</label>
                      <label className="flex items-center gap-1"><input type="checkbox" name="can_over_limit" defaultChecked={u.can_over_limit} aria-label="تجاوز سقف الدين" /> تجاوز سقف الدين</label>
                      <button className="rounded-lg bg-brand-light px-2 py-1 font-semibold text-brand-dark">حفظ</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
