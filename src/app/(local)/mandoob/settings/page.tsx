"use client";

import { Settings, LogOut, UserRound } from "lucide-react";
import { SettingsLayout } from "@/components/SettingsLayout";
import { ThemeCard } from "@/components/local/LocalTheme";
import { THEME_KEYS } from "@/lib/local/theme";
import { useMandoob } from "@/components/mandoob/MandoobShell";

const card = "rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]";

/** «إعدادات مندوب»: the rep's account on this phone, and the look. */
export default function MandoobSettings() {
  const { me, signOut } = useMandoob();
  return (
    <SettingsLayout reset="mandoob"
      title="الإعدادات"
      icon={<Settings className="size-6" />}
      sections={[
        {
          id: "account", label: "الحساب", hint: "من أنت والشركة والخروج", icon: <UserRound />,
          content: (
            <section className={card} data-testid="mandoob-account">
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                <dt className="text-muted">المندوب</dt><dd className="font-semibold">{me.rep.name}</dd>
                <dt className="text-muted">الشركة</dt><dd>{me.company}</dd>
                <dt className="text-muted">نسبة العمولة</dt><dd className="tabular-nums">{me.rep.rate}%</dd>
                <dt className="text-muted">الزبائن</dt><dd>{me.labs.length ? me.labs.map((l) => l.name).join("، ") : "—"}</dd>
              </dl>
              <p className="mt-3 text-xs text-muted">تغيّر الشركة هذه البيانات من «محطة المندوبين والتوصيل»، وتصلك بعد نشرها.</p>
              <button type="button" onClick={signOut} data-testid="mandoob-signout" className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50">
                <LogOut className="size-4" /> خروج من هذا الهاتف
              </button>
            </section>
          ),
        },
        {
          id: "look", label: "المظهر", hint: "فاتح أو غامق", icon: <Settings />,
          content: <ThemeCard storageKey={THEME_KEYS.mandoob} note="فاتح افتراضياً، أو غامق." />,
        },
      ]}
    />
  );
}
