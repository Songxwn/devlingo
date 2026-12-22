/**
 * DevLingo · Cloudflare Worker entry
 * - /api/*      → tiny JSON API (health check)
 * - everything else → Cloudflare Workers Static Assets (SPA)
 */
const VERSION = '1.0.0';
const SERVICE = 'devlingo';

function json(data, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  return new Response(JSON.stringify(data), { status, headers });
}

function withSecurityHeaders(response) {
  // Responses from the ASSETS binding can have immutable headers, so copy them into a fresh Response.
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
  headers.set('X-Frame-Options', 'DENY');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function handleApi(request, url) {
  const { pathname } = url;
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { Allow: 'GET, HEAD, OPTIONS' } });
  }
  if (pathname === '/api/health' || pathname === '/api/version') {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return json({ ok: false, error: 'method_not_allowed' }, 405, { Allow: 'GET, HEAD, OPTIONS' });
    }
    const payload = {
      ok: true,
      service: SERVICE,
      version: VERSION,
      time: new Date().toISOString(),
      features: {
        audio: 'browser-speech-synthesis',
        speaking: 'browser-speech-recognition',
        storage: 'local-first',
      },
    };
    if (request.method === 'HEAD') {
      return new Response(null, {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }
    return json(payload);
  }
  return json({ ok: false, error: 'not_found', path: pathname }, 404);
}

async function handleAsset(request, env, url) {
  if (!env.ASSETS) {
    return json({ ok: false, error: 'assets_binding_missing' }, 500);
  }
  const assetResponse = await env.ASSETS.fetch(request);

  // SPA fallback for extension-less routes such as /lesson/a1-u1-l1 or /review/session.
  // wrangler.toml also enables not_found_handling = "single-page-application"; this is a belt-and-braces fallback.
  if (
    assetResponse.status === 404
    && (request.method === 'GET' || request.method === 'HEAD')
    && !/\.[a-zA-Z0-9]+$/.test(url.pathname)
  ) {
    const indexRequest = new Request(new URL('/', url).toString(), {
      method: request.method,
      headers: request.headers,
    });
    const fallback = await env.ASSETS.fetch(indexRequest);
    if (fallback.ok) return withSecurityHeaders(fallback);
  }

  return withSecurityHeaders(assetResponse);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, url);
      } catch (err) {
        return json({ ok: false, error: 'internal_error' }, 500);
      }
    }

    try {
      return await handleAsset(request, env, url);
    } catch (err) {
      return new Response('DevLingo is temporarily unavailable.', {
        status: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }
  },
};
