"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, Copy } from "lucide-react";
import { cancelLetter, reissueLetter } from "@/app/actions/letters";

const btn = "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold hover:bg-canvas disabled:opacity-60";

/** The admin panel letter's «إصدار جديد» and «إلغاء». */
export function LetterStateTools({ id, cancelled }: { id: string; cancelled: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" disabled={pending} className={btn} data-testid="letter-reissue"
        onClick={() => start(async () => { const r = await reissueLetter(id); if (r.ok && r.id) router.push(`/authorizations/${r.id}`); })}>
        <Copy className="size-4" /> إصدار جديد
      </button>
      {!cancelled && (
        <button type="button" disabled={pending} className={btn} data-testid="letter-cancel"
          onClick={() => { if (confirm("إلغاء الكتاب؟ يبقى في السجل ويُطبع عليه «ملغى».")) start(async () => { await cancelLetter(id); router.refresh(); }); }}>
          <Ban className="size-4" /> إلغاء
        </button>
      )}
    </>
  );
}
