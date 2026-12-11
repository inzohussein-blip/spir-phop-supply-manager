"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Button, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { getLetters } from "@/lib/supply/letters";
import { letterState, LETTER_STATE_LABEL } from "@/components/docs/LetterDoc";
import { useLocal } from "@/lib/supply/useLocal";
import { todayYmd } from "@/lib/local/util";
import { FileSignature, Plus, Search } from "lucide-react";

const TONE = { valid: "bg-teal-50 text-brand-dark", expired: "bg-amber-50 text-amber-800", cancelled: "bg-red-50 text-red-700" } as const;

export default function LettersList() {
  const [rows] = useLocal(getLetters);
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"all" | "valid" | "expired" | "cancelled">("all");
  const today = todayYmd();
  const shown = useMemo(() => {
    const t = q.trim();
    return (rows ?? []).filter((r) => (only === "all" || letterState(r, today) === only) && (!t || [r.letter_no, r.recipient, r.authorized_name, r.destination, r.plate].some((x) => (x ?? "").includes(t))));
  }, [rows, q, only, today]);
  if (!rows) return null;
  return (
    <div className="max-w-5xl">
      <PageHeader
        title="كتب التخويل"
        subtitle="كتاب رسمي بشعار شركتك: من يستلم أو ينقل، ماذا، من أين وإلى أين، وحتى متى — مع رمز للتحقق"
        action={<Button href="/station/letters/new"><Plus className="size-4" /> كتاب تخويل جديد</Button>}
      />
      {rows.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3">
            <Search className="size-4 text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالعدد أو الجهة أو الاسم أو اللوحة…" aria-label="بحث الكتب" className="w-full bg-transparent py-2 text-sm outline-none" />
          </div>
          {(["all", "valid", "expired", "cancelled"] as const).map((k) => (
            <button key={k} onClick={() => setOnly(k)} className={`rounded-full px-3 py-1 text-sm ${only === k ? "bg-brand text-white" : "border border-line hover:bg-canvas"}`}>{k === "all" ? "الكل" : LETTER_STATE_LABEL[k]}</button>
          ))}
        </div>
      )}
      <Card className="data-table p-0">
        {rows.length === 0 ? (
          <EmptyState icon={<FileSignature className="size-6" />} title="لا توجد كتب تخويل" action={<Button href="/station/letters/new">إنشاء أول كتاب</Button>} />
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
              {shown.map((r) => {
                const st = letterState(r, today);
                return (
                  <tr key={r.id} data-letter={r.letter_no} className="border-b border-line last:border-0">
                    <td className="px-4 py-3"><Link href={`/station/letters/view/${r.id}`} className="font-semibold text-brand-dark hover:underline">{r.letter_no}</Link></td>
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
