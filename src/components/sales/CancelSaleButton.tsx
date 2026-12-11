"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban } from "lucide-react";

export function CancelSaleButton({ id, cancel, onDone, note }: { id: string; cancel: (id: string) => Promise<{ ok: boolean; error?: string }>; onDone?: () => void; note?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!confirm(`إلغاء الفاتورة؟ ترجع منتجاتها إلى المخزن ولا تُحسب في التقارير.${note ? `\n\n${note}` : ""}`)) return;
        start(async () => {
          const r = await cancel(id);
          if (r.ok) toast.success("أُلغيت الفاتورة");
          else if (r.error) toast.error(r.error);
          if (onDone) onDone();
          else router.refresh();
        });
      }}
      className="no-print inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3.5 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
    >
      <Ban className="size-4" /> إلغاء الفاتورة
    </button>
  );
}
