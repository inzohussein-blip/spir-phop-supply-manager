import type { AppSettings } from "@/lib/settings-shared";
import { money, CURRENCY } from "@/lib/utils";
import { DocSheet, SignatureBlock, th, td } from "./DocSheet";

export interface ReportTotals {
  sales_count: number;
  kits: number;
  free_kits: number;
  gross: number;
  discount: number;
  free_value: number;
  net: number;
  cost: number;
  profit: number;
  /** Value of items given back in the period (already taken off net and profit). */
  returns?: number;
}

export interface ReportRow {
  key: string;
  label: string;
  sub?: string;
  sales_count?: number;
  gross: number;
  discount: number;
  free_value: number;
  net: number;
  profit: number;
  returns?: number;
}

export interface ReportData {
  from: string;
  to: string;
  labLabel: string;
  totals: ReportTotals;
  byLab: ReportRow[];
  sales: ReportRow[];
  /** Free items kept out of the sales and the discounts (their value shown apart, for the record). */
  freeOut?: boolean;
}

/** The financial statement: totals sold, discounts given, free items, net profit. */
/** What the report shows (the accounts station's settings): cost and profit, the tables. */
export interface ReportOptions { showProfit?: boolean; showByLab?: boolean; showDetails?: boolean }

export function ReportDoc({ s, data, o = {} }: { s: AppSettings; data: ReportData; o?: ReportOptions }) {
  const t = data.totals;
  const profit = o.showProfit !== false;
  const tiles: [string, number, string?][] = [
    ["إجمالي المبيعات", t.gross],
    ["إجمالي الخصومات", t.discount, "#b45309"],
    [data.freeOut ? `المجاني (${t.free_kits} كت — خارج الإجمالي)` : "قيمة المواد المجانية", t.free_value, "#15803d"],
    ...(t.returns ? ([["المرتجعات", t.returns, "#b91c1c"]] as [string, number, string][]) : []),
    ["صافي المبيعات", t.net],
    ...(profit ? ([["الكلفة", t.cost, "#6b7280"], ["صافي الأرباح", t.profit, t.profit < 0 ? "#b91c1c" : s.primaryColor]] as [string, number, string][]) : []),
  ];
  const head = { background: s.primaryColor, color: "#fff" };
  const table = (title: string, rows: ReportRow[], first: string, withCount: boolean) => (
    <div style={{ marginTop: 18 }}>
      <div style={{ fontWeight: 800, color: s.primaryColor, marginBottom: 6 }}>{title}</div>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.93em" }}>
        <thead>
          <tr style={head}>
            <th style={th}>{first}</th>
            {withCount && <th style={{ ...th, textAlign: "center" }}>الفواتير</th>}
            <th style={th}>المبيعات</th>
            <th style={th}>الخصم</th>
            <th style={th}>{data.freeOut ? "المجاني (بسعره)" : "المجاني"}</th>
            <th style={th}>الصافي</th>
            {profit && <th style={th}>الربح</th>}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td style={{ ...td, textAlign: "center", color: "#6b7280" }} colSpan={(withCount ? 7 : 6) - (profit ? 0 : 1)}>
                لا توجد مبيعات في هذه الفترة
              </td>
            </tr>
          )}
          {rows.map((r, i) => (
            <tr key={r.key} style={{ background: i % 2 ? "#f9fafb" : "#fff" }}>
              <td style={{ ...td, fontWeight: 600 }}>
                {r.label}
                {r.sub && <div style={{ fontWeight: 400, color: "#6b7280", fontSize: "0.9em" }}>{r.sub}</div>}
              </td>
              {withCount && <td style={{ ...td, textAlign: "center" }}>{r.sales_count}</td>}
              <td style={td}>{money(r.gross)}</td>
              <td style={td}>{money(r.discount)}</td>
              <td style={td}>{money(r.free_value)}</td>
              <td style={{ ...td, fontWeight: 700 }}>{money(r.net)}</td>
              {profit && <td style={{ ...td, fontWeight: 700, color: r.profit < 0 ? "#b91c1c" : undefined }}>{money(r.profit)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <DocSheet
      s={s}
      title={s.reportTitle}
      meta={[
        ["الفترة", `${data.from || "البداية"} ← ${data.to || "اليوم"}`],
        ["المختبر", data.labLabel],
        ["عدد الفواتير", String(t.sales_count)],
        ["الكتات المبيوعة", `${t.kits} (منها ${t.free_kits} مجاني)`],
      ]}
    >
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
        {tiles.map(([label, v, color]) => (
          <div key={label} style={{ border: "1px solid #e5e7eb", borderRadius: 10, padding: "8px 12px" }}>
            <div style={{ color: "#6b7280", fontSize: "0.9em" }}>{label}</div>
            <div style={{ fontWeight: 800, fontSize: "1.25em", color: color ?? "#111827" }}>
              {money(v)} <span style={{ fontSize: "0.7em", fontWeight: 500 }}>{CURRENCY}</span>
            </div>
          </div>
        ))}
      </div>
      {o.showByLab !== false && table("حسب المختبر", data.byLab, "المختبر", true)}
      {o.showDetails !== false && table("تفاصيل الفواتير", data.sales, "الفاتورة", false)}
      <SignatureBlock s={s} />
    </DocSheet>
  );
}
