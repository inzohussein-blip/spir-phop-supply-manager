#!/usr/bin/env node
// Makes the ready-to-run local copy for a new company (no internet, no setup on its computer):
//   node scripts/make-local-package.mjs --site https://your-site.example     (the provider's public key from the site)
//   node scripts/make-local-package.mjs --key provider-key.json              (or from a file: {"pub":{…}} or the key itself)
// Options: --platform win|linux (default win) · --node 22.23.4 (the Node.js put in the package; default: this one)
//          --contact "text shown on the activation window" · --out dist-local
// The result, dist-local/spir-local-<platform>.zip, holds the app already built (with the provider's key
// inside it), Node.js and the start scripts. The company unzips it and runs «Spir-Start»: the copy asks
// for an activation code, which the provider issues from /license for the installation number it shows.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const arg = (name, def = "") => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] ?? def : def; };
const site = arg("site").replace(/\/$/, "");
const keyFile = arg("key");
const platform = arg("platform", "win");
const nodeVer = arg("node", process.versions.node);
const contact = arg("contact");
const out = path.resolve(root, arg("out", "dist-local"));
const die = (m) => { console.error(m); process.exit(1); };
if (!["win", "linux"].includes(platform)) die("--platform: win or linux");

// ── 1. The provider's public key ─────────────────────────────────────────────
let pub;
if (keyFile) {
  const v = JSON.parse(fs.readFileSync(keyFile, "utf8"));
  pub = v.pub ?? v;
} else if (site) {
  const r = await fetch(`${site}/api/license/key`).catch((e) => die(`The site did not answer: ${e.message}`));
  const v = await r.json().catch(() => ({}));
  if (!v.ok) die("The site gave no key: lab codes must be switched on there (LICENSE_ADMIN_PASSWORD).");
  pub = v.pub;
} else die("Give --site <the site's address> or --key <file>.");
if (pub?.kty !== "EC" || pub?.crv !== "P-256" || !pub.x || !pub.y) die("That is not the provider's public key.");
pub = { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y }; // never anything private
console.log(`Provider key: ${pub.x.slice(0, 12)}…`);

// ── 2. Build the app with the key inside it ──────────────────────────────────
console.log("Building…");
execFileSync(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "build"], {
  cwd: root, stdio: "inherit",
  // ADMIN_PANEL_OPEN=0 (unless set): the welcome page's card shows the full admin panel as «قريباً» (read at build).
  env: { ...process.env, ADMIN_PANEL_OPEN: process.env.ADMIN_PANEL_OPEN ?? "0", LOCAL_PACKAGE: "1", LOCAL_LICENSE_PUB: JSON.stringify(pub), NEXT_TELEMETRY_DISABLED: "1" },
});

// ── 3. Put the package together ──────────────────────────────────────────────
const name = `spir-local-${platform}`;
const dir = path.join(out, name);
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
const app = path.join(dir, "app");
const built = path.join(root, ".next-local");
fs.cpSync(path.join(built, "standalone"), app, { recursive: true });
fs.cpSync(path.join(built, "static"), path.join(app, ".next-local", "static"), { recursive: true });
fs.cpSync(path.join(root, "public"), path.join(app, "public"), { recursive: true });
fs.copyFileSync(path.join(root, "scripts", "check-local-db.mjs"), path.join(app, "check-local-db.mjs"));
// Nothing of this computer's own in the package (a database or keys from a test run).
for (const f of [".env", ".env.local", ".pglite-data", ".lan-hub-key", ".auth-secret", ".local-install-id", ".local-license.json"]) fs.rmSync(path.join(app, f), { recursive: true, force: true });
// The image optimizer's native library (built for this computer, and not used by the app).
for (const d of ["@img", "sharp"]) fs.rmSync(path.join(app, "node_modules", d), { recursive: true, force: true });
fs.writeFileSync(path.join(app, "local-package.json"), JSON.stringify({ contact, made: new Date().toISOString(), version: process.env.LAB_VERSION ?? "" }, null, 2));

// ── 4. Node.js for the company's computer ────────────────────────────────────
const nodeDir = path.join(dir, "node");
fs.mkdirSync(nodeDir);
const base = `https://nodejs.org/dist/v${nodeVer}`;
const archive = platform === "win" ? `node-v${nodeVer}-win-x64.zip` : `node-v${nodeVer}-linux-x64.tar.xz`;
console.log(`Node.js ${nodeVer} (${archive})…`);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "spir-node-"));
const res = await fetch(`${base}/${archive}`);
if (!res.ok) die(`Could not download ${base}/${archive} (${res.status}).`);
fs.writeFileSync(path.join(tmp, archive), Buffer.from(await res.arrayBuffer()));
if (platform === "win") {
  execFileSync("unzip", ["-q", "-j", path.join(tmp, archive), `node-v${nodeVer}-win-x64/node.exe`, "-d", nodeDir]);
} else {
  execFileSync("tar", ["-xJf", path.join(tmp, archive), "-C", tmp, `node-v${nodeVer}-linux-x64/bin/node`]);
  fs.copyFileSync(path.join(tmp, `node-v${nodeVer}-linux-x64/bin/node`), path.join(nodeDir, "node"));
  fs.chmodSync(path.join(nodeDir, "node"), 0o755);
}
fs.rmSync(tmp, { recursive: true, force: true });

// ── 5. Start scripts and the instructions ────────────────────────────────────
const tpl = path.join(root, "scripts", "local-package");
for (const f of fs.readdirSync(tpl)) {
  if (platform === "win" ? f.endsWith(".sh") : f.endsWith(".bat")) continue;
  fs.copyFileSync(path.join(tpl, f), path.join(dir, f));
  if (f.endsWith(".sh")) fs.chmodSync(path.join(dir, f), 0o755);
}
// Windows reads .bat files with CRLF line ends.
if (platform === "win") for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".bat") || f.endsWith(".txt"))) {
  const p = path.join(dir, f);
  fs.writeFileSync(p, fs.readFileSync(p, "utf8").replace(/\r?\n/g, "\r\n"));
}

// ── 6. One zip file ──────────────────────────────────────────────────────────
const zip = path.join(out, `${name}.zip`);
fs.rmSync(zip, { force: true });
execFileSync("zip", ["-qry", zip, name], { cwd: out });
console.log(`\nReady: ${zip} (${(fs.statSync(zip).size / 1048576).toFixed(0)} MB)`);
console.log("Give it to the company: unzip, run Spir-Install once, then send it the activation code for the installation number it shows.");
