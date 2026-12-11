import type { ReactNode } from "react";
import { UiTopBar } from "@/components/local/UiTopBar";
import { OfflineReady } from "@/components/local/OfflineReady";
import { ActivationGate } from "@/components/local/ActivationGate";
import { PinGate } from "@/components/local/PinGate";
import { LocalDataGate } from "@/components/local/LocalDataGate";
import { ACTIVATION_SCRIPT } from "@/lib/local/activation";
import { LocalThemeApplier } from "@/components/local/LocalTheme";
import { THEME_KEYS, themeScript } from "@/lib/local/theme";
import { AccountsSidebar } from "@/components/supply/Sidebars";

export const metadata = { title: "الحسابات والإحصائيات" };

export default function AccountsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="accounts min-h-screen md:flex">
      <script dangerouslySetInnerHTML={{ __html: ACTIVATION_SCRIPT }} />
      <ActivationGate module="accounts" paths={[["/accounts/forecast", "station"]]} />
      <PinGate station="accounts" title="الحسابات والإحصائيات" paths={[["/accounts/forecast", "station", "محطة البيع"]]} />
      {/* Station appearance (Settings) — applied before paint, then kept in sync. */}
      <script dangerouslySetInnerHTML={{ __html: themeScript(THEME_KEYS.accounts) }} />
      <LocalThemeApplier storageKey={THEME_KEYS.accounts} />
      <LocalDataGate>
        <AccountsSidebar />
        <main className="min-w-0 flex-1 p-4 md:p-7 print:p-0"><UiTopBar themeKey={THEME_KEYS.accounts} />{children}</main>
      </LocalDataGate>
      <OfflineReady />
    </div>
  );
}
