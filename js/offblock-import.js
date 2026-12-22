// Import der CSV-Exportdatei aus OFFBLOCK ("Duties-*.csv").
// Aufbau: Semikolon-getrennt, Kopfzeile mit 46 Spalten, Notizen können Zeilenumbrüche enthalten
// (ohne Anführungszeichen). Ein neuer Datensatz beginnt mit "<Typ>;TT.MM.JJ;".
// Zeiten sind UTC (wie in OFFBLOCK eingestellt), Dauern als HH:MM.

const DAY = 86400000;
const RECORD_START = /^[^;\n]{1,30};\d{2}\.\d{2}\.\d{2,4};/;

// Muster aus dem Kennzeichen ableiten, wenn die Spalte "Aircraft ICAO" leer ist (Condor-Flotte).
const REG_TYPES = [[/^D-ABO/, 'B753'], [/^D-ABU/, 'B763'], [/^D-ANR/, 'A339'], [/^D-AIA|^D-AIC/, 'A320']];
const CABIN_RANK = { FA: 'ST', P1: 'PU', PU: 'PU', ST: 'ST', CP: 'CP', FO: 'FO' };

const mins = v => {
  const m = String(v || '').trim().match(/^(\d+):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
};
const num = v => parseInt(v, 10) || 0;
const yes = v => /^(ja|yes|true|1)$/i.test(String(v || '').trim());

function splitRecords(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const header = lines.shift().split(';').map(h => h.trim());
  const recs = [];
  let cur = null;
  for (const l of lines) {
    if (RECORD_START.test(l)) { if (cur !== null) recs.push(cur); cur = l; }
    else if (cur !== null) cur += '\n' + l;
  }
  if (cur !== null && cur.trim()) recs.push(cur);
  const iNotes = header.indexOf('Notes');
  return {
    header,
    rows: recs.map(r => {
      let f = r.split(';');
      // Semikolon in den Notizen: überzählige Felder wieder in "Notes" zusammenführen
      if (f.length > header.length && iNotes >= 0) {
        const extra = f.length - header.length;
        f = [...f.slice(0, iNotes), f.slice(iNotes, iNotes + extra + 1).join(';'), ...f.slice(iNotes + extra + 1)];
      }
      const o = {};
      header.forEach((h, i) => { o[h] = (f[i] ?? '').trim(); });
      return o;
    }),
  };
}

function parseDate(s) {
  const [d, m, y] = s.split('.').map(Number);
  return Date.UTC(y < 100 ? 2000 + y : y, m - 1, d);
}
function at(day, hm) {
  const m = String(hm || '').match(/^(\d{1,2}):(\d{2})$/);
  return m ? day + (Number(m[1]) * 60 + Number(m[2])) * 60000 : null;
}

function parseNotes(notes) {
  if (!notes) return { hotel: '', rest: '' };
  const hm = notes.match(/Hotel:\s*([^\n]*)/);
  if (!hm) return { hotel: '', rest: notes.trim() };
  const get = k => (notes.match(new RegExp(k + ':\\s*([^\\n]*)')) || [])[1]?.trim() || '';
  const hotel = [hm[1].trim(), get('City'), get('Phone')].filter(Boolean).join(' · ');
  const rest = notes.split('\n').filter(l => !/^(Hotel|Address|City|ZIP Code|Postal Code|Phone|Fax):/.test(l.trim())).join('\n').trim();
  return { hotel, rest, address: get('Address') };
}

function parseCrew(r, self) {
  const crew = [];
  const isSelf = (pk, name) => (self.pk && pk === self.pk) || (self.name && name.toLowerCase() === self.name.toLowerCase());
  const add = (m) => { if (m.name && !isSelf(m.pk, m.name) && !crew.some(c => (c.pk && c.pk === m.pk) || c.name === m.name)) crew.push(m); };
  if (r.PIC && r.PIC !== 'Ich') add({ pk: '', rank: 'CP', ar: mins(r.pic_time) ? 'Ausbilder' : '', name: r.PIC, sen: null, base: '' });
  for (const n of (r.SFO || '').split(',').map(s => s.trim()).filter(Boolean)) add({ pk: '', rank: 'FO', ar: 'SF', name: n, sen: null, base: '' });
  for (const k of ['SIC', 'FO']) for (const n of (r[k] || '').split(',').map(s => s.trim()).filter(Boolean)) add({ pk: '', rank: 'FO', ar: '', name: n, sen: null, base: '' });
  for (const part of (r.Cabin || '').split(',')) {
    const m = part.match(/^\s*(\S*)\s*-\s+(?:([A-Z]{2}|P1)\s+)?(.+?)\s*$/);
    if (!m) continue;
    const rank = m[2] ? (CABIN_RANK[m[2]] || m[2]) : 'DH';
    add({ pk: m[1] || '', rank, ar: '', name: m[3], sen: null, base: '' });
  }
  return crew;
}

const EXTRA = [
  ['Briefing', 'Briefing'], ['Debriefing', 'Debriefing'], ['Air time', 'Air Time'], ['Actual instrument', 'Actual Instrument'],
  ['Simulated IFR', 'Simulated IFR'], ['XC', 'Cross Country'], ['Approach', 'Anflug'], ['Passengers', 'Passagiere'],
  ['Commercial flight', 'Gewerblicher Flug'], ['Function', 'Funktion (OFFBLOCK)'], ['Take off water (count)', 'Starts Wasser'],
  ['Landing water (count)', 'Landungen Wasser'], ['Remarks&Endorsements description', 'Vermerke'],
  ['Remarks&Endorsements confirmed', 'Vermerke bestätigt'], ['Remarks&Endorsements confirmed by', 'Bestätigt von'],
];

/**
 * @returns {{ flights: object[], sims: object[], warnings: string[], from: number, to: number }}
 * self = { pk, name } des eigenen Profils, damit man nicht in der eigenen Crewliste steht.
 */
export function parseOffblockCsv(text, self = {}) {
  const { header, rows } = splitRecords(text);
  const warnings = [];
  for (const need of ['Type', 'Date', 'Departure place', 'Departure time', 'Arrival place', 'Total time']) {
    if (!header.includes(need)) throw new Error(`Spalte „${need}“ fehlt – keine OFFBLOCK-Datei?`);
  }
  const flights = [], sims = [];
  let from = Infinity, to = -Infinity;
  for (const r of rows) {
    const day = parseDate(r.Date);
    const off = at(day, r['Departure time']) ?? day;
    const total = mins(r['Total time']);
    let on = at(day, r['Arrival time']);
    if (on == null || on <= off) on = on == null ? off + total * 60000 : on + DAY;
    if (total && Math.abs((on - off) / 60000 - total) > 1) on = off + total * 60000;
    let tk = at(day, r['Take off']), ld = at(day, r['Landing']);
    if (tk != null && tk < off) tk += DAY;
    if (ld != null) { while (ld < (tk ?? off)) ld += DAY; }
    from = Math.min(from, off); to = Math.max(to, on);

    const reg = r['Aircraft registration'] || '';
    let type = r['Aircraft ICAO'] || '';
    if (!type && reg) type = REG_TYPES.find(([re]) => re.test(reg))?.[1] || '';
    const notes = parseNotes(r.Notes);
    const extra = {};
    for (const [k, label] of EXTRA) {
      const v = r[k];
      if (v && v !== '00:00' && v !== '0' && v !== 'Nein' && v.trim()) extra[label] = v;
    }
    if (notes.address) extra['Hotel-Adresse'] = notes.address;

    const picT = mins(r.pic_time), dual = mins(r.Dual), instr = mins(r.Instructor);
    const fn = instr ? 'instructor' : dual ? 'dual' : picT ? 'pic' : /first officer|co-?pilot|sic/i.test(r.Function) ? 'copilot' : 'pic';
    const base = {
      source: 'offblock', flightNumber: (r['Flight number'] || '').replace(/\s+/g, ''), dep: (r['Departure place'] || '').toUpperCase(),
      arr: (r['Arrival place'] || '').toUpperCase(), off, on, to: tk, ldg: ld, type, reg,
      // Steht ein anderer Kapitän als PIC, war das ein Ausbilder/Check-Kapitän; PIC-Zeit und Spalte 8 bleiben SELF.
      fn, picName: fn === 'pic' || r.PIC === 'Ich' ? 'SELF' : (r.PIC || ''),
      crew: parseCrew(r, self), hotel: notes.hotel, remarks: notes.rest, extra, planned: false, crewCode: '',
    };
    const idTime = new Date(off).toISOString().slice(0, 16).replace(/[-:T]/g, '');
    if (/sim/i.test(r.Type)) {
      sims.push({ ...base, id: `ob-sim-${idTime}`, kind: 'sim', session: base.flightNumber, simTime: total, mp: mins(r['Multi pilot']) > 0, me: true,
        pf: false, toD: 0, toN: 0, ldD: 0, ldN: 0, ifr: 0, night: 0, nightManual: true });
      continue;
    }
    flights.push({
      ...base, id: `ob-${idTime}-${base.flightNumber || 'X'}-${base.dep}`,
      mp: mins(r['Single pilot']) === 0, me: true,
      pf: yes(r['Pilot flying']),
      toD: num(r['Take off day (count)']), toN: num(r['Take off night (count)']),
      ldD: num(r['Landing day (count)']), ldN: num(r['Landing night (count)']),
      ifr: mins(r.IFR) || total, night: mins(r['Night time']), nightManual: true,
    });
    if (!type) warnings.push(`${r.Date} ${base.flightNumber}: kein Muster angegeben`);
  }
  return { flights, sims, warnings, from, to };
}
