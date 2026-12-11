"use client";

import { SyncPanel } from "@/components/local/SyncPanel";
import { kvFlush } from "@/lib/local/kv";
import { ThemeCard } from "@/components/local/LocalTheme";
import { PinCard } from "@/components/local/PinGate";
import { THEME_KEYS } from "@/lib/local/theme";
import { useRef, useState } from "react";
import { Settings, Download, Upload, HardDrive, ShieldCheck, RefreshCw, Tags, EyeOff } from "lucide-react";
import { SettingsLayout } from "@/components/SettingsLayout";
import { exportBackup, importBackup } from "@/lib/purchasing/store";
import { EntryPrefs } from "@/components/purchasing/EntryPrefs";
import { PrivacyPrefs } from "@/components/purchasing/PrivacyPrefs";

export default function StoreSettingsPage() {
  const [msg, setMsg] = useState("");
  const importRef = useRef<HTMLInputElement>(null);

  function doExport() {
    const blob = new Blob([JSON.stringify(exportBackup(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `purchasing-backup-${new Date().toLocaleDateString("en-CA")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
  function onImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const ok = importBackup(JSON.parse(String(reader.result)));
        setMsg(ok ? "تم الاستيراد — سيُعاد التحميل." : "ملف غير صالح.");
        if (ok) void kvFlush().then(() => setTimeout(() => location.reload(), 900));
      } catch { setMsg("تعذّرت قراءة الملف."); }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  return (
    <SettingsLayout reset="store"
      title="الإعدادات والنسخ الاحتياطي"
      icon={<Settings className="size-6" />}
      sections={[
        {
          id: "backup", label: "النسخ الاحتياطي", hint: "تصدير واستيراد بيانات المشتريات", icon: <HardDrive />,
          content: (
            <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]" data-testid="store-backup">
              <div className="mb-1 text-sm font-semibold">النسخ الاحتياطي</div>
              <p className="mb-3 text-xs text-muted">كل بيانات المشتريات محفوظة على هذا الحاسوب فقط. صدّر نسخة احتياطية بانتظام أو انقلها لجهاز آخر.</p>
              <div className="flex flex-wrap gap-2">
                <button onClick={doExport} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas"><Download className="size-4" /> تصدير نسخة</button>
                <button onClick={() => importRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas"><Upload className="size-4" /> استيراد نسخة</button>
                <input ref={importRef} type="file" accept="application/json,.json" onChange={onImport} className="hidden" />
              </div>
              {msg && <p className="mt-2 text-xs text-muted">{msg}</p>}
            </div>
          ),
        },
        {
          id: "entry", label: "الإدخال المخزني والأسعار", hint: "سعر البيع المقترح وسعر البيع تحت الكلفة", icon: <Tags />,
          content: <EntryPrefs />,
        },
        {
          id: "privacy", label: "الخصوصية", hint: "ما تراه محطة البيع من المنتجات والأسعار", icon: <EyeOff />,
          content: <PrivacyPrefs />,
        },
        {
          id: "look", label: "الأمان والمظهر", hint: "رمز الدخول والألوان", icon: <ShieldCheck />,
          content: (
            <>
              <PinCard station="purchasing" />
              <ThemeCard storageKey={THEME_KEYS.store} />
            </>
          ),
        },
        {
          id: "sync", label: "المزامنة", hint: "مع حواسيب الشركة", icon: <RefreshCw />,
          content: <SyncPanel />,
        },
      ]}
    />
  );
}
