import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { query } from "@/lib/db";
import { units } from "@/lib/panel/service";
import { getSettings } from "@/lib/settings";
import { fillTemplate } from "@/lib/settings-shared";
import { getCurrentUser } from "@/lib/auth/current-user";
import { TableDoc } from "@/components/docs/TableDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { Button, Card } from "@/components/ui/primitives";
import { UnitRecordTools, DeleteVisitButton, DeleteUnitButton } from "@/components/panel/ServiceControls";

export const dynamic = "force-dynamic";

const KIND: Record<string, string> = { install: "تنصيب", maintenance: "صيانة دورية", repair: "إصلاح", calibration: "معايرة" };

/** One device: its record (visits, fault reports) and its card with the service history. */
export default async function UnitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const u = (await units()).find((x) => x.id === id);
  if (!u) notFound();
  const [visits, tickets, s, user] = await Promise.all([
    query<{ id: string; visit_date: string; kind: string; tech: string | null; note: string | null; ticket_id: string | null }>(`select id, visit_date, kind, tech, note, ticket_id from unit_visits where unit_id = $1 order by visit_date, created_at`, [id]),
    query<{ id: string; ticket_no: number; problem: string; status: string; opened: string; closed: string | null; fix: string | null }>(`select id, ticket_no, problem, status, opened, closed, fix from unit_tickets where unit_id = $1 order by created_at desc`, [id]),
    getSettings(), getCurrentUser(),
  ]);
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2"><Button href="/service" variant="ghost"><ArrowRight className="size-4" /> الأجهزة</Button><h1 className="text-xl font-bold">{u.model} — {u.lab_name}</h1></div>
        <div className="flex gap-2">
          <DocActions fileName={`device-${u.serial || u.id.slice(0, 6)}`} phone={u.lab_phone} countryCode={s.countryCode} message={fillTemplate(s.shareMessage, { document: `بطاقة جهاز ${u.model}`, company: s.companyName, lab: u.lab_name })} />
          {user?.role === "admin" && <DeleteUnitButton id={u.id} />}
        </div>
      </div>
      <Card className="no-print mb-4" data-testid="unit-record">
        <div className="mb-3 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-canvas px-2.5 py-1">نُصّب {u.installed_on}</span>
          {u.warranty_until && <span className="rounded-full bg-canvas px-2.5 py-1">الضمان حتى {u.warranty_until}</span>}
          <span className="rounded-full bg-canvas px-2.5 py-1">آخر صيانة {u.last_service}</span>
          {u.next_service && <span className="rounded-full bg-brand-light px-2.5 py-1 text-brand-dark" data-testid="unit-next">القادمة {u.next_service}</span>}
          {u.sale_id && <Link href={`/sales/${u.sale_id}`} className="rounded-full bg-canvas px-2.5 py-1 underline">الفاتورة #{u.sale_no}</Link>}
        </div>
        <UnitRecordTools unitId={u.id} tickets={tickets.filter((t) => t.status === "open")} />
        <ul className="mt-3 flex flex-col gap-1 text-sm" data-testid="visit-list">
          {[...visits].reverse().map((v) => <li key={v.id} className="flex items-center gap-2 rounded-lg bg-canvas px-2 py-1"><span className="text-xs text-muted">{v.visit_date}</span><b className="text-xs">{KIND[v.kind]}</b><span className="flex-1">{v.note}{v.tech ? ` · ${v.tech}` : ""}</span>{v.kind !== "install" && !v.ticket_id && <DeleteVisitButton id={v.id} />}</li>)}
        </ul>
      </Card>
      <DocFrame>
        <TableDoc
          s={s}
          title="بطاقة جهاز وسجل صيانة"
          meta={[["المختبر", u.lab_name], ["الجهاز", u.model], ["الرقم التسلسلي", u.serial || "—"], ["التنصيب", u.installed_on], ["الضمان حتى", u.warranty_until || "—"], ["الصيانة القادمة", u.next_service || "—"]]}
          cols={[{ key: "date", label: "التاريخ", width: 90 }, { key: "kind", label: "النوع", width: 90 }, { key: "note", label: "التفاصيل" }, { key: "tech", label: "المهندس", width: 110 }]}
          rows={visits.map((v) => ({ date: v.visit_date, kind: KIND[v.kind], note: v.note ?? "", tech: v.tech ?? "" }))}
          notes={u.notes}
        />
      </DocFrame>
    </div>
  );
}
