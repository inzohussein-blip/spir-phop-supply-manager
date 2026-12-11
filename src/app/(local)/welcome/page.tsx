import Link from "next/link";
import { OfflineReady } from "@/components/local/OfflineReady";
import { InstallApp } from "@/components/local/InstallApp";
import { adminPanelOpen } from "@/lib/adminPanel";
import { ActivationGate } from "@/components/local/ActivationGate";
import { ACTIVATION_SCRIPT } from "@/lib/local/activation";
import { Store, FileBarChart, Cpu, ShoppingCart, ShoppingBag, Users, ArrowLeft, Phone, RefreshCw, Smartphone, Info, Gauge } from "lucide-react";
import { WelcomeFooter } from "@/components/local/WelcomeFooter";
import { LicensedLink, AdminPanelCard } from "@/components/local/WelcomeLicense";
import { WelcomeAccount } from "@/components/local/WelcomeAccount";

export const metadata = { title: "Spir Shop Manager — اختيار النسخة" };
// A static page: the admin panel's switch (lib/adminPanel: «قريباً» unless ADMIN_PANEL_OPEN=1) is read when the site is built.

export default function WelcomePage() {
  return (
    <div className="welcome min-h-screen bg-canvas">
      <script dangerouslySetInnerHTML={{ __html: ACTIVATION_SCRIPT }} />
      <ActivationGate />
      <OfflineReady />
      <div className="relative mx-auto max-w-5xl px-4 py-10">
        {/* This device's lab and subscription (top left; above the header on phones) */}
        <div className="mb-4 flex justify-end md:absolute md:left-4 md:top-4 md:mb-0">
          <WelcomeAccount />
        </div>
        {/* Header — the new green look's own (the classic one below is shown otherwise) */}
        <div className="ui-only-new mb-10 flex flex-col items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/app-logo.png" alt="" className="size-20 object-contain" />
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-brand-dark">مستودع البيع أونلاين</h1>
          <div className="mt-1 text-sm font-semibold text-muted" dir="ltr">Spir Shop Manager</div>
          <p className="mt-4 max-w-xl text-sm text-muted">مستودعك وطلبات زبائنك في مكان واحد: البيع من المخزن، والطلب من أمازون وشي إن وعلي بابا والمواقع الكورية، وسلة الزبون برابط — حتى التوصيل والتحصيل.</p>
        </div>
        {/* Header */}
        <div className="ui-only-classic mb-10 flex flex-col items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/app-logo.png" alt="" className="size-24 object-contain" />
          <h1 className="mt-3 text-3xl font-extrabold" style={{ color: "#e11d48" }}>مستودع البيع أونلاين</h1>
          <div className="mt-1 text-sm font-semibold text-muted" dir="ltr">Spir Shop Manager</div>
          <p className="mt-4 max-w-xl text-sm text-muted">اختر النسخة التي تريد الدخول إليها: لوحة الإدارة الكاملة على الإنترنت بعدة مستخدمين، والمحطات تعمل محلياً بدون إنترنت.</p>
        </div>

        {/* Cards */}
        <div className="-mt-4 mb-8 flex justify-center"><InstallApp /></div>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {/* The new green look's dashboard (only in that look) */}
          <LicensedLink module="accounts" href="/accounts/dashboard" className="ui-only-new group relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[var(--ui-a,#14733f)] to-[var(--ui-a-x,#0b4527)] p-6 text-white shadow-[var(--shadow-card)] md:col-span-2 xl:col-span-3">
            <svg className="pointer-events-none absolute inset-0 size-full opacity-[0.1]" aria-hidden><defs><pattern id="wl-wave" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M0 15 Q7.5 0 15 15 T30 15" fill="none" stroke="#fff" strokeWidth="1" /></pattern></defs><rect width="100%" height="100%" fill="url(#wl-wave)" /></svg>
            <div className="relative flex flex-wrap items-center gap-5">
              <span className="grid size-14 place-items-center rounded-2xl bg-white/15"><Gauge className="size-7" /></span>
              <div className="min-w-0 flex-1">
                <div className="text-2xl font-extrabold">لوحة التحكم</div>
                <p className="mt-1 text-sm text-white/80">الشهر والأسبوع والتذكير والتحصيل، والتحليلات، ولوحة المهام للطلبات — من بيانات المحطات على هذا الجهاز.</p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-[var(--ui-a-d,#0e5530)] group-hover:brightness-95">الدخول <ArrowLeft className="size-4" /></span>
            </div>
          </LicensedLink>
          {/* Full admin panel — opens only when this device's lab code includes it */}
          <AdminPanelCard soon={!adminPanelOpen()} />

          {/* Free — Sales station */}
          <LicensedLink module="station" href="/station" className="ui-station-card group flex flex-col rounded-2xl border-2 border-brand/40 bg-surface p-6 shadow-[var(--shadow-card)] transition-colors hover:border-brand">
            <span className="ui-chip absolute -mt-9 ms-auto inline-flex items-center rounded-full bg-teal-50 text-brand-dark px-2 py-0.5 text-xs font-semibold">مجانية</span>
            <span className="ui-tile grid size-12 place-items-center rounded-xl bg-gradient-to-br from-brand to-brand-dark text-white shadow-sm">
              <Store className="size-6" />
            </span>
            <div className="mt-4 text-lg font-bold">محطة البيع</div>
            <p className="mt-1 flex-1 text-sm text-muted">البيع المباشر للزبائن مع الهدايا المجانية (Free)، قائمة الزبائن، المنتجات والأسعار لكل قسم، الديون والتحصيل، وتخصيص شكل الفاتورة — تعمل محلياً بدون إنترنت.</p>
            <span className="ui-go mt-5 inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white group-hover:bg-brand-dark">
              الدخول <ArrowLeft className="size-4" />
            </span>
          </LicensedLink>

          {/* Online orders: from the stock, from online suppliers, or a cart by link */}
          <LicensedLink module="orders" href="/orders" className="ui-station-card group flex flex-col rounded-2xl border-2 border-rose-300 bg-surface p-6 shadow-[var(--shadow-card)] transition-colors hover:border-rose-500">
            <span className="ui-chip absolute -mt-9 ms-auto inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">جديدة</span>
            <span className="ui-tile grid size-12 place-items-center rounded-xl bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-sm">
              <ShoppingBag className="size-6" />
            </span>
            <div className="mt-4 text-lg font-bold">الطلبات أونلاين</div>
            <p className="mt-1 flex-1 text-sm text-muted">طلبات الزبائن من المخزن، أو من المورّدين (أمازون، شي إن، علي بابا، أوليف يونغ…)، أو سلة برابط: التسعير بالدينار من سعر الصرف، مراحل الطلب والشحن، التوصيل والتحصيل، وصفحة طلب لزبائنك.</p>
            <span className="ui-go mt-5 inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white group-hover:bg-rose-700">
              الدخول <ArrowLeft className="size-4" />
            </span>
          </LicensedLink>

          {/* Free — Accounts & statistics */}
          <LicensedLink module="accounts" href="/accounts" className="ui-station-card group flex flex-col rounded-2xl border-2 border-emerald-300 bg-surface p-6 shadow-[var(--shadow-card)] transition-colors hover:border-emerald-500">
            <span className="ui-chip absolute -mt-9 ms-auto inline-flex items-center rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 text-xs font-semibold">مجانية</span>
            <span className="ui-tile grid size-12 place-items-center rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white shadow-sm">
              <FileBarChart className="size-6" />
            </span>
            <div className="mt-4 text-lg font-bold">الحسابات والإحصائيات</div>
            <p className="mt-1 flex-1 text-sm text-muted">لوحة عامة لليوم والشهر وتنبيهات كل المحطات، كشف الحسابات والأرباح مع PDF وواتساب، التقارير المتقدمة مع Excel، ورسوم القطع والأرباح لكل قسم وزبون.</p>
            <span className="ui-go mt-5 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white group-hover:bg-emerald-700">
              الدخول <ArrowLeft className="size-4" />
            </span>
          </LicensedLink>

          {/* Free — Devices & materials guide */}
          <LicensedLink module="guide" href="/guide" className="ui-station-card group flex flex-col rounded-2xl border-2 border-cyan-300 bg-surface p-6 shadow-[var(--shadow-card)] transition-colors hover:border-cyan-500">
            <span className="ui-chip absolute -mt-9 ms-auto inline-flex items-center rounded-full bg-cyan-50 px-2 py-0.5 text-xs font-semibold text-cyan-700">مجانية</span>
            <span className="ui-tile grid size-12 place-items-center rounded-xl bg-gradient-to-br from-cyan-500 to-cyan-700 text-white shadow-sm">
              <Cpu className="size-6" />
            </span>
            <div className="mt-4 text-lg font-bold">دليل المنتجات</div>
            <p className="mt-1 flex-1 text-sm text-muted">بطاقة لكل قسم ومنتجاته (العناية بالبشرة، المكياج، الملابس، الأدوات): طريقة الاستعمال ونوع البشرة والمكونات والصور، مع الطباعة ووضع العرض.</p>
            <span className="ui-go mt-5 inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2.5 text-sm font-semibold text-white group-hover:bg-cyan-700">
              الدخول <ArrowLeft className="size-4" />
            </span>
          </LicensedLink>

          {/* Free — Purchasing */}
          <LicensedLink module="purchasing" href="/store" className="ui-station-card group flex flex-col rounded-2xl border-2 border-amber-300 bg-surface p-6 shadow-[var(--shadow-card)] transition-colors hover:border-amber-500">
            <span className="ui-chip absolute -mt-9 ms-auto inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">مجانية</span>
            <span className="ui-tile grid size-12 place-items-center rounded-xl bg-gradient-to-br from-amber-500 to-amber-700 text-white shadow-sm">
              <ShoppingCart className="size-6" />
            </span>
            <div className="mt-4 text-lg font-bold">المشتريات والمخزن</div>
            <p className="mt-1 flex-1 text-sm text-muted">المشتريات من الموردين والجملة ومتابعة المصروف، والمخزن المشترك مع محطة البيع: الكميات والدفعات والصلاحية، الجرد، واقتراح الشراء.</p>
            <span className="ui-go mt-5 inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white group-hover:bg-amber-700">
              الدخول <ArrowLeft className="size-4" />
            </span>
          </LicensedLink>

          {/* Free — Staff & shifts (fully separate) */}
          <LicensedLink module="roster" href="/roster" className="ui-station-card group flex flex-col rounded-2xl border-2 border-sky-300 bg-surface p-6 shadow-[var(--shadow-card)] transition-colors hover:border-sky-500">
            <span className="ui-chip absolute -mt-9 ms-auto inline-flex items-center rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">مجانية</span>
            <span className="ui-tile grid size-12 place-items-center rounded-xl bg-gradient-to-br from-sky-500 to-sky-700 text-white shadow-sm">
              <Users className="size-6" />
            </span>
            <div className="mt-4 text-lg font-bold">محطة الكادر والدوام</div>
            <p className="mt-1 flex-1 text-sm text-muted">جدول المناوبات الأسبوعي، الحضور والانصراف والتأخير، الإجازات وأرصدتها، السلف وكشف الرواتب الشهري. محطة منفصلة بالكامل.</p>
            <span className="ui-go mt-5 inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white group-hover:bg-sky-700">
              الدخول <ArrowLeft className="size-4" />
            </span>
          </LicensedLink>

          {/* Free — The company's reps: details, commissions, and their orders from «مندوب» */}
          <Link href="/reps" data-testid="reps-card" className="ui-station-card group flex flex-col rounded-2xl border-2 border-fuchsia-300 bg-surface p-6 shadow-[var(--shadow-card)] transition-colors hover:border-fuchsia-500">
            <span className="ui-chip absolute -mt-9 ms-auto inline-flex items-center rounded-full bg-fuchsia-50 px-2 py-0.5 text-xs font-semibold text-fuchsia-700">مجانية</span>
            <span className="ui-tile grid size-12 place-items-center rounded-xl bg-gradient-to-br from-fuchsia-500 to-fuchsia-700 text-white shadow-sm">
              <Smartphone className="size-6" />
            </span>
            <div className="mt-4 text-lg font-bold">محطة المندوبين والتوصيل</div>
            <p className="mt-1 flex-1 text-sm text-muted">مندوبو المبيعات والتوصيل: بياناتهم وزبائنهم وعمولاتهم، وطلباتهم وتحصيلهم من نافذة «مندوب» على هواتفهم، مع شركات التوصيل ومبالغها.</p>
            <span className="ui-go mt-5 inline-flex items-center justify-center gap-1.5 rounded-lg bg-fuchsia-600 px-4 py-2.5 text-sm font-semibold text-white group-hover:bg-fuchsia-700">
              الدخول <ArrowLeft className="size-4" />
            </span>
          </Link>

          {/* Free — Sync between the company's computers (every activated computer) */}
          <Link href="/sync" data-testid="sync-card" className="ui-station-card group flex flex-col rounded-2xl border-2 border-violet-300 bg-surface p-6 shadow-[var(--shadow-card)] transition-colors hover:border-violet-500">
            <span className="ui-chip absolute -mt-9 ms-auto inline-flex items-center rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700">مجانية</span>
            <span className="ui-tile grid size-12 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-violet-700 text-white shadow-sm">
              <RefreshCw className="size-6" />
            </span>
            <div className="mt-4 text-lg font-bold">محطة المزامنة</div>
            <p className="mt-1 flex-1 text-sm text-muted">مزامنة بيانات المحطات بين حواسيب الشركة نفسها: ملف مزامنة من حاسوب يُدخل في الآخر، أو مزامنة تلقائية عبر الإنترنت أو الشبكة المحلية، فيُضاف الناقص ويؤخذ الأحدث.</p>
            <span className="ui-go mt-5 inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white group-hover:bg-violet-700">
              الدخول <ArrowLeft className="size-4" />
            </span>
          </Link>

          {/* About the app — open to everyone */}
          <Link href="/about" data-testid="about-card" className="ui-station-card group flex flex-col rounded-2xl border-2 border-purple-300 bg-surface p-6 shadow-[var(--shadow-card)] transition-colors hover:border-purple-500">
            <span className="ui-chip absolute -mt-9 ms-auto inline-flex items-center rounded-full bg-purple-50 px-2 py-0.5 text-xs font-semibold text-purple-700">للجميع</span>
            <span className="ui-tile grid size-12 place-items-center rounded-xl bg-gradient-to-br from-purple-500 to-purple-700 text-white shadow-sm">
              <Info className="size-6" />
            </span>
            <div className="mt-4 text-lg font-bold">عن التطبيق</div>
            <p className="mt-1 flex-1 text-sm text-muted">شرح التطبيق وكل محطة وميزاتها بالتفصيل مع صور مبسّطة: البدء السريع، النصائح، الأسئلة الشائعة، البيانات والنسخ الاحتياطي، والدعم.</p>
            <span className="ui-go mt-5 inline-flex items-center justify-center gap-1.5 rounded-lg bg-purple-600 px-4 py-2.5 text-sm font-semibold text-white group-hover:bg-purple-700">
              الدخول <ArrowLeft className="size-4" />
            </span>
          </Link>
        </div>

        {/* Contact */}
        <div className="mt-10 flex flex-col items-center gap-2 border-t border-line pt-6 text-center">
          <div className="text-sm font-semibold">للاشتراك والتفعيل والدعم الفني</div>
          <a href="tel:07803993585" className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-base font-bold tabular-nums shadow-[var(--shadow-card)] hover:border-brand" dir="ltr">
            <Phone className="size-4 text-brand-dark" /> 07803993585
          </a>
          {/* The version this device runs (the saved offline copy may be older than the site). */}
          <div className="mt-2 text-[11px] text-muted" data-testid="app-version">الإصدار: <span dir="ltr" className="tabular-nums">{process.env.LAB_VERSION}</span></div>
        </div>

        {/* Appearance, about SPIR, privacy and disclaimer */}
        <WelcomeFooter />
        <p className="mt-6 text-center text-[11px] text-muted">© <span className="tabular-nums">{new Date().getFullYear()}</span> SPIR — جميع الحقوق محفوظة</p>
      </div>
    </div>
  );
}
