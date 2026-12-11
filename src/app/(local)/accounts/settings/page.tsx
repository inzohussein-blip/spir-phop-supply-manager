"use client";

import { useState } from "react";
import { Settings, LayoutDashboard, FileBarChart, LineChart, BarChart3, ShieldCheck, Info } from "lucide-react";
import { ThemeCard } from "@/components/local/LocalTheme";
import { SettingsLayout } from "@/components/SettingsLayout";
import { PinCard } from "@/components/local/PinGate";
import { THEME_KEYS } from "@/lib/local/theme";
import { setDefaultPeriod } from "@/components/accounts/period";
import { getAccountsPrefs, saveAccountsPrefs, getStatsPrefs, saveStatsPrefs, type AccountsPrefs, type StatsPrefs } from "@/lib/local/stationPrefs";
import { getPrefs, savePrefs, DASH_PARTS, ANALYSIS_PARTS, type StationPrefs } from "@/lib/supply/prefs";
import { RANGES } from "@/lib/supply/ranges";
import { field } from "@/components/ui/Modal";

const card = "rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]";
const saveBtn = "rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark";

/** The general board and the advanced reports: switched on here, kept with the sales station's
 *  settings (the same device data), so nothing set before the merge is lost. */
function BoardPrefs({ kind }: { kind: "board" | "analysis" }) {
  const [p, setP] = useState<StationPrefs>(getPrefs);
  const [msg, setMsg] = useState("");
  const set = (patch: Partial<StationPrefs>) => { savePrefs(patch); setP(getPrefs()); setMsg("حُفظ."); };
  const board = kind === "board";
  const parts = board ? DASH_PARTS : ANALYSIS_PARTS;
  const chosen = (board ? p.dashParts : p.analysisParts) as Record<string, boolean>;
  const on = board ? p.dashboard : p.analysis;
  return (
    <div className={card} data-testid={board ? "board-prefs" : "analysis-prefs"}>
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" checked={on} onChange={(e) => set(board ? { dashboard: e.target.checked } : { analysis: e.target.checked })} data-testid={board ? "feat-dashboard" : "feat-analysis"} className="size-4" />
        {board ? "اللوحة العامة" : "التقارير المتقدمة"}
      </label>
      <p className="mt-1 text-xs text-muted">
        {board ? "تفتح عليها المحطة: أرقام اليوم والشهر، والتنبيهات من محطة البيع والمشتريات والكادر وكتب التخويل على هذا الجهاز." : "الربحية والمقارنة والأكثر مبيعاً وأعمار الديون والعمولات، مع التصدير إلى Excel."}
      </p>
      {on && (
        <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
          {parts.map(([k, l]) => (
            <label key={k} className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" checked={chosen[k]} onChange={(e) => set(board ? { dashParts: { ...p.dashParts, [k]: e.target.checked } } : { analysisParts: { ...p.analysisParts, [k]: e.target.checked } })} aria-label={l} className="size-3.5" /> {l}
            </label>
          ))}
        </div>
      )}
      {msg && <p className="mt-2 text-xs text-brand-dark">{msg}</p>}
    </div>
  );
}

function ReportPrefs() {
  const [v, setV] = useState<AccountsPrefs>(getAccountsPrefs);
  const [msg, setMsg] = useState("");
  const set = <K extends keyof AccountsPrefs>(k: K, val: AccountsPrefs[K]) => { setV({ ...v, [k]: val }); setMsg(""); };
  const check = (k: "showProfit" | "showByLab" | "showDetails", label: string) => (
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v[k]} onChange={(e) => set(k, e.target.checked)} aria-label={label} /> {label}</label>
  );
  return (
    <div className={card} data-testid="accounts-prefs">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><FileBarChart className="size-4" /> كشف الحسابات</div>
      <div className="grid gap-3">
        <label className="text-sm">يفتح التقرير على
          <select value={v.period} onChange={(e) => set("period", e.target.value as AccountsPrefs["period"])} aria-label="الفترة الافتراضية" className={`mt-1 ${field}`}>
            {RANGES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <label className="text-sm">عنوان التقرير (فارغ: عنوان محطة البيع)
          <input value={v.title} onChange={(e) => set("title", e.target.value)} aria-label="عنوان التقرير" className={`mt-1 ${field}`} />
        </label>
        {check("showProfit", "الكلفة وصافي الأرباح في التقرير (أطفئها لنسخة تُرسل إلى مختبر)")}
        {check("showByLab", "جدول «حسب المختبر»")}
        {check("showDetails", "جدول «تفاصيل الفواتير»")}
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => { saveAccountsPrefs(v); setDefaultPeriod(v.period); setV(getAccountsPrefs()); setMsg("حُفظت الإعدادات."); }} className={saveBtn} data-testid="accounts-prefs-save">حفظ</button>
          {msg && <span className="text-xs text-brand-dark">{msg}</span>}
        </div>
      </div>
    </div>
  );
}

function StatsPrefsCard() {
  const [v, setV] = useState<StatsPrefs>(getStatsPrefs);
  const [msg, setMsg] = useState("");
  const set = <K extends keyof StatsPrefs>(k: K, val: StatsPrefs[K]) => { setV({ ...v, [k]: val }); setMsg(""); };
  return (
    <div className={card} data-testid="stats-prefs">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><BarChart3 className="size-4" /> الإحصائيات</div>
      <div className="grid gap-3">
        <label className="text-sm">تفتح الإحصائيات على
          <select value={v.period} onChange={(e) => set("period", e.target.value as StatsPrefs["period"])} aria-label="فترة الإحصائيات" className={`mt-1 ${field}`}>
            {RANGES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <label className="text-sm">المختبر «منقطع» إذا مضى على آخر شراء له أكثر من (يوم، 0 بلا تنبيه)
          <input value={v.lapseDays} onChange={(e) => set("lapseDays", Number(e.target.value) || 0)} inputMode="numeric" aria-label="أيام الانقطاع" className={`mt-1 ${field}`} />
        </label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.hideInactive} onChange={(e) => set("hideInactive", e.target.checked)} aria-label="إخفاء المختبرات غير النشطة" /> إخفاء المختبرات غير النشطة من صفحة المختبرات</label>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => { saveStatsPrefs(v); setDefaultPeriod(v.period); setV(getStatsPrefs()); setMsg("حُفظت الإعدادات."); }} className={saveBtn} data-testid="stats-prefs-save">حفظ</button>
          {msg && <span className="text-xs text-brand-dark">{msg}</span>}
        </div>
      </div>
    </div>
  );
}

/** «إعدادات الحسابات والإحصائيات»: the board, the report, the advanced reports, the statistics, the look. */
export default function AccountsSettings() {
  return (
    <SettingsLayout reset="accounts"
      title="إعدادات الحسابات والإحصائيات"
      icon={<Settings className="size-6" />}
      sections={[
        { id: "board", label: "اللوحة العامة", hint: "تشغيلها وما يظهر فيها", icon: <LayoutDashboard />, content: <BoardPrefs kind="board" /> },
        { id: "report", label: "كشف الحسابات", hint: "الفترة والعنوان والجداول", icon: <FileBarChart />, content: <ReportPrefs /> },
        { id: "analysis", label: "التقارير المتقدمة", hint: "تشغيلها وأقسامها", icon: <LineChart />, content: <BoardPrefs kind="analysis" /> },
        { id: "stats", label: "الإحصائيات", hint: "الفترة والمختبرات المنقطعة", icon: <BarChart3 />, content: <StatsPrefsCard /> },
        {
          id: "look", label: "الأمان والمظهر", hint: "رمز الدخول والألوان", icon: <ShieldCheck />,
          content: (
            <>
              <PinCard station="accounts" />
              <ThemeCard storageKey={THEME_KEYS.accounts} />
            </>
          ),
        },
        {
          id: "about", label: "عن المحطة", hint: "من أين تأتي بياناتها", icon: <Info />,
          content: (
            <div className={`${card} text-sm text-muted`}>
              هذه المحطة تجمع «تقرير الحسابات والأرباح» و«محطة الإحصائيات» و«لوحة اليوم» في مكان واحد. تقرأ فواتير «محطة البيع» ومختبراتها وأجهزتها، والمشتريات والكادر وكتب التخويل المحفوظة على هذا الجهاز، ولا تغيّر شيئاً منها. شعار الشركة والترويسة ونوع كل جهاز ونسب العمولة تُضبط من إعدادات محطة البيع.
            </div>
          ),
        },
      ]}
    />
  );
}
