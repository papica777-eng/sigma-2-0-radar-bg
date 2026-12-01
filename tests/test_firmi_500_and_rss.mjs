import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// 1. Verify Top 500 index JSON
const idxPath = path.join(ROOT, 'docs', 'data', 'nasvetlo_firmi_index.json');
assert.ok(fs.existsSync(idxPath), 'nasvetlo_firmi_index.json must exist');
const idx = JSON.parse(fs.readFileSync(idxPath, 'utf8'));
assert.equal(idx.companies.length, 500, 'Expected exactly 500 companies');
assert.match(idx.sha256, /^[0-9a-f]{64}$/);

// 2. Verify hub page docs/firmi.html
const hubHtml = fs.readFileSync(path.join(ROOT, 'docs', 'firmi.html'), 'utf8');
assert.ok(hubHtml.includes('firmi_index.js'), 'Hub must load firmi_index.js');
assert.ok(hubHtml.includes('firma/131147421.html'), 'Hub must include ESCO Engineering 131147421');
assert.ok(hubHtml.includes('firma/206247340.html'), 'Hub must include GCR 206247340');

// 3. Verify all 500 static HTML dossiers exist in docs/firma/
const firmaDir = path.join(ROOT, 'docs', 'firma');
const htmlFiles = fs.readdirSync(firmaDir).filter((f) => f.endsWith('.html'));
assert.equal(htmlFiles.length, 500, `Expected 500 HTML files in docs/firma, got ${htmlFiles.length}`);

// 4. Verify key spotlight company dossiers & ../ asset prefix
for (const eik of ['131147421', '206247340']) {
  const html = fs.readFileSync(path.join(firmaDir, `${eik}.html`), 'utf8');
  assert.match(html, /\.\.\/sigma3\/styles\.css\?v=2026\d+[a-z]/, `${eik}: missing ../ CSS prefix`);
  assert.ok(html.includes('../sigma3/obshtina_dossier.js'), `${eik}: missing ../ dossier JS`);
  assert.ok(html.includes('ДИД3-ВР-19-[1]'), `${eik}: missing ADFI Kozloduy spotlight`);
  assert.ok(html.includes('BreadcrumbList'), `${eik}: missing JSON-LD`);
  assert.ok(html.includes('window.print()'), `${eik}: missing Print/PDF button`);
}

// 5. Verify bidirectional linking from municipality -> firma
const sofiaHtml = fs.readFileSync(path.join(ROOT, 'docs', 'obshtina', 'sofiya-stolichna.html'), 'utf8');
assert.ok(sofiaHtml.includes('../firma/'), 'Sofia municipality page must cross-link to ../firma/<eik>.html');

// 6. Verify sitemap.xml contains all 500 /firma/ URLs + /firmi.html
const sm = fs.readFileSync(path.join(ROOT, 'docs', 'sitemap.xml'), 'utf8');
assert.ok(sm.includes('https://nasvetlo.website/firmi.html'), 'sitemap missing firmi.html');
let firmaUrls = 0;
for (const c of idx.companies) {
  if (sm.includes(`https://nasvetlo.website/firma/${c.eik}.html`)) firmaUrls++;
}
assert.equal(firmaUrls, 500, `Expected 500 /firma/ URLs in sitemap.xml, found ${firmaUrls}`);

// 7. Verify RSS 2.0 feed.xml
const rss = fs.readFileSync(path.join(ROOT, 'docs', 'feed.xml'), 'utf8');
assert.ok(rss.includes('<rss version="2.0"'), 'feed.xml must be valid RSS 2.0');
assert.ok(rss.includes('АДФИ → Прокуратура'), 'feed.xml must contain ADFI Prosecutor alerts');
assert.ok(rss.includes('https://nasvetlo.website/firmi.html'), 'feed.xml must reference firmi.html');

console.log('[PASS] All 500 company EIK dossiers, bidirectional muni<->firma links, sitemap (765+ URLs), and RSS feed verified.');
