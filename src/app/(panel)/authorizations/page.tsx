import Link from "next/link";
import { Button, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { FileSignature, Plus, Search } from "lucide-react";
import { panelLetters } from "@/lib/panel/letters";
import { letterState, LETTER_STATE_LABEL } from "@/components/docs/LetterDoc";
import { today } from "@/lib/utils";

export const dynamic = "force-dynamic";

const TONE = { valid: "bg-teal-50 text-brand-dark", expired: "bg-amber-50 text-amber-800", cancelled: "bg-red-50 text-red-700" } as const;
const FILTERS = [["all", "الكل"], ["valid", "ساري"], ["expired", "منتهي"], ["cancelled", "ملغى"]] as const;

export default async function LettersPage({ searchParams }: { searchParams: Promise<{ q?: string; state?: string }> }) {
  const sp = await searchParams;
  const q = String(sp.q ?? "").trim().slice(0, 80);
  const only = FILTERS.some(([k]) => k === sp.state) ? sp.state! : "all";
  const day = today();
  const rows = (await panelLetters()).filter((r) => (only === "all" || letterState(r, day) === only) && (!q || [r.letter_no, r.recipient, r.authorized_name, r.destination, r.plate].some((x) => (x ?? "").includes(q))));
  return (
    <div className="max-w-5xl">
      <PageHeader
        title="كتب التخويل"
        subtitle="كتاب رسمي بشعار شركتك: من يستلم أو ينقل، ماذا، من أين وإلى أين، وحتى متى — مع رمز للتحقق"
        action={<Button href="/authorizations/new"><Plus className="size-4" /> كتاب تخويل جديد</Button>}
      />
      <form className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3">
          <Search className="size-4 text-muted" />
          <input name="q" defaultValue={q} placeholder="بحث بالعدد أو الجهة أو الاسم أو اللوحة…" aria-label="بحث الكتب" className="w-full bg-transparent py-2 text-sm outline-none" />
          {only !== "all" && <input type="hidden" name="state" value={only} />}
        </div>
        {FILTERS.map(([k, label]) => (
          <Link key={k} href={`/authorizations?state=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className={`rounded-full px-3 py-1 text-sm ${only === k ? "bg-brand text-white" : "border border-line hover:bg-canvas"}`}>{label}</Link>
        ))}
      </form>
      <Card className="data-table p-0">
        {rows.length === 0 ? (
          <EmptyState icon={<FileSignature className="size-6" />} title="لا توجد كتب تخويل" action={<Button href="/authorizations/new">إنشاء كتاب</Button>} />
        ) : (
          <table className="text-sm" data-testid="letters-list">
            <thead className="border-b border-line text-right text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">العدد</th>
                <th className="px-4 py-3 font-medium">التاريخ</th>
                <th className="px-4 py-3 font-medium">الجهة</th>
                <th className="px-4 py-3 font-medium">المخوَّل</th>
                <th className="px-4 py-3 font-medium">الطريق</th>
                <th className="px-4 py-3 font-medium">الحالة</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const st = letterState(r, day);
                return (
                  <tr key={r.id} data-letter={r.letter_no} className="border-b border-line last:border-0">
                    <td className="px-4 py-3"><Link href={`/authorizations/${r.id}`} className="font-semibold text-brand-dark hover:underline">{r.letter_no}</Link></td>
                    <td className="px-4 py-3 text-muted">{r.letter_date}{r.valid_to && <div className="text-[11px]">لغاية {r.valid_to}</div>}</td>
                    <td className="px-4 py-3">{r.recipient}</td>
                    <td className="px-4 py-3">{r.authorized_name}</td>
                    <td className="px-4 py-3 text-xs text-muted">{r.from_gov && r.to_gov ? `${r.from_gov} ← ${r.to_gov}` : r.destination ?? "—"}</td>
                    <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[st]}`} data-testid="letter-state">{LETTER_STATE_LABEL[st]}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
