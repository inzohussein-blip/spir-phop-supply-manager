import type { ReactNode } from "react";
import type { AppSettings } from "@/lib/settings-shared";
import { money, CURRENCY } from "@/lib/utils";
import { DocSheet, SignatureBlock, th, td, type PrintExtras } from "./DocSheet";

export interface TableCol { key: string; label: string; money?: boolean; align?: "center" | "start"; width?: number }
export type TableRow = Record<string, ReactNode> & { _strong?: boolean; _tone?: "red" | "green" };

/**
 * A letterheaded A4 document made of a table: the lab's statement, a payment receipt, a return
 * note, a purchase order, a stocktake sheet… Money columns are formatted, and totals rows at the
 * bottom (label → amount) close it.
 */
export function TableDoc({
  s, title, meta, cols, rows, totals, notes, signLeft, x, children, id,
}: {
  s: AppSettings; title: string; meta?: [string, ReactNode][]; cols: TableCol[]; rows: TableRow[];
  totals?: [string, number, "strong"?][]; notes?: string | null; signLeft?: ReactNode; x?: PrintExtras; children?: ReactNode; id?: string;
}) {
  const head = x?.headerFilled === false ? { background: "#f3f4f6", color: s.primaryColor } : { background: s.primaryColor, color: "#fff" };
  return (
    <DocSheet s={s} title={title} meta={meta} x={x} id={id}>
      {children}
      {cols.length > 0 && (
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={head}>
              {cols.map((c) => <th key={c.key} style={{ ...th, width: c.width, textAlign: c.align === "center" ? "center" : "right" }}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={cols.length} style={{ ...td, textAlign: "center", color: "#6b7280" }}>لا توجد حركات</td></tr>
            )}
            {rows.map((r, i) => (
              <tr key={i} style={{ background: i % 2 ? "#f9fafb" : "#fff", fontWeight: r._strong ? 700 : undefined, color: r._tone === "red" ? "#b91c1c" : r._tone === "green" ? "#15803d" : undefined }}>
                {cols.map((c) => {
                  const v = r[c.key];
                  return (
                    <td key={c.key} style={{ ...td, textAlign: c.align === "center" ? "center" : "right", fontVariantNumeric: c.money ? "tabular-nums" : undefined }}>
                      {c.money && typeof v === "number" ? (v ? money(v) : "—") : v ?? ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {(totals?.length || notes) && (
        <div style={{ display: "flex", justifyContent: "space-between", gap: 24, marginTop: 16, alignItems: "flex-start" }}>
          <div style={{ flex: 1, whiteSpace: "pre-line", color: "#4b5563" }}>{notes}</div>
          {totals && totals.length > 0 && (
            <div style={{ minWidth: 280, border: "1px solid #e5e7eb", borderRadius: 10, overflow: "hidden" }}>
              {totals.map(([label, v, strong]) => (
                <div key={label} style={{ display: "flex", justifyContent: "space-between", padding: "5px 12px", fontWeight: strong ? 800 : 500, borderTop: strong ? `2px solid ${s.primaryColor}` : undefined, color: strong ? s.primaryColor : undefined }}>
                  <span>{label}</span>
                  <span style={{ fontVariantNumeric: "tabular-nums" }}>{money(v)} {CURRENCY}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <SignatureBlock s={s} left={signLeft} />
    </DocSheet>
  );
}
