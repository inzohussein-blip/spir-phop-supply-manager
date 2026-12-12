import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { ErrorReporter } from "@/components/ErrorReporter";
import { FrameBoundary } from "@/components/FrameBoundary";
import { DigitsLatin } from "@/components/DigitsLatin";
import { AppHead } from "@/components/AppHead";
import { HubKeyFromAddress } from "@/components/local/HubKeyFromAddress";
// Arabic UI font bundled with the app (no Google Fonts request) — works offline.
import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-500.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-600.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-700.css";
import "@fontsource/ibm-plex-sans-arabic/latin-400.css";
import "@fontsource/ibm-plex-sans-arabic/latin-500.css";
import "@fontsource/ibm-plex-sans-arabic/latin-600.css";
import "@fontsource/ibm-plex-sans-arabic/latin-700.css";
import "../globals.css";

export const metadata: Metadata = {
  title: "Spir Shop Manager — مستودع البيع أونلاين",
  description:
    "مستودع البيع أونلاين: المخزن والبيع، الطلبات من أمازون وشي إن وعلي بابا، سلة الزبون برابط، التوصيل والتحصيل، والحسابات والأرباح.",
};

/** The local stations' frame. It reads nothing from the request (no session, no database), so the
 *  stations' pages are built once as static files that the hosting's CDN serves — opening them and
 *  moving between them runs nothing on the server. Each station brings its own sidebar. */
export default function LocalLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <AppHead />
      <body className="min-h-screen">
        <Toaster position="top-center" richColors />
        <ErrorReporter />
        <FrameBoundary bare />
        <DigitsLatin />
        <HubKeyFromAddress />
        {children}
      </body>
    </html>
  );
}
