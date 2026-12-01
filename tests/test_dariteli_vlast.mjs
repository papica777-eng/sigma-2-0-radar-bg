import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const AI_EMOJI_RE = /[🏛🏢🛡⚖🔗🖨🚨👤🗳⚠🔴🇪🇺]/u;

// 1. Verify dataset integrity
const jsonPath = path.join(ROOT, 'docs', 'data', 'nasvetlo_dariteli_vlast.json');
assert.ok(fs.existsSync(jsonPath), 'nasvetlo_dariteli_vlast.json must exist');
const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
assert.equal(data.officials.length, 571, 'Expected all 571 KPK officials');
assert.equal(data.summary.ownInstitutionHits, 53, 'Expected 53 own-institution hits');
assert.match(data.sha256, /^[0-9a-f]{64}$/);

// 2. Verify built HTML page
const htmlPath = path.join(ROOT, 'docs', 'dariteli-vlast.html');
assert.ok(fs.existsSync(htmlPath), 'docs/dariteli-vlast.html must exist');
const html = fs.readFileSync(htmlPath, 'utf8');
assert.ok(html.includes('dariteli_vlast.js'), 'Missing dariteli_vlast.js');
assert.ok(html.includes('kpkSignalModal'), 'Missing Art. 72 ZPK signal modal');
assert.ok(html.includes('register.cacbg.bg'), 'Missing official KPK XML links');
assert.ok(html.includes('obshtina/'), 'Missing municipality cross-links');
assert.ok(!AI_EMOJI_RE.test(html), 'AI emoji found in dariteli-vlast.html');

// 3. Verify homepage HeroFunnel links all 5 civic portals
const idxHtml = fs.readFileSync(path.join(ROOT, 'docs', 'index.html'), 'utf8');
for (const href of ['obshtini.html', 'firmi.html', 'adfi-prokuratura.html', 'dariteli-vlast.html', 'adfi-prokuratura.html#signal']) {
  assert.ok(idxHtml.includes(href), `Homepage missing link to ${href}`);
}

// 4. Verify sitemap & GitHub Actions workflow exist
const sm = fs.readFileSync(path.join(ROOT, 'docs', 'sitemap.xml'), 'utf8');
assert.ok(sm.includes('https://nasvetlo.website/dariteli-vlast.html'), 'sitemap missing dariteli-vlast.html');
const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'daily_adfi_radar.yml'), 'utf8');
assert.ok(wf.includes('sync_adfi_prosecutor_radar.py'), 'CI workflow missing ADFI sync');

console.log('[PASS] KPK & Donors portal (571 officials, 53 own-inst, Art. 72 ZPK modal), homepage funnel, and daily CI workflow verified.');
