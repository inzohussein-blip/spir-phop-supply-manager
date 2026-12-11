import { getSettings } from "@/lib/settings";
import { PageHeader } from "@/components/ui/primitives";
import { LetterForm } from "@/components/letters/LetterForm";
import { today } from "@/lib/utils";
import { saveLetter } from "@/app/actions/letters";
import { letterPicks, panelLetter } from "@/lib/panel/letters";
import { getPanelPrefs } from "@/lib/panel/prefs";
import { query } from "@/lib/db";

export const dynamic = "force-dynamic";

/** New letter — or edit one with ?edit=<id>. The full letter, as in the letters station. */
export default async function NewLetterPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  const existing = edit ? await panelLetter(edit) : null;
  const [s, prefs, picks, labs] = await Promise.all([
    getSettings(), getPanelPrefs(), letterPicks(),
    query<{ name: string }>(`select name from labs where coalesce(is_active, true) order by name limit 1000`),
  ]);
  const day = today();
  const validTo = prefs.letterValidDays ? new Date(Date.parse(`${day}T00:00:00Z`) + prefs.letterValidDays * 86_400_000).toISOString().slice(0, 10) : null;
  return (
    <div>
      <PageHeader title={existing ? `تعديل كتاب التخويل ${existing.letter_no}` : "كتاب تخويل جديد"} subtitle="املأ الحقول وشاهد الكتاب مباشرة — نص الكتاب ومدته من الإعدادات" />
      <LetterForm s={s} existing={existing} defaultDate={day} save={saveLetter} viewBase="/authorizations"
        extended picks={picks} recipients={labs.map((l) => l.name)} defaults={{ validTo, fromGov: prefs.letterFromGov }} qr={prefs.letterQr} />
    </div>
  );
}
