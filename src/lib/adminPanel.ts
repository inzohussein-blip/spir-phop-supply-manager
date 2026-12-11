/**
 * The full admin panel («لوحة الإدارة الكاملة»): switched off — every page of it leads back to the
 * welcome page, where its card says «قريباً». Nothing of it is deleted; a site built and started with
 * ADMIN_PANEL_OPEN=1 opens it again (as before: by the company code where codes are on).
 * Off, it costs the hosting nothing: each panel page ran the server many times (its menu's prefetches,
 * the notifications bell every minute).
 */
export const adminPanelOpen = () => process.env.ADMIN_PANEL_OPEN === "1";
