import * as db from './store.js';
import { airport } from './airports.js';
import { computeNight, isNight } from './night.js';
import {
  DAY, esc, hhmm, total, parseHHMM, time, dateDE, shortDate, easaDate, isoDay, dayStart, monthStart, addMonths,
  monthYear, weekdayDate, MON, fromParts, FUNCTIONS, DUTY, RANKS, rankOrder, rankColor, isCockpit, block, landings,
  remarksText, displayName, initials, memberId, emptyTotals, totals, addTotals, recency, buildTours, tourCovers,
} from './logic.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const PLANE = '<svg viewBox="0 0 24 24"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>';
const ICON = {
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  print: '<svg viewBox="0 0 24 24"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>',
  left: '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
  sync: '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 1-15.4 6.4L3 16M3 12a9 9 0 0 1 15.4-6.4L21 8M21 3v5h-5M3 21v-5h5"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg>',
};

const S = {
  flights: [], sims: [], dh: [], duties: [], settings: db.loadSettings(),
  range: 'all', month: monthStart(Date.now()), sel: dayStart(Date.now()),
  fmode: 'list', fsearch: '', cmode: 'tours', csearch: '', cockpit: false,
};

/* ---------- Daten ---------- */
async function load() {
  const [all, duties] = await Promise.all([db.getAll('flights'), db.getAll('duties')]);
  all.sort((a, b) => b.off - a.off);
  S.flights = all.filter(f => f.kind !== 'sim' && !f.dh);
  S.dh = all.filter(f => f.dh); // Deadhead: nur im Dienstplan, keine Flugzeit
  S.sims = all.filter(f => f.kind === 'sim');
  S.duties = duties;
}
const opening = () => S.settings.opening || emptyTotals();
const saveSettings = () => db.saveSettings(S.settings);
const flown = () => S.flights.filter(f => !f.planned);
const tours = () => buildTours(S.flights, S.settings.base || 'FRA');
const byId = id => S.flights.find(f => f.id === id) || S.sims.find(f => f.id === id) || S.dh.find(f => f.id === id);
const rosterFlights = () => [...S.flights, ...S.dh];

/* ---------- Bausteine ---------- */
function flightRow(f) {
  return `<button class="flight" data-act="flight" data-id="${esc(f.id)}">
    <div class="d"><b>${new Date(f.off).getUTCDate()}</b><span>${MON[new Date(f.off).getUTCMonth()]}</span></div>
    <div class="m"><div class="route">${esc(f.dep)} ${PLANE} ${esc(f.arr)} ${f.planned ? '<span class="badge">Plan</span>' : ''}</div>
      <div class="sub">${esc([f.flightNumber, f.type, f.reg].filter(Boolean).join(' · '))}</div></div>
    <div class="t"><b>${hhmm(block(f))}</b><span>${time(f.off)}–${time(f.on)}</span>${landings(f) ? `<span class="ldg">${landings(f)} Landung${landings(f) > 1 ? 'en' : ''}${f.ldN ? ' ☾' : ''}</span>` : (f.night > 0 ? '<span>☾</span>' : '')}</div>
  </button>`;
}

function personRow(m, detail) {
  return `<button class="person" data-act="person" data-pk="${esc(memberId(m))}">
    <span class="avatar" style="background:${rankColor(m.rank)}">${esc(initials(m.name))}</span>
    <span class="m"><b>${esc(displayName(m.name))}</b><span>${esc(detail ?? rankLabel(m))}</span></span>
    <span class="r" style="color:${rankColor(m.rank)}">${esc(m.rank)}<br><span class="muted small">${esc(m.base || '')}</span></span>
  </button>`;
}
const rankLabel = m => (m.rank === 'DH' ? 'Zusatzcrew / Deadhead' : (RANKS[m.rank] || m.rank || 'Crew')) + (m.ar ? ` · ${m.ar}` : '');

function tourCard(t) {
  return `<div class="tour"><div class="stripe" style="background:${t.color}"></div><div class="body">
    <div class="row-between"><b>${esc(t.title)}</b><b class="num">${hhmm(t.block)}</b></div>
    <div class="muted small">${weekdayDate(t.start)} – ${weekdayDate(t.end)}</div>
    <div class="route-line">${esc(t.routing)}</div>
    ${t.flights.map(f => `<button class="leg" data-act="flight" data-id="${esc(f.id)}"><span class="mono">${esc(f.flightNumber)}</span><b>${esc(f.dep)} → ${esc(f.arr)}</b>${f.planned ? '<span class="badge">Plan</span>' : ''}<span class="when">${shortDate(f.off)} ${time(f.off)}Z</span></button>`).join('')}
    ${t.hotels.map(h => `<div class="muted small">🛏 ${esc(h)}</div>`).join('')}
  </div></div>`;
}

function seg(act, options, current) {
  return `<div class="seg" role="tablist">${options.map(([v, l]) => `<button data-act="${act}" data-v="${v}" class="${v === current ? 'on' : ''}" role="tab" aria-selected="${v === current}">${l}</button>`).join('')}</div>`;
}

/* ---------- Übersicht ---------- */
function viewOverview() {
  const now = Date.now();
  const y = new Date(now).getUTCFullYear();
  const filters = {
    all: () => true,
    year: f => new Date(f.off).getUTCFullYear() === y,
    m12: f => f.off >= addMonths(now, -12),
    d90: f => f.off >= now - 90 * DAY,
  };
  const list = flown().filter(filters[S.range]);
  const t = S.range === 'all' ? addTotals(totals(list), opening()) : totals(list);
  const r = recency(S.flights, now);
  const next = [...S.flights].filter(f => f.off > now).sort((a, b) => a.off - b.off)[0];
  const types = Object.entries(list.reduce((m, f) => { const k = f.type || 'ohne Muster'; m[k] = (m[k] || 0) + block(f); return m; }, {})).sort((a, b) => b[1] - a[1]);
  const maxType = types[0]?.[1] || 1;
  const tiles = [
    ['PIC', t.pic, '#3b45c9', 'P'], ['Co-Pilot', t.copilot, '#2f7ae5', 'C'], ['Multi-Pilot', t.mp, '#13a3a3', 'M'],
    ['Nacht', t.night, '#1b2266', '☾'], ['IFR', t.ifr, '#6b7280', 'I'], ['PICUS', t.picus, '#8f4fe0', 'U'],
    ['Single-Pilot SE', t.spSE, '#f08a24', '1'], ['Single-Pilot ME', t.spME, '#e0457b', '2'], ['Dual', t.dual, '#2fb380', 'D'], ['Instructor', t.instructor, '#2aa7e0', 'F'],
  ];
  const simList = S.sims.filter(filters[S.range]);
  tiles.push([`FSTD (${simList.length} Sitzungen)`, simList.reduce((a, x) => a + (x.simTime || 0), 0), '#7a6a58', 'S']);
  const labels = { all: 'Gesamt', year: 'Jahr', m12: '12 Monate', d90: '90 Tage' };
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const onboarding = !S.flights.length ? `<section class="card"><h3>Willkommen bei Flybook</h3><p class="muted small" style="margin-top:0">Importiere deinen Cube-Dienstplan als PDF. Flüge, Crews, Hotels und Diensttage erscheinen dann im Dienstplan.</p>
      <label class="btn primary">Cube-Dienstplan (PDF) importieren<input type="file" class="roster-in" accept="application/pdf,.pdf" hidden></label></section>` : '';
  return `<div class="stack-v">
    ${onboarding}
    <section class="hero">
      <div class="lbl">Gesamtflugzeit · ${labels[S.range]}</div>
      <div class="big">${total(t.block)}</div>
      <div class="hfacts"><div><b>${t.flights}</b><span>Flüge</span></div><div><b>${t.ldD + t.ldN}</b><span>Landungen</span></div>
        ${S.range === 'all' && opening().block ? `<div><b>${total(opening().block)}</b><span>Übertrag</span></div>` : ''}</div>
      ${S.flights.some(f => f.planned) ? '<div class="note">Geplante Flüge aus dem Dienstplan sind nicht enthalten.</div>' : ''}
    </section>
    ${seg('range', Object.entries(labels), S.range)}
    <div class="tiles">${tiles.map(([l, v, c, i]) => `<div class="tile"><i style="background:${c}">${i}</i><b>${total(v)}</b><span>${l}</span></div>`).join('')}</div>
    <section class="card"><h3>Starts & Landungen</h3><div class="counts">
      <div><b>${t.toD}</b><span>Starts Tag</span></div><div><b>${t.toN}</b><span>Starts Nacht</span></div>
      <div><b>${t.ldD}</b><span>Ldg. Tag</span></div><div><b>${t.ldN}</b><span>Ldg. Nacht</span></div></div></section>
    <section class="card recency"><span class="dot" style="background:${r.current ? 'var(--ok)' : 'var(--warn)'}">${r.current ? '✓' : '!'}</span>
      <div><b>Recent Experience (FCL.060)</b><div class="muted small">${r.to} Starts · ${r.ld} Landungen in 90 Tagen</div>
      ${r.until ? `<div class="small" style="color:${r.until < now ? 'var(--bad)' : 'inherit'}">Gültig bis <b>${dateDE(r.until)}</b></div>` : ''}</div></section>
    ${next ? `<section class="card"><h3>Nächster Flug</h3>${flightRow(next)}</section>` : ''}
    ${types.length ? `<section class="card"><h3>Nach Muster</h3>${types.map(([ty, m]) => `<div style="margin-bottom:10px"><div class="row-between"><b>${esc(ty)}</b><span class="num">${total(m)}</span></div><div class="bar"><div style="width:${(m / maxType * 100).toFixed(1)}%"></div></div></div>`).join('')}</section>` : ''}
    ${standalone ? '' : '<div class="install"><b>Auf den Homescreen:</b> In Safari unten auf Teilen tippen, dann „Zum Home-Bildschirm“. Danach startet Flybook wie eine App und funktioniert auch offline.</div>'}
  </div>`;
}

/* ---------- Dienstplan im OFFBLOCK-Stil: Tageszeile oben (mitlaufend), Liste unten ---------- */
const RI = {
  plane: '<svg viewBox="0 0 24 24"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>',
  bed: '<svg viewBox="0 0 24 24"><path d="M3 18V7M3 13h18v5M21 13a3 3 0 0 0-3-3h-7v3M7.5 11.5a1.5 1.5 0 1 0 0-.01"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-5h4v5"/></svg>',
  palm: '<svg viewBox="0 0 24 24"><path d="M12 21c0-5 .5-9 2-12M14 9c-1-3-4-4-7-3M14 9c2-2 5-2 7 0M14 9c1-3 4-4 6-3M14 9c-2-1-5 0-6 3"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
};
const KIND = { flight: '#1e88e5', hotel: '#a640e0', home: '#43b649', free: '#43b649', planned: '#8a94a6', dh: '#9aa3b5', standby: '#f0a020' };
const dutyKind = c => ({ ORT: ['home', RI.home], OFF: ['free', RI.moon], U: ['free', RI.palm], V: ['free', RI.palm] }[c] || (/^(SB|RES|RB)/.test(c) ? ['standby', RI.clock] : ['home', RI.home]));
const dutyText = d => DUTY[d.code] || d.desc || (/^(N330|330C|RC\d|TT\d|OPC|LPC|FFS)/.test(d.code) ? 'Simulator' : /^SB\d*KO$/.test(d.code) ? 'Bereitschaft vor geplantem Flug' : /^SB(\d+)$/.test(d.code) ? `Standby (${d.code.slice(2)} min)` : '');
const foreign = c => !(airport(c)?.icao || '').startsWith('ED'); // Ortswechsel im Ausland = Teil der Tour (z. B. ZNZ → MBA)
const WDS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const pad2 = n => String(n).padStart(2, '0');

function rosterDay(day) {
  const base = S.settings.base || 'FRA';
  const sorted = rosterFlights().sort((a, b) => a.off - b.off);
  const flights = sorted.filter(f => f.off < day + DAY && f.on > day);
  const starting = flights.filter(f => dayStart(f.off) === day);
  const duty = S.duties.find(x => dayStart(x.date) === day);
  // Aufenthalt außerhalb der Homebase: letzter Flug vor Tagesende
  const before = sorted.filter(f => f.on <= day + DAY).pop();
  const next = before ? sorted.find(f => f.off >= before.on) : null;
  const away = before && before.arr !== base && (!next || (next.off > day && (next.dep === before.arr || (foreign(before.arr) && foreign(next.dep))))) && (next ? next.off - before.on : day - before.on) < 8 * DAY ? before : null;
  return { flights, starting, duty, away, next };
}

/** Layover-Abschnitte: Ankunft außerhalb der Homebase bis zum nächsten Abflug. */
const TURN = 6 * 3600000; // kürzere Bodenzeit ohne Hotel = Turnaround, kein Layover
function layovers() {
  const base = S.settings.base || 'FRA';
  const fl = rosterFlights().sort((a, b) => a.off - b.off), out = [];
  for (let i = 0; i < fl.length - 1; i++) {
    const a = fl[i], b = fl[i + 1];
    const same = b.dep === a.arr || (foreign(a.arr) && foreign(b.dep));
    if (a.arr !== base && same && b.off > a.on && b.off - a.on < 8 * DAY && (a.hotel || b.off - a.on >= TURN)) out.push({ from: a.on, to: b.off, stn: b.dep === a.arr ? a.arr : `${a.arr}/${b.dep}`, hotel: a.hotel });
  }
  return out;
}

function stripCell(day, i, lays) {
  const r = rosterDay(day), wd = new Date(day).getUTCDay();
  const pct = (t) => ((t - day) / DAY * 100).toFixed(2);
  let trk = '';
  // Layover: weißer Abschnitt, Code einmal mittig über dem ganzen Aufenthalt
  for (const l of lays) {
    if (l.to <= day || l.from >= day + DAY) continue;
    const s0 = Math.max(l.from, day), e0 = Math.min(l.to, day + DAY);
    trk += `<i class="lseg ${l.from >= day ? 's' : ''} ${l.to <= day + DAY ? 'e' : ''}" style="left:${pct(s0)}%;width:${((e0 - s0) / DAY * 100).toFixed(2)}%"></i>`;
    const mid = (l.from + l.to) / 2;
    if (mid >= day && mid < day + DAY) trk += `<em style="left:${pct(mid)}%">${esc(l.stn)}</em>`;
  }
  // Flüge: blaue Balken nach Uhrzeit
  for (const f of r.flights) {
    const s0 = Math.max(f.off, day), e0 = Math.min(f.on, day + DAY);
    trk += `<i class="fseg ${f.dh ? 'dh' : f.planned ? 'pl' : ''} ${f.off >= day ? 's' : ''} ${f.on <= day + DAY ? 'e' : ''}" style="left:${pct(s0)}%;width:${Math.max(3, (e0 - s0) / DAY * 100).toFixed(2)}%"></i>`;
  }
  const label = r.duty ? r.duty.code : (r.away?.hotel ? r.away.hotel.split(/[·,]/)[0].trim() : '');
  const kind = r.flights.length ? (r.flights.every(f => f.dh) ? 'dh' : 'flight') : r.away ? 'hotel' : r.duty ? dutyKind(r.duty.code)[0] : null;
  const dn = new Date(day).getUTCDate();
  return `<button class="sday ${wd === 0 || wd === 6 ? 'we' : ''} ${day === dayStart(Date.now()) ? 'today' : ''} ${dn === 1 ? 'm1' : ''}" data-act="day" data-day="${day}">
    <b>${dn}</b><span class="wd">${dn === 1 ? MON[new Date(day).getUTCMonth()] : WDS[wd]}</span>
    <span class="trk">${trk}</span>
    <span class="lab">${esc(label)}</span>
    <i class="kline" style="background:${kind ? KIND[kind] : 'transparent'}"></i></button>`;
}

function rItem(icon, color, title, sub, right = '', act = '') {
  return `<${act ? 'button' : 'div'} class="ri" style="--k:${color}" ${act}>
    <span class="ico">${icon}</span><span class="mid"><b>${title}</b><span>${sub}</span></span>
    ${right ? `<span class="rt">${right}</span>` : ''}${act ? '<span class="chev">›</span>' : ''}</${act ? 'button' : 'div'}>`;
}

function listDay(day) {
  const r = rosterDay(day), items = [];
  for (const f of r.starting) {
    const plus = Math.round((dayStart(f.on) - dayStart(f.off)) / DAY);
    const c = f.dh ? KIND.dh : f.planned ? KIND.planned : KIND.flight;
    items.push(rItem(RI.plane, c, `${esc(f.dep)} – ${esc(f.arr)}`, `${time(f.off)} – ${time(f.on)}${plus ? ' +' + plus : ''}${f.dh ? ' · Deadhead' : f.planned ? ' · Plan' : ''}`,
      `<b>${esc(f.flightNumber.replace(/^([A-Z]{2})(\d)/, '$1 $2'))}</b>${f.dh ? '<span>DH</span>' : landings(f) ? `<span>${landings(f)} Landung${landings(f) > 1 ? 'en' : ''}</span>` : `<span>${hhmm(block(f))}</span>`}`,
      `data-act="flight" data-id="${esc(f.id)}"`));
    const nxt = rosterFlights().filter(x => x.off >= f.on).sort((a, b) => a.off - b.off)[0];
    if (f.arr !== (S.settings.base || 'FRA') && (!nxt || nxt.dep === f.arr || (foreign(f.arr) && foreign(nxt.dep))) && (f.hotel || (nxt && nxt.off - f.on >= TURN))) {
      const days = nxt ? Math.round((dayStart(nxt.off) - dayStart(f.on)) / DAY) : 0;
      items.push(rItem(RI.bed, KIND.hotel, esc(f.hotel ? f.hotel.split('·')[0].trim() : 'Layover ' + f.arr),
        `${esc(f.arr)} · ${time(f.on)} – ${nxt ? time(nxt.off) + (days ? ' +' + days : '') : '…'}${f.hotel && f.hotel.includes('·') ? ' · ' + esc(f.hotel.split('·').slice(1).join('·').trim()) : ''}`));
    }
  }
  if (!r.starting.length && r.away) items.push(rItem(RI.bed, KIND.hotel, `Layover ${esc(r.away.arr)}${r.next && r.next.dep !== r.away.arr ? ' → ' + esc(r.next.dep) : ''}`, esc(r.away.hotel || '')));
  if (r.duty) { const [k, ic] = dutyKind(r.duty.code); items.push(rItem(ic, KIND[k], esc(r.duty.code), esc(dutyText(r.duty)))); }
  const d = new Date(day);
  return `<div class="rday ${day === dayStart(Date.now()) ? 'today' : ''}" id="d${day}" data-day="${day}">
    <div class="rh">${WDS[d.getUTCDay()]}. ${pad2(d.getUTCDate())}.${pad2(d.getUTCMonth() + 1)}.${day === dayStart(Date.now()) ? ' · Heute' : ''}</div>
    ${items.join('') || '<div class="ri empty">–</div>'}</div>`;
}

let calLays = [];
function monthChunk(m) {
  const first = new Date(m);
  const n = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  let strip = '', list = `<div class="rmhead" data-m="${m}">${monthYear(m)}</div>`;
  for (let i = 0; i < n; i++) { const day = m + i * DAY; strip += stripCell(day, i, calLays); list += listDay(day); }
  return { strip, list };
}

function viewCalendar() {
  calLays = layovers();
  S.calFrom = addMonths(S.month, -1); S.calTo = addMonths(S.month, 1);
  let strip = '', list = '';
  for (let m = S.calFrom; m <= S.calTo; m = addMonths(m, 1)) { const c = monthChunk(m); strip += c.strip; list += c.list; }
  const now = new Date();
  return `<div class="roster">
    <div class="rhead" id="rhead">
      <div class="rmonth"><button class="icon-btn sm" data-act="month" data-v="-1" aria-label="Vormonat">${ICON.left}</button>
        <h3><button class="mpick" data-act="pickmonth">${monthYear(S.month)} ▾</button></h3><button class="icon-btn sm" data-act="month" data-v="1" aria-label="Nächster Monat">${ICON.right}</button>
        <span class="utc num" id="utc">${pad2(now.getUTCHours())}:${pad2(now.getUTCMinutes())} UTC</span><button class="icon-btn sm sync" data-act="sync" aria-label="Dienstplan aus Cube aktualisieren">${ICON.sync}</button></div>
      <div class="strip" id="strip">${strip}</div>
    </div>
    <div class="rlist" id="rlist">${list}</div>
    ${S.flights.length || S.duties.length ? '' : '<div class="empty">Noch kein Dienstplan. Importiere dein Cube-PDF über das Zahnrad.</div>'}
  </div>`;
}

/* Endlos-Liste: Monate beim Scrollen vorne oder hinten anhängen */
let extending = false;
function extendCal(dir) {
  const rl = $('#rlist'), st = $('#strip');
  if (!rl || !st || extending) return;
  extending = true;
  if (dir > 0) {
    const m = addMonths(S.calTo, 1), c = monthChunk(m);
    rl.insertAdjacentHTML('beforeend', c.list); st.insertAdjacentHTML('beforeend', c.strip);
    S.calTo = m;
  } else {
    const m = addMonths(S.calFrom, -1), c = monthChunk(m);
    const h0 = rl.offsetHeight, w0 = st.scrollWidth, sl = st.scrollLeft;
    rl.insertAdjacentHTML('afterbegin', c.list); st.insertAdjacentHTML('afterbegin', c.strip);
    scrollBy(0, rl.offsetHeight - h0);
    st.scrollLeft = sl + (st.scrollWidth - w0);
    S.calFrom = m;
    markStripDay(S.sel, false);
  }
  extending = false;
}
function onStripScroll(e) {
  const st = e.currentTarget;
  if (Date.now() < syncLock) return;
  if (st.scrollLeft < 300) extendCal(-1);
  else if (st.scrollWidth - st.scrollLeft - st.clientWidth < 300) extendCal(1);
}

/* Tageszeile folgt der Liste beim Scrollen */
let syncLock = 0, scrollRaf = 0;
function markStripDay(day, smooth) {
  const st = $('#strip'); if (!st) return;
  $$('.sday.sel', st).forEach(x => x.classList.remove('sel'));
  const cell = $(`.sday[data-day="${day}"]`, st); if (!cell) return;
  cell.classList.add('sel');
  st.scrollTo({ left: cell.offsetLeft - 8, behavior: smooth ? 'smooth' : 'auto' });
}
function headerBottom() { const h = $('#rhead'); return h ? h.getBoundingClientRect().bottom : 0; }
function onRosterScroll() {
  if (current() !== 'kalender' || Date.now() < syncLock) return;
  cancelAnimationFrame(scrollRaf);
  scrollRaf = requestAnimationFrame(() => {
    const y = headerBottom() + 4;
    const days = $$('.rday');
    let hit = days[0];
    for (const d of days) { if (d.getBoundingClientRect().top <= y) hit = d; else break; }
    if (hit && Number(hit.dataset.day) !== S.sel) {
      S.sel = Number(hit.dataset.day); markStripDay(S.sel, true);
      const m = monthStart(S.sel);
      if (m !== S.month) { S.month = m; const b = $('.mpick'); if (b) b.textContent = `${monthYear(m)} ▾`; }
    }
    if (document.documentElement.scrollHeight - (scrollY + innerHeight) < 1500) extendCal(1);
    else if (scrollY < 700) extendCal(-1);
  });
}
addEventListener('scroll', onRosterScroll, { passive: true });
function jumpToDay(day, smooth = true) {
  if (S.calFrom != null && $('#rlist')) { if (monthStart(day) <= S.calFrom) extendCal(-1); else if (monthStart(day) >= S.calTo) extendCal(1); }
  const row = $('#d' + day); if (!row) return;
  syncLock = Date.now() + 700;
  const y = row.getBoundingClientRect().top + scrollY - headerBottom() + 1;
  scrollTo({ top: Math.max(0, y), behavior: smooth ? 'smooth' : 'auto' });
  S.sel = day; markStripDay(day, smooth);
}
setInterval(() => { const u = $('#utc'); if (u) { const d = new Date(); u.textContent = `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())} UTC`; } }, 20000);

/* ---------- Flüge ---------- */
function filteredFlights() {
  const q = S.fsearch.trim().toUpperCase();
  if (!q) return S.flights;
  return S.flights.filter(f => hit(q, [f.flightNumber, f.dep, f.arr, f.reg, f.type, f.picName, f.remarks, ...(f.crew || []).map(c => c.name)]));
}

// Suche ohne Rücksicht auf Umlaute/Akzente: „Jörg“ findet „Joerg“ und umgekehrt
const norm = v => String(v || '').toUpperCase().replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE').replace(/ß/g, 'SS')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const hit = (q, vals) => { // jedes Suchwort muss vorkommen, Reihenfolge egal („Jörg Biesner“ = „BIESNER, JOERG“)
  const words = norm(q).split(/[\s,]+/).filter(Boolean); if (!words.length) return true;
  const hay = vals.map(norm).join(' | '); return words.every(w => hay.includes(w));
};
const simMatches = () => S.sims.filter(x => hit(S.fsearch, [x.session, x.dep, x.type, x.remarks, ...(x.crew || []).map(c => c.name)]));

function flightList() {
  const list = filteredFlights();
  if (!S.flights.length) return '<div class="empty">Noch keine Flüge. Tippe oben auf +, um einen Flug zu erfassen.</div>';
  const sims = S.fsearch.trim() ? simMatches() : [];
  const simPart = sims.length ? `<div class="group-h"><span>Simulator · ${sims.length} Treffer</span><span class="num">${hhmm(sims.reduce((a, x) => a + (x.simTime || 0), 0))} h</span></div>
    <section class="card" style="padding:4px 14px">${[...sims].sort((a, b) => b.off - a.off).map(simRow).join('')}</section>` : '';
  if (!list.length) return simPart || '<div class="empty">Keine Treffer.</div>';
  const groups = new Map();
  for (const f of list) { const k = monthStart(f.off); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); }
  return simPart + [...groups.entries()].sort((a, b) => b[0] - a[0]).map(([k, fs]) =>
    `<div class="group-h"><span>${monthYear(k)}</span><span class="num">${hhmm(fs.reduce((s, f) => s + block(f), 0))} h</span></div>
     <section class="card" style="padding:4px 14px">${fs.map(flightRow).join('')}</section>`).join('');
}

const COLS = [
  ['1', 'Datum', f => dateDE(f.off)], ['2 Abflug', 'Ort', f => f.dep], ['2 Abflug', 'Zeit', f => time(f.off)],
  ['3 Ankunft', 'Ort', f => f.arr], ['3 Ankunft', 'Zeit', f => time(f.on)],
  ['4 Luftfahrzeug', 'Muster', f => f.type], ['4 Luftfahrzeug', 'Kennz.', f => f.reg],
  ['5 Single-Pilot', 'SE', f => !f.mp && !f.me ? hhmm(block(f)) : '', t => t.spSE],
  ['5 Single-Pilot', 'ME', f => !f.mp && f.me ? hhmm(block(f)) : '', t => t.spME],
  ['6', 'Multi-Pilot', f => f.mp ? hhmm(block(f)) : '', t => t.mp],
  ['7', 'Gesamt', f => hhmm(block(f)), t => t.block],
  ['8', 'Name PIC', f => f.picName],
  ['9 Landungen', 'Tag', f => f.ldD || '', t => t.ldD, true], ['9 Landungen', 'Nacht', f => f.ldN || '', t => t.ldN, true],
  ['10 Betriebsbed.', 'Nacht', f => f.night ? hhmm(f.night) : '', t => t.night], ['10 Betriebsbed.', 'IFR', f => f.ifr ? hhmm(f.ifr) : '', t => t.ifr],
  ['11 Funktion', 'PIC', f => ['pic', 'picus'].includes(f.fn) ? hhmm(block(f)) : '', t => t.pic + t.picus],
  ['11 Funktion', 'Co-Pilot', f => f.fn === 'copilot' ? hhmm(block(f)) : '', t => t.copilot],
  ['11 Funktion', 'Dual', f => f.fn === 'dual' ? hhmm(block(f)) : '', t => t.dual],
  ['11 Funktion', 'Instr.', f => f.fn === 'instructor' ? hhmm(block(f)) : '', t => t.instructor],
  ['12', 'Bemerkungen', f => remarksText(f)],
];

function groupHeader(cols) {
  const out = []; let i = 0;
  while (i < cols.length) {
    let j = i; while (j < cols.length && cols[j][0] === cols[i][0]) j++;
    const single = j - i === 1;
    out.push(single ? `<th rowspan="2">${esc(cols[i][0])}<br>${esc(cols[i][1])}</th>` : `<th colspan="${j - i}">${esc(cols[i][0])}</th>`);
    i = j;
  }
  const sub = cols.filter((c, k) => cols.filter(x => x[0] === c[0]).length > 1).map(c => `<th>${esc(c[1])}</th>`);
  return `<tr>${out.join('')}</tr><tr>${sub.join('')}</tr>`;
}

function easaTable() {
  const list = [...filteredFlights()].sort((a, b) => a.off - b.off);
  const t = totals(list.filter(f => !f.planned));
  const cell = (c, v) => `<td class="${c[3] ? 'r' : ''}">${esc(v)}</td>`;
  return `<div class="scroll"><table class="easa"><thead>${groupHeader(COLS)}</thead>
    <tbody>${list.map(f => `<tr class="${f.planned ? 'plan' : ''}" data-act="flight" data-id="${esc(f.id)}">${COLS.map(c => `<td class="${c[3] ? 'r' : ''}">${esc(c[2](f))}</td>`).join('')}</tr>`).join('')}</tbody>
    <tfoot><tr>${COLS.map((c, i) => i === 0 ? '<td>Summe</td>' : `<td class="r">${c[3] ? esc(c[4] ? c[3](t) : hhmm(c[3](t))) : ''}</td>`).join('')}</tr></tfoot>
  </table></div><p class="muted small">Orange = Planzeiten aus dem Dienstplan, nicht in der Summe. Tipp: iPhone quer halten.</p>`;
}

const simRow = x => `<button class="flight" data-act="flight" data-id="${esc(x.id)}">
      <div class="d"><b>${new Date(x.off).getUTCDate()}</b><span>${MON[new Date(x.off).getUTCMonth()]} ${String(new Date(x.off).getUTCFullYear()).slice(2)}</span></div>
      <div class="m"><div class="route">${esc(x.session || 'SIM')} <span class="badge blue">FSTD</span></div><div class="sub">${esc([x.dep, x.type, (x.crew || []).filter(c => !c.self && !(S.settings.pk && c.pk === S.settings.pk)).map(c => displayName(c.name)).join(', ')].filter(Boolean).join(' · '))}</div></div>
      <div class="t"><b>${hhmm(x.simTime)}</b><span>${time(x.off)}–${time(x.on)}</span></div></button>`;
function simList() {
  const list = simMatches();
  if (!S.sims.length) return '<div class="empty">Keine Simulator-Sitzungen. Sie kommen z. B. aus dem OFFBLOCK-Import.</div>';
  if (!list.length) return '<div class="empty">Keine Treffer.</div>';
  const total = list.reduce((a, x) => a + (x.simTime || 0), 0);
  return `<div class="group-h"><span>${list.length} Sitzungen</span><span class="num">${hhmm(total)} h</span></div>
    <section class="card" style="padding:4px 14px">${list.map(simRow).join('')}</section>`;
}
const fmodeHtml = () => S.fmode === 'list' ? flightList() : S.fmode === 'table' ? easaTable() : simList();

function viewFlights() {
  return `<div class="stack-v">
    ${seg('fmode', [['list', 'Liste'], ['table', 'EASA-Tabelle'], ['sim', 'Simulator']], S.fmode)}
    <input class="search" id="fsearch" type="search" placeholder="Flug, Ort, Kennzeichen, Crew" value="${esc(S.fsearch)}" autocomplete="off">
    <div id="flist">${fmodeHtml()}</div>
  </div>`;
}

/* ---------- Crew ---------- */
function crewMatches(m) {
  if (S.cockpit && !isCockpit(m)) return false;
  const q = S.csearch.trim().toUpperCase();
  return hit(q, [m.name, m.pk]);
}
function people() {
  const map = new Map();
  const add = (f, key) => { for (const m of f.crew || []) {
    if (m.self || (S.settings.pk && m.pk === S.settings.pk)) continue;
    const k = memberId(m);
    if (!map.has(k)) map.set(k, { m, flights: [], sims: [] });
    const p = map.get(k); p[key].push(f);
    if (p.m.rank === 'PI' && m.rank !== 'PI') p.m = m; // bekannten Rang bevorzugen
  } };
  for (const f of S.flights) add(f, 'flights');
  for (const f of S.sims) add(f, 'sims');
  return [...map.values()].filter(p => crewMatches(p.m))
    .sort((a, b) => (b.flights.length + b.sims.length) - (a.flights.length + a.sims.length) || a.m.name.localeCompare(b.m.name));
}
const togetherText = p => [p.flights.length ? `${p.flights.length}× Flug` : '', p.sims.length ? `${p.sims.length}× Simulator` : ''].filter(Boolean).join(' · ');
function crewList() {
  if (S.cmode === 'tours') {
    const sims = S.sims.map(x => ({ title: `Simulator ${x.session || ''}`.trim(), start: x.off, end: x.on, color: '#6b7a99', crew: x.crew || [] }));
    const html = [...tours(), ...sims].sort((a, b) => b.start - a.start).map(t => {
      const crew = t.crew.filter(crewMatches);
      if (!crew.length) return '';
      return `<div class="group-h"><span><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${t.color};margin-right:6px"></i>${esc(t.title)}</span><span>${shortDate(t.start)}–${shortDate(t.end)}</span></div>
        <section class="card" style="padding:4px 14px">${crew.map(m => personRow(m, m.self || (m.pk && m.pk === S.settings.pk) ? 'Du' : undefined)).join('')}</section>`;
    }).join('');
    return html || '<div class="empty">Keine Crew gefunden.</div>';
  }
  const ps = people();
  if (!ps.length) return '<div class="empty">Keine Crew gefunden.</div>';
  return `<div class="group-h"><span>${ps.length} Kolleginnen und Kollegen</span></div><section class="card" style="padding:4px 14px">${ps.map(p => personRow(p.m, `${rankLabel(p.m)} · ${togetherText(p)} zusammen · zuletzt ${dateDE(Math.max(...[...p.flights, ...p.sims].map(f => f.off)))}`)).join('')}</section>`;
}
function viewCrew() {
  return `<div class="stack-v">
    ${seg('cmode', [['tours', 'Touren'], ['people', 'Personen']], S.cmode)}
    <input class="search" id="csearch" type="search" placeholder="Name oder PK-Nummer" value="${esc(S.csearch)}" autocomplete="off">
    <label class="card toggle-row" style="padding:10px 16px"><span>Nur Cockpit</span><input type="checkbox" class="switch" id="cockpit" ${S.cockpit ? 'checked' : ''}></label>
    <div id="clist">${crewList()}</div>
  </div>`;
}

/* ---------- Sheets ---------- */
const sheet = $('#sheet'), panel = $('#sheet .panel');
let sheetClose = null;
function openSheet(html, bind) {
  panel.innerHTML = html; sheet.hidden = false; panel.scrollTop = 0;
  document.body.style.overflow = 'hidden';
  bind?.(panel);
}
function closeSheet() { sheet.hidden = true; panel.innerHTML = ''; document.body.style.overflow = ''; sheetClose?.(); sheetClose = null; }
$('#sheet .backdrop').addEventListener('click', closeSheet);

function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), 2200);
}

function crewCard(crew) {
  const sorted = [...crew].sort((a, b) => rankOrder(a.rank) - rankOrder(b.rank) || (a.sen ?? 1e5) - (b.sen ?? 1e5));
  const cockpit = sorted.filter(isCockpit), cabin = sorted.filter(m => !isCockpit(m));
  return `<section class="card"><div class="row-between"><h3>Crew</h3><span class="muted small">${crew.length} Personen</span></div>
    ${cockpit.map(m => personRow(m)).join('')}
    ${cabin.length ? `<details><summary>Kabine (${cabin.length})</summary>${cabin.map(m => personRow(m)).join('')}</details>` : ''}</section>`;
}

function extraCard(f) {
  const e = Object.entries(f.extra || {});
  return e.length ? `<section class="card"><h3>Weitere Angaben</h3><div class="facts">${e.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div></section>` : '';
}

function showSim(f) {
  openSheet(`<div class="sheet-bar"><button class="link-btn" data-act="close">Schließen</button><h2>Simulator</h2><button class="link-btn" data-act="delete" data-id="${esc(f.id)}" style="color:var(--bad)">Löschen</button></div>
    <div class="stack-v">
    <section class="dhero"><div class="top"><span>${weekdayDate(f.off)} · UTC</span><span>FSTD</span></div>
      <div class="ends"><div class="ap"><b>${esc(f.session || 'SIM')}</b><span>${esc(f.dep)} · ${esc(f.type || 'Simulator')}</span><i>${time(f.off)}–${time(f.on)}</i></div>
      <div class="ap" style="text-align:right"><b>${hhmm(f.simTime)}</b><span>Sitzung</span></div></div></section>
    ${f.crew?.length ? crewCard(f.crew) : ''}
    ${f.remarks ? `<section class="card"><h3>Bemerkungen</h3>${esc(f.remarks)}</section>` : ''}
    ${extraCard(f)}
    <p class="muted small">Simulatorzeit wird nach Part-FCL getrennt geführt und zählt nicht zur Gesamtflugzeit.</p></div>`);
}

function showFlight(id) {
  const f = byId(id); if (!f) return;
  if (f.kind === 'sim') return showSim(f);
  const A = airport(f.dep), B = airport(f.arr), b = block(f);
  const fact = (l, v) => `<div><span>${esc(l)}</span><b>${esc(v)}</b></div>`;
  openSheet(`<div class="sheet-bar"><button class="link-btn" data-act="close">Schließen</button><h2>${esc(f.flightNumber || 'Flug')}</h2><button class="link-btn" data-act="edit" data-id="${esc(f.id)}">Bearbeiten</button></div>
    <div class="stack-v">
    <section class="dhero"><div class="top"><span>${weekdayDate(f.off)} · UTC</span>${f.planned ? '<span class="badge">Planzeiten</span>' : ''}</div>
      <div class="ends"><div class="ap"><b>${esc(f.dep)}</b><span>${esc(A?.name || '')}</span><i>${time(f.off)}</i></div>
        <div class="mid">✈<br>${hhmm(b)}</div>
        <div class="ap" style="text-align:right"><b>${esc(f.arr)}</b><span>${esc(B?.name || '')}</span><i>${time(f.on)}</i></div></div></section>
    <section class="card"><h3>Flugzeiten</h3><div class="facts">
      ${fact('Block', hhmm(b))}${fact(FUNCTIONS[f.fn]?.[0] || 'PIC', hhmm(b))}${fact(f.mp ? 'Multi-Pilot' : f.me ? 'SP ME' : 'SP SE', hhmm(b))}
      ${fact('Nacht' + (f.nightManual ? '' : ' (auto)'), hhmm(f.night))}${fact('IFR', hhmm(f.ifr))}${fact('PF/PM', f.pf ? 'PF' : 'PM')}
      ${fact('Starts T/N', `${f.toD || 0} / ${f.toN || 0}`)}${fact('Landungen T/N', `${f.ldD || 0} / ${f.ldN || 0}`)}${fact('Airborne', f.to && f.ldg ? `${time(f.to)}–${time(f.ldg)}` : '–')}
    </div></section>
    <section class="card"><h3>Luftfahrzeug</h3><div class="facts">${fact('Muster', f.type || '–')}${fact('Kennzeichen', f.reg || '–')}${fact('PIC', f.picName)}</div></section>
    ${f.crew?.length ? crewCard(f.crew) : ''}
    ${f.hotel ? `<section class="card"><h3>Hotel</h3>${esc(f.hotel)}</section>` : ''}
    ${f.remarks ? `<section class="card"><h3>Bemerkungen</h3>${esc(f.remarks)}</section>` : ''}
    ${extraCard(f)}
    ${f.planned ? `<button class="btn primary" data-act="confirm" data-id="${esc(f.id)}">Als geflogen bestätigen</button><div class="fs-f">Prüfe vorher die Off-/On-Block-Zeiten und Landungen unter „Bearbeiten“. Der Dienstplan enthält nur Planzeiten.</div>` : ''}
    <button class="btn danger" data-act="delete" data-id="${esc(f.id)}">Flug löschen</button>
    </div>`);
}

function showPerson(pk) {
  const has = f => (f.crew || []).some(m => memberId(m) === pk);
  const fs = S.flights.filter(has).sort((a, b) => b.off - a.off), ss = S.sims.filter(has).sort((a, b) => b.off - a.off);
  const ms = [...fs, ...ss].flatMap(f => f.crew.filter(x => memberId(x) === pk));
  const m = ms.find(x => x.rank !== 'PI') || ms[0]; if (!m) return;
  openSheet(`<div class="sheet-bar"><button class="link-btn" data-act="close">Schließen</button><h2>${esc(displayName(m.name))}</h2><span style="width:70px"></span></div>
    <div class="stack-v"><section class="card">${personRow(m)}<div class="facts" style="margin-top:12px">
      <div><span>PK-Nummer</span><b>${esc(m.pk || '–')}</b></div><div><span>Seniority</span><b>${esc(m.sen ?? '–')}</b></div><div><span>Homebase</span><b>${esc(m.base || '–')}</b></div>
      <div><span>Gemeinsame Flüge</span><b>${fs.length}</b></div><div><span>Gemeinsame Zeit</span><b>${hhmm(fs.reduce((s, f) => s + block(f), 0))}</b></div>
      ${ss.length ? `<div><span>Gemeinsame Simulatoren</span><b>${ss.length} · ${hhmm(ss.reduce((s, x) => s + (x.simTime || 0), 0))}</b></div>` : ''}</div></section>
    ${ss.length ? `<div class="group-h"><span>Simulator</span></div><section class="card" style="padding:4px 14px">${ss.map(simRow).join('')}</section>` : ''}
    ${fs.length ? `${ss.length ? '<div class="group-h"><span>Flüge</span></div>' : ''}<section class="card" style="padding:4px 14px">${fs.map(flightRow).join('')}</section>` : ''}</div>`);
}

/* ---------- Monats-/Jahresauswahl ---------- */
function showMonthPicker(year) {
  const all = [...S.flights, ...S.sims];
  const nowY = new Date().getUTCFullYear();
  const minY = all.length ? Math.min(...all.map(f => new Date(f.off).getUTCFullYear())) : nowY;
  const maxY = Math.max(nowY + 1, ...all.map(f => new Date(f.off).getUTCFullYear()));
  const years = []; for (let y = maxY; y >= minY; y--) years.push(y);
  const per = {};
  for (const f of S.flights) { const d = new Date(f.off); if (d.getUTCFullYear() === year) { const k = d.getUTCMonth(); per[k] = per[k] || { n: 0, b: 0 }; per[k].n++; per[k].b += block(f); } }
  const curM = S.month;
  openSheet(`<div class="sheet-bar"><span style="width:70px"></span><h2>Monat wählen</h2><button class="link-btn" data-act="close">Schließen</button></div>
    <div class="ychips">${years.map(y => `<button class="ychip ${y === year ? 'on' : ''}" data-act="pickyear" data-y="${y}">${y}</button>`).join('')}</div>
    <div class="mgrid">${MON.map((mn, i) => {
      const ms = Date.UTC(year, i, 1), x = per[i];
      return `<button class="mcell ${ms === curM ? 'on' : ''} ${x ? 'has' : ''}" data-act="gomonth" data-m="${ms}"><b>${mn}</b><span>${x ? `${x.n} Flüge · ${hhmm(x.b)}` : '–'}</span></button>`;
    }).join('')}</div>`);
  requestAnimationFrame(() => $('.ychip.on', panel)?.scrollIntoView({ inline: 'center', block: 'nearest' }));
}

/* ---------- Editor ---------- */
function newDraft() {
  const now = Date.now(), off = now - (now % 60000);
  return { id: null, flightNumber: '', dep: S.settings.base || '', arr: '', off, on: off + 3600000, to: null, ldg: null, airborne: false,
    type: 'A339', reg: '', mp: true, me: true, picName: 'SELF', fn: 'pic', ifrAll: true, ifr: 0, night: 0, nightManual: false,
    pf: false, toD: 0, toN: 0, ldD: 0, ldN: 0, crewCode: '', hotel: '', remarks: '', crew: [], planned: false, source: 'manual' };
}

function editFlight(id) {
  const f = id ? byId(id) : null;
  const d = f ? { ...structuredClone(f), airborne: !!(f.to && f.ldg), ifrAll: f.ifr === block(f) } : newDraft();
  const row = (label, input, cls = '') => `<div class="field ${cls}"><label>${label}</label>${input}</div>`;
  const txt = (k, ph = '', extra = '') => `<input data-k="${k}" value="${esc(d[k] ?? '')}" placeholder="${esc(ph)}" ${extra}>`;
  const chk = k => `<input type="checkbox" class="switch" data-k="${k}" ${d[k] ? 'checked' : ''}>`;
  const step = k => `<div class="stepper"><button type="button" data-step="${k}" data-d="-1" aria-label="weniger">−</button><b id="st-${k}">${d[k] || 0}</b><button type="button" data-step="${k}" data-d="1" aria-label="mehr">+</button></div>`;

  openSheet(`<div class="sheet-bar"><button class="link-btn" data-act="close">Abbrechen</button><h2>${f ? 'Flug bearbeiten' : 'Neuer Flug'}</h2><button class="link-btn" id="saveBtn">Sichern</button></div>
  <form class="form" id="ed" novalidate>
    <div><div class="fs-h">Flug</div><div class="fs">
      ${row('Flugnummer', txt('flightNumber', 'DE2114', 'autocapitalize="characters"'))}
      ${row('Von', txt('dep', 'FRA', 'autocapitalize="characters" maxlength="4" class="mono"'))}
      ${row('Nach', txt('arr', 'CUN', 'autocapitalize="characters" maxlength="4" class="mono"'))}
      ${row('Planzeiten (unbestätigt)', chk('planned'))}
    </div></div>
    <div><div class="fs-h">Zeiten (UTC)</div><div class="fs">
      ${row('Off-Block Datum', `<input type="date" id="offD" value="${isoDay(d.off)}">`)}
      ${row('Off-Block Zeit', `<input type="time" id="offT" value="${time(d.off)}">`)}
      ${row('On-Block Datum', `<input type="date" id="onD" value="${isoDay(d.on)}">`)}
      ${row('On-Block Zeit', `<input type="time" id="onT" value="${time(d.on)}">`)}
      ${row('Start-/Landezeit erfassen', chk('airborne'))}
      <div id="airRows" ${d.airborne ? '' : 'hidden'}>
        ${row('Takeoff', `<input type="time" id="toT" value="${d.to ? time(d.to) : time(d.off)}">`)}
        ${row('Landung', `<input type="time" id="ldT" value="${d.ldg ? time(d.ldg) : time(d.on)}">`)}
      </div>
      ${row('Blockzeit', '<span class="val" id="blk"></span>')}
    </div><div class="fs-f err" id="timeErr"></div></div>
    <div><div class="fs-h">Luftfahrzeug</div><div class="fs">
      ${row('Muster (ICAO)', txt('type', 'A339', 'autocapitalize="characters"'))}
      ${row('Kennzeichen', txt('reg', 'D-ANRM', 'autocapitalize="characters"'))}
      ${row('Multi-Pilot', chk('mp'))}
      <div id="meRow" ${d.mp ? 'hidden' : ''}>${row('Mehrmotorig (ME)', chk('me'))}</div>
    </div></div>
    <div><div class="fs-h">Funktion</div><div class="fs">
      ${row('Funktion', `<select data-k="fn">${Object.entries(FUNCTIONS).map(([k, v]) => `<option value="${k}" ${d.fn === k ? 'selected' : ''}>${v[1]}</option>`).join('')}</select>`)}
      ${row('Name PIC', txt('picName', 'SELF'))}
    </div></div>
    <div><div class="fs-h">Betriebsbedingungen</div><div class="fs">
      ${row('IFR = gesamte Blockzeit', chk('ifrAll'))}
      <div id="ifrRow" ${d.ifrAll ? 'hidden' : ''}>${row('IFR (H:MM)', `<input id="ifr" inputmode="numeric" value="${hhmm(d.ifr)}">`)}</div>
      ${row('Nacht (berechnet)', '<span class="val" id="nightAuto"></span>')}
      ${row('Nachtzeit manuell', chk('nightManual'))}
      <div id="nightRow" ${d.nightManual ? '' : 'hidden'}>${row('Nacht (H:MM)', `<input id="night" inputmode="numeric" value="${hhmm(d.night)}">`)}</div>
    </div><div class="fs-f" id="nightNote">Nacht = Sonne mehr als 6° unter dem Horizont, berechnet entlang der Großkreisroute.</div></div>
    <div><div class="fs-h">Starts & Landungen</div><div class="fs">
      ${row('Pilot Flying', chk('pf'))}
      ${row('Starts Tag', step('toD'))}${row('Starts Nacht', step('toN'))}
      ${row('Landungen Tag', step('ldD'))}${row('Landungen Nacht', step('ldN'))}
    </div></div>
    <div><div class="fs-h">Crew</div><div class="fs"><div id="crewEd"></div>
      <div class="field"><input id="cName" placeholder="NACHNAME, VORNAME" style="text-align:left" autocapitalize="characters">
        <select id="cRank" style="flex:none;width:auto">${['CP', 'FO', 'SO', 'PU', 'ST'].map(r => `<option ${r === 'FO' ? 'selected' : ''}>${r}</option>`).join('')}</select>
        <button type="button" class="link-btn" id="cAdd">Hinzufügen</button></div>
    </div></div>
    <div><div class="fs-h">Sonstiges</div><div class="fs">
      ${row('Hotel', txt('hotel'))}
      <div class="field col"><label>Bemerkungen</label><textarea data-k="remarks">${esc(d.remarks)}</textarea></div>
    </div></div>
  </form>`, p => bindEditor(p, d, f));
}

function bindEditor(p, d, existing) {
  const form = $('#ed', p);
  const val = id => $('#' + id, p).value;
  const readTimes = () => {
    d.off = fromParts(val('offD'), val('offT'));
    d.on = fromParts(val('onD'), val('onT'));
    if (d.airborne && d.off && d.on) {
      let to = fromParts(isoDay(d.off), val('toT')); if (to < d.off) to += DAY;
      let ld = fromParts(isoDay(d.on), val('ldT')); if (ld > d.on) ld -= DAY;
      d.to = to; d.ldg = ld;
    } else { d.to = null; d.ldg = null; }
  };
  const night = () => d.off && d.on ? computeNight(d.dep, d.arr, d.off, d.on, d.to, d.ldg) : null;
  const refresh = () => {
    readTimes();
    const ok = d.off && d.on && d.on > d.off;
    $('#blk', p).textContent = ok ? hhmm(block(d)) : '–';
    $('#timeErr', p).textContent = d.off && d.on && !ok ? 'On-Block muss nach Off-Block liegen.' : '';
    const n = ok ? night() : null;
    $('#nightAuto', p).textContent = n ? hhmm(n.night) : '–';
    $('#nightNote', p).textContent = !n && d.dep && d.arr && ok ? 'Flughafen nicht in der Datenbank – Nachtzeit bitte manuell eintragen.' : 'Nacht = Sonne mehr als 6° unter dem Horizont, berechnet entlang der Großkreisroute.';
    $('#nightRow', p).hidden = !(d.nightManual || (!n && ok));
    $('#airRows', p).hidden = !d.airborne;
    $('#ifrRow', p).hidden = d.ifrAll;
    $('#meRow', p).hidden = d.mp;
    $('#saveBtn', p).disabled = !(ok && d.dep && d.arr);
    return n;
  };
  const pfDefaults = () => {
    d.toD = d.toN = d.ldD = d.ldN = 0;
    if (d.pf) { const n = night(); n?.toNight ? d.toN = 1 : d.toD = 1; n?.ldgNight ? d.ldN = 1 : d.ldD = 1; }
    for (const k of ['toD', 'toN', 'ldD', 'ldN']) $('#st-' + k, p).textContent = d[k];
  };
  const drawCrew = () => {
    $('#crewEd', p).innerHTML = d.crew.map((m, i) => `<div class="field"><span>${esc(displayName(m.name))} <span class="muted small">${esc(m.rank)}</span></span><button type="button" class="link-btn" data-rm="${i}" style="color:var(--bad)">Entfernen</button></div>`).join('');
  };
  form.addEventListener('input', e => {
    const k = e.target.dataset.k;
    if (k) {
      d[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
      if (['dep', 'arr', 'flightNumber', 'type', 'reg'].includes(k)) d[k] = d[k].toUpperCase().trim();
    }
    refresh();
    if (k === 'pf') pfDefaults();
  });
  form.addEventListener('click', e => {
    const s = e.target.closest('[data-step]');
    if (s) { const k = s.dataset.step; d[k] = Math.max(0, (d[k] || 0) + Number(s.dataset.d)); $('#st-' + k, p).textContent = d[k]; }
    const rm = e.target.closest('[data-rm]');
    if (rm) { d.crew.splice(Number(rm.dataset.rm), 1); drawCrew(); }
  });
  $('#cAdd', p).addEventListener('click', () => {
    const name = val('cName').trim().toUpperCase(); if (!name) return;
    d.crew.push({ pk: '', rank: val('cRank'), ar: '', name, sen: null, base: '' });
    $('#cName', p).value = ''; drawCrew();
  });
  form.addEventListener('submit', e => e.preventDefault());
  $('#saveBtn', p).addEventListener('click', async () => {
    const n = refresh();
    if (!(d.off && d.on && d.on > d.off && d.dep && d.arr)) return;
    const b = block(d);
    const ifrIn = parseHHMM(val('ifr')), nightIn = parseHHMM(val('night'));
    const f = {
      ...(existing || {}),
      id: d.id || db.uid(), source: d.source || 'manual', flightNumber: d.flightNumber, dep: d.dep, arr: d.arr,
      off: d.off, on: d.on, to: d.to, ldg: d.ldg, type: d.type || 'A339', reg: d.reg, mp: !!d.mp, me: d.mp ? true : !!d.me,
      picName: d.picName || 'SELF', fn: d.fn, ifr: d.ifrAll ? b : Math.min(ifrIn ?? 0, b),
      nightManual: !!(d.nightManual || !n), night: (d.nightManual || !n) ? Math.min(nightIn ?? 0, b) : n.night,
      pf: !!d.pf, toD: d.toD || 0, toN: d.toN || 0, ldD: d.ldD || 0, ldN: d.ldN || 0,
      crewCode: d.crewCode || '', hotel: d.hotel || '', remarks: d.remarks || '', crew: d.crew || [], planned: !!d.planned,
    };
    await db.put('flights', f);
    await load(); closeSheet(); render(); toast('Gesichert');
  });
  drawCrew(); refresh();
}

/* ---------- Einstellungen ---------- */
const OPEN_FIELDS = [['block', 'Gesamt'], ['pic', 'PIC'], ['picus', 'PICUS'], ['copilot', 'Co-Pilot'], ['dual', 'Dual'], ['instructor', 'Instructor'],
  ['mp', 'Multi-Pilot'], ['spSE', 'Single-Pilot SE'], ['spME', 'Single-Pilot ME'], ['night', 'Nacht'], ['ifr', 'IFR']];
const OPEN_COUNTS = [['flights', 'Flüge'], ['toD', 'Starts Tag'], ['toN', 'Starts Nacht'], ['ldD', 'Landungen Tag'], ['ldN', 'Landungen Nacht']];

async function showSettings() {
  const s = S.settings, o = opening();
  const persisted = await navigator.storage?.persisted?.().catch(() => false);
  const { hasSecret } = await import('./secret.js');
  const icalSaved = await hasSecret('ical').catch(() => false);
  const row = (label, input) => `<div class="field"><label>${label}</label>${input}</div>`;
  openSheet(`<div class="sheet-bar"><span style="width:70px"></span><h2>Einstellungen</h2><button class="link-btn" data-act="close">Fertig</button></div>
  <div class="form">
    <div><div class="fs-h">Pilot</div><div class="fs">
      ${row('Name', `<input data-s="name" value="${esc(s.name)}" placeholder="Vorname Nachname">`)}
      ${row('Lizenznummer', `<input data-s="licence" value="${esc(s.licence)}" placeholder="DE.FCL.…">`)}
      ${row('Personalnummer (PK)', `<input data-s="pk" value="${esc(s.pk)}" autocapitalize="characters">`)}
      ${row('Homebase', `<input data-s="base" value="${esc(s.base)}" autocapitalize="characters" maxlength="4">`)}
    </div></div>
    <div><div class="fs-h">Dienstplan</div>
      <label class="btn primary">Cube-Dienstplan (PDF) importieren<input type="file" id="roster" accept="application/pdf,.pdf" hidden></label>
      <div class="fs-f">In Cube den Monat als PDF exportieren und hier auswählen. Flüge kommen als „Plan“ herein; bestätige sie nach dem Flug. Bereits bestätigte Flüge werden nicht überschrieben.</div></div>
    <div><div class="fs-h">Automatisches Update (Cube-Kalender)</div><div class="fs">
      ${row('Kalenderlink', `<input type="password" id="icalLink" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${icalSaved ? '•••• gespeichert (verschlüsselt)' : 'https://cube.aero/account/ical/….ics'}">`)}
      ${row('Weiterleitung', `<input data-s="proxy" value="${esc(s.proxy || '')}" placeholder="https://….workers.dev" autocapitalize="off" spellcheck="false" inputmode="url">`)}
    </div>
      <div class="stack-v" style="margin-top:10px"><button class="btn primary" data-act="sync">Jetzt aktualisieren</button>
      ${icalSaved ? '<button class="btn" data-act="icaldel">Kalenderlink vom Gerät löschen</button>' : ''}</div>
      <div class="fs-f">Den Link findest du in Cube unter Calendar → „My Calendar“ → „Copy link to clipboard“. Er wird nur auf diesem Gerät gespeichert, mit AES-256 verschlüsselt und nicht in Sicherungsdateien übernommen. Kein Passwort nötig. Die Weiterleitung ist dein eigener kostenloser Cloudflare Worker (Anleitung im Projekt).${s.lastSync ? ` Zuletzt aktualisiert: ${dateDE(s.lastSync)} ${time(s.lastSync)} UTC.` : ''}</div></div>
    <div><div class="fs-h">Altdaten aus OFFBLOCK</div>
      <label class="btn">OFFBLOCK-Export (CSV) importieren<input type="file" id="obcsv" accept=".csv,text/csv,text/plain" hidden></label>
      <div class="fs-f">In OFFBLOCK die Dienste als CSV exportieren. Übernommen werden Zeiten, Landungen, Pilot Flying, Nacht, IFR, Crew, Hotels, Notizen und Simulator-Sitzungen. Ein erneuter Import erzeugt keine Doppelungen.</div></div>
    <div><div class="fs-h">Übertrag aus bisherigem Flugbuch</div><div class="fs">
      ${OPEN_FIELDS.map(([k, l]) => row(l + ' (H:MM)', `<input data-o="${k}" inputmode="numeric" value="${hhmm(o[k])}">`)).join('')}
      ${OPEN_COUNTS.map(([k, l]) => row(l, `<input data-c="${k}" inputmode="numeric" value="${o[k] || 0}">`)).join('')}
    </div><div class="fs-f">Summen der letzten Seite deines Papierflugbuchs. Sie fließen in die Gesamtsummen und als „Total from previous pages“ in den Ausdruck ein.</div></div>
    <div><div class="fs-h">Flugbuch</div>
      <button class="btn" data-act="print">Flugbuch drucken / als PDF sichern</button>
      <div class="fs-f">Seiten im EASA-Layout (AMC1 FCL.050) mit Seitensummen, Übertrag und Unterschriftszeile. Im Druckdialog „Teilen → In Dateien sichern“ für ein PDF.</div></div>
    <div><div class="fs-h">Datensicherung</div>
      <div class="stack-v"><button class="btn" data-act="backup">Sicherung als Datei exportieren</button>
      <label class="btn">Sicherung importieren<input type="file" id="restore" accept="application/json,.json" hidden></label></div>
      <div class="fs-f">Deine Daten liegen nur auf diesem Gerät${persisted ? ' (dauerhaft gespeichert)' : ''}. Exportiere regelmäßig eine Sicherung, z. B. in iCloud Drive.</div></div>
    <div><div class="fs-h">Daten</div><div class="stack-v">
      <button class="btn danger" data-act="wipe">Alle Flüge und Diensttage löschen</button></div></div>
    <p class="muted small">Alle Zeiten UTC. Spaltenaufbau nach AMC1 FCL.050. Version 0.8.5 (Web-App).</p>
  </div>`, p => {
    p.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.s) { S.settings[t.dataset.s] = t.dataset.s === 'base' ? t.value.toUpperCase().trim() : t.value; saveSettings(); }
      if (t.dataset.o || t.dataset.c) {
        const op = { ...opening() };
        if (t.dataset.o) { const v = parseHHMM(t.value); if (v == null) return; op[t.dataset.o] = v; }
        else op[t.dataset.c] = Math.max(0, parseInt(t.value, 10) || 0);
        S.settings.opening = op; saveSettings();
      }
    });
    $('#restore', p).addEventListener('change', restore);
    $('#roster', p).addEventListener('change', importRoster);
    $('#obcsv', p).addEventListener('change', importOffblock);
    $('#icalLink', p).addEventListener('change', async e => {
      const v = e.target.value.trim(); if (!v) return;
      const key = icalKey(v);
      if (!key) { toast('Das sieht nicht wie ein Cube-Kalenderlink aus'); return; }
      const { saveSecret } = await import('./secret.js');
      await saveSecret('ical', key); e.target.value = ''; e.target.placeholder = '•••• gespeichert (verschlüsselt)';
      toast('Kalenderlink verschlüsselt gespeichert');
    });
  });
  sheetClose = render;
}

function backup() {
  const data = { app: 'flybook', version: 1, exported: new Date().toISOString(), settings: S.settings, flights: [...S.flights, ...S.dh], duties: S.duties };
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `flybook-sicherung-${isoDay(Date.now())}.json`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

async function restore(e) {
  const file = e.target.files?.[0]; if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'flybook' || !Array.isArray(data.flights)) throw new Error('format');
    await db.putMany('flights', data.flights);
    await db.putMany('duties', data.duties || []);
    if (data.settings) { S.settings = { ...S.settings, ...data.settings }; saveSettings(); }
    await load(); closeSheet(); render(); toast(`${data.flights.length} Flüge importiert`);
  } catch { toast('Datei ist keine Flybook-Sicherung'); }
}

let pdfjs = null;
/** Eigenen Eintrag in die Crewliste setzen (OFFBLOCK führt einen selbst nicht in der Crew). */
function selfMember(f) {
  const pk = S.settings.pk || '';
  const known = pk && [...S.flights, ...S.sims, ...S.dh].flatMap(x => x.crew || []).find(m => m.pk === pk && m.name.includes(','));
  const name = known?.name || (S.settings.name ? S.settings.name.toUpperCase() : 'ICH');
  return { pk, rank: f.fn === 'copilot' ? 'FO' : 'CP', ar: '', name, sen: known?.sen ?? null, base: known?.base || S.settings.base || '', self: true };
}
function addSelf(f) {
  f.crew = f.crew || [];
  if (f.crew.some(m => m.self || (S.settings.pk && m.pk === S.settings.pk))) return false;
  f.crew.unshift(selfMember(f));
  return true;
}

async function importOffblock(e) {
  const file = e.target.files?.[0]; if (!file) return;
  try {
    const { parseOffblockCsv } = await import('./offblock-import.js');
    const r = parseOffblockCsv(await file.text(), { pk: S.settings.pk, name: S.settings.name });
    r.flights.forEach(addSelf); r.sims.forEach(addSelf);
    // Gleiche Flüge aus dem Cube-Import ersetzen (gleiche Flugnummer, gleicher Abflugort, Abflug ±6 h)
    const replaced = [];
    for (const f of r.flights) {
      const twin = S.flights.find(x => x.source !== 'offblock' && x.flightNumber === f.flightNumber && x.dep === f.dep && Math.abs(x.off - f.off) < 6 * 3600000);
      if (twin) { replaced.push(twin.id); if (!f.crew.length) f.crew = twin.crew; if (!f.hotel) f.hotel = twin.hotel; f.crewCode = twin.crewCode || ''; }
    }
    for (const id of replaced) await db.remove('flights', id);
    await db.putMany('flights', [...r.flights, ...r.sims]);
    await load(); closeSheet(); location.hash = 'uebersicht'; render();
    const y = d => new Date(d).getUTCFullYear();
    toast(`${r.flights.length} Flüge und ${r.sims.length} Simulator-Sitzungen (${y(r.from)}–${y(r.to)}) übernommen`);
  } catch (err) {
    toast('OFFBLOCK-Import fehlgeschlagen: ' + (err?.message || err));
  }
  e.target.value = '';
}

async function importRoster(e) {
  const file = e.target.files?.[0]; if (!file) return;
  toast('Dienstplan wird gelesen …');
  try {
    if (!pdfjs) {
      pdfjs = await import('../vendor/pdfjs/pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
    }
    const { importCubePdf } = await import('./cube-import.js');
    const r = await importCubePdf(await file.arrayBuffer(), pdfjs);
    const { added, updated, kept } = await mergeRoster(r);
    if (!S.settings.pk && r.pk) { S.settings.pk = r.pk; saveSettings(); }
    if (r.year && r.month) { S.month = Date.UTC(r.year, r.month - 1, 1); }
    await load(); closeSheet(); location.hash = 'kalender'; render();
    const msg = `${added} neu, ${updated} aktualisiert${kept ? `, ${kept} bestätigte behalten` : ''}, ${(r.duties || []).length} Diensttage`;
    toast(msg);
    if (r.warnings?.length) console.warn('Import-Hinweise', r.warnings);
  } catch (err) {
    toast('Import fehlgeschlagen: ' + (err?.message || err));
  }
  e.target.value = '';
}


/** Dienstplan-Ergebnis (PDF oder iCal) ins Flugbuch übernehmen. prune: Zeitraum, in dem nicht mehr geplante Einträge entfernt werden. */
async function mergeRoster(r, prune = null) {
  const existing = new Map(rosterFlights().map(f => [f.id, f]));
  let added = 0, updated = 0, kept = 0, removed = 0;
  const out = [];
  // Schon aus OFFBLOCK vorhanden (gleiche Strecke, Abflug ±3 h)? Dann nicht doppelt anlegen.
  const near = (a, b) => a.dep === b.dep && a.arr === b.arr && Math.abs(a.off - b.off) < 3 * 3600000;
  const others = [...rosterFlights(), ...S.sims].filter(f => f.source !== 'roster');
  for (const f of r.flights) {
    if (others.some(o => (o.kind === 'sim') === (f.kind === 'sim') && near(o, f))) { kept++; continue; }
    if (f.kind === 'sim') { existing.has(f.id) || S.sims.some(o => o.id === f.id) ? updated++ : added++; out.push(f); continue; }
    if (f.deadhead) f.dh = true;
    if (f.dh) { Object.assign(f, { night: 0, nightManual: true, ifr: 0, pf: false, cubeLanding: false, ldD: 0, ldN: 0 }); existing.has(f.id) ? updated++ : added++; out.push(f); continue; }
    const old = existing.get(f.id);
    if (old && !old.planned) {
      kept++;
      // bereits geflogen: nur die Landung aus Cube ergänzen, wenn noch keine eingetragen ist
      if (f.cubeLanding && old.source === 'roster' && !(old.ldD || old.ldN)) { landingFrom(old); old.pf = true; out.push(old); }
      continue;
    }
    const n = computeNight(f.dep, f.arr, f.off, f.on);
    if (n) { f.night = n.night; f.nightManual = false; } else { f.nightManual = true; }
    f.ifr = block(f);
    if (old) { // eigene Angaben behalten
      Object.assign(f, { pf: old.pf || f.pf, toD: old.toD, toN: old.toN, ldD: old.ldD, ldN: old.ldN, remarks: old.remarks || f.remarks });
      if (!old.crew?.length && !f.crew.length) f.crew = old.crew || [];
      if (old.crewCode && !f.crewCode) f.crewCode = old.crewCode;
      if (old.crew?.some(m => m.ar) && f.crew.length) { // Assigned Rank (z. B. SF) aus dem PDF behalten
        const ar = new Map(old.crew.map(m => [m.pk, m]));
        f.crew = f.crew.map(m => ({ ...m, ar: m.ar || ar.get(m.pk)?.ar || '', sen: m.sen ?? ar.get(m.pk)?.sen ?? null }));
      }
      updated++;
    } else added++;
    // Cube markiert die eigene Landung mit [Landing]: nach dem Flug als Landung zählen, wenn noch nichts eingetragen ist
    if (f.cubeLanding && !f.planned && !(f.ldD || f.ldN)) landingFrom(f);
    out.push(f);
  }
  if (prune) {
    const ids = new Set(r.flights.map(f => f.id)), dids = new Set((r.duties || []).map(d => d.id));
    const goneF = rosterFlights().filter(f => f.source === 'roster' && f.planned && f.off >= prune.from && f.off <= prune.to && !ids.has(f.id));
    const goneD = S.duties.filter(d => d.source === 'roster' && d.date >= dayStart(prune.from) && d.date <= prune.to && !dids.has(d.id));
    for (const f of goneF) await db.remove('flights', f.id);
    for (const d of goneD) await db.remove('duties', d.id);
    removed = goneF.length + goneD.length;
  }
  await db.putMany('flights', out);
  await db.putMany('duties', r.duties || []);
  return { added, updated, kept, removed };
}

function landingFrom(f) {
  const a = airport(f.arr);
  if (a && isNight(f.on, a.lat, a.lon)) f.ldN = 1; else f.ldD = 1;
}

function icalKey(v) {
  const m = v.match(/\/ical\/([A-Za-z0-9_-]{20,128})\.ics/) || v.match(/^([A-Za-z0-9_-]{20,128})$/);
  return m ? m[1] : null;
}

let syncing = false;
async function syncCube(btn) {
  if (syncing) return;
  const { loadSecret } = await import('./secret.js');
  const key = await loadSecret('ical').catch(() => '');
  const proxy = (S.settings.proxy || '').trim().replace(/\/+$/, '');
  if (!key || !/^(https:\/\/|http:\/\/localhost[:/])/.test(proxy)) {
    toast(!key ? 'Bitte zuerst den Cube-Kalenderlink hinterlegen' : 'Bitte zuerst die Weiterleitungs-Adresse eintragen');
    showSettings(); return;
  }
  syncing = true; btn?.classList.add('spin'); toast('Dienstplan wird abgerufen …');
  try {
    const res = await fetch(proxy + '/', { headers: { 'X-Cube-Key': key }, cache: 'no-store' });
    if (!res.ok) throw new Error(res.status === 502 ? 'Cube hat den Link abgelehnt (gelöscht oder neu erzeugt?)' : `Weiterleitung antwortet mit ${res.status}`);
    const { importCubeIcal } = await import('./ical-import.js');
    const r = importCubeIcal(await res.text(), { pk: S.settings.pk });
    const c = await mergeRoster(r, { from: r.from, to: r.to });
    if (!S.settings.pk && r.pk) S.settings.pk = r.pk;
    S.settings.lastSync = Date.now(); saveSettings();
    await load(); render();
    toast(`Aktualisiert: ${c.added} neu, ${c.updated} geändert${c.removed ? `, ${c.removed} entfallen` : ''}${c.kept ? `, ${c.kept} bestätigte behalten` : ''}`);
    if (r.warnings.length) console.warn('Cube-Kalender', r.warnings);
  } catch (err) {
    toast('Update fehlgeschlagen: ' + (err?.message === 'Failed to fetch' ? 'Weiterleitung nicht erreichbar' : err?.message || err));
  } finally { syncing = false; btn?.classList.remove('spin'); }
}

/* ---------- Druck (EASA-Layout) ---------- */
function printLogbook() {
  const list = flown().sort((a, b) => a.off - b.off);
  const per = 18, pages = Math.max(1, Math.ceil(list.length / per));
  const PC = [
    ['1 DATE', '', f => easaDate(f.off), null, 7], ['2 DEPARTURE', 'PLACE', f => f.dep, null, 4.5], ['2 DEPARTURE', 'TIME', f => time(f.off), null, 4.5],
    ['3 ARRIVAL', 'PLACE', f => f.arr, null, 4.5], ['3 ARRIVAL', 'TIME', f => time(f.on), null, 4.5],
    ['4 AIRCRAFT', 'TYPE', f => f.type, null, 5], ['4 AIRCRAFT', 'REG', f => f.reg, null, 6.5],
    ...COLS.slice(7, 11).map(c => [c[0].replace('5 Single-Pilot', '5 SINGLE PILOT TIME').replace(/^6$/, '6 MULTI-PILOT').replace(/^7$/, '7 TOTAL TIME'), c[1] === 'Multi-Pilot' || c[1] === 'Gesamt' ? '' : c[1], c[2], c[3], 5]),
    ['8 NAME PIC', '', f => f.picName, null, 10],
    ['9 LANDINGS', 'DAY', COLS[12][2], COLS[12][3], 3.5, true], ['9 LANDINGS', 'NIGHT', COLS[13][2], COLS[13][3], 3.5, true],
    ['10 OPERATIONAL CONDITION TIME', 'NIGHT', COLS[14][2], COLS[14][3], 5], ['10 OPERATIONAL CONDITION TIME', 'IFR', COLS[15][2], COLS[15][3], 5],
    ['11 PILOT FUNCTION TIME', 'PIC', COLS[16][2], COLS[16][3], 5], ['11 PILOT FUNCTION TIME', 'CO-PILOT', COLS[17][2], COLS[17][3], 5],
    ['11 PILOT FUNCTION TIME', 'DUAL', COLS[18][2], COLS[18][3], 5], ['11 PILOT FUNCTION TIME', 'INSTRUCTOR', COLS[19][2], COLS[19][3], 5],
    ['12 REMARKS AND ENDORSEMENTS', '', f => remarksText(f), null, 16],
  ];
  const head = (() => {
    const g = []; let i = 0;
    while (i < PC.length) { let j = i; while (j < PC.length && PC[j][0] === PC[i][0]) j++; const sub = PC.slice(i, j).some(c => c[1]); g.push(`<th colspan="${j - i}" ${sub ? '' : 'rowspan="2"'}>${PC[i][0]}</th>`); i = j; }
    return `<tr>${g.join('')}</tr><tr>${PC.filter(c => c[1]).map(c => `<th>${c[1]}</th>`).join('')}</tr>`;
  })();
  const fmtT = (c, t) => c[3] ? (c[5] ? String(c[3](t) || '') : (c[3](t) ? hhmm(c[3](t)) : '')) : '';
  let brought = opening(), html = '';
  for (let p = 0; p < pages; p++) {
    const chunk = list.slice(p * per, p * per + per);
    const pt = totals(chunk);
    const rows = Array.from({ length: per }, (_, i) => chunk[i]).map(f => `<tr>${PC.map(c => `<td class="${c[3] ? 'r' : ''}">${f ? esc(c[2](f)) : ''}</td>`).join('')}</tr>`).join('');
    const foot = [['TOTAL THIS PAGE', pt], ['TOTAL FROM PREVIOUS PAGES', brought], ['TOTAL TIME', addTotals(brought, pt)]]
      .map(([l, t]) => `<tr><td colspan="7" class="r">${l}</td>${PC.slice(7).map(c => `<td class="r">${fmtT(c, t)}</td>`).join('')}</tr>`).join('');
    brought = addTotals(brought, pt);
    html += `<div class="pp"><h4><span>PILOT LOGBOOK</span><span>${esc([S.settings.name, S.settings.licence && 'Licence ' + S.settings.licence].filter(Boolean).join(' · '))}</span></h4>
      <table><colgroup>${PC.map(c => `<col style="width:${c[4]}%">`).join('')}</colgroup><thead>${head}</thead><tbody>${rows}</tbody><tfoot>${foot}</tfoot></table>
      <div class="sig"><div>I certify that the entries in this log are true.</div><div><span>PILOT'S SIGNATURE</span></div><div>Page ${p + 1} / ${pages}</div></div></div>`;
  }
  const sims = [...S.sims].sort((a, b) => a.off - b.off);
  for (let i = 0; i < sims.length; i += 30) {
    const chunk = sims.slice(i, i + 30);
    html += `<div class="pp"><h4><span>PILOT LOGBOOK – FSTD SESSIONS</span><span>${esc(S.settings.name)}</span></h4>
      <table><thead><tr><th>DATE</th><th>FSTD TYPE / LOCATION</th><th>SESSION</th><th>TOTAL TIME OF SESSION</th><th>REMARKS</th></tr></thead>
      <tbody>${chunk.map(x => `<tr><td>${easaDate(x.off)}</td><td>${esc([x.type, x.dep].filter(Boolean).join(' · '))}</td><td>${esc(x.session || '')}</td><td class="r">${hhmm(x.simTime)}</td><td>${esc(x.remarks || '')}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="3" class="r">TOTAL</td><td class="r">${hhmm(sims.slice(0, i + 30).reduce((a, x) => a + (x.simTime || 0), 0))}</td><td></td></tr></tfoot></table></div>`;
  }
  $('#print').innerHTML = html;
  setTimeout(() => window.print(), 50);
}

/* ---------- Router & Events ---------- */
const VIEWS = {
  uebersicht: ['Übersicht', viewOverview],
  kalender: ['Dienstplan', viewCalendar],
  fluege: ['Flüge', viewFlights],
  crew: ['Crew', viewCrew],
};
function current() { const h = location.hash.slice(1); return VIEWS[h] ? h : 'uebersicht'; }

function render() {
  const v = current();
  $$('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === v));
  $('#title').textContent = v === 'uebersicht' && S.settings.name ? S.settings.name : VIEWS[v][0];
  $('#topActions').innerHTML = (v === 'kalender' ? '<button class="icon-btn" data-act="today" aria-label="Heute" style="width:auto;padding:0 14px;border-radius:20px;font-weight:600">Heute</button>' : '')
    + (v === 'fluege' ? `<button class="icon-btn" data-act="print" aria-label="Drucken">${ICON.print}</button>` : '')
    + `<button class="icon-btn primary" data-act="new" aria-label="Flug erfassen">${ICON.plus}</button>`
    + `<button class="icon-btn" data-act="settings" aria-label="Einstellungen">${ICON.gear}</button>`;
  $('#view').innerHTML = VIEWS[v][1]();
  document.documentElement.style.setProperty('--toph', $('#top').offsetHeight + 'px');
  document.title = `Flybook · ${VIEWS[v][0]}`;
  $$('.roster-in').forEach(i => i.addEventListener('change', importRoster));
  if (v === 'fluege') $('#fsearch').addEventListener('input', e => { S.fsearch = e.target.value; $('#flist').innerHTML = fmodeHtml(); });
  if (v === 'crew') {
    $('#csearch').addEventListener('input', e => { S.csearch = e.target.value; $('#clist').innerHTML = crewList(); });
    $('#cockpit').addEventListener('change', e => { S.cockpit = e.target.checked; $('#clist').innerHTML = crewList(); });
  }
  if (v === 'kalender') {
    $('#strip').addEventListener('scroll', onStripScroll, { passive: true });
    requestAnimationFrame(() => jumpToDay(S.sel >= S.month && S.sel < addMonths(S.month, 1) ? S.sel : S.month, false));
  }
}

function swipe(el, fn) {
  let x0 = null, y0 = null;
  el.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', e => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) fn(dx < 0 ? 1 : -1);
    x0 = null;
  });
}

let pendingDelete = null;
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const a = el.dataset.act;
  switch (a) {
    case 'range': S.range = el.dataset.v; render(); break;
    case 'fmode': S.fmode = el.dataset.v; render(); break;
    case 'cmode': S.cmode = el.dataset.v; render(); break;
    case 'month': {
      const m = addMonths(S.month, Number(el.dataset.v));
      if (m < S.calFrom) extendCal(-1); else if (m > S.calTo) extendCal(1);
      const td = dayStart(Date.now()), day = td >= m && td < addMonths(m, 1) ? td : m;
      S.month = m; const b = $('.mpick'); if (b) b.textContent = `${monthYear(m)} ▾`;
      jumpToDay(day); break;
    }
    case 'pickmonth': showMonthPicker(new Date(S.month).getUTCFullYear()); break;
    case 'pickyear': showMonthPicker(Number(el.dataset.y)); break;
    case 'gomonth': {
      S.month = Number(el.dataset.m);
      const td = dayStart(Date.now());
      S.sel = td >= S.month && td < addMonths(S.month, 1) ? td : S.month;
      closeSheet(); location.hash === '#kalender' ? render() : (location.hash = 'kalender');
      break;
    }
    case 'today': S.month = monthStart(Date.now()); S.sel = dayStart(Date.now()); render(); break;
    case 'day': jumpToDay(Number(el.dataset.day)); break;
    case 'flight': showFlight(el.dataset.id); break;
    case 'person': showPerson(el.dataset.pk); break;
    case 'new': editFlight(null); break;
    case 'edit': editFlight(el.dataset.id); break;
    case 'close': closeSheet(); break;
    case 'settings': showSettings(); break;
    case 'sync': syncCube(el); break;
    case 'icaldel': (async () => { const { deleteSecret } = await import('./secret.js'); await deleteSecret('ical'); toast('Kalenderlink gelöscht'); showSettings(); })(); break;
    case 'print': printLogbook(); break;
    case 'backup': backup(); break;
    case 'confirm': {
      const f = byId(el.dataset.id); if (!f) break;
      await db.put('flights', { ...f, planned: false }); await load(); showFlight(f.id); render(); toast('Flug bestätigt'); break;
    }
    case 'delete':
      if (pendingDelete !== el.dataset.id) { pendingDelete = el.dataset.id; el.textContent = 'Zum Löschen nochmals tippen'; return; }
      await db.remove('flights', el.dataset.id); pendingDelete = null; await load(); closeSheet(); render(); toast('Flug gelöscht'); break;
    case 'wipe':
      if (el.dataset.armed !== '1') { el.dataset.armed = '1'; el.textContent = 'Wirklich alles löschen? Nochmals tippen'; return; }
      await db.clear('flights'); await db.clear('duties'); await load(); toast('Alles gelöscht'); el.dataset.armed = ''; el.textContent = 'Alle Flüge und Diensttage löschen'; break;
  }
});
addEventListener('hashchange', () => { closeSheet(); render(); scrollTo(0, 0); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });

/* Reparatur von Import-Fehlern älterer Versionen:
   1. Flug aus dem Cube-Kalender mit Ortsdatum statt UTC-Datum (Abholung/Check-in liegt nach dem Abflug) → Zwilling einen Tag später behalten bzw. verschieben.
   2. Flug vom Monatsende des Vormonats, der im PDF des Folgemonats oben steht und dort fälschlich auf den Monatsletzten gelegt wurde. */
async function repairRoster() {
  const all = rosterFlights().filter(f => f.source === 'roster');
  const key = f => `${f.flightNumber}|${f.dep}|${f.arr}`;
  const hm = t => t % DAY, dur = f => f.on - f.off;
  const del = new Set(), put = [];
  // Einmalig: Flüge aus Cube-PDFs bis v0.7.7 lagen einen Tag zu spät, wenn Abholung/Check-in vor Mitternacht UTC lagen
  // (das Zeilendatum ist das UTC-Datum des Abflugs). Erkennbar an Crew-Code (nur PDF) und Dienstbeginn am Vortag des Abflugs.
  {
    for (const f of all) {
      const first = f.pickUp || f.checkIn;
      if (!f.crewCode || f.utcDay || !first || Math.floor(first / DAY) >= Math.floor(f.off / DAY)) continue;
      del.add(f.id);
      const g = { ...f, utcDay: true, off: f.off - DAY, on: f.on - DAY, pickUp: f.pickUp ? f.pickUp - DAY : f.pickUp, checkIn: f.checkIn ? f.checkIn - DAY : f.checkIn };
      g.id = `cube-${g.flightNumber}-${new Date(g.off).toISOString().slice(0, 10)}-${g.dep}`;
      if (all.some(h => h.id === g.id || (key(h) === key(g) && h.off === g.off))) continue; // richtige Fassung existiert schon
      if (!g.nightManual) { const n = computeNight(g.dep, g.arr, g.off, g.on); if (n) g.night = n.night; }
      if (g.cubeLanding && (g.ldD || g.ldN)) { g.ldD = g.ldN = 0; landingFrom(g); }
      put.push(g);
    }
  }
  for (const f of all) {
    if (del.has(f.id)) continue;
    const twins = all.filter(g => g !== f && key(g) === key(f) && hm(g.off) === hm(f.off) && dur(g) === dur(f));
    const d = new Date(f.off);
    if (d.getUTCDate() >= 28) {
      const prevMonth = twins.find(g => { const e = new Date(g.off); return e.getUTCDate() === d.getUTCDate() && (e.getUTCMonth() + 1) % 12 === d.getUTCMonth(); });
      const seq = rosterFlights().sort((a, b) => a.off - b.off), i = seq.indexOf(f), nx = seq[i + 1];
      const broken = nx && nx.dep !== f.arr && nx.off - f.off < 3 * DAY;
      if (prevMonth && broken) del.add(f.id);
    }
  }
  for (const id of del) await db.remove('flights', id);
  if (put.length) await db.putMany('flights', put);
  return del.size + put.length;
}

/* ---------- Start ---------- */
(async () => {
  try {
    await load();
    // Beispieldaten aus der Alpha entfernen (Fantasienamen)
    const junk = [...S.flights.filter(f => f.source === 'sample' || String(f.id).startsWith('sample-')).map(f => ['flights', f.id]),
      ...S.duties.filter(d => d.source === 'sample' || String(d.id).startsWith('sample-')).map(d => ['duties', d.id])];
    for (const [st, id] of junk) await db.remove(st, id);
    if (S.settings.pk === '100001A') { S.settings.pk = ''; saveSettings(); }
    if (junk.length) await load();
    // Bereits importierte OFFBLOCK-Daten: sich selbst in die Crewliste aufnehmen
    // Rang je Personalnummer aus allen Crewlisten (Cube-Pläne nennen CP/FO)
    const rankOf = new Map();
    for (const f of [...S.flights, ...S.sims, ...S.dh]) for (const m of f.crew || []) if (m.pk && ['CP', 'FO', 'SO'].includes(m.rank)) rankOf.set(m.pk, m.rank);
    // Personalnummer per Name ergänzen, damit eine Person nicht doppelt erscheint („BIESNER, JOERG“ = „Joerg Biesner“)
    const nameKey = n => norm(String(n || '').replace(/^([^,]+),\s*(.+)$/, '$2 $1')).replace(/[^A-Z]+/g, ' ').trim();
    const pkOf = new Map();
    for (const f of [...S.flights, ...S.sims, ...S.dh]) for (const m of f.crew || []) if (m.pk && m.name) {
      const k = nameKey(m.name); pkOf.set(k, pkOf.has(k) && pkOf.get(k) !== m.pk ? null : m.pk);
    }
    // „Ich“ durch den eigenen Namen ersetzen (aus Cube-Crewlisten, sonst aus den Einstellungen)
    const me = S.settings.pk && [...S.flights, ...S.sims, ...S.dh].flatMap(x => x.crew || []).find(m => m.pk === S.settings.pk && m.name.includes(','));
    const myName = me?.name || (S.settings.name ? S.settings.name.toUpperCase() : '');
    if (me && !S.settings.name) { S.settings.name = displayName(me.name); saveSettings(); }
    const keyN = n => norm(String(n || '').replace(/^([^,]+),\s*(.+)$/, '$2 $1')).replace(/[^A-Z]+/g, ' ').trim();
    const myKey = keyN(myName);
    const isMe = m => m.self || (S.settings.pk && m.pk === S.settings.pk) || (myKey && keyN(m.name) === myKey) || /^ich$/i.test(String(m.name || '').trim());
    // jede Crewliste: mich genau einmal (Eintrag mit Rang aus Cube bevorzugen), Name und PK einheitlich
    const renamed = myName ? [...S.flights, ...S.sims, ...S.dh].filter(f => {
      const mine = (f.crew || []).filter(isMe); if (!mine.length) return false;
      const keep = mine.find(m => m.pk && !m.self && ['CP', 'FO', 'SO'].includes(m.rank)) || mine.find(m => m.self) || mine[0];
      const before = JSON.stringify(f.crew);
      Object.assign(keep, { self: true, name: myName, pk: S.settings.pk || keep.pk || '' });
      f.crew = f.crew.filter(m => m === keep || !isMe(m));
      return JSON.stringify(f.crew) !== before;
    }) : [];
    if (renamed.length) await db.putMany('flights', renamed);
    const fix = [...S.flights, ...S.sims].filter(f => {
      if (f.source !== 'offblock') return false;
      let changed = addSelf(f);
      for (const m of f.crew || []) if (!m.pk && !m.self && pkOf.get(nameKey(m.name))) { m.pk = pkOf.get(nameKey(m.name)); changed = true; }
      // OFFBLOCK führt Sim-Teilnehmer im Kabinenfeld ohne Rolle: als Pilot zeigen, Rang nur wenn aus Cube bekannt
      if (f.kind === 'sim') for (const m of f.crew) if (m.rank === 'DH') { m.rank = rankOf.get(m.pk) || 'PI'; changed = true; }
      // Florian flog alle Flüge nach IFR: leere IFR-Zeit aus der OFFBLOCK-CSV = Blockzeit (22.12.)
      if (f.kind !== 'sim' && !f.dh && !f.ifr) { f.ifr = block(f); changed = true; }
      if (f.fn === 'pic' && f.picName && f.picName !== 'SELF') {
        const m = f.crew.find(c => c.name === f.picName && !c.self); if (m) m.ar = 'Ausbilder';
        f.picName = 'SELF'; changed = true;
      }
      return changed;
    });
    if (fix.length) { await db.putMany('flights', fix); await load(); }
    if (await repairRoster()) await load();
    db.persist();
  } catch (err) {
    $('#view').innerHTML = `<div class="empty">Speicher nicht verfügbar (${esc(err?.message || err)}). Im privaten Modus kann Flybook keine Daten sichern.</div>`;
  }
  render();
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // Neue Version: sobald der neue Service Worker übernimmt, einmal neu laden; beim Zurückkehren in die App nach Updates sehen
    const hadCtrl = !!navigator.serviceWorker.controller; let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadCtrl && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      reg.update();
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update(); });
    }).catch(() => {});
  }
})();
