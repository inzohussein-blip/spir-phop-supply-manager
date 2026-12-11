"use client";

import { useState } from "react";
import { getPrefs, savePrefs } from "@/lib/supply/prefs";
import { Toggle } from "@/components/local/SettingsParts";

/** «الخصوصية»: whether the sales station shows «المنتجات والأسعار» (off by default — the prices stay here). */
export function PrivacyPrefs() {
  const [p, setP] = useState(getPrefs);
  const [msg, setMsg] = useState("");
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]" data-testid="privacy-prefs">
      <div className="mb-1 text-sm font-semibold">الخصوصية</div>
      <p className="mb-3 text-xs text-muted">المنتجات وأسعار الشراء والبيع والكميات تُدار هنا. محطة البيع تبيع بالأسعار دون أن تفتح نافذتها إلا إذا سمحت بذلك.</p>
      <Toggle checked={p.stationItems} onChange={(v) => { savePrefs({ stationItems: v }); setP(getPrefs()); setMsg("حُفظ."); }}
        label="إظهار «المنتجات والأسعار» في محطة البيع" desc="عند الإيقاف (الافتراضي) تختفي قائمة المنتجات بأسعارها وكمياتها من محطة البيع، ويبقى تبويبا «الأقسام» و«الأسعار الخاصة والعروض»" testid="pref-station-items" />
      {msg && <p className="mt-2 text-xs text-brand-dark" role="status">{msg}</p>}
    </div>
  );
}
