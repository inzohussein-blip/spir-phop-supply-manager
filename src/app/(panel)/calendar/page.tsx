import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader, Card } from "@/components/ui/primitives";
import { PrintButton } from "@/components/PrintButton";
import { CalendarEventForm, CalEventButtons } from "@/components/panel/OpsTools";
import { calendar, CAL_KIND, weekStart, weekday, type CalEvent } from "@/lib/panel/operations";
import { addDays, isDay } from "@/lib/panel/cash";
import { query } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/current-user";
import { cn, today } from "@/lib/utils";

export const dynamic = "force-dynamic";

function Event({ e, canEdit }: { e: CalEvent; canEdit: boolean }) {
  const k = CAL_KIND[e.kind];
  const body = (
    <>
      <span className="font-medium">{e.time && e.kind !== "shift" ? <span className="tabular-nums text-muted" dir="ltr">{e.time} </span> : null}{e.title}</span>
      {e.sub && <span className="block text-[11px] text-muted">{e.sub}</span>}
    </>
  );
  return (
    <li data-kind={e.kind} className={cn("mb-1.5 rounded-md border-s-4 bg-surface px-2 py-1 text-xs shadow-sm", e.done && "opacity-50 line-through", e.late && "ring-1 ring-red-300")} style={{ borderInlineStartColor: k.color }}>
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">{e.href ? <Link href={e.href} className="hover:underline">{body}</Link> : body}</div>
        {e.id && canEdit && <CalEventButtons id={e.id} done={!!e.done} />}
      </div>
      {e.late && <span className="text-[10px] font-semibold text-red-600">متأخر</span>}
    </li>
  );
}

/** «التقويم» (after spir-lab-manager): the week (or a day) at a glance — deliveries, rep visits and
 *  reminders, maintenance due, debts falling due, orders expected, the stocktake, the shifts. */
export default async function CalendarPage(props: { searchParams: Promise<{ d?: string; v?: string; hide?: string }> }) {
  const sp = await props.searchParams;
  const now = today();
  const day = isDay(sp.d) ? sp.d! : now;
  const view = sp.v === "day" ? "day" : "week";
  const from = view === "day" ? day : weekStart(day);
  const to = view === "day" ? day : addDays(from, 6);
  const hideShifts = sp.hide === "shifts";
  const [events, labs, user] = await Promise.all([calendar(from, to), query<{ id: string; name: string }>(`select id, name from labs order by name`), getCurrentUser()]);
  const shown = hideShifts ? events.filter((e) => e.kind !== "shift") : events;
  const days = Array.from({ length: view === "day" ? 1 : 7 }, (_, i) => addDays(from, i));
  const step = view === "day" ? 1 : 7;
  const q = (d: string, v = view) => `/calendar?d=${d}&v=${v}${hideShifts ? "&hide=shifts" : ""}`;
  const canEdit = user?.role !== "rep";
  return (
    <div data-testid="calendar">
      <PageHeader title="التقويم" subtitle="التوصيل وزيارات المندوبين والتذكيرات، والصيانة المستحقة، واستحقاق الديون، ووصول الطلبيات، والجرد، والمناوبات" action={<div className="no-print"><PrintButton /></div>} />
      <div className="no-print mb-3 flex flex-wrap items-center gap-2">
        <Link href={q(addDays(day, -step))} className="grid size-9 place-items-center rounded-lg border border-line bg-surface hover:bg-canvas" aria-label="السابق"><ChevronRight className="size-4" /></Link>
        <span className="px-1 font-semibold tabular-nums" dir="ltr">{from}{view === "week" ? ` → ${to}` : ""}</span>
        <Link href={q(addDays(day, step))} className="grid size-9 place-items-center rounded-lg border border-line bg-surface hover:bg-canvas" aria-label="التالي"><ChevronLeft className="size-4" /></Link>
        {day !== now && <Link href={q(now)} className="text-sm text-brand-dark hover:underline">اليوم</Link>}
        <div className="ms-auto flex gap-1 text-xs">
          <Link href={q(day, "week")} className={`rounded-full border px-3 py-1 ${view === "week" ? "border-brand bg-brand text-white" : "border-line"}`} data-testid="cal-week">أسبوع</Link>
          <Link href={q(day, "day")} className={`rounded-full border px-3 py-1 ${view === "day" ? "border-brand bg-brand text-white" : "border-line"}`} data-testid="cal-day">يوم</Link>
          <Link href={`/calendar?d=${day}&v=${view}${hideShifts ? "" : "&hide=shifts"}`} className="rounded-full border border-line px-3 py-1">{hideShifts ? "إظهار المناوبات" : "إخفاء المناوبات"}</Link>
        </div>
      </div>
      <div className="no-print mb-3 flex flex-wrap gap-3 text-[11px] text-muted">
        {Object.entries(CAL_KIND).map(([k, v]) => <span key={k} className="inline-flex items-center gap-1"><span className="size-2.5 rounded-full" style={{ background: v.color }} />{v.label}</span>)}
      </div>
      <div className={cn("grid gap-2", view === "week" ? "md:grid-cols-7" : "")} data-testid="cal-grid">
        {days.map((d) => {
          const list = shown.filter((e) => e.day === d);
          return (
            <div key={d} data-day={d} className={cn("min-h-40 rounded-xl border border-line bg-canvas/60 p-2", d === now && "border-brand ring-1 ring-brand/30")}>
              <Link href={q(d, "day")} className="mb-1.5 flex items-baseline justify-between text-xs font-semibold hover:underline">
                <span>{weekday(d)}</span><span className="tabular-nums text-muted" dir="ltr">{d.slice(5)}</span>
              </Link>
              <ul>{list.map((e, i) => <Event key={i} e={e} canEdit={canEdit} />)}</ul>
              {list.length === 0 && <p className="py-3 text-center text-[11px] text-muted">—</p>}
            </div>
          );
        })}
      </div>
      {canEdit && <Card className="no-print mt-4"><div className="mb-2 font-semibold">زيارة أو تذكير</div><CalendarEventForm labs={labs} day={day} /></Card>}
    </div>
  );
}
