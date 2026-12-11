import type { Metadata } from "next";
import { AppHead } from "@/components/AppHead";
import { NotFoundView } from "@/components/NotFoundView";
import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-700.css";
import "./globals.css";

export const metadata: Metadata = { title: "الصفحة غير موجودة — Spir Supply Manager" };

/** An address that matches no page. The app has two root layouts (the stations' and the admin
 *  panel's), so this page brings its own <html>. */
export default function GlobalNotFound() {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <AppHead />
      <body className="min-h-screen bg-canvas">
        <NotFoundView />
      </body>
    </html>
  );
}
