import { PageHeader } from "@/components/ui/primitives";
import { Calculators } from "@/components/panel/Calculators";

/** «أدوات» (after spir-lab-manager): calculators for the desk — margin, discount, landed cost to
 *  price, reagent use, tax. Nothing is saved (only the exchange rate, on this device). */
export default function ToolsPage() {
  return (
    <div data-testid="tools">
      <PageHeader title="أدوات وحاسبات" subtitle="حاسبات سريعة للتسعير والخصم والاستهلاك — لا تُحفظ نتائجها" />
      <Calculators />
    </div>
  );
}
