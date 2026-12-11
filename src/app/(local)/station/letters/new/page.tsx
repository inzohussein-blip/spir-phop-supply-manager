"use client";

import { useEffect, useState } from "react";
import { PageHeader } from "@/components/ui/primitives";
import { LetterForm, type ItemPick } from "@/components/letters/LetterForm";
import { getLetter, getLetterSettings, letterSheetSettings, saveLetter, type Letter } from "@/lib/supply/letters";
import { getItems } from "@/lib/supply/store";
import { getUnits } from "@/lib/supply/service";
import { readLS, todayYmd, addDays } from "@/lib/local/util";
import type { AppSettings } from "@/lib/settings-shared";

/** New letter — or edit one with ?edit=<id>. */
export default function NewLetter() {
  const [v, setV] = useState<{ s: AppSettings; existing: Letter | null; recipients: string[]; people: string[]; picks: ItemPick[]; validTo: string | null; fromGov: string; qr: boolean } | null>(null);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("edit");
    // Linked to the other stations on this device: suppliers (purchasing), staff (roster), the sales
    // station's items and the devices installed at the labs (with their serial numbers).
    const recipients = readLS<{ name: string }[]>("purchasing.suppliers.v1", []).map((x) => x.name).filter(Boolean);
    const people = readLS<{ name: string; active?: boolean }[]>("roster.staff.v1", []).filter((x) => x.active !== false).map((x) => x.name).filter(Boolean);
    const picks: ItemPick[] = [
      ...getItems().filter((i) => i.is_active).sort((a, b) => a.name.localeCompare(b.name)).map((i) => ({ label: i.name, unit: "كت" })),
      ...getUnits().map((u) => ({ label: `${u.model} — ${u.lab_name}`, serial: u.serial || null, unit: "جهاز" })),
    ];
    const ls = getLetterSettings();
    // Device data and the address bar are read once mounted.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setV({ s: letterSheetSettings(), existing: id ? getLetter(id) : null, recipients, people, picks, validTo: ls.validDays ? addDays(todayYmd(), ls.validDays) : null, fromGov: ls.fromGov, qr: ls.qr });
  }, []);
  if (!v) return null;
  return (
    <div>
      <PageHeader title={v.existing ? `تعديل كتاب التخويل ${v.existing.letter_no}` : "كتاب تخويل جديد"} subtitle="املأ الحقول وشاهد الكتاب مباشرة — نص الكتاب والترويسة من إعدادات المحطة" />
      <LetterForm s={v.s} existing={v.existing} defaultDate={todayYmd()} save={saveLetter} viewBase="/station/letters/view" recipients={v.recipients} people={v.people}
        extended picks={v.picks} defaults={{ validTo: v.validTo, fromGov: v.fromGov }} qr={v.qr} />
    </div>
  );
}
