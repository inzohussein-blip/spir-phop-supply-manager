// No browser: every page of the local stations is in the offline copy (public/local-sw.js ROUTES),
// every station is a scope the worker controls (OfflineReady SCOPES), and every station's layout
// mounts <OfflineReady /> — so a new page can never be forgotten and fail to open without internet.
const fs = require('node:fs');
const path = require('node:path');
const { ok, done } = require('./lib.cjs');
const root = path.join(__dirname, '..', '..');
const sw = fs.readFileSync(path.join(root, 'public/local-sw.js'), 'utf8');
const arr = (name, src) => JSON.parse(src.match(new RegExp(`const ${name} = (\\[[\\s\\S]*?\\]);`))[1].replace(/,\s*\]$/, ']').replace(/\s+/g, ' ').replace(/, \]/, ']'));
const MANDOOB_ROUTES = arr('MANDOOB_ROUTES', sw);
const ROUTES = new Set([...arr('ALL_ROUTES', sw), ...MANDOOB_ROUTES]);
const BASES = [...arr('ALL_BASES', sw), ...arr('MANDOOB_BASES', sw)];
const TEMPLATES = JSON.parse(sw.match(/const TEMPLATES = (\[[\s\S]*?\]);/)[1]).map((t) => t[1]);
const ready = fs.readFileSync(path.join(root, 'src/components/local/OfflineReady.tsx'), 'utf8');
const SCOPES = arr('SCOPES', ready);
const aboutSlugs = [...fs.readFileSync(path.join(root, 'src/lib/about/content.ts'), 'utf8').matchAll(/^ {4}slug: "(\w+)", title:/gm)].map((m) => m[1]);

// A page that only sends old links elsewhere (redirect) needs no copy of its own.
const movedOnly = (src) => /\bredirect\(/.test(src) && !/return\s*\(?\s*</.test(src);
const pages = [];
const walk = (dir) => {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) { walk(p); continue; }
    if (f !== 'page.tsx' || movedOnly(fs.readFileSync(p, 'utf8'))) continue;
    const route = '/' + path.relative(path.join(root, 'src/app'), path.dirname(p)).split(path.sep).filter((s) => !/^\(.*\)$/.test(s)).join('/');
    if (route === '/about/[slug]') { for (const s of aboutSlugs) pages.push('/about/' + s); continue; }
    pages.push(route.replace(/\[[^\]]+\]/g, '_'));
  }
};
// The stations live in the (local) route group (their own root layout, served as static files).
const LOCAL = path.join(root, 'src/app/(local)');
for (const b of BASES) if (fs.existsSync(path.join(LOCAL, b))) walk(path.join(LOCAL, b));

const missing = pages.filter((r) => !ROUTES.has(r));
ok(pages.length > 60 && missing.length === 0, `every station page is in the offline copy (${pages.length} pages)${missing.length ? ` — missing: ${missing.join(' ')}` : ''}`);
const tplMissing = pages.filter((r) => r.includes('/_') && !TEMPLATES.includes(r));
ok(tplMissing.length === 0, `pages with an id in the address serve one saved copy${tplMissing.length ? ` — missing: ${tplMissing.join(' ')}` : ''}`);
const extra = [...ROUTES].filter((r) => !pages.includes(r));
ok(extra.length === 0, `no saved page that no longer exists (it would stop the download)${extra.length ? `: ${extra.join(' ')}` : ''}`);
ok(MANDOOB_ROUTES.every((r) => r.startsWith('/mandoob')) && pages.filter((r) => r.startsWith('/mandoob')).every((r) => MANDOOB_ROUTES.includes(r)), 'the reps\' phone window has its own small set (only its pages)');
const noScope = BASES.filter((b) => !SCOPES.includes(b));
ok(noScope.length === 0, `the worker controls every station${noScope.length ? ` — not: ${noScope.join(' ')}` : ''}`);
const noMount = BASES.filter((b) => b !== '/welcome' && b !== '/stats' && b !== '/letters').filter((b) => {
  const l = path.join(LOCAL, b, 'layout.tsx');
  return !fs.existsSync(l) || !fs.readFileSync(l, 'utf8').includes('<OfflineReady');
});
ok(noMount.length === 0, `every station prepares the offline copy when opened${noMount.length ? ` — not: ${noMount.join(' ')}` : ''}`);
done();
