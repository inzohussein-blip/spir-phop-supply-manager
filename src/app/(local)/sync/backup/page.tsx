"use client";

import { DatabaseBackup } from "lucide-react";
import { PageHead } from "@/components/sync/ui";
import { BackupWindow } from "@/components/sync/BackupWindow";

/** «النسخ الاحتياطي»: this device's full backup and its schedule (every 3 months by default), in the sync station. */
export default function SyncBackupPage() {
  return (
    <div className="space-y-5" data-testid="backup-page">
      <PageHead icon={<DatabaseBackup />} title="النسخ الاحتياطي" sub="كل محطات هذا الجهاز في ملف واحد، وجدولته وخياراته" />
      <BackupWindow />
    </div>
  );
}
