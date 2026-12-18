// Nachtzeit nach EASA: Sonne mehr als 6° unter dem Horizont (Ende/Beginn der bürgerlichen Dämmerung).
// Minutengenau entlang der Großkreisroute zwischen Abflug- und Zielflughafen.
import { airport } from './airports.js';

const rad = d => d * Math.PI / 180;
const deg = r => r * 180 / Math.PI;
const norm = d => ((d % 360) + 360) % 360;

export function sunElevation(ms, lat, lon) {
  const n = ms / 86400000 + 2440587.5 - 2451545.0;
  const L = norm(280.460 + 0.9856474 * n);
  const g = rad(norm(357.528 + 0.9856003 * n));
  const lam = rad(L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g));
  const eps = rad(23.439 - 0.0000004 * n);
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const gmst = norm(280.46061837 + 360.98564736629 * n);
  const ha = rad(gmst + lon) - ra;
  const phi = rad(lat);
  return deg(Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha)));
}

export const isNight = (ms, lat, lon) => sunElevation(ms, lat, lon) < -6;

function interpolate(a, b, f) {
  const p1 = rad(a.lat), l1 = rad(a.lon), p2 = rad(b.lat), l2 = rad(b.lon);
  const d = 2 * Math.asin(Math.sqrt(Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin((l2 - l1) / 2) ** 2));
  if (d < 1e-9) return { lat: a.lat, lon: a.lon };
  const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
  const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2);
  const y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2);
  const z = A * Math.sin(p1) + B * Math.sin(p2);
  return { lat: deg(Math.atan2(z, Math.hypot(x, y))), lon: deg(Math.atan2(y, x)) };
}

/** off/on/to/ldg als Millisekunden (UTC). Gibt null zurück, wenn ein Flughafen unbekannt ist. */
export function computeNight(dep, arr, off, on, to = null, ldg = null) {
  const a = airport(dep), b = airport(arr);
  if (!a || !b || !(on > off)) return null;
  const total = Math.floor((on - off) / 60000);
  const tk = to ?? off, ld = ldg ?? on;
  const start = tk - off, dur = Math.max(60000, ld - tk);
  let night = 0;
  for (let m = 0; m < total; m++) {
    const t = off + m * 60000 + 30000;
    const p = interpolate(a, b, Math.min(1, Math.max(0, (t - off - start) / dur)));
    if (isNight(t, p.lat, p.lon)) night++;
  }
  return { night, toNight: isNight(tk, a.lat, a.lon), ldgNight: isNight(ld, b.lat, b.lon) };
}
