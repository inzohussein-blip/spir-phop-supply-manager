import { randomBytes } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";

// One id per build, written into every page as <meta name="lab-build">: the stations'
// offline copy (public/local-sw.js) compares it to know when a newer version is out.
const LAB_BUILD = process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || randomBytes(8).toString("hex");
// The version people see (welcome page, code manager): when this build was made, Baghdad time.
const LAB_VERSION = (() => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const v = (t) => parts.find((x) => x.type === t).value;
  return `${v("year")}.${v("month")}.${v("day")}-${v("hour")}${v("minute")}`;
})();

// Images placed in public/guide-images (sub-folders allowed) become the devices guide's image
// library: the same on every device, part of the app (and of its offline copy), no database needed.
const GUIDE_STATIC_IMAGES = (() => {
  const dir = "public/guide-images";
  if (!existsSync(dir)) return "[]";
  const files = readdirSync(dir, { recursive: true }).map(String)
    .filter((f) => /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(f))
    .map((f) => "/guide-images/" + f.split("\\").join("/"))
    .sort((a, b) => a.localeCompare(b));
  return JSON.stringify(files);
})();

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // A local-copy package (scripts/make-local-package.mjs): a self-contained server in its own folder,
  // so building one leaves the usual build (.next) alone.
  ...(process.env.LOCAL_PACKAGE === "1" ? { output: "standalone", distDir: ".next-local" } : {}),
  // One 404 page for the whole app (src/app/global-not-found.tsx): the stations and the admin panel
  // have root layouts of their own.
  experimental: { globalNotFound: true },
  env: {
    LAB_BUILD, LAB_VERSION, GUIDE_STATIC_IMAGES,
    // A local-copy package: the provider's public key, built in (server and browser), for activation without internet.
    LOCAL_LICENSE_PUB: process.env.LOCAL_LICENSE_PUB ?? "",
  },
  // PGlite ships a WASM Postgres; keep it (and node-postgres) out of the
  // bundler so they load as normal Node dependencies at runtime.
  serverExternalPackages: [
    "@electric-sql/pglite",
    "pg",
  ],
  // The PGlite fallback reads these SQL files at runtime; make sure Vercel's
  // function bundle includes them (they aren't statically imported).
  outputFileTracingIncludes: {
    "/**": ["./supabase/migrations/**", "./supabase/seed.sql"],
  },
  // Every answer: no other site may show these pages inside a frame (the owner's code manager, the
  // stations — a hidden frame could make someone press or type there), files are taken as the type
  // they are sent as, and an address opened from here tells other sites only this site's name.
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    }];
  },
  // The code manager lives at /license; the old address keeps working.
  async redirects() {
    return [{ source: "/licenses", destination: "/license", permanent: true }];
  },
  // A page with an id in its address (an invoice, a receipt, a statement…) is one page for every id: it
  // reads the id from the address bar and its data from this device. So every id is served the one
  // built copy («_») straight from the CDN — never rendered on the server, never stored there per id.
  async rewrites() {
    return ["/station/invoice", "/station/page", "/station/quote", "/station/statement", "/station/receipt", "/station/letters/view", "/guide/device"]
      .map((base) => ({ source: `${base}/:id`, destination: `${base}/_` }));
  },
};
export default nextConfig;
