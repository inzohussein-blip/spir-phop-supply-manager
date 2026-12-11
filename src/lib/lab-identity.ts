import "server-only";
import { cache } from "react";
import { getSettings } from "@/lib/settings";
import { DEFAULT_SETTINGS } from "@/lib/settings-shared";

/**
 * The company's identity on its admin panel (name and logo on the panel and the sign-in page),
 * read from Settings (lib/settings) — kept in the company's own database, so each shows its own.
 */
export interface LabIdentity {
  /** The company's name. */
  name: string;
  /** The logo as an image data URL ("" → the default logo). */
  logo: string;
  subtitle: string;
  footer: string;
}

export const DEFAULT_LAB_NAME = DEFAULT_SETTINGS.companyName;
export const DEFAULT_LAB_LOGO = "/app-logo.png";

/** What to show: the company's own name and logo, or the defaults. */
export const labName = (i: LabIdentity) => i.name || DEFAULT_LAB_NAME;
export const labLogo = (i: LabIdentity) => i.logo || DEFAULT_LAB_LOGO;

/** Once per request (the panel's layout and the page both ask). */
export const getLabIdentity = cache(async (): Promise<LabIdentity> => {
  const s = await getSettings();
  return { name: s.companyName, logo: s.logo, subtitle: s.tagline, footer: [s.address, s.phone].filter(Boolean).join(" - ") };
});
