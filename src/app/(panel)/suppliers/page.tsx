import Link from "next/link";
import { Truck, Wallet, ClipboardList } from "lucide-react";
import { PageHeader, Card, StatTile, Badge } from "@/components/ui/primitives";
import { SupplierForm } from "@/components/panel/PurchasingTools";
import { suppliersWithBalance } from "@/lib/panel/purchasing";
import { money, CURRENCY } from "@/lib/utils";

export const dynamic = "force-dynamic";
const iqd = (n: number) => <>{money(n)} <span className="text-sm font-normal text-muted">{CURRENCY}</span></>;

/** «المورّدون» (after spir-lab-manager): who supplies the company, what we owe each, open orders. */
export default async function SuppliersPage(props: { searchParams: Promise<{ q?: string }> }) {
  const q = String((await props.searchParams).q ?? "").trim().slice(0, 60);
  const all = await suppliersWithBalance();
  const rows = q ? all.filter((s) => s.name.includes(q) || (s.phone ?? "").includes(q)) : all;
  const owed = all.reduce((a, s) => a + Math.max(0, s.balance), 0);
  const open = all.reduce((a, s) => a + s.open_pos, 0);
  return (
    <div data-testid="suppliers">
      <PageHeader title="المورّدون" subtitle="بيانات المورّدين، وما عليكم لكل منهم (الرصيد السابق + المستلم بالكلفة − المدفوع)، وأوامر الشراء المفتوحة"
        action={<Link href="/purchase-orders" className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas">أوامر الشراء</Link>} />
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <StatTile label="المورّدون" value={String(all.filter((s) => s.is_active).length)} icon={<Truck className="size-5" />} hint={all.some((s) => !s.is_active) ? `${all.filter((s) => !s.is_active).length} موقوف` : undefined} />
        <StatTile label="المستحق للمورّدين" value={<span data-testid="suppliers-owed">{iqd(owed)}</span>} tone="danger" icon={<Wallet className="size-5" />} />
        <StatTile label="أوامر شراء مفتوحة" value={String(open)} tone="warn" icon={<ClipboardList className="size-5" />} />
      </div>
      <Card className="mb-4"><div className="mb-2 font-semibold">مورّد جديد</div><SupplierForm /></Card>
      <Card className="data-table p-0">
        <form className="flex items-center gap-2 px-4 pt-3">
          <span className="font-semibold">القائمة</span>
          <input name="q" defaultValue={q} placeholder="بحث بالاسم أو الهاتف" aria-label="بحث المورّدين" className="ms-auto w-56 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm" />
        </form>
        <table className="text-sm" data-testid="suppliers-list">
          <thead><tr><th>المورّد</th><th>الهاتف</th><th>المستلم</th><th>المدفوع</th><th>الرصيد</th><th>أوامر مفتوحة</th><th>آخر استلام</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-muted">لا مورّدين بعد — أضف أول مورّد أعلاه</td></tr>}
            {rows.map((s) => (
              <tr key={s.id} data-supplier={s.name} className={s.is_active ? "" : "opacity-60"}>
                <td><Link href={`/suppliers/${s.id}`} className="font-medium hover:underline">{s.name}</Link>{!s.is_active && <span className="ms-2"><Badge>موقوف</Badge></span>}</td>
                <td className="tabular-nums" dir="ltr">{s.phone ?? "—"}</td>
                <td className="tabular-nums">{money(s.received)}</td>
                <td className="tabular-nums">{money(s.paid)}</td>
                <td className={`font-semibold tabular-nums ${s.balance > 0 ? "text-red-600" : "text-brand-dark"}`} data-testid="supplier-balance">{money(s.balance)}</td>
                <td className="tabular-nums">{s.open_pos || "—"}</td>
                <td className="tabular-nums text-muted">{s.last_receipt ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
