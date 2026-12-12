import type { ReactNode } from "react";
import { UiTopBar } from "@/components/local/UiTopBar";
import { OfflineReady } from "@/components/local/OfflineReady";
import { ActivationGate } from "@/components/local/ActivationGate";
import { PinGate } from "@/components/local/PinGate";
import { LocalThemeApplier } from "@/components/local/LocalTheme";
import { THEME_KEYS, themeScript } from "@/lib/local/theme";
import { LocalDataGate } from "@/components/local/LocalDataGate";
import { ACTIVATION_SCRIPT } from "@/lib/local/activation";
import { OrdersSidebar } from "@/components/orders/OrdersSidebar";

export const metadata = { title: "الطلبات أونلاين" };

/** «الطلبات أونلاين»: customer orders from the stock, from online suppliers or by a cart link, and their way to the customer. */
export default function OrdersLayout({ children }: { children: ReactNode }) {
  return (
    <div className="orders min-h-screen bg-canvas md:flex">
      <script dangerouslySetInnerHTML={{ __html: ACTIVATION_SCRIPT }} />
      <ActivationGate module="orders" />
      <PinGate station="orders" title="الطلبات أونلاين" />
      <script dangerouslySetInnerHTML={{ __html: themeScript(THEME_KEYS.orders) }} />
      <LocalThemeApplier storageKey={THEME_KEYS.orders} />
      <LocalDataGate>
        <OrdersSidebar />
        <main className="min-w-0 flex-1 p-4 md:p-7 print:p-0"><UiTopBar themeKey={THEME_KEYS.orders} />{children}</main>
      </LocalDataGate>
      <OfflineReady />
    </div>
  );
}
