"use client";

/**
 * Local, offline-first store of the sales station (محطة البيع) — labs, devices, items with
 * prices and stock, stock movements, sales and the report settings. Everything lives in this
 * browser's storage (lib/local/kv) under "station.*", shared on this device with the accounts
 * and statistics stations (they only read it); when the company links its database, the
 * devices share it through the sync (lib/sync).
 *
 * The write functions take FormData / plain objects and answer like the admin panel's server
 * actions, so the same screens (components/labs, inventory, pos…) serve both versions.
 *
 * Kept in parts by subject (lib/supply/store/*): every screen imports from here, as before.
 */

export * from "./store/base";
export * from "./store/labs";
export * from "./store/stock";
export * from "./store/sales";
export * from "./store/reports";
