import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// 1. Verify index JSON has all 265 municipalities
const idxPath = path.join(ROOT, 'docs', 'data', 'nasvetlo_obshtini_index.json');
assert.ok(fs.existsSync(idxPath), 'nasvetlo_obshtini_index.json must exist');
const idx = JSON.parse(fs.readFileSync(idxPath, 'utf8'));
assert.equal(idx.municipalities.length, 265, 'Must have all 265 Bulgarian municipalities');
assert.equal(idx.regions.length, 28, 'Must cover all 28 regions');
assert.match(idx.sha256, /^[0-9a-f]{64}$/);

// 2. Verify hub page docs/obshtini.html
const hubHtml = fs.readFileSync(path.join(ROOT, 'docs', 'obshtini.html'), 'utf8');
assert.ok(hubHtml.includes('obshtini_index.js'), 'Hub must load obshtini_index.js');
assert.ok(hubHtml.includes('obshtina/pomorie.html'), 'Hub must link to Pomorie');
assert.ok(hubHtml.includes('obshtina/sofiya-stolichna.html'), 'Hub must link to Sofia');

// 3. Verify all 265 static HTML files exist in docs/obshtina/
const obsDir = path.join(ROOT, 'docs', 'obshtina');
const htmlFiles = fs.readdirSync(obsDir).filter((f) => f.endsWith('.html'));
assert.equal(htmlFiles.length, 265, `Expected 265 HTML files in docs/obshtina, got ${htmlFiles.length}`);

// 4. Verify nested assetPrefix ('../') and dossier data on key sample pages
for (const slug of ['pomorie', 'sofiya-stolichna', 'burgas', 'isperih']) {
  const p = path.join(obsDir, `${slug}.html`);
  assert.ok(fs.existsSync(p), `Missing docs/obshtina/${slug}.html`);
  const html = fs.readFileSync(p, 'utf8');
  assert.ok(html.includes('../sigma3/styles.css?v=20261201b'), `${slug}: missing ../ stylesheet prefix`);
  assert.ok(html.includes('../sigma3/obshtina_dossier.js'), `${slug}: missing ../ dossier JS prefix`);
  assert.ok(html.includes('../adfi-prokuratura.html?muni='), `${slug}: missing prefilled signal link`);
  assert.ok(html.includes('BreadcrumbList'), `${slug}: missing BreadcrumbList JSON-LD`);
  assert.ok(html.includes('data-contract-zdoi="1"'), `${slug}: missing 1-click ZDOI buttons`);
}

// 5. Verify sitemap.xml contains all 265 municipality URLs + obshtini.html
const sm = fs.readFileSync(path.join(ROOT, 'docs', 'sitemap.xml'), 'utf8');
assert.ok(sm.includes('https://nasvetlo.website/obshtini.html'), 'sitemap missing obshtini.html');
let smCount = 0;
for (const m of idx.municipalities) {
  if (sm.includes(`https://nasvetlo.website/obshtina/${m.slug}.html`)) smCount++;
}
assert.equal(smCount, 265, `Expected 265 municipality URLs in sitemap.xml, found ${smCount}`);

console.log('[PASS] All 265 municipal SEO pages, asset prefixes, ZDOI triggers, and sitemap URLs verified.');
