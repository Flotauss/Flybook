// Cube.aero iCal-Feed („My Calendar“) → Flybook-Flüge und Diensttage.
// Der Feed enthält den aktuellen und den nächsten Monat, alle Zeiten UTC.
// Ids wie beim PDF-Import (cube-<Flugnr>-<Datum>-<DEP>), damit beide Quellen zusammenpassen.

const TYPES = { '339': 'A339', '338': 'A338', '333': 'A333', '332': 'A332', '320': 'A320', '32N': 'A20N', '321': 'A321', '32Q': 'A21N', '763': 'B763', '753': 'B753', '752': 'B752' };
const DAY = 86400000;
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const localDay = (ms, tz) => {
  const s = new Date(ms).toLocaleDateString('sv-SE', { timeZone: tz }); // JJJJ-MM-TT
  return Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
};
const fmtReg = r => (/^D[A-Z]{4}$/.test(r) ? `D-${r.slice(1)}` : r);

function icalDate(v) {
  const m = v && v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/);
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
}
const unescape = s => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

export function parseIcalEvents(text) {
  const unfolded = text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
  const events = [];
  let ev = null;
  for (const line of unfolded.split('\n')) {
    if (line === 'BEGIN:VEVENT') { ev = {}; continue; }
    if (line === 'END:VEVENT') { if (ev) events.push(ev); ev = null; continue; }
    if (!ev) continue;
    const i = line.indexOf(':'); if (i < 0) continue;
    const key = line.slice(0, i).split(';')[0].toUpperCase();
    ev[key] = unescape(line.slice(i + 1));
  }
  return events;
}

/**
 * @param {string} text  Inhalt der .ics-Datei
 * @param {{pk?:string, tz?:string, now?:number}} opt
 */
export function importCubeIcal(text, opt = {}) {
  if (!/BEGIN:VCALENDAR/.test(text)) throw new Error('Keine Kalenderdatei (iCal) erhalten');
  const tz = opt.tz || 'Europe/Berlin', now = opt.now ?? Date.now();
  const head = text.match(/X-WR-CALNAME:.*?(\d{6}[A-Z])/);
  const pk = opt.pk || (head ? head[1] : '');
  const events = parseIcalEvents(text).map(e => ({ ...e, start: icalDate(e.DTSTART), end: icalDate(e.DTEND) }))
    .filter(e => e.start != null); // Dateireihenfolge beibehalten: P/U und C/I stehen direkt vor ihrem Flug

  const flights = [], dutyMap = new Map(), warnings = [];
  let pendingPU = null, pendingCI = null, lo = Infinity, hi = -Infinity;

  for (const e of events) {
    lo = Math.min(lo, e.start); hi = Math.max(hi, e.end ?? e.start);
    const sum = (e.SUMMARY || '').trim();
    if (sum === 'P/U') { pendingPU = e.start; continue; }
    if (sum === 'C/I') { pendingCI = e.start; continue; }
    const fm = sum.match(/^(DH\/)?([A-Z0-9]{2}\d{1,4}[A-Z]?)\s+([A-Z]{3})-([A-Z]{3})$/);
    if (fm) {
      const [, dhp, fn, dep, arr] = fm;
      const lines = (e.DESCRIPTION || '').split('\n').map(s => s.trim());
      const acft = lines.map(l => l.match(/^([A-Z]{5})\s+\(([A-Z0-9]{3})\)$/)).find(Boolean);
      const crew = [];
      for (const l of lines) {
        const m = l.match(/^([A-Z]{2})\s+(\d{6}[A-Z])\s+(.+?)(?:\s+\(([A-Z]{3})\))?$/);
        if (m) crew.push({ pk: m[2], rank: m[1], ar: '', name: m[3], sen: null, base: m[4] || '' });
      }
      const hi0 = lines.findIndex(l => /^Hotel$/i.test(l));
      const hotelLines = hi0 >= 0 ? lines.slice(hi0 + 1).filter(Boolean) : [];
      const hotel = hotelLines.length ? [hotelLines[0], hotelLines[2] || hotelLines[1] || ''].filter(Boolean).join(' · ') : '';
      const me = crew.find(m => m.pk === pk);
      const landing = lines.some(l => /^\[Landing\]$/i.test(l));
      const mark = lines.filter(l => /^\[.+\]$/.test(l) && !/^\[Landing\]$/i.test(l)).map(l => l.slice(1, -1));
      const isPic = me ? me.rank === 'CP' : false;
      if (me) me.self = true;
      const cockpit = crew.filter(m => ['CP', 'FO', 'SO'].includes(m.rank)).length;
      const deadhead = !!dhp || (!me && crew.length > 0);
      // Reihenfolge Abholung ≤ Check-in ≤ Abflug sicherstellen (Cube setzt teils das Ortsdatum statt des UTC-Datums)
      if (pendingPU != null && pendingCI != null) while (pendingCI < pendingPU) pendingCI += DAY;
      const ref = pendingCI ?? pendingPU;
      if (ref != null) while (e.start < ref) { e.start += DAY; e.end += DAY; }
      const blk = Math.round((e.end - e.start) / 60000);
      flights.push({
        id: `cube-${fn}-${iso(e.start)}-${dep}`, source: 'roster', flightNumber: fn, dep, arr,
        off: e.start, on: e.end, to: null, ldg: null,
        type: acft ? (TYPES[acft[2]] || acft[2]) : '', reg: acft ? fmtReg(acft[1]) : '', mp: true, me: true,
        picName: isPic ? 'SELF' : (crew.find(m => m.rank === 'CP')?.name || ''), fn: isPic ? 'pic' : 'copilot',
        ifr: blk, night: 0, nightManual: false, pf: landing, toD: 0, toN: 0, ldD: 0, ldN: 0,
        crewCode: '', hotel, remarks: [cockpit > 2 ? `Verstärkte Crew (${cockpit} Piloten)` : '', ...mark].filter(Boolean).join(' · '),
        crew, checkIn: pendingCI, pickUp: pendingPU, cubeLanding: landing, deadhead,
        hotelDetails: hotelLines.length ? hotelLines.join(', ') : '',
        planned: e.end > now,
      });
      pendingPU = pendingCI = null;
      continue;
    }
    // Ganztägiger oder sonstiger Dienst (U, ORT, OFF, SB60, Schulungen …)
    const code = sum.split(/\s+/)[0];
    if (!code) continue;
    const desc = (e.DESCRIPTION || '').split('\n').map(s => s.trim()).filter(Boolean).pop() || '';
    const loc = (e.LOCATION || '').match(/^[A-Z]{3}/)?.[0] || '';
    const days = [];
    for (let t = e.start; t < Math.max(e.end ?? e.start, e.start + 1); t += DAY) days.push(localDay(t, tz));
    for (const day of new Set(days)) {
      const d = dutyMap.get(day);
      if (d) { if (!d.code.split(' ').includes(code)) { d.code += ' ' + code; d.desc = [d.desc, desc].filter(Boolean).join(', '); } }
      else dutyMap.set(day, { id: `cube-d-${iso(day)}`, source: 'roster', date: day, code, desc, loc, start: e.start, end: e.end });
    }
    pendingPU = pendingCI = null;
  }
  return { flights, duties: [...dutyMap.values()], pk, from: lo, to: hi, warnings };
}
