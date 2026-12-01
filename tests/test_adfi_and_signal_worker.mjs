import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../workers/nasvetlo-telemetry/src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// 1. Verify ADFI Prosecutor JSON dataset integrity & AEC Kozloduy spotlight
const adfiPath = path.join(ROOT, 'docs', 'data', 'nasvetlo_adfi_prosecutor.json');
assert.ok(fs.existsSync(adfiPath), 'nasvetlo_adfi_prosecutor.json must exist');
const adfiData = JSON.parse(fs.readFileSync(adfiPath, 'utf8'));
assert.ok(adfiData.summary.totalAdfiReportsScraped > 1000, 'Expected >1000 ADFI reports');
assert.ok(adfiData.summary.prosecutorReportsTotal > 100, 'Expected >100 prosecutor reports');
assert.match(adfiData.sha256, /^[0-9a-f]{64}$/, 'Dataset SHA-256 must be 64 hex chars');
const aec = adfiData.reports.find((r) => r.code === 'ДИД3-ВР-19-[1]');
assert.ok(aec && aec.dossier && aec.dossier.verifiedEntities.length === 2, 'AEC Kozloduy spotlight must be attached');

// 2. Verify built HTML contains both ADFI Radar & Whistleblower Drop & updated CSS hash
const builtHtmlPath = path.join(ROOT, 'docs', 'adfi-prokuratura.html');
assert.ok(fs.existsSync(builtHtmlPath), 'docs/adfi-prokuratura.html must exist');
const builtHtml = fs.readFileSync(builtHtmlPath, 'utf8');
assert.ok(builtHtml.includes('id="wbSignalForm"'), 'Whistleblower form missing in built HTML');
assert.ok(builtHtml.includes('adfi_prokuratura.js'), 'Client JS missing in built HTML');
assert.ok(builtHtml.includes('ДИД3-ВР-19-[1]'), 'AEC Kozloduy dossier missing in SSR HTML');

// 3. Test Cloudflare Worker Zero-IP Whistleblower Drop (/signal)
const originalFetch = globalThis.fetch;
const tgCalls = [];
globalThis.fetch = async (url, init) => {
  tgCalls.push({ url: String(url), body: JSON.parse(init.body) });
  return new Response(JSON.stringify({ ok: true }), { status: 200 });
};

const env = { TG_BOT_TOKEN: 'TEST_TOKEN', TG_CHAT_ID: '123456' };
const ctx = { waitUntil: () => {} };

try {
  // 3a. Valid tip with sensitive headers injected -> must NEVER leak IP/UA/Geo
  const reqValid = new Request('https://nasvetlo-telemetry.anchialo-v2.workers.dev/signal', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://nasvetlo.website',
      'CF-Connecting-IP': '203.0.113.77',
      'X-Forwarded-For': '198.51.100.42',
      'User-Agent': 'SecretSpyBrowser/9.9',
      Referer: 'https://secret.internal/admin',
    },
    body: JSON.stringify({
      category: 'АДФИ / Прикрито нарушение',
      institution: 'Община Тест',
      eikOrUin: '131147421',
      details: 'Прикрит доклад на АДФИ и обществена поръчка с 1 оферта за 2 млн. евро.',
      evidenceLink: 'https://adfi.minfin.bg/bg/34',
      contact: '',
    }),
  });
  reqValid.cf = { city: 'SecretCity', country: 'BG', asn: 99999, asOrganization: 'SecretISP' };

  const respValid = await worker.fetch(reqValid, env, ctx);
  assert.equal(respValid.status, 200);
  const resJson = await respValid.json();
  assert.equal(resJson.ok, true);
  assert.equal(resJson.zeroIpVerified, true);
  assert.match(resJson.receiptId, /^NS-\d{8}-[0-9A-F]{8}$/);
  assert.match(resJson.sha256, /^[0-9a-f]{64}$/);
  assert.equal(tgCalls.length, 1);

  const sentText = tgCalls[0].body.text;
  assert.ok(sentText.includes('Община Тест'));
  assert.ok(!sentText.includes('203.0.113.77'), 'LEAKED CF-Connecting-IP!');
  assert.ok(!sentText.includes('198.51.100.42'), 'LEAKED X-Forwarded-For!');
  assert.ok(!sentText.includes('SecretSpyBrowser'), 'LEAKED User-Agent!');
  assert.ok(!sentText.includes('SecretCity'), 'LEAKED Geo City!');
  assert.ok(!sentText.includes('SecretISP'), 'LEAKED ISP!');

  // 3b. Reject javascript: XSS evidence URL
  const reqXss = new Request('https://nasvetlo-telemetry.anchialo-v2.workers.dev/signal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      category: 'Община / Кметство',
      institution: 'Община Тест',
      details: 'Достатъчно дълго описание на нарушение за валидация.',
      evidenceLink: 'javascript:alert(1)',
    }),
  });
  const respXss = await worker.fetch(reqXss, env, ctx);
  assert.equal(respXss.status, 400);

  // 3c. Reject short details
  const reqShort = new Request('https://nasvetlo-telemetry.anchialo-v2.workers.dev/signal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      institution: 'Община Тест',
      details: 'твърде кратко',
    }),
  });
  const respShort = await worker.fetch(reqShort, env, ctx);
  assert.equal(respShort.status, 400);

  // 3d. Honeypot blocks Telegram dispatch silently
  const beforeHp = tgCalls.length;
  const reqBot = new Request('https://nasvetlo-telemetry.anchialo-v2.workers.dev/signal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      institution: 'Spam Inc',
      details: 'Buy cheap crypto signals right now guaranteed profit 1000%!',
      website_url: 'http://spam.example',
    }),
  });
  const respBot = await worker.fetch(reqBot, env, ctx);
  assert.equal(respBot.status, 200);
  assert.equal(tgCalls.length, beforeHp, 'Honeypot must NOT forward to Telegram');

  console.log('[PASS] All ADFI Radar + Zero-IP Whistleblower Drop tests passed (Zero IP leakage verified).');
} finally {
  globalThis.fetch = originalFetch;
}
