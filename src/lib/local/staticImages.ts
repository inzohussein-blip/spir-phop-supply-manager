/**
 * The project's own images (public/guide-images, listed at build time — next.config): the same on
 * every device and part of the app, so a record pointing to one needs no database. A record keeps
 * the image's path ("/guide-images/devices/xn-350.jpg") where a stored image keeps its id.
 */
export interface StaticImage { path: string; caption: string }

export const STATIC_PREFIX = "/guide-images/";
export const isStaticImage = (id?: string) => !!id && id.startsWith(STATIC_PREFIX);

/** «devices/xn-350.jpg» → «xn 350» (the file name, readable). */
const captionOf = (path: string) =>
  decodeURIComponent(path.slice(STATIC_PREFIX.length)).replace(/\.[a-z0-9]+$/i, "").split("/").pop()!.replace(/[-_]+/g, " ").trim();

export const STATIC_IMAGES: StaticImage[] = (() => {
  try {
    const list = JSON.parse(process.env.GUIDE_STATIC_IMAGES || "[]") as unknown;
    return Array.isArray(list) ? list.filter((p): p is string => typeof p === "string" && isStaticImage(p)).map((path) => ({ path, caption: captionOf(path) })) : [];
  } catch { return []; }
})();
