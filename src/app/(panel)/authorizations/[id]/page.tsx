import { notFound } from "next/navigation";
import { getSettings } from "@/lib/settings";
import { fillTemplate } from "@/lib/settings-shared";
import { LetterDoc, letterState, LETTER_STATE_LABEL } from "@/components/docs/LetterDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { Button } from "@/components/ui/primitives";
import { DeleteLetterButton } from "@/components/letters/DeleteLetterButton";
import { LetterStateTools } from "@/components/letters/LetterStateTools";
import { ArrowRight, Pencil } from "lucide-react";
import { deleteLetter } from "@/app/actions/letters";
import { panelLetter } from "@/lib/panel/letters";
import { getPanelPrefs } from "@/lib/panel/prefs";
import { today } from "@/lib/utils";
import { verifyUrl } from "@/lib/panel/verify";

export const dynamic = "force-dynamic";

export default async function LetterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const letter = await panelLetter(id);
  if (!letter) notFound();
  const [s, prefs] = await Promise.all([getSettings(), getPanelPrefs()]);
  const st = letterState(letter, today());
  const doc = `${s.letterTitle} رقم ${letter.letter_no}`;
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button href="/authorizations" variant="ghost"><ArrowRight className="size-4" /> الكتب</Button>
          <h1 className="text-xl font-bold">{doc}</h1>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${st === "valid" ? "bg-teal-50 text-brand-dark" : st === "expired" ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700"}`} data-testid="letter-view-state">{LETTER_STATE_LABEL[st]}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <DocActions
            fileName={`authorization-${letter.letter_no.replace(/[^\w-]+/g, "-")}`}
            countryCode={s.countryCode}
            message={fillTemplate(s.shareMessage, { document: doc, company: s.companyName, lab: letter.recipient })}
          />
          {st !== "cancelled" && <Button href={`/authorizations/new?edit=${letter.id}`} variant="ghost"><Pencil className="size-4" /> تعديل</Button>}
          <LetterStateTools id={letter.id} cancelled={st === "cancelled"} />
          <DeleteLetterButton id={letter.id} remove={deleteLetter} listHref="/authorizations" />
        </div>
      </div>
      {st === "expired" && <p className="no-print mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">انتهت مدة هذا الكتاب في {letter.valid_to} — «إصدار جديد» يصدر نسخة بعدد وتاريخ جديدين.</p>}
      <DocFrame>
        <LetterDoc s={s} letter={letter} qr={prefs.letterQr} qrUrl={await verifyUrl("l", letter.id)} />
      </DocFrame>
    </div>
  );
}
