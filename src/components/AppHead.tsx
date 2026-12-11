import { uiScript } from "@/lib/local/uiScript";

/** The <head> shared by both frames (the admin panel's and the stations'): the app icon, the build
 *  id for the stations' offline copy, and the look and theme applied before paint. */
export function AppHead() {
  return (
    // eslint-disable-next-line @next/next/no-head-element -- a root layout's own <head> (App Router), shared by both frames
    <head>
      <link rel="manifest" href="/manifest.webmanifest" />
      <meta name="theme-color" content="#1d4ed8" />
      <link rel="apple-touch-icon" href="/icon-192.png" />
      {/* Build id for the stations' offline copy (public/local-sw.js). */}
      <meta name="lab-build" content={process.env.LAB_BUILD} />
      {/* The look (classic by default, or the new green one chosen on the welcome page), before paint. */}
      <script dangerouslySetInnerHTML={{ __html: uiScript }} />
      {/* No-flash theme: light unless dark (or the computer's look) was chosen, applied before paint. */}
      <script
        dangerouslySetInnerHTML={{
          __html: `try{var t=localStorage.getItem('lab-theme');if(t==='dark'||(t==='auto'&&window.matchMedia&&matchMedia('(prefers-color-scheme:dark)').matches)){document.documentElement.setAttribute('data-theme','dark')}}catch(e){}`,
        }}
      />
    </head>
  );
}
