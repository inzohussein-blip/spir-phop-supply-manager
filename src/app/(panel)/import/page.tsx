import { PageHeader, Card } from "@/components/ui/primitives";
import { Importer } from "@/components/panel/Importer";

/** «الاستيراد من Excel»: items with their prices, or labs, from a spreadsheet — previewed first. */
export default function ImportPage() {
  return (
    <div data-testid="import">
      <PageHeader title="الاستيراد من Excel" subtitle="أدخل قائمة المنتجات والأسعار أو الزبائن دفعة واحدة من ملف — تُعرض أولاً للمراجعة ثم تُحفظ كلها معاً أو لا شيء" />
      <Card><Importer /></Card>
    </div>
  );
}
