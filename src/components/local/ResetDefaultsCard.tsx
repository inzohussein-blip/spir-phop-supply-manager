"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { SettingCard } from "@/components/local/SettingsParts";
import { RESET_SCOPE, resetStationDefaults, type ResettableStation } from "@/lib/local/resetDefaults";

/** «استعادة الافتراضي» — the station's settings back to how they came, its data untouched. */
export function ResetDefaultsCard({ station }: { station: ResettableStation }) {
  const scope = RESET_SCOPE[station];
  const [busy, setBusy] = useState(false);
  async function run() {
    if (!window.confirm(`إعادة إعدادات هذه المحطة إلى الافتراضي؟\n\nيعود: ${scope.resets}\n\nيبقى كما هو: ${scope.keeps}`)) return;
    setBusy(true);
    await resetStationDefaults(station);
    location.reload();
  }
  return (
    <SettingCard title="استعادة الإعدادات الافتراضية" icon={<RotateCcw />} desc="للإعدادات فقط — لا تُحذف أي بيانات." testid="settings-reset">
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <div className="rounded-xl bg-canvas p-3">
          <div className="mb-1 text-xs font-semibold text-amber-700">يعود إلى الافتراضي</div>
          <p className="text-xs leading-relaxed text-muted">{scope.resets}</p>
        </div>
        <div className="rounded-xl bg-canvas p-3">
          <div className="mb-1 text-xs font-semibold text-brand-dark">يبقى كما هو</div>
          <p className="text-xs leading-relaxed text-muted">{scope.keeps}</p>
        </div>
      </div>
      <button type="button" onClick={run} disabled={busy} data-testid="settings-reset-run"
        className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-amber-300 px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50">
        <RotateCcw className="size-4" /> {busy ? "جارٍ الاستعادة…" : "استعادة الإعدادات الافتراضية"}
      </button>
    </SettingCard>
  );
}
