"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { useRouteId } from "@/lib/local/useRouteId";
import { LetterDoc, letterState, LETTER_STATE_LABEL } from "@/components/docs/LetterDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { DeleteLetterButton } from "@/components/letters/DeleteLetterButton";
import { Button, EmptyState } from "@/components/ui/primitives";
import { cancelLetter, deleteLetter, getLetter, getLetterSettings, letterSheetSettings, reissueLetter } from "@/lib/supply/letters";
import { fillTemplate } from "@/lib/settings-shared";
import { useLocal } from "@/lib/supply/useLocal";
import { todayYmd } from "@/lib/local/util";
import { ArrowRight, Ban, Copy, Pencil } from "lucide-react";

export default function LetterView() {
  const id = useRouteId();
  const router = useRouter();
  const read = useCallback(() => ({ letter: id ? getLetter(id) : undefined, s: letterSheetSettings(), qr: getLetterSettings().qr }), [id]);
  const [v, reload] = useLocal(read);
  if (!v || v.letter === undefined) return null;
  if (!v.letter) return <EmptyState title="الكتاب غير موجود" action={<Button href="/station/letters">كتب التخويل</Button>} />;
  const { letter, s } = v;
  const st = letterState(letter, todayYmd());
  const doc = `${s.letterTitle} رقم ${letter.letter_no}`;
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button href="/station/letters" variant="ghost"><ArrowRight className="size-4" /> الكتب</Button>
          <h1 className="text-xl font-bold">{doc}</h1>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${st === "valid" ? "bg-teal-50 text-brand-dark" : st === "expired" ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700"}`} data-testid="letter-view-state">{LETTER_STATE_LABEL[st]}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <DocActions
            fileName={`authorization-${letter.letter_no.replace(/[^\w-]+/g, "-")}`}
            countryCode={s.countryCode}
            message={fillTemplate(s.shareMessage, { document: doc, company: s.companyName, lab: letter.recipient })}
          />
          {st !== "cancelled" && <Button href={`/station/letters/new?edit=${letter.id}`} variant="ghost"><Pencil className="size-4" /> تعديل</Button>}
          <Button variant="ghost" data-testid="letter-reissue" onClick={() => { const nid = reissueLetter(letter.id); if (nid) router.push(`/station/letters/view/${nid}`); }}><Copy className="size-4" /> إصدار جديد</Button>
          {st !== "cancelled" && (
            <Button variant="ghost" data-testid="letter-cancel" onClick={() => { if (confirm("إلغاء الكتاب؟ يبقى في السجل ويُطبع عليه «ملغى».")) { cancelLetter(letter.id); reload(); } }}><Ban className="size-4" /> إلغاء</Button>
          )}
          <DeleteLetterButton id={letter.id} remove={deleteLetter} listHref="/station/letters" />
        </div>
      </div>
      {st === "expired" && <p className="no-print mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">انتهت مدة هذا الكتاب في {letter.valid_to} — «إصدار جديد» يصدر نسخة بعدد وتاريخ جديدين.</p>}
      <DocFrame>
        <LetterDoc s={s} letter={letter} qr={v.qr} />
      </DocFrame>
    </div>
  );
}
