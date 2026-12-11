import type { ReactNode } from "react";
import { LocalThemeApplier } from "@/components/local/LocalTheme";
import { THEME_KEYS, themeScript } from "@/lib/local/theme";
import { MandoobShell } from "@/components/mandoob/MandoobShell";
import { OfflineReady } from "@/components/local/OfflineReady";

export const metadata = { title: "مندوب", description: "نافذة المندوب: طلبات المختبرات من الهاتف" };

/** «مندوب»: the reps' own window, apart from the company's stations (no company code on the phone). */
export default function MandoobLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mandoob min-h-screen bg-canvas md:flex">
      <script dangerouslySetInnerHTML={{ __html: themeScript(THEME_KEYS.mandoob) }} />
      <LocalThemeApplier storageKey={THEME_KEYS.mandoob} />
      <MandoobShell>{children}</MandoobShell>
      <OfflineReady />
    </div>
  );
}
