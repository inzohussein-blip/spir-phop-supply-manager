import { redirect } from "next/navigation";

/** Moved into «محطة المندوب» — old links and bookmarks still arrive. */
export default function Moved() {
  redirect("/reps/order");
}
