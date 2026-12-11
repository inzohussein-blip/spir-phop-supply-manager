import { PageHeader, Card } from "@/components/ui/primitives";
import { getSettings } from "@/lib/settings";
import { ReportCustomizer } from "@/components/settings/ReportCustomizer";
import { updateImage, updateSettings } from "@/app/actions/settings";
import { labCodeId } from "@/lib/db/lab";
import { getAdminDb } from "@/lib/license/server";
import { connHost } from "@/lib/sync/protocol";
import { LabDbCard } from "@/components/LabDbCard";
import { PanelPrefsForm } from "@/components/panel/MoneyControls";
import { getPanelPrefs } from "@/lib/panel/prefs";
import { PanelBackupCard } from "@/components/panel/PanelBackupCard";
import { SnapshotsCard } from "@/components/panel/Phase6Tools";
import { listSnapshots } from "@/lib/panel/snapshots";

export const dynamic = "force-dynamic";

function Row({ label, value, ok }: { label: string; value: string; ok?: boolean }) {
  return (
    <div className="flex items-center justify-between border-b border-line py-3 last:border-0">
      <span className="text-sm text-muted">{label}</span>
      <span
        className={
          "rounded-full px-2.5 py-0.5 text-xs font-semibold " +
          (ok === undefined ? "bg-canvas text-ink" : ok ? "bg-teal-50 text-brand-dark" : "bg-amber-50 text-amber-700")
        }
      >
        {value}
      </span>
    </div>
  );
}

export default async function SettingsPage() {
  const s = await getSettings();
  const lid = await labCodeId();
  const own = lid ? await getAdminDb(lid).catch(() => null) : null;
  const hostedDb = !!process.env.DATABASE_URL || !!own;

  return (
    <div>
      <PageHeader
        title="الإعدادات — تخصيص التقارير"
        subtitle="شعار الشركة، الترويسة الفوقية والتحتية، العناوين والشروط، وما يظهر في الفاتورة — تتحكم بشكل الـ PDF النهائي دون لمس الكود"
      />
      <Card className="mb-4">
        <div className="mb-2 font-semibold">البيع الآجل والسلة والمخزن والمندوبون والصيانة</div>
        <PanelPrefsForm {...(await getPanelPrefs())} />
      </Card>
      <ReportCustomizer initial={s} api={{ save: updateSettings, image: updateImage }} />

      <div className="mt-6 grid max-w-4xl gap-4 lg:grid-cols-2">
        <Card>
          <div className="mb-2 font-semibold">قاعدة البيانات</div>
          <Row label="وضع التخزين" value={own ? "قاعدة الشركة الخاصة" : lid ? "قسم الشركة في قاعدة الموقع (بقرار صاحب الرموز)" : hostedDb ? "قاعدة مستضافة (دائمة)" : "PGlite (محلي على هذا الحاسوب)"} ok={hostedDb} />
          <Row label="النموذج" value="Postgres" />
          <div className="mt-4 border-t border-line pt-4"><PanelBackupCard /></div>
          <div className="mt-4 border-t border-line pt-4"><SnapshotsCard hours={(await getPanelPrefs()).autoBackupHours} keep={(await getPanelPrefs()).autoBackupKeep} list={await listSnapshots().catch(() => [])} /></div>
        </Card>
        <Card>
          <div className="mb-2 font-semibold">حول التطبيق</div>
          <Row label="الاسم" value="Spir Supply Manager" />
          <Row label="الواجهة" value="عربي RTL · فاتح/داكن" />
          <Row label="واتساب" value="مشاركة ملف PDF / روابط wa.me" />
        </Card>
      </div>
      {lid && <div className="mt-4 max-w-4xl"><LabDbCard host={own ? connHost(own.conn) : ""} by={own?.by ?? ""} /></div>}
    </div>
  );
}
