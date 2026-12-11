import type { Metadata } from "next";
import { ShieldCheck, ShieldX, ShieldAlert } from "lucide-react";
import { mainQuery } from "@/lib/db";
import { labTx, targetForCode } from "@/lib/db/lab";
import { readToken } from "@/lib/panel/verify";
import { money, today, CURRENCY } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "التحقق من مستند", robots: { index: false, follow: false } };

type Row = Record<string, unknown>;
/** Read in the company's own place (its section or database), or the site's own without a code. */
async function read(lid: string, sql: string, params: unknown[]): Promise<Row[]> {
  if (!lid) return mainQuery<Row>(sql, params);
  const t = await targetForCode(lid);
  return labTx(t, async (c) => (await c.query(sql, params)).rows);
}

/** «التحقق من مستند»: what a phone opens from an invoice's or a letter's QR code — public, and
 *  showing only what the paper itself shows (number, date, to whom, amount or validity, state). */
export default async function VerifyPage(props: { params: Promise<{ token: string }> }) {
  const tok = readToken((await props.params).token);
  let company = "";
  let doc: { title: string; state: "ok" | "warn" | "bad"; stateLabel: string; rows: [string, string][] } | null = null;
  if (tok) {
    try {
      const set = await read(tok.lid, `select value from lab_settings where key = 'settings'`, []).catch(() => []);
      try { company = String(JSON.parse(String(set[0]?.value ?? "{}")).companyName ?? ""); } catch { /* none */ }
      if (tok.k === "s") {
        const [s] = await read(tok.lid, `select sale_no, sale_date::text as d, lab_name, net_total::float as net, status from sales where id = $1`, [tok.id]);
        if (s) doc = {
          title: `فاتورة رقم ${s.sale_no}`,
          state: s.status === "done" ? "ok" : "bad",
          stateLabel: s.status === "done" ? "فاتورة صحيحة وسارية" : s.status === "cancelled" ? "فاتورة ملغاة" : "فاتورة محذوفة",
          rows: [["التاريخ", String(s.d)], ["إلى", String(s.lab_name)], ["الصافي", `${money(Number(s.net))} ${CURRENCY}`]],
        };
      } else {
        const [l] = await read(tok.lid, `select letter_no, letter_date::text as d, authorized_name, recipient, valid_to::text as vt, status from authorization_letters where id = $1`, [tok.id]);
        if (l) {
          const st = l.status === "cancelled" ? "cancelled" : l.vt && String(l.vt) < today() ? "expired" : "valid";
          doc = {
            title: `كتاب تخويل رقم ${l.letter_no}`,
            state: st === "valid" ? "ok" : st === "expired" ? "warn" : "bad",
            stateLabel: st === "valid" ? "كتاب صحيح وساري" : st === "expired" ? "كتاب صحيح لكنه منتهي الصلاحية" : "كتاب ملغى",
            rows: [["التاريخ", String(l.d)], ["المخوَّل", String(l.authorized_name)], ["الجهة", String(l.recipient)], ...(l.vt ? [["يسري لغاية", String(l.vt)] as [string, string]] : [])],
          };
        }
      }
    } catch { /* treated as not found */ }
  }
  const tone = !doc ? "border-red-200 bg-red-50 text-red-700" : doc.state === "ok" ? "border-teal-200 bg-teal-50 text-teal-800" : doc.state === "warn" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-red-200 bg-red-50 text-red-700";
  const Icon = !doc || doc.state === "bad" ? ShieldX : doc.state === "warn" ? ShieldAlert : ShieldCheck;
  return (
    <main dir="rtl" className="grid min-h-dvh place-items-center bg-canvas px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-sm" data-testid="verify">
        <div className={`mb-5 flex items-center gap-3 rounded-xl border px-4 py-3 ${tone}`} data-testid="verify-state" data-state={doc?.state ?? "none"}>
          <Icon className="size-8 shrink-0" />
          <div><div className="text-lg font-bold">{doc ? doc.stateLabel : "مستند غير معروف"}</div>
            {!doc && <div className="text-sm">الرمز غير صحيح أو المستند غير موجود — لا تعتمد هذا المستند.</div>}</div>
        </div>
        {doc && (
          <>
            <h1 className="mb-1 text-xl font-bold" data-testid="verify-title">{doc.title}</h1>
            {company && <p className="mb-4 text-sm text-muted">صادر عن {company}</p>}
            <dl className="divide-y divide-line text-sm">
              {doc.rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}
            </dl>
          </>
        )}
        <p className="mt-6 text-center text-[11px] text-muted">تحقّق تلقائي من سجلات الشركة · {today()}</p>
      </div>
    </main>
  );
}
