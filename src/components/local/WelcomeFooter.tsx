"use client";

import { Palette, Building2, ShieldCheck, Scale, ChevronDown } from "lucide-react";
import { SiteThemeSwitch } from "@/components/local/LocalTheme";
import { UiSwitch } from "@/components/local/UiSwitch";

const card = "rounded-2xl border border-line bg-surface p-5 text-start shadow-[var(--shadow-card)]";

/** One policy, folded under its title (open to read). */
function Policy({ id, icon, title, children }: { id: string; icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <details className={`${card} group`} data-testid={id}>
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        <span className="[&>svg]:size-4 text-brand-dark">{icon}</span> {title}
        <ChevronDown className="ms-auto size-4 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-3 space-y-2 text-xs leading-6 text-muted">{children}</div>
    </details>
  );
}

/**
 * The bottom of the welcome page: the appearance (light / dark / the computer's), who SPIR is,
 * and the privacy policy and disclaimer.
 */
export function WelcomeFooter() {
  return (
    <div className="mt-8 grid items-start gap-4 md:grid-cols-2" data-testid="welcome-footer">
      <div className={card} data-testid="welcome-theme">
        <div className="mb-1 flex items-center gap-2 text-sm font-semibold"><Palette className="size-4 text-brand-dark" /> المظهر</div>
        <p className="mb-3 text-xs text-muted">فاتح افتراضياً، أو غامق، أو «تلقائي» حسب إعداد الجهاز. تتبعه كل محطة مضبوطة على «كالصفحة الرئيسية» في إعداداتها.</p>
        <SiteThemeSwitch />
        <div className="mt-5 border-t border-line pt-4">
          <div className="mb-1 flex items-center gap-2 text-sm font-semibold"><Palette className="size-4 text-brand-dark" /> الثيم (شكل التصميم)</div>
          <p className="mb-3 text-xs text-muted">التصميم القديم هو الافتراضي. اختر الثيم الجديد (بلون تختاره)، أو ارجع إلى القديم ليظهر المشروع كله كما كان. يُحفظ على هذا الجهاز.</p>
          <UiSwitch />
        </div>
      </div>

      <div className={card} data-testid="about-spir">
        <div className="mb-1 flex items-center gap-2 text-sm font-semibold"><Building2 className="size-4 text-brand-dark" /> عن SPIR</div>
        <p className="text-xs leading-6 text-muted">
          <b className="text-ink">SPIR</b> شركة برمجة متخصصة في تطوير الأنظمة والتطبيقات، ومنها منظومة مستودعات البيع أونلاين هذه:
          محطات تعمل على حاسوب الشركة بدون إنترنت، ولوحة إدارة كاملة، مع التفعيل والتحديثات والدعم الفني.
        </p>
      </div>

      <Policy id="privacy" icon={<ShieldCheck />} title="سياسة الخصوصية">
        <p>بيانات المحطات (الزبائن والفواتير والديون والمخزن والمشتريات والطلبات والكادر والمندوبون وغيرها) تُحفظ على جهاز الشركة نفسه، ولا تُرسل إلى أي جهة.</p>
        <p>عند تفعيل رمز الشركة يتصل الجهاز بالخادم للتحقق من الاشتراك فقط (الرمز ومعرّف الجهاز وإصدار البرنامج)، دون أي بيانات للزبائن أو الفواتير.</p>
        <p>بيانات كل شركة منفصلة عن غيرها. المزامنة بين حواسيب الشركة لا تعمل إلا إذا شغّلتها الشركة بنفسها، وتمر حينها عبر قاعدة بيانات الشركة الخاصة أو خادم شبكتها المحلية فقط، ولا تصل إلى حواسيب شركة أخرى. ملف المزامنة يحمل رمز الشركة ولا يُدخل إلا في حواسيبها.</p>
        <p>لوحة الإدارة الكاملة تعمل لكل شركة في قسم مستقل خاص بها لا تراه أي شركة أخرى، حتى تربط قاعدة بياناتها الخاصة (بنفسها أو بمساعدة المزوّد) فتنتقل اللوحة إليها.</p>
        <p>«محطة المندوبين والتوصيل» ونافذة «مندوب»: ما تنشره الشركة لمندوبيها (أسماؤهم ونسبهم وزبائنهم وأسعار المنتجات) وطلباتهم يُحفظ في قاعدة بيانات الشركة الخاصة. لا يُرفع رمز المندوب السري نفسه بل بصمته فقط، ولا يرى المندوب إلا زبائنه وطلباته وعمولته.</p>
        <p>رموز الدخول (PIN) للمحطات تُحفظ على الجهاز كبصمة فقط، وما يعيّنه المزوّد منها يُحفظ عنده كبصمة أيضاً — لا يمكن قراءة الرمز نفسه.</p>
        <p>صفحة «عن التطبيق» لا تحفظ أي بيانات، وتعمل دون رمز شركة.</p>
        <p>لا نبيع أي بيانات ولا نشاركها مع أي طرف. الشركة مسؤولة عن حماية أجهزتها ونسخها الاحتياطية وقاعدة بياناتها الخاصة وعن حقوق وصول موظفيها ومندوبيها.</p>
        <p className="text-[11px]">آخر تحديث: <span dir="ltr">2026-10-03</span></p>
      </Policy>

      <Policy id="disclaimer" icon={<Scale />} title="إخلاء المسؤولية">
        <p className="font-semibold text-ink">نحن لا نتحمل أي مسؤولية.</p>
        <p>يُقدَّم البرنامج «كما هو» أداةً مساعدة لتنظيم عمل المتجر الإلكتروني ومستودعه، ولا تتحمل SPIR أي مسؤولية عن:</p>
        <ul className="list-disc space-y-1 ps-5">
          <li>صحة الفواتير والأسعار والخصومات والأرصدة والديون والحسابات والأرباح والعمولات المُدخلة أو المحسوبة أو المطبوعة؛</li>
          <li>كميات المخزن وتواريخ الانتهاء والجرد واقتراحات الشراء وتوقّع حاجة الزبائن؛</li>
          <li>أسعار المورّدين ومواقعهم وأسعار الصرف وتأخر الشحن أو تلف البضاعة لديهم؛</li>
          <li>أي معلومة في «دليل المنتجات» (طريقة الاستعمال والمكونات ونوع البشرة)، ولا عن أي استخدام لها؛</li>
          <li>طلبات المندوبين وما يُتفق عليه معهم، وأي تعامل مالي بين الشركة وزبائنها أو مندوبيها؛</li>
          <li>فقدان البيانات أو تلفها لأي سبب، بما فيه عدم أخذ نسخة احتياطية أو مشكلة في قاعدة بيانات الشركة الخاصة؛</li>
          <li>أي ضرر مباشر أو غير مباشر ينتج عن استخدام البرنامج أو تعذّر استخدامه.</li>
        </ul>
        <p>
          محتوى «دليل المنتجات» تكتبه الشركة أو تعدّله، وهو لا يغني عن نشرات الشركات المصنّعة للمنتجات وتعليمات الجهات الصحية؛
          والشركة وحدها مسؤولة عن مراجعته وتصحيحه واعتماده.
        </p>
        <p>مراجعة الفواتير والأسعار والحسابات والمستندات واعتمادها مسؤولية الشركة وحدها. استخدام البرنامج يعني الموافقة على ذلك.</p>
        <p className="text-[11px]">آخر تحديث: <span dir="ltr">2026-10-03</span></p>
      </Policy>
    </div>
  );
}
