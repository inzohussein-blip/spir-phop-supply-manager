import { redirect } from "next/navigation";

/** Moved out of the sales station — old links and bookmarks still arrive. */
export default async function Moved({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = new URLSearchParams(Object.entries(await searchParams).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : v != null ? [[k, v]] : [])));
  redirect(q.size ? `/accounts/forecast?${q}` : "/accounts/forecast");
}
