import { redirect } from "next/navigation";

/** «سجل النشاط» is a section of the station's settings now — old links still arrive. */
export default function Moved() {
  redirect("/station/settings#audit");
}
