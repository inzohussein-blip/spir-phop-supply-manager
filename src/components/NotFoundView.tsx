import Link from "next/link";

/** «الصفحة غير موجودة», in the app's own look — for an address that matches no page. */
export function NotFoundView() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center p-6" data-testid="not-found">
      <div className="max-w-md rounded-2xl border border-line bg-surface p-8 text-center shadow-sm">
        <div className="mb-1 text-4xl font-extrabold text-brand-dark">404</div>
        <div className="mb-2 text-lg font-bold">الصفحة غير موجودة</div>
        <p className="mb-5 text-sm text-muted">ربما تغيّر العنوان أو كُتب خطأً.</p>
        <Link href="/welcome" className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">الصفحة الرئيسية</Link>
      </div>
    </div>
  );
}
