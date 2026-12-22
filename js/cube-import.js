// Import des Dienstplan-PDFs aus CUBE Dutyplan (Bergfeld Software), wie Condor es exportiert.
// Läuft komplett im Browser: pdf.js liefert Textstücke mit Koordinaten, die Spalten werden über
// die Position der Kopfzeile zugeordnet (reines Text-/Regex-Parsing scheitert an leeren Spalten).
//
// Nutzung:
//   import * as pdfjsLib from '../vendor/pdfjs/pdf.min.mjs';   // lokal mitliefern, kein CDN
//   pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdfjs/pdf.worker.min.mjs';
//   const res = await importCubePdf(arrayBuffer, pdfjsLib);
//   // res = { flights, duties, pk, month, year, warnings }
//
// Annahmen (siehe Bericht „Dienstplan-Import aus Cube.aero“):
// - Alle Zeiten im PDF sind UTC, das Datum der Zeile ist aber das ORTSdatum des Dienstbeginns am
//   Abflugort (Beispiel DE2117: Zeile „Mo 14“, Pick-up 23:20 UTC = 18:20 in Cancún, Abflug 02:07 UTC am 15.).
//   Die Ortszeit wird aus dem Längengrad geschätzt (airports.js); Pick-up, Check-in und Abflug folgen
//   danach fortlaufend. Unbekannter Flughafen: Zeilendatum = UTC-Datum, mit Warnung.
// - Ankunft über Mitternacht steht in der nächsten Zeile als „- 00:32 BKK“; das Datum ergibt sich
//   immer als erster Zeitpunkt nach dem Abflug.
// - Flüge, deren Ankunft nach `now` liegt, sind „planned“. Ob vergangene Flüge Ist-Zeiten zeigen,
//   ist noch nicht bestätigt; deshalb bestätigt der Pilot jeden Flug in der App.

import { airport } from './airports.js';

const TYPES = { '339': 'A339', '338': 'A338', '333': 'A333', '332': 'A332', '320': 'A320', '32N': 'A20N', '321': 'A321', '32Q': 'A21N', '763': 'B763', '753': 'B753', '752': 'B752' };
const TIME = /^\d{2}:\d{2}$/;
const IATA = /^[A-Z]{3}$/;
const FLIGHT = /^[A-Z0-9]{2}\d{1,4}[A-Z]?$/;
const SIMCODE = /^(N330|330C|RC\d|TT\d|OPC|LPC|FFS)/; // Simulator-Sessions im Dienstplan

/** PDF laden und auswerten. `pdfjsLib` ist das importierte pdf.js-Modul. */
export async function importCubePdf(data, pdfjsLib, opts = {}) {
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(data), isEvalSupported: false }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    pages.push(tc.items.filter(i => i.str && i.str.trim()).map(i => ({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width })));
  }
  return parseCubePages(pages, opts);
}

/** Kern: Seiten als Listen von {str, x, y, w} (pdf.js-Koordinaten, y nach oben). */
export function parseCubePages(pages, { now = Date.now() } = {}) {
  const warnings = [];
  const all = pages.map(splitTokens);
  const head = all[0].map(t => t.str).join(' ');
  const pk = (head.match(/\b(\d{6}[A-Z])\b/) || [])[1] || null;
  const my = all.flat().find(t => /^\d{2}\/\d{4}$/.test(t.str));
  if (!my) throw new Error('Kein CUBE-Dienstplan erkannt (Monat/Jahr fehlt).');
  const [month, year] = my.str.split('/').map(Number);

  // Seiten nach Inhalt aufteilen
  const rosterLines = [], crewLines = [], hotelLines = [];
  for (const toks of all) {
    let mode = null;
    for (const line of lines(toks)) {
      const s = line.map(t => t.str).join(' ');
      if (/^Date Duty Type/.test(s)) { mode = 'roster'; rosterLines.push({ header: line }); continue; }
      if (/^Crew C\d+$/.test(s)) mode = 'crew';
      if (/^Hotel Name Address/.test(s)) { mode = 'hotel'; hotelLines.push({ header: line }); continue; }
      if (/^(CP|FO|SO) \d{6}[A-Z]|^Duty plan requested|^Powered by|^\d{2}\/\d{4}$/.test(s)) continue;
      if (mode === 'roster') rosterLines.push({ line });
      else if (mode === 'crew') crewLines.push({ line, s });
      else if (mode === 'hotel') hotelLines.push({ line });
    }
  }

  const hotels = parseHotels(hotelLines);
  const crews = parseCrews(crewLines, warnings);
  const { flights, duties } = parseRoster(rosterLines, { year, month, hotels, crews, now, warnings });
  return { flights, duties, pk, month, year, warnings };
}

// ---------- Hilfen ----------

// pdf.js fasst manchmal mehrere Zellen zu einem Stück zusammen („12:36 12:06I“). Die Schrift ist
// nichtproportional, daher lässt sich die x-Position jedes Wortes aus dem Zeichenindex schätzen.
function splitTokens(items) {
  const out = [];
  for (const it of items) {
    const n = it.str.length || 1;
    const re = /\S+/g; let m;
    while ((m = re.exec(it.str))) {
      const x = it.x + (it.w * m.index) / n, w = (it.w * m[0].length) / n;
      out.push({ str: m[0], x, y: it.y, w, cx: x + w / 2 });
    }
  }
  return out;
}

function lines(tokens) {
  const sorted = [...tokens].sort((a, b) => b.y - a.y || a.x - b.x);
  const res = [];
  for (const t of sorted) {
    const last = res[res.length - 1];
    if (last && Math.abs(last[0].y - t.y) < 2) last.push(t); else res.push([t]);
  }
  return res.map(l => l.sort((a, b) => a.x - b.x));
}

function headerCols(header) {
  // „RT MTV“ ist eine Spalte; die zweite „RT“-Zelle mit „MTV“ zusammenführen
  const cols = [];
  for (const t of header) {
    const prev = cols[cols.length - 1];
    if (prev && t.str === 'MTV' && prev.name === 'RT' && t.x - (prev.x + prev.w) < 8 && cols.filter(c => c.name === 'RT').length > 1) {
      prev.name = 'RT MTV'; prev.w = t.x + t.w - prev.x; prev.cx = prev.x + prev.w / 2;
    } else cols.push({ name: t.str, x: t.x, w: t.w, cx: t.cx });
  }
  return cols;
}

/** Linke Spalten sind linksbündig (Bereich bis zur nächsten Kopfzelle), Zahlenspalten ab „Diff“ zentriert. */
function assign(line, cols) {
  const split = cols.find(c => c.name === 'Diff')?.x ?? Infinity;
  const cells = {};
  for (const t of line) {
    let col;
    if (t.x < split - 2) {
      col = [...cols].reverse().find(c => c.x <= t.x + 3 && c.x < split);
    } else {
      col = cols.filter(c => c.x >= split - 2).reduce((a, c) => (Math.abs(c.cx - t.cx) < Math.abs(a.cx - t.cx) ? c : a));
    }
    if (!col) continue;
    (cells[col.name] ||= []).push(t.str);
  }
  return cells;
}

const fmtReg = r => (/^D[A-Z]{4}$/.test(r) ? `D-${r.slice(1)}` : r);
const DAY = 86400000;
const at = (dayMs, hm) => dayMs + (Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3))) * 60000;

// ---------- Dienstplan ----------

function parseRoster(rows, { year, month, hotels, crews, now, warnings }) {
  const flights = [], duties = [], sims = [];
  let cols = null, lastDay = null, open = null, prev = null;
  let shift = null, prevDn = null; // Zeilen vom Vor-/Folgemonat am Tabellenanfang bzw. -ende
  const remarkSkip = new Set(['P']);

  for (const r of rows) {
    if (r.header) { cols = headerCols(r.header); continue; }
    if (!cols) continue;
    const c = assign(r.line, cols);
    const dayStr = (c.Date || []).filter(s => !remarkSkip.has(s));
    const dayNum = dayStr.find(s => /^\d{1,2}$/.test(s));
    let routing = c.Routing || [];

    const dutyRaw = (c.Duty || []).join(' ');
    // zweiter Dienst am selben Tag (Zeile ohne Datum): Deadhead oder weiterer Flug, z. B. ZNZ–MBA nach FRA–ZNZ
    const second = !dayNum && lastDay != null && (/^DH\//.test(dutyRaw) || (FLIGHT.test(dutyRaw) && !!c.Reg));
    if (!dayNum && !second) {
      // Bemerkungszeile zum vorherigen Eintrag (z. B. „ACM ST Liebenau“)
      const text = r.line.map(t => t.str).join(' ');
      if (/\b(DE|ZZ|LH|EW)\d{3,4}\b/.test(text) && /\b\d\d:\d\d\b/.test(text)) warnings.push(`Zeile nach Tag ${lastDay ? iso(lastDay) : '?'} nicht als Flug erkannt: ${text}`);
      else if (prev && !c.Date) prev.remarkLines.push(text);
      continue;
    }
    if (!second) {
      const dn = Number(dayNum);
      if (shift === null) shift = dn > 20 ? -1 : 0;
      else if (dn < prevDn - 20) shift++;
      prevDn = dn;
    }
    const day = second ? lastDay : Date.UTC(year, month - 1 + shift, Number(dayNum));
    lastDay = day;
    const duty = (c.Duty || []).join(' ');

    // Ankunft vom Vortag: „- 00:32 BKK L“
    if (open && routing[0] === '-' && TIME.test(routing[1] || '') && IATA.test(routing[2] || '')) {
      open.on = at(day, routing[1]); open.arr = routing[2];
      if (open.on <= open.offMs) open.on = next(open.offMs, routing[1]); // Monatswechsel: Folgezeile steht am Tabellenanfang
      let used = 3;
      if (routing[3] && !IATA.test(routing[3])) { open.arrFlag = routing[3]; used = 4; }
      open = null;
      routing = routing.slice(used); // Rest der Zeile kann ein weiterer Flug sein
    }

    const dhm = duty.match(/^DH\/(\S+)$/); // Deadhead, z. B. „DH/DE2320“
    const fno = dhm ? dhm[1] : duty;
    if (FLIGHT.test(fno) && (c.Reg || dhm)) {
      const [dep, off, dash, onT, arr] = routing;
      if (!IATA.test(dep || '') || !TIME.test(off || '')) { warnings.push(`Tag ${dayNum}: Abflug für ${duty} nicht lesbar`); continue; }
      const ci = (c['C/I'] || [])[0];
      const pu = (c['P/U'] || [])[0];
      const seq = [pu, ci, off].filter(t => t && TIME.test(t));
      const first = firstUtc(day, seq[0], dep, warnings, duty);
      let t0 = first, offMs = first;
      for (const t of seq.slice(1)) { offMs = at(Math.floor(t0 / DAY) * DAY, t); if (offMs < t0) offMs += DAY; t0 = offMs; }
      const puMs = pu && TIME.test(pu) ? first : null;
      const ciMs = ci && TIME.test(ci) ? (puMs ? next(puMs, ci) : first) : null;
      const f = {
        duty: fno, dh: !!dhm, day, dep, offMs, typeRaw: (c.Type || [])[0], reg: (c.Reg || [])[0], pos: (c.Pos || [])[0],
        crewCode: (c.Crew || [])[0], hotelRef: (c.Hotel || [])[0], bt: (c.BT || [])[0], remarkLines: [],
        puMs, ciMs, on: null, arr: null,
      };
      if (TIME.test(onT || '') && IATA.test(arr || '')) {
        f.arr = arr; f.on = at(Math.floor(offMs / DAY) * DAY, onT);
        if (f.on <= offMs) f.on += DAY;
        if (routing[5]) f.arrFlag = routing[5];
      } else open = f;
      flights.push(f); prev = f;
    } else if (duty) {
      // Simulator-Termin, z. B. „N330_1_C C3 08:15 FRA 09:15 - 13:15“
      if (SIMCODE.test(duty) && IATA.test(routing[0] || '') && TIME.test(routing[1] || '') && routing[2] === '-' && TIME.test(routing[3] || '')) {
        const off = at(day, routing[1]); let on = at(day, routing[3]); if (on <= off) on += DAY;
        sims.push({ code: duty, loc: routing[0], off, on, crewCode: (c.Crew || [])[0] });
      }
      duties.push({ id: `cube-d-${iso(day)}`, source: 'roster', date: day, code: duty, loc: routing.find(s => IATA.test(s)) || '' });
      prev = null;
    } else prev = null;
  }
  if (open) warnings.push(`${open.duty}: Ankunft fehlt (endet nach Monatsende?)`);

  const out = flights.filter(f => f.on).map(f => {
    const crew = (crews[f.crewCode] || []).map(m => ({ ...m }));
    const block = Math.round((f.on - f.offMs) / 60000);
    if (f.bt && TIME.test(f.bt)) {
      const bt = Number(f.bt.slice(0, 2)) * 60 + Number(f.bt.slice(3));
      if (bt !== block) warnings.push(`${f.duty} am ${iso(f.day)}: berechnete Blockzeit ${block} min ≠ BT ${f.bt}`);
    }
    const isPic = f.pos === 'CP';
    const cockpit = crew.filter(m => ['CP', 'FO', 'SO'].includes(m.rank)).length;
    const remarks = [cockpit > 2 ? `Verstärkte Crew (${cockpit} Piloten)` : '', ...f.remarkLines].filter(Boolean).join(' · ');
    return {
      id: `cube-${f.duty}-${iso(f.offMs)}-${f.dep}`, source: 'roster', flightNumber: f.duty, dep: f.dep, arr: f.arr,
      off: f.offMs, on: f.on, to: null, ldg: null,
      type: TYPES[f.typeRaw] || f.typeRaw || '', reg: fmtReg(f.reg || ''), mp: true, me: true,
      picName: isPic ? 'SELF' : (crew.find(m => m.rank === 'CP')?.name || ''), fn: isPic ? 'pic' : 'copilot',
      ifr: block, night: 0, nightManual: false, pf: false, toD: 0, toN: 0, ldD: 0, ldN: 0,
      crewCode: f.crewCode || '', hotel: hotels[f.hotelRef] || '', remarks, crew,
      checkIn: f.ciMs, pickUp: f.puMs, cubeLanding: f.arrFlag === 'L', pf: f.arrFlag === 'L',
      ...(f.dh ? { dh: true, ifr: 0, pf: false, cubeLanding: false, fn: 'dh', picName: '' } : {}),
      planned: f.on > now,
    };
  });
  const simOut = sims.map(m => {
    const mins = Math.round((m.on - m.off) / 60000);
    const crew = (crews[m.crewCode] || []).map(x => ({ ...x }));
    return {
      id: `cube-sim-${new Date(m.off).toISOString().slice(0, 16).replace(/[-:T]/g, '')}`, source: 'roster', kind: 'sim',
      session: m.code, flightNumber: m.code, dep: m.loc, arr: m.loc, off: m.off, on: m.on, to: null, ldg: null,
      type: 'S330', reg: '', simTime: mins, mp: true, me: true, fn: 'pic', picName: 'SELF', pf: false,
      toD: 0, toN: 0, ldD: 0, ldN: 0, ifr: 0, night: 0, nightManual: true, crew, crewCode: m.crewCode || '',
      hotel: '', remarks: '', planned: m.on > now,
    };
  });
  return { flights: [...out, ...simOut], duties };
}

/** Erster Zeitpunkt des Dienstes: UTC-Uhrzeit, deren geschätzte Ortszeit am Abflugort auf das Zeilendatum fällt. */
function firstUtc(day, hm, dep, warnings, duty) {
  const ap = airport(dep);
  if (!ap) { warnings.push(`${duty} am ${iso(day)}: Flughafen ${dep} unbekannt, Datum ungeprüft`); return at(day, hm); }
  const offH = Math.round(ap.lon / 15);
  for (const d of [day, day - DAY, day + DAY]) {
    const utc = at(d, hm), local = utc + offH * 3600000;
    if (Math.floor(local / DAY) * DAY === day) {
      const lh = (local % DAY) / 3600000;
      if (lh < 1.5 || lh > 22.5) warnings.push(`${duty} am ${iso(day)}: Dienstbeginn nahe Mitternacht Ortszeit, Datum bitte prüfen`);
      return utc;
    }
  }
  return at(day, hm);
}
const next = (fromMs, hm) => { let t = at(Math.floor(fromMs / DAY) * DAY, hm); if (t < fromMs) t += DAY; return t; };

const iso = ms => new Date(ms).toISOString().slice(0, 10);

// ---------- Crewlisten ----------

function parseCrews(rows, warnings) {
  const crews = {};
  let code = null, cols = null;
  for (const { line, s } of rows) {
    const m = s.match(/^Crew (C\d+)$/);
    if (m) { code = m[1]; crews[code] = []; continue; }
    if (/^PK-Number/.test(s)) {
      const f = n => line.find(t => t.str === n);
      const rank = line.filter(t => t.str === 'Rank');
      cols = { rank: rank[0].x, ar: f('Assigned').x, name: f('Name').x, sen: f('Seniority').x, base: f('Homebase').x };
      continue;
    }
    if (!code || !cols || !/^\d{6}[A-Z]$/.test(line[0].str)) continue;   // Flugzeile unter „Crew Cx“
    const pick = (a, b) => line.filter(t => t.x >= a - 3 && t.x < b - 3).map(t => t.str).join(' ');
    const sen = Number(pick(cols.sen, cols.base));
    crews[code].push({
      pk: line[0].str, rank: pick(cols.rank, cols.ar), ar: pick(cols.ar, cols.name),
      name: pick(cols.name, cols.sen), sen: Number.isFinite(sen) ? sen : null, base: pick(cols.base, Infinity),
    });
  }
  for (const [c, list] of Object.entries(crews)) if (!list.length) warnings.push(`Crew ${c}: keine Mitglieder erkannt`);
  return crews;
}

// ---------- Hotels ----------

function parseHotels(rows) {
  const hotels = {};
  let cols = null;
  for (const r of rows) {
    if (r.header) { const f = n => r.header.find(t => t.str === n).x; cols = { name: f('Name'), addr: f('Address'), city: f('City'), phone: f('Phone') }; continue; }
    const l = r.line;
    if (!cols || !/^H\d+$/.test(l[0].str)) continue;
    const pick = (a, b) => l.filter(t => t.x >= a - 3 && t.x < b - 3).map(t => t.str).join(' ');
    hotels[l[0].str] = [pick(cols.name, cols.addr), pick(cols.city, cols.phone)].filter(Boolean).join(' · ');
  }
  return hotels;
}
