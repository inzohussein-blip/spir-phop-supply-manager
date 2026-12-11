import { redirect } from "next/navigation";

/** «كتب التخويل» moved into the sales station — old links and bookmarks still arrive. */
export default function Moved() {
  redirect("/station/settings#letters");
}
