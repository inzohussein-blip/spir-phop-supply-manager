"use client";

/**
 * «استعادة الافتراضي» for each station's settings — settings only. What a station holds as data
 * (invoices, labs, items, staff, devices, letters, orders…) is never touched, nor the company's
 * identity (its name, logo, contact details, signature and stamp), the PIN, this computer's name
 * or its sync connection. Each station resets only what its own settings page shows, so resetting
 * one never changes another's.
 */
import { kvFlush, kvRemove } from "@/lib/local/kv";
import { readLS, writeLS } from "@/lib/local/util";
import { THEME_KEYS } from "@/lib/local/theme";
import { DEFAULT_PREFS, getPrefs, savePrefs, type StationPrefs } from "@/lib/supply/prefs";
import { DEFAULT_SETTINGS, type AppSettings } from "@/lib/settings-shared";

export type ResettableStation = "station" | "orders" | "accounts" | "store" | "roster" | "reps" | "guide" | "sync" | "mandoob" | "about";

const theme = (k: string) => { try { localStorage.removeItem(k); } catch { /* ignore */ } };
const prefsDefaults = (keys: (keyof StationPrefs)[]) => savePrefs(Object.fromEntries(keys.map((k) => [k, DEFAULT_PREFS[k]])) as Partial<StationPrefs>);

/** Fields of the sales station's prefs shown by other stations' settings (they reset them there). */
const OWNED_ELSEWHERE: (keyof StationPrefs)[] = ["dashboard", "dashParts", "analysis", "analysisParts", "repOrders", "commissionBase", "mediaSync"];
/** Data kept inside the prefs: the reps' names and their commission rates. */
const PREFS_DATA: (keyof StationPrefs)[] = ["reps", "repRates"];
/** The company's identity in the letterhead (kept). */
const IDENTITY: (keyof AppSettings)[] = ["companyName", "companyNameEn", "tagline", "address", "phone", "email", "logo", "signature", "stamp", "signatureName", "signatureTitle"];

/** What each station's reset puts back (shown on the card before confirming). */
export const RESET_SCOPE: Record<ResettableStation, { resets: string; keeps: string }> = {
  station: {
    resets: "خيارات شاشة البيع والفاتورة المطبوعة (الجدول والخط وQR والعلامة المائية وملء الصفحة)، الميزات ومدّدها، شكل الترويسة (الأسطر والعناوين والأعمدة والألوان وحجم الخط ورسالة واتساب)، ومظهر المحطة.",
    keeps: "الفواتير والزبائن والمنتجات وكل البيانات، اسم الشركة وشعارها ومعلومات التواصل والتوقيع والختم، المندوبون ونسب عمولاتهم، الموظفون ورمز الدخول.",
  },
  orders: { resets: "هامش الربح الافتراضي، التقريب، نسبة العربون، أجور التوصيل الافتراضية، القنوات، ومظهر المحطة.", keeps: "الطلبات والمورّدون الأونلاين وأسعار الصرف وشركات التوصيل ورابط المتجر ورمز الدخول." },
  accounts: { resets: "ما تُظهره اللوحة العامة والتقارير المتقدمة، فترة كشف الحسابات وعنوانه وجداوله، إعدادات الإحصائيات، ومظهر المحطة.", keeps: "كل البيانات (تأتي من محطة البيع) ورمز الدخول." },
  store: { resets: "مظهر المحطة.", keeps: "المورّدون والمشتريات والمخزن ورمز الدخول." },
  roster: { resets: "السماحية بالدقائق، أيام الإجازة السنوية، أول أيام الأسبوع، ومظهر المحطة.", keeps: "اسم الجهة وعنوانها، الموظفون والدوام والحضور والإجازات والرواتب، ورمز الدخول." },
  reps: { resets: "أساس العمولة، مدة صلاحية عرض السعر، صفحة طلب المندوب، ومظهر المحطة.", keeps: "المندوبون ورموز دخولهم ونسب عمولاتهم، الطلبات، ورمز الدخول." },
  guide: { resets: "نص السلامة الافتراضي، مدة المراجعة، ومظهر المحطة.", keeps: "الأجهزة والأدلة والصور، اسم الجهة وشعارها ومعدّ الدليل، ورمز الدخول." },
  sync: { resets: "المحطات المشتركة (تعود كلها مشتركة)، مزامنة الصور، تشغيل المزامنة، ومظهر المحطة.", keeps: "اسم هذا الحاسوب ومعرّفه، الربط بقاعدة الشركة أو الشبكة المحلية، سجل المزامنة، وكل البيانات." },
  mandoob: { resets: "مظهر النافذة.", keeps: "دخولك ورمزك والطلبات." },
  about: { resets: "مظهر المحطة وحجم الخط.", keeps: "رمز الدخول (المحتوى ثابت لا يتغيّر)." },
};

export async function resetStationDefaults(station: ResettableStation): Promise<void> {
  switch (station) {
    case "station": {
      const p = getPrefs();
      const keep = Object.fromEntries([...OWNED_ELSEWHERE, ...PREFS_DATA].map((k) => [k, p[k]]));
      writeLS("station.prefs.v1", { ...DEFAULT_PREFS, ...keep });
      const s = readLS<Partial<AppSettings>>("station.settings.v1", {});
      const id = Object.fromEntries(IDENTITY.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));
      writeLS("station.settings.v1", { ...DEFAULT_SETTINGS, ...id });
      theme(THEME_KEYS.station);
      break;
    }
    case "orders":
      kvRemove("orders.settings.v1");
      theme(THEME_KEYS.orders);
      break;
    case "accounts":
      kvRemove("accounts.prefs.v1"); kvRemove("stats.prefs.v1");
      prefsDefaults(["dashboard", "dashParts", "analysis", "analysisParts"]);
      theme(THEME_KEYS.accounts);
      break;
    case "store":
      theme(THEME_KEYS.store);
      break;
    case "roster": {
      const s = readLS<Record<string, unknown>>("roster.settings.v1", {});
      const keep = Object.fromEntries(["title", "subtitle", "footer"].filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));
      if (Object.keys(keep).length) writeLS("roster.settings.v1", { title: "شركة التحليلات المرضية", subtitle: "شؤون الكادر والدوام", footer: "", ...keep, graceMin: 10, annualLeaveDays: 20, weekStart: 6 });
      else kvRemove("roster.settings.v1");
      theme(THEME_KEYS.roster);
      break;
    }
    case "reps":
      kvRemove("reps.settings.v1");
      prefsDefaults(["repOrders", "commissionBase"]);
      theme(THEME_KEYS.reps);
      break;
    case "guide": {
      const s = readLS<Record<string, unknown>>("guide.settings.v1", {});
      const keep = Object.fromEntries(["title", "subtitle", "footer", "logoImageId", "preparedBy"].filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));
      kvRemove("guide.settings.v1");
      if (Object.keys(keep).length) {
        const { getSettings, saveSettings } = await import("@/lib/guide/store");
        saveSettings({ ...getSettings(), ...keep, reviewMonths: undefined });
      }
      theme(THEME_KEYS.guide);
      break;
    }
    case "sync": {
      const { SYNC_EXCLUDE_KEY, setSyncMaster } = await import("@/lib/sync/protocol");
      try { localStorage.removeItem(SYNC_EXCLUDE_KEY); } catch { /* ignore */ }
      setSyncMaster(true);
      prefsDefaults(["mediaSync"]);
      theme(THEME_KEYS.sync);
      break;
    }
    case "mandoob":
      theme(THEME_KEYS.mandoob);
      break;
    case "about":
      theme(THEME_KEYS.about);
      theme("about.textSize.v1");
      break;
  }
  await kvFlush();
}
