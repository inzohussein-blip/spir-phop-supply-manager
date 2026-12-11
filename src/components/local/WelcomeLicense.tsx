"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Lock, ArrowLeft, LayoutDashboard } from "lucide-react";
import { useLicense } from "@/components/local/ActivationGate";
import type { LicenseModule } from "@/lib/license/modules";

/** A station card on the Welcome page — greyed out when the lab code does not include it. */
export function LicensedLink({ module, href, className, children }: { module: LicenseModule; href: string; className: string; children: ReactNode }) {
  const { state } = useLicense(module);
  if (state?.kind === "module_off") {
    return (
      <div className={`${className} pointer-events-none relative opacity-50 grayscale`} aria-disabled="true">
        <span className="absolute left-4 top-4 inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">
          <Lock className="size-3" /> غير مفعّلة في رمزك
        </span>
        {children}
      </div>
    );
  }
  return <Link href={href} className={className}>{children}</Link>;
}

/** The full admin panel card: it opens on a device whose company code includes it (any device while
 *  company codes are off); «قريباً» while it is switched off (lib/adminPanel). */
export function AdminPanelCard({ soon = false }: { soon?: boolean }) {
  const { state } = useLicense("admin");
  // Codes off: the panel is open to every device (the proxy lets it through), so its card opens too.
  const open = !soon && (state?.kind === "ok" || state?.kind === "off");
  const why = soon ? "قريباً" : !state || state.kind === "off" ? "مقفلة حالياً" : "غير مفعّلة في رمزك";
  // Back from «الدخول» because the company's database is not linked yet (the full screen for it is
  // hidden from the start — see SHOW_NEEDS_DB_GATE): one line on the card, with the way to link it.
  const [noDb, setNoDb] = useState(false);
  // The address bar is read once the page is on screen.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- read once mounted, not while rendering on the server
  useEffect(() => setNoDb(new URLSearchParams(window.location.search).get("admin") === "nodb"), []);
  if (open) {
    return (
      <div className="flex flex-col">
      <Link href="/login" prefetch={false} className="ui-station-card group flex flex-1 flex-col rounded-2xl border-2 border-violet-300 bg-surface p-6 shadow-[var(--shadow-card)] transition-colors hover:border-violet-500">
        <span className="ui-tile grid size-12 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-violet-700 text-white shadow-sm">
          <LayoutDashboard className="size-6" />
        </span>
        <div className="mt-4 text-lg font-bold">لوحة الإدارة الكاملة</div>
        <p className="mt-1 flex-1 text-sm text-muted">إدارة كاملة للبيع والمختبرات والمخزن والحسابات والإحصائيات وكتب التخويل بعدة مستخدمين — تتطلّب تسجيل دخول وقاعدة بيانات.</p>
        <span className="ui-go mt-5 inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white group-hover:bg-violet-700">
          الدخول <ArrowLeft className="size-4" />
        </span>
      </Link>
      {noDb && (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800" data-testid="admin-nodb">
          لم تُربط قاعدة بيانات الشركة بعد — يربطها المزوّد، أو <Link href="/connect-db" prefetch={false} className="font-semibold underline">اربطها بنفسك</Link>.
        </p>
      )}
      </div>
    );
  }
  return (
    <div data-testid="admin-card" data-soon={soon ? "1" : undefined} className="relative flex flex-col rounded-2xl border border-line bg-surface p-6 opacity-80 shadow-[var(--shadow-card)]">
      <span className="absolute left-4 top-4 inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">
        <Lock className="size-3" /> {why}
      </span>
      <span className="ui-tile grid size-12 place-items-center rounded-xl bg-gradient-to-br from-brand to-brand-dark text-white shadow-sm">
        <Lock className="size-6" />
      </span>
      <div className="mt-4 text-lg font-bold">لوحة الإدارة الكاملة</div>
      <p className="mt-1 flex-1 text-sm text-muted">النسخة المدفوعة: إدارة كاملة للبيع والمختبرات والمخزن والحسابات والإحصائيات وكتب التخويل بعدة مستخدمين — تتطلّب تسجيل دخول وقاعدة بيانات.</p>
      <button disabled className="ui-go mt-5 inline-flex items-center justify-center gap-1.5 rounded-lg border border-line px-4 py-2.5 text-sm font-semibold text-muted">
        <Lock className="size-4" /> {soon || state?.kind === "off" || !state ? "قريباً" : "غير مفعّلة"}
      </button>
    </div>
  );
}
