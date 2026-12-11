import { redirect } from "next/navigation";

/** «كتب التخويل» moved into the sales station — an old link (with ?edit=) still arrives. */
export default async function Moved({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  redirect(edit ? `/station/letters/new?edit=${encodeURIComponent(edit)}` : "/station/letters/new");
}
