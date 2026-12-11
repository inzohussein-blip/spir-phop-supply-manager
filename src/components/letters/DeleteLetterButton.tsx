"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";

export function DeleteLetterButton({ id, remove, listHref }: { id: string; remove: (id: string) => Promise<void>; listHref: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!confirm("حذف كتاب التخويل؟")) return;
        start(async () => {
          await remove(id);
          router.push(listHref);
        });
      }}
      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3.5 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
    >
      <Trash2 className="size-4" /> حذف
    </button>
  );
}
