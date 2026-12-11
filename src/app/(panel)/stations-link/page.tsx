import { Download } from "lucide-react";
import { PageHeader, Card } from "@/components/ui/primitives";
import { StationImport } from "@/components/panel/Phase6Tools";

/** «ربط المحطات» (after spir-lab-manager): the local stations and the panel exchange files — a
 *  station's sales come into the panel, the panel's prices go out to the stations. */
export default function StationsLinkPage() {
  return (
    <div data-testid="stations-link">
      <PageHeader title="ربط المحطات المحلية باللوحة" subtitle="المحطات تعمل بلا إنترنت على حواسيبها؛ تتبادل مع اللوحة ملفات: مبيعات المحطة تدخل اللوحة، وأسعار اللوحة تذهب إلى المحطات" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="mb-1 font-semibold">من المحطة إلى اللوحة</div>
          <p className="mb-3 text-xs text-muted">في محطة البيع: الإعدادات ← «تصدير نسخة احتياطية» (أو ملف من محطة المزامنة)، ثم أدخله هنا.</p>
          <StationImport />
        </Card>
        <Card>
          <div className="mb-1 font-semibold">من اللوحة إلى المحطات</div>
          <p className="mb-3 text-xs text-muted">نزّل قائمة الأسعار، ثم في كل محطة بيع: الإعدادات ← «قائمة أسعار من لوحة الإدارة». المادة بنفس الاسم والجهاز تأخذ السعر والخصم والكلفة، ورصيدها لا يتغيّر.</p>
          <a href="/api/price-list" download className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white" data-testid="price-list-download"><Download className="size-4" /> قائمة الأسعار للمحطات</a>
        </Card>
      </div>
    </div>
  );
}
