import { NextResponse } from "next/server";
import { licenseStatus } from "@/lib/license/status";

/** Is the lab-code system switched on, the contact line shown on the activation / lock screens,
 *  and whether a lab may register itself (/signup). */
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await licenseStatus(), { headers: { "cache-control": "no-store" } });
}
