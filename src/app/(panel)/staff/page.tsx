import Link from "next/link";
import { ChevronLeft, ChevronRight, UsersRound, Clock, UserX } from "lucide-react";
import { PageHeader, Card, StatTile, Badge } from "@/components/ui/primitives";
import { PrintButton } from "@/components/PrintButton";
import { AttendanceButtons, ShiftChip, ShiftForm, StaffActive, StaffForm } from "@/components/panel/OpsTools";
import { staffList, shiftsBetween, attendanceOf, weekStart, weekday, ATTENDANCE } from "@/lib/panel/operations";
import { addDays, isDay } from "@/lib/panel/cash";
import { cn, today } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** «الموظفون والمناوبات» (after spir-lab-manager): the staff, the week's shifts (with whoever covers
 *  one), and the day's attendance — check in / out, late, absent, on leave. */
export default async function StaffPage(props: { searchParams: Promise<{ d?: string }> }) {
  const sp = await props.searchParams;
  const now = today();
  const day = isDay(sp.d) ? sp.d! : now;
  const from = weekStart(day), to = addDays(from, 6);
  const [staff, shifts, att] = await Promise.all([staffList(), shiftsBetween(from, to), attendanceOf(day, day)]);
  const active = staff.filter((s) => s.is_active);
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const rec = (id: string) => att.find((a) => a.staff_id === id) ?? null;
  const onShift = new Set(shifts.filter((s) => s.day === day).flatMap((s) => [s.substitute_id ?? s.staff_id]));
  const present = att.filter((a) => a.status === "present" || a.status === "late").length;
  return (
    <div data-testid="staff">
      <PageHeader title="الموظفون والمناوبات" subtitle="الموظفون، ومناوبات الأسبوع مع البديل، وحضور اليوم وانصرافه" action={<div className="no-print"><PrintButton /></div>} />
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <StatTile label="الموظفون" value={String(active.length)} icon={<UsersRound className="size-5" />} />
        <StatTile label={`الحضور (${day})`} value={<span data-testid="staff-present">{present}</span>} tone="brand" icon={<Clock className="size-5" />} hint={`${onShift.size} في مناوبة`} />
        <StatTile label="غائب / إجازة" value={String(att.filter((a) => a.status === "absent" || a.status === "leave").length)} tone="warn" icon={<UserX className="size-5" />} />
      </div>
      <Card className="no-print mb-4"><StaffForm /></Card>

      <Card className="data-table mb-4 p-0">
        <div className="flex items-center gap-2 px-4 pt-3"><span className="font-semibold">حضور يوم</span><span className="tabular-nums" dir="ltr">{day}</span><span className="text-xs text-muted">{weekday(day)}</span></div>
        <table className="text-sm" data-testid="attendance">
          <thead><tr><th>الموظف</th><th>العمل</th><th>المناوبة</th><th>الحالة</th><th>حضور</th><th>انصراف</th><th className="no-print" /></tr></thead>
          <tbody>
            {active.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-muted">أضف الموظفين أعلاه</td></tr>}
            {active.map((s) => {
              const r = rec(s.id);
              const sh = shifts.find((x) => x.day === day && (x.substitute_id ?? x.staff_id) === s.id);
              return (
                <tr key={s.id} data-staff={s.name}>
                  <td className="font-medium">{s.name}{s.phone && <div className="text-[11px] text-muted" dir="ltr">{s.phone}</div>}</td>
                  <td className="text-xs">{s.job ?? "—"}</td>
                  <td className="text-xs tabular-nums" dir="ltr">{sh ? `${sh.start_time}–${sh.end_time}` : "—"}</td>
                  <td data-testid="att-status">{r ? <Badge tone={r.status === "present" ? "brand" : r.status === "late" ? "warn" : r.status === "absent" ? "danger" : "info"}>{ATTENDANCE[r.status]}</Badge> : <span className="text-xs text-muted">—</span>}</td>
                  <td className="tabular-nums">{r?.check_in ?? "—"}</td>
                  <td className="tabular-nums">{r?.check_out ?? "—"}</td>
                  <td className="no-print"><AttendanceButtons staffId={s.id} day={day} rec={r} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold">مناوبات الأسبوع</h2>
        <div className="no-print ms-auto flex items-center gap-1">
          <Link href={`/staff?d=${addDays(day, -7)}`} className="grid size-8 place-items-center rounded-lg border border-line bg-surface" aria-label="الأسبوع السابق"><ChevronRight className="size-4" /></Link>
          <span className="px-1 text-sm tabular-nums" dir="ltr">{from} → {to}</span>
          <Link href={`/staff?d=${addDays(day, 7)}`} className="grid size-8 place-items-center rounded-lg border border-line bg-surface" aria-label="الأسبوع التالي"><ChevronLeft className="size-4" /></Link>
        </div>
      </div>
      <Card className="no-print mb-3"><ShiftForm staff={active} day={day} /></Card>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[56rem] text-sm" data-testid="shifts-week">
          <thead><tr className="border-b border-line text-xs text-muted"><th className="px-3 py-2 text-right">الموظف</th>
            {days.map((d) => <th key={d} className={cn("px-2 py-2 text-right font-medium", d === day && "text-brand-dark")}><Link href={`/staff?d=${d}`} className="hover:underline">{weekday(d)} <span dir="ltr" className="tabular-nums">{d.slice(5)}</span></Link></th>)}</tr></thead>
          <tbody>
            {staff.map((s) => (
              <tr key={s.id} data-staff={s.name} className={cn("border-b border-line align-top last:border-0", !s.is_active && "opacity-50")}>
                <td className="px-3 py-2 font-medium">{s.name}<div className="no-print mt-1"><StaffActive id={s.id} active={s.is_active} /></div></td>
                {days.map((d) => (
                  <td key={d} className="px-1.5 py-1.5">
                    {shifts.filter((x) => x.staff_id === s.id && x.day === d).map((x) => (
                      <div key={x.id}>
                        <ShiftChip id={x.id} start={x.start_time} end={x.end_time} subId={x.substitute_id} staff={active.filter((o) => o.id !== s.id)} />
                        {x.sub_name && <div className="hidden text-[10px] print:block">بديل: {x.sub_name}</div>}
                      </div>
                    ))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
