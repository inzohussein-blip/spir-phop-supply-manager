import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { statement } from "@/lib/panel/finance";
import { getSettings } from "@/lib/settings";
import { fillTemplate } from "@/lib/settings-shared";
import { query } from "@/lib/db";
import { TableDoc } from "@/components/docs/TableDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { Button } from "@/components/ui/primitives";
import { PayButton, DeletePaymentButton } from "@/components/panel/MoneyControls";
import { getCurrentUser } from "@/lib/auth/current-user";
import { today } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** A lab's statement («كشف حساب»): previous balance, credit invoices, receipts, running balance. */
export default async function StatementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const st = await statement(id);
  if (!st) notFound();
  const s = await getSettings();
  const user = await getCurrentUser();
  const receipts = await query<{ id: string; receipt_no: number; pay_date: string; amount: number }>(
    `select id, receipt_no, pay_date, amount::float from payments where lab_id = $1 order by pay_date desc, receipt_no desc limit 50`, [id]);
  const doc = `كشف حساب ${st.lab.name}`;
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button href="/debts" variant="ghost"><ArrowRight className="size-4" /> الديون</Button>
          <h1 className="text-xl font-bold">{doc}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <PayButton labId={id} labName={st.lab.name} />
          <DocActions fileName={`statement-${id.slice(0, 8)}`} phone={st.lab.phone} countryCode={s.countryCode} message={fillTemplate(s.shareMessage, { document: doc, company: s.companyName, lab: st.lab.name })} />
        </div>
      </div>
      {user?.role === "admin" && receipts.length > 0 && (
        <div className="no-print mb-4 flex flex-wrap gap-2 text-xs" data-testid="receipts">
          {receipts.map((r) => <span key={r.id} className="inline-flex items-center gap-1 rounded-full bg-canvas px-2 py-1">سند {r.receipt_no} · {r.pay_date} · {r.amount.toLocaleString("en")} <DeletePaymentButton id={r.id} /></span>)}
        </div>
      )}
      <DocFrame>
        <TableDoc
          s={s}
          title="كشف حساب"
          meta={[["المختبر", st.lab.name], ["التاريخ", today()], ["الرصيد", st.lab.balance.toLocaleString("en")]]}
          cols={[{ key: "date", label: "التاريخ", width: 90 }, { key: "ref", label: "البيان" }, { key: "debit", label: "مدين", money: true }, { key: "credit", label: "دائن", money: true }, { key: "balance", label: "الرصيد", money: true }]}
          rows={st.rows.map((r) => ({ date: r.date, ref: <>{r.ref}{r.note ? <div style={{ fontSize: "0.82em", color: "#6b7280" }}>{r.note}</div> : null}</>, debit: r.debit, credit: r.credit, balance: r.balance }))}
          totals={[["الرصيد المستحق", st.lab.balance, "strong"]]}
        />
      </DocFrame>
    </div>
  );
}
