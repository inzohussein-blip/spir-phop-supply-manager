"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouteId } from "@/lib/local/useRouteId";
import { InvoiceDoc } from "@/components/docs/InvoiceDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { CancelSaleButton } from "@/components/sales/CancelSaleButton";
import { Button, EmptyState } from "@/components/ui/primitives";
import { PaymentDialog } from "@/components/station/PaymentDialog";
import { ReturnDialog } from "@/components/station/ReturnDialog";
import { cancelSale, paidNote, getLabs, getReturns, getSales, getSettings, returnable, saleRef, setDelivered } from "@/lib/supply/store";
import { PackLabels } from "@/components/station/PackLabels";
import { loadBarcode } from "@/components/docs/Barcode";
import { saleDues, DUE_LABEL, labAccount, previousDebt } from "@/lib/supply/finance";
import { fillTemplate } from "@/lib/settings-shared";
import { useLocal } from "@/lib/supply/useLocal";
import { getPrefs, paperCss, printExtras } from "@/lib/supply/prefs";
import { money } from "@/lib/utils";
import { ArrowRight, Pencil, Plus, Undo2, Tag, PackageCheck } from "lucide-react";
import { invoiceFileName } from "@/lib/pdf";

/** One invoice (A4): print, PDF, WhatsApp — payments, returns, and cancel (its items go back to the stock). */
export default function StationInvoice() {
  const id = useRouteId();
  const read = useCallback(() => {
    const sale = id ? getSales().find((s) => s.id === id) ?? null : undefined;
    const lab = sale ? getLabs().find((l) => l.id === sale.lab_id) : undefined;
    return { sale, lab, s: getSettings(), prefs: getPrefs(), due: sale ? saleDues().get(sale.id) : undefined, returns: sale ? getReturns().filter((r) => r.sale_id === sale.id) : [] };
  }, [id]);
  const [data, reload] = useLocal(read);
  const [pay, setPay] = useState(false);
  const [ret, setRet] = useState(false);
  const [labels, setLabels] = useState(false);
  const [boxes, setBoxes] = useState(0);
  // The labels are on the page (barcode library loaded): print them, then back to the invoice.
  useEffect(() => {
    if (!labels) return;
    let alive = true;
    const back = () => setLabels(false);
    window.addEventListener("afterprint", back, { once: true });
    loadBarcode().finally(() => setTimeout(() => { if (alive) window.print(); }, 150));
    return () => { alive = false; window.removeEventListener("afterprint", back); };
  }, [labels]);
  if (!data || data.sale === undefined) return null;
  if (!data.sale) return <EmptyState title="الفاتورة غير موجودة" action={<Button href="/station/sales">سجل الفواتير</Button>} />;
  const { sale, lab, s, prefs, due, returns } = data;
  const doc = `فاتورة رقم ${saleRef(sale)}`;
  const credit = sale.pay === "credit";
  const returned = returns.reduce((a, r) => a + r.total, 0);
  // «ديون سابقة»: what the lab owed apart from this invoice — listed with the totals and added into
  // «المجموع»; what remains is then the whole the lab owes.
  const prev = prefs.printPrevDebt && sale.status === "done" && sale.lab_id ? Math.max(0, previousDebt(sale.lab_id, credit ? sale.id : null)) : 0;

  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button href="/station/sales" variant="ghost"><ArrowRight className="size-4" /> السجل</Button>
          <h1 className="text-xl font-bold">{doc} — {sale.lab_name}</h1>
          {credit && due && (
            <span data-testid="invoice-due" className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${due.status === "paid" ? "bg-teal-50 text-brand-dark" : due.overdue ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}>
              آجلة · {DUE_LABEL[due.status]}{due.overdue ? " · متأخرة" : ""}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <DocActions
            fileName={invoiceFileName(sale.lab_name, saleRef(sale))}
            paper={labels ? "A4" : prefs.defaultPaper}
            phone={lab?.phone}
            countryCode={s.countryCode}
            message={fillTemplate(s.shareMessage, { document: doc, company: s.companyName, lab: sale.lab_name })}
          />
          {sale.status === "done" && credit && due && due.remaining > 0 && (
            <Button onClick={() => setPay(true)} variant="ghost"><Plus className="size-4" /> تسجيل دفعة</Button>
          )}
          {sale.status === "done" && prefs.returns && returnable(sale).some((q) => q > 0) && (
            <Button onClick={() => setRet(true)} variant="ghost"><Undo2 className="size-4" /> مرتجع</Button>
          )}
          {sale.status === "done" && !returns.length && <Button href={`/station?edit=${sale.id}`} variant="ghost"><Pencil className="size-4" /> تعديل</Button>}
          {prefs.packLabel && (
            <span className="inline-flex items-center gap-1">
              <input type="number" min={1} max={10} value={boxes || prefs.labelCopies} onChange={(e) => setBoxes(Math.min(10, Math.max(1, Math.round(Number(e.target.value) || 1))))} aria-label="عدد الكراتين" title="عدد الكراتين (ملصق لكل كرتونة)" className="w-14 rounded-lg border border-line bg-surface px-2 py-1.5 text-center text-sm tabular-nums" />
              <Button onClick={() => setLabels(true)} variant="ghost" data-testid="pack-label-print"><Tag className="size-4" /> ملصق الطرد</Button>
            </span>
          )}
          {prefs.deliveryStatus && sale.status === "done" && (
            <Button onClick={() => { setDelivered([sale.id], !sale.delivered_at); reload(); }} variant="ghost" data-testid="invoice-deliver">
              <PackageCheck className="size-4" /> {sale.delivered_at ? `سُلِّمت ${new Date(sale.delivered_at).toLocaleDateString("en-CA")} — إلغاء` : "تأشير كمسلَّمة"}
            </Button>
          )}
          {sale.status === "done" && <CancelSaleButton id={sale.id} cancel={cancelSale} onDone={reload} note={paidNote([sale.id])} />}
        </div>
      </div>

      {(credit || returns.length > 0) && (
        <div className="no-print mb-4 flex flex-wrap gap-2 text-sm">
          {credit && due && (
            <>
              <span className="rounded-full bg-canvas px-3 py-1">الاستحقاق: <b>{sale.due_date ?? "—"}</b></span>
              <span className="rounded-full bg-canvas px-3 py-1">المدفوع: <b className="tabular-nums">{money(due.paid)}</b></span>
              <span className="rounded-full bg-canvas px-3 py-1">المتبقي: <b className="tabular-nums" data-testid="invoice-remaining">{money(due.remaining)}</b></span>
            </>
          )}
          {returns.map((r) => (
            <span key={r.id} className="rounded-full bg-red-50 px-3 py-1 text-red-700">مرتجع {r.return_ref} · {r.date} · <b className="tabular-nums">{money(r.total)}</b> ({r.refund === "credit" ? "من الرصيد" : "نقداً"})</span>
          ))}
        </div>
      )}

      {labels && (
        <>
          <style>{`@media print { .invoice-sheet-area { display: none !important; } }`}</style>
          <PackLabels company={s.companyName} lab={sale.lab_name} phone={lab?.phone} invoice={saleRef(sale)} date={sale.sale_date} size={prefs.labelSize} copies={boxes || prefs.labelCopies} />
        </>
      )}
      <div className="invoice-sheet-area">
      {!labels && <style>{paperCss(prefs.defaultPaper)}</style>}
      <DocFrame>
        <InvoiceDoc
          s={s}
          showRep={prefs.showRep}
          x={printExtras(prefs, s)}
          showLots={prefs.lots && prefs.invoiceLots}
          extraMeta={[...(prefs.printTime ? ([["الوقت", new Date(sale.created_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })]] as [string, string][]) : []), ...(prefs.credit || credit ? (credit ? [["طريقة الدفع", "آجل"], ...(sale.due_date ? [["تاريخ الاستحقاق", sale.due_date]] : [])] : [["طريقة الدفع", "نقدي"]]) : [])] as [string, string][]}
          totalsExtra={[...(returned ? ([["المرتجعات", returned]] as [string, number][]) : []), ...(credit && due ? ([["المدفوع", due.paid], ["المتبقي (آجل)", due.remaining + prev]] as [string, number][]) : [])]}
          prevDebt={prev}
          sale={{ ...sale, lab_phone: lab?.phone ?? null, lab_address: [lab?.city, lab?.address].filter(Boolean).join(" - ") || null }}
        />
      </DocFrame>
      </div>
      {pay && <PaymentDialog labId={sale.lab_id} saleId={sale.id} suggested={due?.remaining ?? 0} balance={labAccount(sale.lab_id)?.balance} onClose={() => setPay(false)} onDone={() => { setPay(false); reload(); }} />}
      {ret && <ReturnDialog sale={sale} onClose={() => setRet(false)} onDone={() => { setRet(false); reload(); }} />}
    </div>
  );
}
