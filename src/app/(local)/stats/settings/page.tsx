import { redirect } from "next/navigation";

/** Moved into «الحسابات والإحصائيات» — old links and bookmarks still arrive. */
export default function Moved() {
  redirect("/accounts/settings#stats");
}
