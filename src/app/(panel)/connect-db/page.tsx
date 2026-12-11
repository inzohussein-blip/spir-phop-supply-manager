import { redirect } from "next/navigation";
import { labDbProblem } from "@/lib/db/lab";
import { NeedsDbGate } from "@/components/NeedsDbGate";

export const dynamic = "force-dynamic";

/** «لوحة الإدارة تحتاج قاعدة بيانات خاصة بشركتك», kept while hidden from the start (see
 *  SHOW_NEEDS_DB_GATE): opened only by this address, and only while the company's code still has
 *  no database of its own — otherwise to the panel. */
export default async function ConnectDbPage() {
  const problem = await labDbProblem();
  if (problem?.code !== "needs_db") redirect("/");
  return <NeedsDbGate />;
}
