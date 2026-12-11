import type { ReactNode } from "react";
import { UiTopBar } from "@/components/local/UiTopBar";
import { OfflineReady } from "@/components/local/OfflineReady";
import { ActivationGate } from "@/components/local/ActivationGate";
import { PinGate } from "@/components/local/PinGate";
import { LocalDataGate } from "@/components/local/LocalDataGate";
import { ACTIVATION_SCRIPT } from "@/lib/local/activation";
import { LocalThemeApplier } from "@/components/local/LocalTheme";
import { THEME_KEYS, themeScript } from "@/lib/local/theme";
import { PurchasingSidebar } from "@/components/purchasing/PurchasingSidebar";
import { StockReconcile } from "@/components/local/StockReconcile";

export default function StoreLayout({ children }: { children: ReactNode }) {
  return (
    <div className="store min-h-screen md:flex">
      <script dangerouslySetInnerHTML={{ __html: ACTIVATION_SCRIPT }} />
      <ActivationGate module="purchasing" paths={[["/store/inventory", "station"], ["/store/stocktake", "station"], ["/store/reorder", "station"], ["/store/lots", "station"]]} />
      <PinGate station="purchasing" title="المشتريات والمخزن" paths={[["/store/inventory", "station", "محطة البيع"], ["/store/stocktake", "station", "محطة البيع"], ["/store/reorder", "station", "محطة البيع"], ["/store/lots", "station", "محطة البيع"]]} />
      <script dangerouslySetInnerHTML={{ __html: themeScript(THEME_KEYS.store) }} />
      <LocalThemeApplier storageKey={THEME_KEYS.store} />
      <LocalDataGate>
        <StockReconcile />
        <PurchasingSidebar />
        <main className="min-w-0 flex-1 p-4 md:p-7 print:p-0"><UiTopBar themeKey={THEME_KEYS.store} />{children}</main>
      </LocalDataGate>
      <OfflineReady />
    </div>
  );
}
