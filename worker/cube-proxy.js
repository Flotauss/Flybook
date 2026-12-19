// Flybook – Weiterleitung für den Cube-Kalender (Cloudflare Worker)
//
// Cube erlaubt Web-Apps nicht, den Kalender direkt abzurufen (fehlender CORS-Header).
// Dieser Worker holt die Kalenderdatei im Auftrag von Flybook und gibt sie unverändert zurück.
// - Er speichert nichts und schreibt nichts ins Log.
// - Er ruft ausschließlich https://cube.aero/account/ical/<Schlüssel>.ics ab.
// - Er antwortet nur der Flybook-Web-App (ALLOWED_ORIGIN).
// Der Kalenderschlüssel kommt im Header „X-Cube-Key“, damit er in keiner Adresszeile steht.

const ALLOWED_ORIGIN = 'https://flotauss.github.io';

const cors = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'X-Cube-Key',
  'Access-Control-Max-Age': '86400',
  'Vary': 'Origin',
};

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin');
    if (origin !== ALLOWED_ORIGIN) return new Response('Forbidden', { status: 403 });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors });

    const key = request.headers.get('X-Cube-Key') || '';
    if (!/^[A-Za-z0-9_-]{20,128}$/.test(key)) return new Response('Bad key', { status: 400, headers: cors });

    const upstream = await fetch(`https://cube.aero/account/ical/${key}.ics`, {
      headers: { 'Accept': 'text/calendar' },
      redirect: 'manual',
    });
    if (upstream.status !== 200) return new Response(`Cube: ${upstream.status}`, { status: 502, headers: cors });
    return new Response(upstream.body, {
      status: 200,
      headers: { ...cors, 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  },
};
