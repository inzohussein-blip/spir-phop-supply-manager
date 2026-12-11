import { redirect } from "next/navigation";

/** «كتب التخويل» moved into the sales station — a saved letter's old link (or its QR) still arrives. */
export default async function Moved({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/station/letters/view/${encodeURIComponent(id)}`);
}
