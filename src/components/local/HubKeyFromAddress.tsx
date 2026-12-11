"use client";

import { useEffect } from "react";

/** The local copy's start window opens this computer's browser with its network key in the address
 *  (`#hub=…`, after the #: never sent anywhere): kept here, sync switched on, the address cleaned.
 *  Only on the computer itself (localhost) — a phone joins from «مزامنة الموبايل». */
export function HubKeyFromAddress() {
  useEffect(() => {
    const take = () => {
      const k = new URLSearchParams(location.hash.slice(1)).get("hub");
      if (!k) return;
      history.replaceState(null, "", location.pathname + location.search);
      if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(location.hostname)) return;
      void (async () => {
        const m = await import("@/lib/sync/client");
        const { companySyncOn } = await import("@/lib/sync/protocol");
        if (m.hubKey() !== k) await m.setHubKey(k);
        if (!companySyncOn()) await m.setCompanySync(true);
      })();
    };
    take();
    // Also when only the part after # changes (the same page opened again with the key).
    window.addEventListener("hashchange", take);
    return () => window.removeEventListener("hashchange", take);
  }, []);
  return null;
}
