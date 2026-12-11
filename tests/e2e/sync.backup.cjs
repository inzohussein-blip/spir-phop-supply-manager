// «النسخ الاحتياطي» in «محطة المزامنة»: a window of its own — the full backup now, and the automatic
// one with its options; by default a file every 3 months, counted from the first open (no file at once).
const { B, ok, launch, done, resetLocal, sellTo, kv } = require('./lib.cjs');
const fs = require('node:fs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 140)));
  let downloads = 0; p.on('download', () => downloads++);
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
  await sellTo(p, 'مختبر النسخ');
  await p.goto(B + '/sync/backup'); await p.waitForSelector('[data-testid="backup-page"]', { timeout: 20000 });
  ok(await p.locator('aside a[href="/sync/backup"]').count() >= 1, 'sync station menu: «النسخ الاحتياطي»');
  await p.waitForTimeout(16000); // the schedule's first check runs 15 s after a station opens
  const a = await kv(p, 'station.autoBackup.v1');
  ok(a && a.since > Date.now() - 120000 && !a.lastAt && downloads === 0, 'first open: the schedule starts now, no file at once');
  ok((await p.getByTestId('auto-download').getAttribute('class')).includes('bg-brand') && await p.getByTestId('auto-every').inputValue() === String(24 * 90), 'default: a file that downloads by itself, every 3 months');
  ok(/التالية: \d\d\/\d\d\/\d{4}/.test(await p.getByTestId('auto-when').innerText()), 'the next backup date is shown');
  await p.selectOption('[data-testid="auto-every"]', String(24 * 30));
  await p.uncheck('[data-testid="auto-images"]');
  const s = await kv(p, 'station.autoBackup.v1');
  ok(s.everyHours === 720 && s.images === false, 'options kept: monthly, without the guide\'s pictures');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-testid="full-export"]')]);
  const file = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  ok(/^spir-backup-.*\.json$/.test(dl.suggestedFilename()) && file.app === 'spir-supply-full' && Object.keys(file.data).some((k) => k.startsWith('station.sales')), 'the full backup, every station in one file');
  ok(await p.getByTestId('local-copy-backup').isVisible(), 'the local copy\'s own backup explained');
  await p.goto(B + '/station/settings#data'); await p.waitForSelector('[data-testid="backup-moved"]', { timeout: 20000 });
  ok(await p.getByTestId('backup-moved').getAttribute('href') === '/sync/backup', 'the sales station\'s settings point to the new window');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
