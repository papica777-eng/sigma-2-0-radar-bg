/**
 * NAsvetlo Edge Worker — Telemetry + Zero-IP Whistleblower Drop (/signal)
 *
 * Security & Privacy Invariants for POST /signal:
 *  - ZERO IP logging: NEVER reads CF-Connecting-IP, X-Forwarded-For, request.cf,
 *    User-Agent, Referer, or geo/ASN metadata.
 *  - Zero-Trust payload sanitization & strict length bounds.
 *  - Honeypot field rejects automated bots without revealing validation details.
 *  - Returns a deterministic Web Crypto Receipt ID + SHA-256 integrity hash.
 */

const ALLOWED_CATEGORIES = new Set([
  'Обществена поръчка / 1 оферта',
  'АДФИ / Прикрито нарушение',
  'Община / Кметство',
  'Енергетика / АЕЦ / ЕСО / АПИ',
  'Болница / НЗОК / ТЕЛК',
  'МВР / Съд / Прокуратура',
  'Евросредства / ПВУ / ДФЗ',
  'Друг сигнал от обществен интерес',
]);

function makeCorsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const allowedOrigin =
    origin.includes('nasvetlo.website') ||
    origin.includes('localhost') ||
    origin.includes('127.0.0.1')
      ? origin
      : 'https://nasvetlo.website';

  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

function cleanText(val, maxLen) {
  return String(val || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

async function sha256Hex(str) {
  const bytes = new TextEncoder().encode(str);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateReceiptId() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const buf = new Uint8Array(4);
  crypto.getRandomValues(buf);
  const randHex = Array.from(buf)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `NS-${y}${m}${d}-${randHex}`;
}

async function handleWhistleblowerSignal(request, env, ctx, corsHeaders) {
  // STRICT ZERO-IP: Do NOT inspect request.cf, CF-Connecting-IP, User-Agent, or Referer.
  let body = null;
  try {
    const rawText = await request.text();
    if (rawText.length > 16384) {
      return Response.json(
        { ok: false, error: 'Сигналът надвишава максималния размер (16 KB).' },
        { status: 413, headers: corsHeaders }
      );
    }
    body = JSON.parse(rawText);
  } catch {
    return Response.json(
      { ok: false, error: 'Невалиден JSON формат.' },
      { status: 400, headers: corsHeaders }
    );
  }

  // Silent honeypot trap for spam bots
  if (cleanText(body?.website_url, 64).length > 0) {
    return Response.json(
      {
        ok: true,
        receiptId: generateReceiptId(),
        sha256: '0000000000000000000000000000000000000000000000000000000000000000',
        zeroIpVerified: true,
      },
      { status: 200, headers: corsHeaders }
    );
  }

  const rawCategory = cleanText(body?.category, 80);
  const category = ALLOWED_CATEGORIES.has(rawCategory)
    ? rawCategory
    : 'Друг сигнал от обществен интерес';
  const institution = cleanText(body?.institution, 180);
  const eikOrUin = cleanText(body?.eikOrUin, 80);
  const details = cleanText(body?.details, 3200);
  const evidenceLink = cleanText(body?.evidenceLink, 300);
  const contact = cleanText(body?.contact, 140);

  if (institution.length < 2) {
    return Response.json(
      { ok: false, error: 'Моля, посочете институция, община или фирма (мин. 2 символа).' },
      { status: 400, headers: corsHeaders }
    );
  }

  if (details.length < 20) {
    return Response.json(
      { ok: false, error: 'Моля, опишете фактите по-подробно (минимум 20 символа).' },
      { status: 400, headers: corsHeaders }
    );
  }

  if (evidenceLink && !/^https?:\/\//i.test(evidenceLink)) {
    return Response.json(
      { ok: false, error: 'Линкът към доказателства трябва да започва с https:// или http://' },
      { status: 400, headers: corsHeaders }
    );
  }

  const receivedAtUtc = new Date().toISOString();
  const receiptId = generateReceiptId();
  const canonicalPayload = JSON.stringify({
    receiptId,
    receivedAtUtc,
    category,
    institution,
    eikOrUin,
    details,
    evidenceLink,
  });
  const sha256 = await sha256Hex(canonicalPayload);

  const tgLines = [
    `🚨 NAsvetlo · АНОНИМЕН СИГНАЛ (ZERO-IP)`,
    `🆔 Разписка: ${receiptId}`,
    `📂 Категория: ${category}`,
    `🏛️ Обект: ${institution}`,
    eikOrUin ? `🔢 ЕИК / УИН / АДФИ код: ${eikOrUin}` : null,
    `📝 Факти:\n${details}`,
    evidenceLink ? `📎 Доказателства: ${evidenceLink}` : null,
    contact ? `📮 Безопасен контакт: ${contact}` : `📮 Контакт: 100% анонимен`,
    `🔒 SHA-256: ${sha256.slice(0, 24)}…`,
    `🛡️ Метаданни: IP/UA/Geo НЕ СА ЗАПИСАНИ`,
  ].filter(Boolean);

  const tgMessage = tgLines.join('\n').slice(0, 4050);

  if (env.TG_BOT_TOKEN && env.TG_CHAT_ID) {
    const tgResp = await fetch(
      `https://api.telegram.org/bot${env.TG_BOT_TOKEN}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: env.TG_CHAT_ID,
          text: tgMessage,
          disable_web_page_preview: true,
        }),
      }
    );
    if (!tgResp.ok) {
      return Response.json(
        { ok: false, error: 'Временна грешка при криптираното препращане. Опитайте след минута.' },
        { status: 502, headers: corsHeaders }
      );
    }
  }

  return Response.json(
    {
      ok: true,
      receiptId,
      receivedAtUtc,
      sha256,
      zeroIpVerified: true,
    },
    { status: 200, headers: corsHeaders }
  );
}

export default {
  async fetch(request, env, ctx) {
    const corsHeaders = makeCorsHeaders(request);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);

    if (url.pathname === '/signal' || url.pathname === '/signal/') {
      if (request.method !== 'POST') {
        return Response.json(
          { ok: true, service: 'NAsvetlo Zero-IP Whistleblower Drop', method: 'POST' },
          { status: 200, headers: corsHeaders }
        );
      }
      return handleWhistleblowerSignal(request, env, ctx, corsHeaders);
    }

    if (request.method !== 'POST') {
      return new Response('OK', { status: 200, headers: corsHeaders });
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const cf = request.cf || {};
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const ua = request.headers.get('User-Agent') || 'unknown';
    const city = cf.city || 'Unknown';
    const country = cf.country || '??';
    const asn = cf.asn ? `AS${cf.asn}` : '';
    const org = cf.asOrganization || 'Unknown ISP';
    const page = cleanText(body.page || '/', 120);
    const ref = cleanText(body.ref || 'direct', 120);
    const device = /Mobile|Android|iPhone|iPad/i.test(ua) ? 'Mobile' : 'Desktop';

    const text = [
      `👁️ NAsvetlo Посещение`,
      `📍 ${city}, ${country} (${ip})`,
      `🌐 ${org} ${asn}`.trim(),
      `📄 ${page}`,
      `🔗 От: ${ref || 'direct'}`,
      `💻 ${device}`,
    ].join('\n');

    if (env.TG_BOT_TOKEN && env.TG_CHAT_ID) {
      ctx.waitUntil(
        fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: env.TG_CHAT_ID,
            text,
            disable_web_page_preview: true,
          }),
        })
      );
    }

    return new Response(null, { status: 204, headers: corsHeaders });
  },
};
