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

// 2. Verify hub page docs/obshtini.html + 265-municipality interactive SVG map
const hubPath = path.join(ROOT, 'docs', 'obshtini.html');
const hubHtml = fs.readFileSync(hubPath, 'utf8');
assert.ok(fs.statSync(hubPath).size < 110000, 'Hub obshtini.html must stay lean (<110 KB) for fast Google indexing');
assert.ok(hubHtml.includes('obshtini_index.js'), 'Hub must load obshtini_index.js');
assert.ok(hubHtml.includes('id="obsMapSection"'), 'Hub must include interactive map section');
assert.ok(hubHtml.includes('id="obsMapSvgHost"'), 'Hub must include SVG map container');
assert.ok(hubHtml.includes('id="obsMapInspector"'), 'Hub must include map side inspector');
assert.ok(hubHtml.includes('obshtina/pomorie.html'), 'Hub must link to Pomorie');
assert.ok(hubHtml.includes('obshtina/sofiya-stolichna.html'), 'Hub must link to Sofia');

// 2b. Verify bg_municipalities_265_map.json exact 265/265 bijection & 28 oblasts
const mapPath = path.join(ROOT, 'docs', 'data', 'bg_municipalities_265_map.json');
assert.ok(fs.existsSync(mapPath), 'bg_municipalities_265_map.json must exist');
const mapJson = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
assert.equal(mapJson.municipalities.length, 265, 'Map JSON must have all 265 municipality polygons');
assert.equal(mapJson.oblasts.length, 28, 'Map JSON must have all 28 oblast overlay borders');
const mapSlugs = new Set(mapJson.municipalities.map((m) => m.slug));
for (const m of idx.municipalities) {
  assert.ok(mapSlugs.has(m.slug), `Map JSON missing municipality slug: ${m.slug}`);
}
for (const gm of mapJson.municipalities) {
  assert.ok(typeof gm.d === 'string' && gm.d.startsWith('M') && gm.d.endsWith('Z'), `Invalid SVG path for ${gm.slug}`);
}

// 3. Verify all 265 static HTML files exist in docs/obshtina/
const obsDir = path.join(ROOT, 'docs', 'obshtina');
const htmlFiles = fs.readdirSync(obsDir).filter((f) => f.endsWith('.html'));
assert.equal(htmlFiles.length, 265, `Expected 265 HTML files in docs/obshtina, got ${htmlFiles.length}`);

// 4. Verify nested assetPrefix ('../'), legal wording, typography, and zero AI emojis
const AI_EMOJI_RE = /[🏛🏢🛡⚖🔗🖨🚨👤🗳⚠🔴🇪🇺]/u;
assert.ok(!AI_EMOJI_RE.test(hubHtml), 'obshtini.html must have zero AI emojis');
for (const slug of ['pomorie', 'sofiya-stolichna', 'burgas', 'isperih']) {
  const p = path.join(obsDir, `${slug}.html`);
  assert.ok(fs.existsSync(p), `Missing docs/obshtina/${slug}.html`);
  const html = fs.readFileSync(p, 'utf8');
  assert.match(html, /\.\.\/sigma3\/styles\.css\?v=2026\d+[a-z]/, `${slug}: missing ../ stylesheet prefix`);
  assert.ok(html.includes('../sigma3/obshtina_dossier.js'), `${slug}: missing ../ dossier JS prefix`);
  assert.ok(html.includes('../adfi-prokuratura.html?muni='), `${slug}: missing prefilled signal link`);
  assert.ok(html.includes('BreadcrumbList'), `${slug}: missing BreadcrumbList JSON-LD`);
  assert.ok(html.includes('data-contract-zdoi="1"'), `${slug}: missing 1-click ZDOI buttons`);
  assert.ok(!/ДЗЗД\s+ДЗЗД/i.test(html), `${slug}: duplicate ДЗЗД ДЗЗД found!`);
  assert.ok(!/фирми-фаворити/i.test(html), `${slug}: non-neutral phrasing фирми-фаворити found!`);
  assert.ok(!AI_EMOJI_RE.test(html), `${slug}: AI emoji found in HTML!`);
}
const pomHtml = fs.readFileSync(path.join(obsDir, 'pomorie.html'), 'utf8');
assert.ok(pomHtml.includes('гр. Поморие'), 'pomorie: missing space after гр.');
assert.ok(!pomHtml.includes('гр.Поморие'), 'pomorie: still contains гр.Поморие without space');
assert.ok(pomHtml.includes('Финансова институция / Кредит'), 'pomorie: missing Bank/Credit badge for UniCredit');
assert.ok(pomHtml.includes('ЕИК: не е посочен в ЦАИС'), 'pomorie: missing explicit DZZD no-EIK note');
assert.ok(pomHtml.includes('(0 с 1 оф.)'), 'pomorie: missing consistent (0 с 1 оф.) label');

// 5. Verify sitemap.xml contains all 265 municipality URLs + obshtini.html
const sm = fs.readFileSync(path.join(ROOT, 'docs', 'sitemap.xml'), 'utf8');
assert.ok(sm.includes('https://nasvetlo.website/obshtini.html'), 'sitemap missing obshtini.html');
let smCount = 0;
for (const m of idx.municipalities) {
  if (sm.includes(`https://nasvetlo.website/obshtina/${m.slug}.html`)) smCount++;
}
assert.equal(smCount, 265, `Expected 265 municipality URLs in sitemap.xml, found ${smCount}`);

console.log('[PASS] All 265 municipal SEO pages, asset prefixes, ZDOI triggers, and sitemap URLs verified.');
