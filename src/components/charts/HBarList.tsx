/**
 * Horizontal single-series bars (magnitude) for long category names (devices,
 * labs). Server-renderable HTML; the value is printed in ink beside each bar and
 * the whole row carries a native tooltip. One series → no legend (the card title
 * names it).
 */
type Datum = { label: string; sub?: string; value: number };

export function HBarList({
  data,
  format = (v) => String(Math.round(v)),
  empty = "لا توجد بيانات",
  color = "var(--color-brand)",
}: {
  data: Datum[];
  format?: (v: number) => string;
  empty?: string;
  color?: string;
}) {
  if (!data.length) return <p className="py-8 text-center text-sm text-muted">{empty}</p>;
  const max = Math.max(1, ...data.map((d) => Math.abs(d.value)));
  return (
    <ul className="flex flex-col gap-2.5" role="list">
      {data.map((d) => (
        <li key={d.label + (d.sub ?? "")} title={`${d.label}: ${format(d.value)}`} className="group">
          <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
            <span className="min-w-0 truncate font-medium" dir="auto">
              {d.label}
              {d.sub && <span className="ms-1.5 text-xs font-normal text-muted">{d.sub}</span>}
            </span>
            <span className="shrink-0 font-semibold tabular-nums">{format(d.value)}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-canvas">
            <div
              className="h-full rounded-full transition-opacity group-hover:opacity-80"
              style={{ width: `${Math.max(2, (Math.abs(d.value) / max) * 100)}%`, background: d.value < 0 ? "#dc2626" : color }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
