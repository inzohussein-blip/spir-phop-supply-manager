import { query } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { fillTemplate } from "@/lib/settings-shared";
import { financeReport } from "@/lib/reports/finance";
import { ReportDoc } from "@/components/docs/ReportDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { Button, Card, PageHeader } from "@/components/ui/primitives";
import { field } from "@/components/ui/Modal";
import { isoDate, today } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Sp = { from?: string; to?: string; lab?: string };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  // Default: this month so far.
  const now = today();
  const from = sp.from === undefined ? `${now.slice(0, 8)}01` : isoDate(sp.from);
  const to = sp.to === undefined ? now : isoDate(sp.to);
  const lab = sp.lab ?? "";
  const [labs, s, data] = await Promise.all([
    query<{ id: string; name: string; phone: string | null }>(`select id, name, phone from labs order by name`),
    getSettings(),
    financeReport(from, to, lab),
  ]);
  const phone = labs.find((l) => l.id === lab)?.phone ?? null;
  const doc = `${s.reportTitle} (${from || "البداية"} — ${to || "اليوم"})`;

  return (
    <div>
      <div className="no-print">
        <PageHeader title="تقرير الحسابات والأرباح" subtitle="إجمالي المبيعات، الخصومات الممنوحة، المواد المجانية، وصافي الأرباح — حسب التاريخ أو المختبر" />
        <Card className="mb-4">
          <form className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs text-muted">من<input type="date" name="from" defaultValue={from} className={`mt-1 ${field}`} /></label>
            <label className="text-xs text-muted">إلى<input type="date" name="to" defaultValue={to} className={`mt-1 ${field}`} /></label>
            <label className="text-xs text-muted">المختبر
              <select name="lab" defaultValue={lab} className={`mt-1 ${field}`}>
                <option value="">كل المختبرات</option>
                {labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </label>
            <div className="flex items-end gap-2">
              <Button>عرض</Button>
              <Button href="/reports?from=&to=" variant="ghost">كل الفترات</Button>
            </div>
          </form>
        </Card>
        <div className="mb-4 flex justify-end">
          <DocActions
            fileName={`report-${from || "all"}-${to || now}`}
            phone={phone}
            countryCode={s.countryCode}
            message={fillTemplate(s.shareMessage, { document: doc, company: s.companyName, lab: data.labLabel })}
          />
        </div>
      </div>
      <DocFrame>
        <ReportDoc s={s} data={data} />
      </DocFrame>
    </div>
  );
}
