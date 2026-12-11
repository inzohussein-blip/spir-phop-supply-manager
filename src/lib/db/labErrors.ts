/** «لوحة الإدارة تحتاج قاعدة بيانات خاصة بشركتك» (components/NeedsDbGate) before the panel opens:
 *  hidden — a company without a database of its own lands on the welcome page instead, and the
 *  panel stays closed. The screen is kept and still opens at /connect-db; true shows it again. */
export const SHOW_NEEDS_DB_GATE = false;

/** Messages for the full admin panel's own database (shared by /license and the panel's Settings). */
export const ADMIN_DB_ERRORS: Record<string, string> = {
  bad_url: "رابط الاتصال غير صحيح — يبدأ بـ postgresql://",
  bad_config: "رابط الاتصال غير صحيح — يبدأ بـ postgresql://",
  private_host: "عنوان قاعدة البيانات داخلي — استخدم عنواناً يصل إليه الإنترنت.",
  unreachable: "تعذّر الوصول إلى قاعدة البيانات — تحقّق من العنوان والاتصال.",
  auth: "تعذّر الدخول إلى قاعدة البيانات — تحقّق من اسم المستخدم وكلمة المرور في الرابط.",
  tls: "شهادة TLS لخادم القاعدة غير موثوقة أو لا يدعم TLS — لخادم بشهادة ذاتية أضف ‎?sslmode=no-verify‎ إلى الرابط.",
  db: "رفضت قاعدة البيانات الطلب (تحقّق من صلاحيات المستخدم لإنشاء الجداول).",
  no_admin: "القاعدة جديدة بلا مستخدمين — أدخل اسم مستخدم وكلمة مرور لحساب المدير الأول.",
  bad_account: "اسم المستخدم (حرفان على الأقل، بلا مسافات) وكلمة المرور (6 أحرف على الأقل).",
  no_secret: "الخادم يحتاج AUTH_SECRET ليحفظ بيانات الاتصال مشفّرة.",
  not_found: "الرمز غير موجود.",
  no_code: "هذه الميزة لجهاز مفعّل برمز شركة يتضمّن لوحة الإدارة الكاملة.",
  forbidden: "للمدير فقط.",
  owner_set: "قاعدة هذه اللوحة ضبطها صاحب الرموز — يغيّرها من صفحة الرموز.",
  needs_db: "لوحة الإدارة لهذه الشركة تحتاج قاعدة بيانات خاصة بها قبل أن تُفتح.",
  needs_db_rule: "لوحة الإدارة تحتاج قاعدة بيانات خاصة — لا يمكن إرجاعها إلى قاعدة الموقع.",
};
export const adminDbError = (code?: string) => ADMIN_DB_ERRORS[code ?? ""] ?? ADMIN_DB_ERRORS.db;
