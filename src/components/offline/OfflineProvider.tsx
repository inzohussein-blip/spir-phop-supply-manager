"use client";

import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { createSale, type SaleInput } from "@/app/actions/sales";
import { saveLab } from "@/app/actions/labs";
import {
  enqueue,
  getOutbox,
  remove,
  subscribe,
  toFormData,
  type OutboxItem,
  type OutboxFields,
} from "@/lib/offline/outbox";

interface OfflineCtx {
  online: boolean;
  pending: OutboxItem[];
  syncing: boolean;
  /** Save a sale online (returns its id) or queue it offline (auto-synced on reconnect). */
  submitSale: (input: SaleInput, label: string) => Promise<{ status: "synced"; id: string } | { status: "queued" } | { status: "error"; error: string }>;
  /** Save a lab now if online, else queue it. */
  submitLab: (fields: OutboxFields, label: string) => Promise<"synced" | "queued">;
  flush: () => Promise<void>;
}

const Ctx = createContext<OfflineCtx | null>(null);

async function replay(item: OutboxItem): Promise<void> {
  if (item.kind === "sale") {
    const r = await createSale(JSON.parse(String(item.fields.payload)) as SaleInput);
    // A sale the server refuses (e.g. the stock ran out meanwhile) stays queued, shown in the list.
    if (!r.ok) throw new Error(r.error ?? "refused");
  } else if (item.kind === "lab") await saveLab(toFormData(item.fields));
}

export function OfflineProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState<OutboxItem[]>([]);
  const [syncing, setSyncing] = useState(false);
  const flushing = useRef(false);

  const flush = useCallback(async () => {
    if (flushing.current) return;
    const items = getOutbox();
    if (items.length === 0 || !navigator.onLine) return;
    flushing.current = true;
    setSyncing(true);
    try {
      for (const item of items) {
        try {
          await replay(item);
          remove(item.id);
        } catch {
          // keep this item and try the rest; it retries on the next flush
        }
      }
      router.refresh();
    } finally {
      flushing.current = false;
      setSyncing(false);
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data (browser storage, address bar, media) is read once the page is on screen, never while rendering on the server
    setOnline(navigator.onLine);
    setPending(getOutbox());
    const unsub = subscribe(setPending);
    const goOnline = () => {
      setOnline(true);
      flush();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    if (navigator.onLine) flush();

    // Register the PWA service worker (offline app shell).
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    return () => {
      unsub();
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, [flush]);

  const submitSale = useCallback(
    async (input: SaleInput, label: string) => {
      if (navigator.onLine) {
        try {
          const r = await createSale(input);
          if (r.ok && r.id) return { status: "synced" as const, id: r.id };
          return { status: "error" as const, error: r.error ?? "تعذّر الحفظ" };
        } catch {
          /* no answer from the server: fall through to queue */
        }
      }
      enqueue("sale", { payload: JSON.stringify(input) }, label);
      return { status: "queued" as const };
    },
    []
  );

  const submitLab = useCallback(
    async (fields: OutboxFields, label: string): Promise<"synced" | "queued"> => {
      if (navigator.onLine) {
        try {
          const r = await saveLab(toFormData(fields));
          if (r.ok) {
            router.refresh();
            return "synced";
          }
        } catch {
          /* fall through to queue */
        }
      }
      enqueue("lab", fields, label);
      return "queued";
    },
    [router]
  );

  return (
    <Ctx.Provider value={{ online, pending, syncing, submitSale, submitLab, flush }}>
      {children}
    </Ctx.Provider>
  );
}

export function useOffline(): OfflineCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useOffline must be used within OfflineProvider");
  return c;
}
