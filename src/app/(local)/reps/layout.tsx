import type { ReactNode } from "react";
import { UiTopBar } from "@/components/local/UiTopBar";
import { OfflineReady } from "@/components/local/OfflineReady";
import { ActivationGate } from "@/components/local/ActivationGate";
import { PinGate } from "@/components/local/PinGate";
import { LocalThemeApplier } from "@/components/local/LocalTheme";
import { THEME_KEYS, themeScript } from "@/lib/local/theme";
import { LocalDataGate } from "@/components/local/LocalDataGate";
import { ACTIVATION_SCRIPT } from "@/lib/local/activation";
import { RepsSidebar } from "@/components/reps/RepsSidebar";

export const metadata = { title: "محطة المندوبين والتوصيل" };

/** «محطة المندوبين والتوصيل»: the company manages its reps, their commissions, and the orders they send. */
export default function RepsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="reps min-h-screen bg-canvas md:flex">
      <script dangerouslySetInnerHTML={{ __html: ACTIVATION_SCRIPT }} />
      <ActivationGate />
      <PinGate station="reps" title="محطة المندوبين والتوصيل" />
      <script dangerouslySetInnerHTML={{ __html: themeScript(THEME_KEYS.reps) }} />
      <LocalThemeApplier storageKey={THEME_KEYS.reps} />
      <LocalDataGate>
        <RepsSidebar />
        <main className="min-w-0 flex-1 p-4 md:p-7"><UiTopBar themeKey={THEME_KEYS.reps} />{children}</main>
      </LocalDataGate>
      <OfflineReady />
    </div>
  );
}
