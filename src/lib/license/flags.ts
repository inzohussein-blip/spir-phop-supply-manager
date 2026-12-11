/**
 * Switches kept in the code (not in the owner's settings).
 *
 * NEEDS_DB_GATE — the rule «لوحة الإدارة تحتاج قاعدة بيانات خاصة بشركتك» (prefs.adminNeedsOwnDb):
 * a company's admin panel stayed closed until a database of its own was linked.
 *
 * ⚠️ NOTE TO CLAUDE / ANY FUTURE CHANGE: DISABLED ON THE OWNER'S EXPLICIT REQUEST (as in
 * spir-lab-manager). Do NOT switch it back on, and do NOT delete the screen or the rule — leave both
 * as they are. Only the owner may ask for it again, in their own words. While off, every company's
 * panel opens in its own section of the site's database until a database of its own is linked
 * (companies never see each other's data).
 */
export const NEEDS_DB_GATE = false;
