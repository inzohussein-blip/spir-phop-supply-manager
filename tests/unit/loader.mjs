// Lets the unit tests import the app's own modules as they are: TypeScript and TSX (turned into
// JavaScript with the project's TypeScript), the "@/…" paths (→ src/…) and paths without an extension.
// Registered by tests/unit/register.mjs (npm test).
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import ts from "typescript";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src");
const EXT = [".ts", ".tsx", "/index.ts", "/index.tsx"];
const file = (p) => existsSync(p) && statSync(p).isFile();

function find(base) {
  if (file(base)) return base;
  for (const e of EXT) if (file(base + e)) return base + e;
  return null;
}

export async function resolve(spec, ctx, next) {
  if (spec === "server-only") return { url: "data:text/javascript,export{}", shortCircuit: true };
  if (spec.startsWith("@/")) {
    const f = find(path.join(SRC, spec.slice(2)));
    if (f) return { url: pathToFileURL(f).href, shortCircuit: true };
  }
  if ((spec.startsWith("./") || spec.startsWith("../")) && ctx.parentURL?.startsWith("file:")) {
    const f = find(path.resolve(path.dirname(fileURLToPath(ctx.parentURL)), spec));
    if (f) return { url: pathToFileURL(f).href, shortCircuit: true };
  }
  try {
    return await next(spec, ctx);
  } catch (e) {
    // A package's file named without its extension (next/link → next/link.js), as bundlers allow.
    if (e?.code === "ERR_MODULE_NOT_FOUND" && /^[@\w][^:]*\/[^.]+$/.test(spec)) return next(spec + ".js", ctx);
    throw e;
  }
}

export async function load(url, ctx, next) {
  if (url.startsWith("file:") && /\.tsx?$/.test(url)) {
    const src = readFileSync(fileURLToPath(url), "utf8");
    const out = ts.transpileModule(src, {
      fileName: fileURLToPath(url),
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, verbatimModuleSyntax: false, isolatedModules: true },
    });
    return { format: "module", source: out.outputText, shortCircuit: true };
  }
  if (/\.css$/.test(url)) return { format: "module", source: "export default {}", shortCircuit: true };
  return next(url, ctx);
}
