// Formatierung, Summen, Touren und Recency. Alle Zeiten UTC, gespeichert als Millisekunden.

export const DAY = 86400000;
const pad = n => String(n).padStart(2, '0');

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function hhmm(min) {
  const m = Math.max(0, Math.round(min || 0));
  return `${Math.floor(m / 60)}:${pad(m % 60)}`;
}
export function total(min) {
  const m = Math.max(0, Math.round(min || 0));
  return `${Math.floor(m / 60).toLocaleString('de-DE')}:${pad(m % 60)}`;
}
export function parseHHMM(text) {
  const t = String(text ?? '').trim().replace('.', ':');
  if (!t) return 0;
  if (t.includes(':')) {
    const [h, m] = t.split(':');
    const H = parseInt(h || '0', 10), M = parseInt(m || '0', 10);
    if (isNaN(H) || isNaN(M) || M > 59) return null;
    return H * 60 + M;
  }
  const v = parseInt(t, 10);
  if (isNaN(v)) return null;
  return t.length >= 3 ? Math.floor(v / 100) * 60 + Math.min(v % 100, 59) : v * 60;
}

const d = ms => new Date(ms);
export const time = ms => `${pad(d(ms).getUTCHours())}:${pad(d(ms).getUTCMinutes())}`;
export const dateDE = ms => `${pad(d(ms).getUTCDate())}.${pad(d(ms).getUTCMonth() + 1)}.${d(ms).getUTCFullYear()}`;
export const shortDate = ms => `${pad(d(ms).getUTCDate())}.${pad(d(ms).getUTCMonth() + 1)}.`;
export const easaDate = ms => `${pad(d(ms).getUTCDate())}/${pad(d(ms).getUTCMonth() + 1)}/${String(d(ms).getUTCFullYear()).slice(2)}`;
export const isoDay = ms => `${d(ms).getUTCFullYear()}-${pad(d(ms).getUTCMonth() + 1)}-${pad(d(ms).getUTCDate())}`;
export const isoTime = ms => time(ms);
export const dayStart = ms => Math.floor(ms / DAY) * DAY;
export const monthStart = ms => Date.UTC(d(ms).getUTCFullYear(), d(ms).getUTCMonth(), 1);
export const addMonths = (ms, n) => Date.UTC(d(ms).getUTCFullYear(), d(ms).getUTCMonth() + n, 1);
export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
export const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export const monthYear = ms => `${MONTHS[d(ms).getUTCMonth()]} ${d(ms).getUTCFullYear()}`;
export const weekdayDate = ms => `${WD[d(ms).getUTCDay()]}, ${d(ms).getUTCDate()}. ${MON[d(ms).getUTCMonth()]}`;
/** "2026-12-12" + "10:05" -> ms (UTC) */
export function fromParts(day, hm) {
  if (!day || !hm) return null;
  const [Y, M, D] = day.split('-').map(Number);
  const [h, m] = hm.split(':').map(Number);
  return Date.UTC(Y, M - 1, D, h, m);
}

export const FUNCTIONS = {
  pic: ['PIC', 'Pilot-in-Command (PIC)'],
  picus: ['PICUS', 'PIC under Supervision (PICUS)'],
  copilot: ['Co-Pilot', 'Co-Pilot / Cruise Relief'],
  dual: ['Dual', 'Dual (in Ausbildung)'],
  instructor: ['Instructor', 'Lehrberechtigter (FI/TRI)'],
};

export const DUTY = { OFF: 'Frei', U: 'Urlaub', V: 'Teilzeit', ORT: 'Ortstag' };
export const RANKS = { CP: 'Kapitän', FO: 'First Officer', SO: 'Second Officer', PI: 'Pilot (Rolle unbekannt)', PU: 'Purser', ST: 'Flugbegleiter' };
export const rankOrder = r => ({ CP: 0, FO: 1, SO: 2, PI: 2.5, PU: 3, ST: 4 }[r] ?? 5);
export const rankColor = r => ({ CP: '#3b45c9', FO: '#2f7ae5', SO: '#2f7ae5', PI: '#6b7a99', PU: '#e07a00' }[r] || '#14a3a3');
export const isCockpit = m => ['CP', 'FO', 'SO', 'PI'].includes(m.rank);

export const block = f => Math.max(0, Math.round((f.on - f.off) / 60000));
export const landings = f => (f.ldD || 0) + (f.ldN || 0);
export const takeoffs = f => (f.toD || 0) + (f.toN || 0);
export function remarksText(f) {
  return [f.fn === 'picus' ? 'PICUS' : '', f.flightNumber, f.remarks].filter(Boolean).join(' · ');
}

/** "TAUSS, FLORIAN" -> "Florian Tauss" */
export function displayName(name) {
  const cap = s => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  const p = String(name || '').split(',');
  if (p.length < 2) return cap(p[0].trim());
  return `${cap(p.slice(1).join(' ').trim())} ${cap(p[0].trim())}`;
}
export const initials = name => displayName(name).split(/\s+/).filter(Boolean).reduce((a, w, i, arr) => (i === 0 || i === arr.length - 1) ? a + w[0] : a, '');
export const memberId = m => m.pk || m.name;

export function emptyTotals() {
  return { flights: 0, block: 0, spSE: 0, spME: 0, mp: 0, night: 0, ifr: 0, pic: 0, picus: 0, copilot: 0, dual: 0, instructor: 0, toD: 0, toN: 0, ldD: 0, ldN: 0 };
}
export function totals(flights) {
  const t = emptyTotals();
  for (const f of flights) {
    const b = block(f);
    t.flights++; t.block += b;
    if (f.mp) t.mp += b; else if (f.me) t.spME += b; else t.spSE += b;
    t.night += f.night || 0; t.ifr += f.ifr || 0;
    t[f.fn || 'pic'] += b;
    t.toD += f.toD || 0; t.toN += f.toN || 0; t.ldD += f.ldD || 0; t.ldN += f.ldN || 0;
  }
  return t;
}
export function addTotals(a, b) {
  const r = emptyTotals();
  for (const k in r) r[k] = (a?.[k] || 0) + (b?.[k] || 0);
  return r;
}

/** Recency FCL.060(b)(1): 3 Starts und 3 Landungen in 90 Tagen. */
export function recency(flights, now = Date.now()) {
  const done = flights.filter(f => !f.planned && f.on <= now).sort((a, b) => b.on - a.on);
  const recent = done.filter(f => f.on >= now - 90 * DAY);
  const to = recent.reduce((s, f) => s + takeoffs(f), 0);
  const ld = recent.reduce((s, f) => s + landings(f), 0);
  const expiry = count => { let n = 0; for (const f of done) { n += count(f); if (n >= 3) return f.on + 90 * DAY; } return null; };
  const a = expiry(landings), b = expiry(takeoffs);
  return { to, ld, current: to >= 3 && ld >= 3, until: a && b ? Math.min(a, b) : null };
}

const TOUR_COLORS = ['#4d5cee', '#13a3a3', '#f08a24', '#e0457b', '#2fb380', '#8f4fe0', '#2aa7e0', '#a0703a'];

/** Tour = ab Homebase bis Rückkehr; neue Tour auch nach mehr als 6 Tagen Pause. */
export function buildTours(flights, base) {
  const sorted = [...flights].sort((a, b) => a.off - b.off);
  const groups = []; let cur = [];
  for (const f of sorted) {
    const last = cur[cur.length - 1];
    if (last && (last.arr === base || f.dep === base || f.off - last.on > 6 * DAY)) { groups.push(cur); cur = []; }
    cur.push(f);
  }
  if (cur.length) groups.push(cur);
  return groups.map((g, i) => {
    const dests = [];
    for (const f of g) if (f.arr !== base && !dests.includes(f.arr)) dests.push(f.arr);
    const crew = new Map();
    for (const f of g) for (const m of f.crew || []) if (!crew.has(memberId(m))) crew.set(memberId(m), m);
    const hotels = [...new Set(g.map(f => f.hotel).filter(Boolean))];
    return {
      id: g[0].id, index: i, flights: g, color: TOUR_COLORS[i % TOUR_COLORS.length],
      start: g[0].off, end: g[g.length - 1].on,
      title: (dests.length ? dests : g.map(f => f.arr)).join(' · '),
      routing: [g[0].dep, ...g.map(f => f.arr)].join(' → '),
      block: g.reduce((s, f) => s + block(f), 0),
      crew: [...crew.values()].sort((a, b) => rankOrder(a.rank) - rankOrder(b.rank) || (a.sen ?? 1e5) - (b.sen ?? 1e5)),
      hotels,
    };
  });
}
export const tourCovers = (t, day) => day >= dayStart(t.start) && day <= dayStart(t.end);
