"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { useRouteId } from "@/lib/local/useRouteId";
import { TableDoc } from "@/components/docs/TableDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { Button, EmptyState } from "@/components/ui/primitives";
import { PaymentDialog } from "@/components/station/PaymentDialog";
import { labStatement, labAccount } from "@/lib/supply/finance";
import { getSettings } from "@/lib/supply/store";
import { getPrefs, printExtras } from "@/lib/supply/prefs";
import { fillTemplate } from "@/lib/settings-shared";
import { todayYmd } from "@/lib/local/util";

const KIND = { opening: "", invoice: "فاتورة", return: "مرتجع", payment: "سند قبض" } as const;

/** A lab's statement («كشف حساب») for a period: print, PDF, WhatsApp — and record a payment. */
export default function StatementPage() {
  const id = useRouteId();
  const now = todayYmd();
  const [from, setFrom] = useState(`${now.slice(0, 4)}-01-01`);
  const [to, setTo] = useState(now);
  const [tick, setTick] = useState(0);
  const [pay, setPay] = useState(false);
  const st = useMemo(() => (id ? labStatement(id, from, to) : null), [id, from, to, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const acc = useMemo(() => (id ? labAccount(id) : null), [id, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!id || !st) return null;
  if (!st.lab) return <EmptyState title="المختبر غير موجود" action={<Button href="/station/debts">الديون والتحصيل</Button>} />;
  const s = getSettings();
  const doc = `كشف حساب ${st.lab.name}`;
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button href="/station/debts" variant="ghost"><ArrowRight className="size-4" /> الديون</Button>
          <h1 className="text-xl font-bold">{doc}</h1>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-muted">من<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 block rounded-lg border border-line bg-surface px-3 py-1.5 text-sm" /></label>
          <label className="text-xs text-muted">إلى<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 block rounded-lg border border-line bg-surface px-3 py-1.5 text-sm" /></label>
          <button onClick={() => setPay(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-dark"><Plus className="size-4" /> تسجيل دفعة</button>
          <DocActions fileName={`statement-${st.lab.name}-${to}`} phone={st.lab.phone} countryCode={s.countryCode} message={fillTemplate(s.shareMessage, { document: doc, company: s.companyName, lab: st.lab.name })} />
        </div>
      </div>
      <DocFrame>
        <TableDoc
          s={s}
          x={printExtras(getPrefs(), s)}
          title="كشف حساب"
          meta={[["المختبر", st.lab.name], ["الفترة", `${from || "البداية"} ← ${to || "اليوم"}`], ["الهاتف", st.lab.phone || "—"], ["الرصيد الحالي", `${(acc?.balance ?? 0).toLocaleString("en-US")}`]]}
          cols={[{ key: "date", label: "التاريخ", width: 90 }, { key: "kind", label: "النوع", width: 70 }, { key: "ref", label: "الرقم", width: 80 }, { key: "label", label: "البيان" }, { key: "debit", label: "مدين", money: true }, { key: "credit", label: "دائن", money: true }, { key: "balance", label: "الرصيد", money: true }]}
          rows={st.rows.map((r) => ({ date: r.date, kind: KIND[r.kind], ref: r.ref, label: r.label, debit: r.debit, credit: r.credit, balance: r.balance, _strong: r.kind === "opening" }))}
          totals={[["مجموع المدين", st.debit], ["مجموع الدائن", st.credit], ["الرصيد في نهاية الفترة", st.closing, "strong"]]}
          signLeft={<div style={{ color: "#6b7280" }}>توقيع المختبر<div style={{ height: 50, borderBottom: "1px solid #9ca3af" }} /></div>}
        />
      </DocFrame>
      {pay && <PaymentDialog labId={id} balance={acc?.balance} suggested={Math.max(0, acc?.balance ?? 0)} onClose={() => setPay(false)} onDone={() => { setPay(false); setTick((n) => n + 1); }} />}
    </div>
  );
}
