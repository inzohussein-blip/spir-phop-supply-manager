import type { ReactNode } from "react";
import { UiTopBar } from "@/components/local/UiTopBar";
import { OfflineReady } from "@/components/local/OfflineReady";
import { ActivationGate } from "@/components/local/ActivationGate";
import { PinGate } from "@/components/local/PinGate";
import { LocalDataGate } from "@/components/local/LocalDataGate";
import { ACTIVATION_SCRIPT } from "@/lib/local/activation";
import { LocalThemeApplier } from "@/components/local/LocalTheme";
import { THEME_KEYS, themeScript } from "@/lib/local/theme";
import { GuideSidebar } from "@/components/guide/GuideSidebar";

export const metadata = { title: "الأقسام والصيانة" };

export default function GuideLayout({ children }: { children: ReactNode }) {
  return (
    <div className="guide min-h-screen md:flex">
      <script dangerouslySetInnerHTML={{ __html: ACTIVATION_SCRIPT }} />
      <ActivationGate module="guide" paths={[["/guide/service", "station"]]} />
      <PinGate station="guide" title="الأقسام والصيانة" paths={[["/guide/service", "station", "محطة البيع"]]} />
      <script dangerouslySetInnerHTML={{ __html: themeScript(THEME_KEYS.guide) }} />
      <LocalThemeApplier storageKey={THEME_KEYS.guide} />
      <LocalDataGate>
        <GuideSidebar />
        <main className="min-w-0 flex-1 p-4 md:p-7 print:p-0"><UiTopBar themeKey={THEME_KEYS.guide} />{children}</main>
      </LocalDataGate>
      <OfflineReady />
    </div>
  );
}
