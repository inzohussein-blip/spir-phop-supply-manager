import "server-only";
import { licensingEnabled, getContact, getPrefs, signOff, passwordSet } from "@/lib/license/server";
import { localLicenseOn } from "@/lib/license/env";
import { installId, packageContact, savedLocal } from "@/lib/license/local";

/** Is the lab-code system switched on, the contact line shown on the activation / lock screens, and
 *  whether a lab may register itself (/signup) — for /api/license and the daily check (/api/daily). */
export async function licenseStatus(): Promise<Record<string, unknown>> {
  // The company's local copy built with the provider's key: activated by a code typed in, no internet.
  // Its installation number, and the activation kept here (the company's other computers take it).
  if (localLicenseOn()) {
    const saved = savedLocal();
    return { enabled: true, contact: packageContact(), signup: false, local: { install: installId(), ...(saved ?? {}) } };
  }
  const enabled = licensingEnabled();
  const contact = enabled ? await getContact().catch(() => "") : "";
  const signup = enabled ? await getPrefs().then((p) => p.selfSignup).catch(() => false) : false;
  // Switched off by the owner (the codes database still there): signed, so devices activated before accept it.
  const off = !enabled && !passwordSet() ? await signOff().catch(() => null) : null;
  return { enabled, contact, signup, ...(off ? { off } : {}) };
}
