import { notFound } from "next/navigation";
import { query, queryOne } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { getCurrentUser } from "@/lib/auth/current-user";
import { fillTemplate } from "@/lib/settings-shared";
import { InvoiceDoc, type InvoiceData, type InvoiceLine } from "@/components/docs/InvoiceDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { CancelSaleButton } from "@/components/sales/CancelSaleButton";
import { Button } from "@/components/ui/primitives";
import { ArrowRight } from "lucide-react";
import { cancelSale } from "@/app/actions/sales";
import { InvoiceTools, PayButton } from "@/components/panel/MoneyControls";
import { saleCredit, labAccounts } from "@/lib/panel/finance";
import { getPanelPrefs } from "@/lib/panel/prefs";
import { ensurePanel } from "@/lib/panel/schema";
import { money } from "@/lib/utils";
import { ReturnButton } from "@/components/panel/SalesExtras";
import { returnableLines } from "@/lib/panel/returns";
import { verifyUrl } from "@/lib/panel/verify";
import { RequestCancelButton } from "@/components/panel/ControlTools";
import { paperCss } from "@/lib/paper";
import { invoiceFileName } from "@/lib/pdf";

export const dynamic = "force-dynamic";

export default async function SalePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await ensurePanel();
  const sale = await queryOne<Omit<InvoiceData, "lines"> & { id: string; pay: string; due_date: string | null; lab_id: string | null; edited_at: string | null }>(
    `select s.id, s.sale_no, s.sale_date, s.lab_name, l.phone as lab_phone,
            nullif(concat_ws(' - ', l.city, l.address), '') as lab_address,
            s.gross_total::float, s.discount_total::float, s.free_value::float, s.net_total::float, s.notes, s.status, s.pay, s.due_date, s.lab_id, s.edited_at
       from sales s left join labs l on l.id = s.lab_id where s.id = $1`,
    [id]
  );
  if (!sale) notFound();
  const lines = await query<InvoiceLine>(
    `select item_name, device_name, qty, unit_price::float, discount_pct::float, is_free, line_total::float, si.note,
            (select coalesce(json_agg(json_build_object('lot', l.lot, 'expiry', l.expiry::text, 'qty', sl.qty) order by l.expiry nulls last), '[]'::json)
               from sale_item_lots sl join item_lots l on l.id = sl.lot_id where sl.sale_item_id = si.id) as lots
       from sale_items si where sale_id = $1 order by is_free, device_name nulls last, item_name`,
    [id]
  );
  const s = await getSettings();
  const user = await getCurrentUser();
  const doc = `فاتورة رقم ${sale.sale_no}`;
  const credit = sale.status === "done" ? await saleCredit(sale.id) : null;
  const canReturn = sale.status === "done" && !!user && ["admin", "sales", "accountant"].includes(user.role);
  const retLines = canReturn ? await returnableLines(sale.id) : [];
  const prefs = await getPanelPrefs();
  // «ديون سابقة»: what the lab owes apart from this invoice — listed with the totals, added into «المجموع».
  const acc = prefs.invoicePrevDebt && sale.status === "done" && sale.lab_id ? (await labAccounts(sale.lab_id))[0] : null;
  const prev = acc ? Math.max(0, Math.round(acc.balance - (credit?.remaining ?? 0))) : 0;
  const returns = await query<{ id: string; return_no: number; return_date: string; total: number; refund: string }>(
    `select id, return_no, return_date, total::float, refund from sale_returns where sale_id = $1 order by created_at`, [sale.id]);

  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button href="/sales" variant="ghost"><ArrowRight className="size-4" /> السجل</Button>
          <h1 className="text-xl font-bold">{doc} — {sale.lab_name}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <DocActions
            fileName={invoiceFileName(sale.lab_name, String(sale.sale_no))}
            paper={prefs.invoicePaper}
            phone={sale.lab_phone}
            countryCode={s.countryCode}
            message={fillTemplate(s.shareMessage, { document: doc, company: s.companyName, lab: sale.lab_name })}
          />
          {canReturn && <ReturnButton saleId={sale.id} credit={sale.pay === "credit"} lines={retLines.map((l) => ({ id: l.id, item_name: l.item_name, left: l.left, is_free: l.is_free, unit: l.qty ? l.line_total / l.qty : 0 }))} />}
          <InvoiceTools id={sale.id} canEdit={sale.status === "done" && !returns.length && (user?.role === "admin" || user?.role === "sales")} canDelete={user?.role === "admin" && sale.status !== "deleted" && !returns.length} />
          {user?.role === "admin" && sale.status === "done" && <CancelSaleButton id={sale.id} cancel={cancelSale} />}
          {user && user.role !== "admin" && sale.status === "done" && !returns.length && <RequestCancelButton saleId={sale.id} />}
        </div>
      </div>
      {returns.length > 0 && (
        <div className="no-print mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-canvas px-4 py-2 text-sm" data-testid="invoice-returns">
          <b>المرتجعات:</b>
          {returns.map((r) => <span key={r.id} className="rounded-full bg-surface px-2 py-0.5 text-xs">R{r.return_no} · {r.return_date} · {money(r.total)} {r.refund === "credit" ? "من الرصيد" : "نقداً"}</span>)}
        </div>
      )}
      {sale.status === "deleted" && <p className="no-print mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">هذه الفاتورة في سلة المحذوفات.</p>}
      {credit && (
        <div className={`no-print mb-3 flex flex-wrap items-center gap-3 rounded-xl border px-4 py-2 text-sm ${credit.late ? "border-red-200 bg-red-50/60" : "border-line bg-canvas"}`} data-testid="invoice-credit">
          <b>فاتورة آجلة</b>
          <span>تستحق {credit.due_date}{credit.late ? ` — متأخرة ${credit.days_late} يوم` : ""}</span>
          <span>المدفوع {money(credit.paid)}</span>
          <span className="font-semibold">المتبقي {money(credit.remaining)}</span>
          {credit.remaining > 0 && sale.lab_id && <PayButton labId={sale.lab_id} labName={sale.lab_name} saleId={sale.id} suggest={credit.remaining} />}
        </div>
      )}
      {/* The paper chosen in Settings (an 80 mm receipt prints as a narrow receipt). */}
      <style>{paperCss(prefs.invoicePaper)}</style>
      <DocFrame>
        <InvoiceDoc s={s} sale={{ ...sale, lines: lines.map((l) => ({ ...l, lots: typeof l.lots === "string" ? JSON.parse(l.lots) : l.lots })) }} showLots={prefs.invoiceLots} prevDebt={prev}
          x={{ freeTotals: prefs.invoiceFreeTotals, phone: prefs.invoicePhone, cols: prefs.invoiceCols, freeShow: prefs.freeShow, discShow: prefs.discShow, words: prefs.printWords, pageNumbers: prefs.pageNumbers, receipt: prefs.invoicePaper === "80mm",
            ...(sale.status === "done" ? { qr: await verifyUrl("s", sale.id), qrCaption: "امسح الرمز للتحقق من صحة الفاتورة" } : {}) }} />
      </DocFrame>
    </div>
  );
}
