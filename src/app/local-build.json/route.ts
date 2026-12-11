/** The build the site serves now, as a static file (made at build time, served by the CDN without
 *  running anything): the stations' offline copy (public/local-sw.js) asks it to know whether a
 *  newer version exists, instead of rendering a page on the server each time. */
export const dynamic = "force-static";

export function GET() {
  return Response.json({ build: process.env.LAB_BUILD ?? "" });
}
