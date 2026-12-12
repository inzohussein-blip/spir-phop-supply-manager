import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { Toaster } from "sonner";
import { Sidebar } from "@/components/Sidebar";
import { Topbar } from "@/components/Topbar";
import { getCurrentUser } from "@/lib/auth/current-user";
import { canAccess } from "@/lib/permissions";
import { getSession } from "@/lib/auth/session";
import { REP_HOME } from "@/lib/nav";
import { OfflineProvider } from "@/components/offline/OfflineProvider";
import { OfflineReady } from "@/components/local/OfflineReady";
import { labDbProblem } from "@/lib/db/lab";
import { SHOW_NEEDS_DB_GATE } from "@/lib/db/labErrors";
import { LabDbProblem } from "@/components/LabDbProblem";
import { ErrorReporter } from "@/components/ErrorReporter";
import { AccessGuard, FrameBoundary } from "@/components/FrameBoundary";
import { DigitsLatin } from "@/components/DigitsLatin";
import { isBarePath } from "@/lib/barePaths";
import { getLabIdentity, labName } from "@/lib/lab-identity";
import { AppHead } from "@/components/AppHead";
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

/** The admin panel's frame (and its bare pages: sign-in, the owner's window…). Reads the session on
 *  every page. The local stations have a frame of their own, (local)/layout.tsx. */
export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = (await headers()).get("x-pathname") ?? "";
  // The login screen and the standalone Lab Station render without the main
  // app chrome (the station brings its own sidebar and needs no session).
  const isBare = isBarePath(pathname);
  const isLogin = pathname === "/login" || pathname.startsWith("/login/");
  // The lab's own database (when its code has one) must answer before the panel can open.
  const dbProblem = !isBare || isLogin ? await labDbProblem() : null;
  // No database of its own yet: the panel stays closed; its screen is hidden (SHOW_NEEDS_DB_GATE).
  if (dbProblem?.code === "needs_db" && !SHOW_NEEDS_DB_GATE) redirect("/welcome?admin=nodb");
  const user = isBare || dbProblem ? null : await getCurrentUser();
  // The lab's own name and logo on the panel (Settings → «هوية الزبون»).
  const identity = user ? await getLabIdentity() : null;
  const lab = identity ? { name: labName(identity), logo: identity.logo } : { name: "", logo: "" };
  // A sign-in that no longer holds here (expired, or made on the lab's previous database).
  if (!isBare && !dbProblem && !user && (await cookies()).has("lab_session")) {
    redirect("/api/auth/reset");
  }
  // The role changed since this sign-in (the proxy reads the signed one): sign in again.
  if (user && (await getSession())?.role !== user.role) redirect("/api/auth/reset?why=role");
  if (user?.role === "rep" && !canAccess(pathname, "rep")) redirect(REP_HOME);

  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <AppHead />
      <body className="min-h-screen">
        <Toaster position="top-center" richColors />
        <ErrorReporter />
        <FrameBoundary bare={isBare || !user || !!dbProblem} />
        <DigitsLatin />
        {/* The first online visit — even straight to the panel or its sign-in — saves the stations'
            offline copy on this device by itself (no daily check here: the stations make it). */}
        <OfflineReady daily={false} />
        {dbProblem ? (
          <LabDbProblem code={dbProblem.code} host={dbProblem.host} />
        ) : isBare || !user ? (
          children
        ) : (
          <OfflineProvider>
          <div className="panel flex min-h-screen">
            <Sidebar role={user.role} lab={lab} />
            <div className="flex min-w-0 flex-1 flex-col">
              <Topbar user={user} lab={lab} />
              <main className="flex-1 p-5 md:p-7">
                <AccessGuard role={user.role}>{children}</AccessGuard>
              </main>
            </div>
          </div>
          </OfflineProvider>
        )}
      </body>
    </html>
  );
}
