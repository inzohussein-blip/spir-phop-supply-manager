import type { ReactNode } from "react";
import { UiTopBar } from "@/components/local/UiTopBar";
import { OfflineReady } from "@/components/local/OfflineReady";
import { ActivationGate } from "@/components/local/ActivationGate";
import { PinGate } from "@/components/local/PinGate";
import { LocalDataGate } from "@/components/local/LocalDataGate";
import { ACTIVATION_SCRIPT } from "@/lib/local/activation";
import { LocalThemeApplier } from "@/components/local/LocalTheme";
import { THEME_KEYS, themeScript } from "@/lib/local/theme";
import { StationSidebar } from "@/components/station/StationSidebar";
import { StaffGate, PermGuard } from "@/components/station/StaffGate";
import { StationTabs } from "@/components/station/StationTabs";
import { ItemsGate } from "@/components/station/ItemsGate";

export const metadata = { title: "محطة البيع" };

export default function StationLayout({ children }: { children: ReactNode }) {
  return (
    <div className="station min-h-screen md:flex">
      <script dangerouslySetInnerHTML={{ __html: ACTIVATION_SCRIPT }} />
      <ActivationGate module="station" />
      <PinGate station="station" title="محطة البيع" />
      {/* Station appearance (Settings) — applied before paint, then kept in sync. */}
      <script dangerouslySetInnerHTML={{ __html: themeScript(THEME_KEYS.station) }} />
      <LocalThemeApplier storageKey={THEME_KEYS.station} />
      <LocalDataGate>
        <StaffGate>
          <StationSidebar />
          <main className="min-w-0 flex-1 p-4 md:p-7 print:p-0"><UiTopBar themeKey={THEME_KEYS.station} /><StationTabs /><PermGuard><ItemsGate>{children}</ItemsGate></PermGuard></main>
        </StaffGate>
      </LocalDataGate>
      <OfflineReady />
    </div>
  );
}
