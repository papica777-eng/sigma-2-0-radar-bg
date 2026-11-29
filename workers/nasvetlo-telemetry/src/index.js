export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin') || '';
    const allowedOrigin = origin.includes('nasvetlo.website') || origin.includes('localhost') || origin.includes('127.0.0.1')
      ? origin
      : 'https://nasvetlo.website';

    const corsHeaders = {
      'Access-Control-Allow-Origin': allowedOrigin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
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
    const page = String(body.page || '/').slice(0, 120);
    const ref = String(body.ref || 'direct').slice(0, 120);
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
