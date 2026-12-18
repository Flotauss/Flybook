// Beispieldaten (erfundene Namen) im Aufbau des Cube-Dienstplans, Dezember 2026, Zeiten UTC.
import { computeNight } from './night.js';
import { block, fromParts } from './logic.js';

const ME = ['100001A', 'CP', '', 'MUSTERMANN, MAX', 1000, 'FRA'];
const cabin = names => names.map((n, i) => [`2${String(31000 + i * 37)}B`, i === 0 ? 'PU' : 'ST', i === 3 ? 'JU' : '', n, 200 + i * 173, 'FRA']);

const C1 = [ME, ['200011B', 'FO', '', 'BERGER, JONAS', 1702, 'FRA'],
  ...cabin(['HOFFMANN, LENA', 'KRAUSE, MIRA', 'BAUER, TIM', 'WOLF, ANNA', 'KELLER, SVEN', 'BRANDT, LUISA', 'ROTH, NOAH', 'VOGEL, EMMA', 'FRANK, PAUL'])];
const C2 = [ME, ['200022C', 'FO', '', 'SCHULZ, ELIF', 1580, 'FRA'], ...C1.slice(2)];
const C3 = [ME, ['200033D', 'FO', 'SF', 'NEUMANN, FELIX', 1610, 'FRA'], ['200044E', 'FO', '', 'LANGE, CLARA', 1690, 'FRA'],
  ...cabin(['WAGNER, SOPHIE', 'HAHN, LUKAS', 'SCHMITT, MAJA', 'LORENZ, BEN', 'PETERS, HANNA', 'KOCH, JULIAN', 'ALBRECHT, IDA', 'SEIDEL, OLE', 'BECK, NINA', 'FUCHS, TOM'])];
const C4 = [ME, ['200055F', 'FO', 'SF', 'BERGER, JONAS', 1702, 'FRA'], ['200066G', 'FO', '', 'MAIER, LEA', 1755, 'FRA'],
  ...cabin(['WINTER, PIA', 'SCHUSTER, LEON', 'KRAUS, MIA', 'BOHN, ERIK', 'HERRMANN, ZOE', 'JUNG, FINN', 'SAUER, LINA', 'OTTO, KAI', 'ARNOLD, EVA'])];

const H = {
  bkk: 'Hotel Bangkok Riverside · Bangkok',
  auh: 'Hotel Corniche · Abu Dhabi',
  cun: 'Hotel Playa · Playa del Carmen',
  cpt: 'Hotel Waterfront · Kapstadt',
};

const ROWS = [
  ['DE2548', 'AUH', 'BKK', '2026-12-01', '18:04', '2026-12-02', '00:32', 'D-ANRG', C1, 'C1', H.bkk, true],
  ['DE2549', 'BKK', 'AUH', '2026-12-03', '13:37', '2026-12-03', '20:47', 'D-ANRK', C2, 'C2', H.auh, false],
  ['DE2549', 'AUH', 'FRA', '2026-12-05', '22:09', '2026-12-06', '05:03', 'D-ANRF', C2, 'C2', '', true],
  ['DE2114', 'FRA', 'CUN', '2026-12-12', '10:05', '2026-12-12', '22:11', 'D-ANRM', C3, 'C3', H.cun, false],
  ['DE2117', 'CUN', 'FRA', '2026-12-15', '02:07', '2026-12-15', '12:11', 'D-ANRE', C3, 'C3', '', true],
  ['DE2290', 'FRA', 'CPT', '2026-12-25', '20:55', '2026-12-26', '08:45', 'D-ANRT', C4, 'C4', H.cpt, false],
  ['DE2291', 'CPT', 'FRA', '2026-12-27', '16:35', '2026-12-28', '04:45', 'D-ANRH', C4, 'C4', '', true],
];

const DUTIES = [['07', 'U'], ['08', 'U'], ['09', 'U'], ['10', 'U'], ['11', 'U'], ['15', 'ORT'], ['16', 'ORT'], ['17', 'ORT'], ['18', 'ORT'],
  ['19', 'V'], ['20', 'V'], ['21', 'V'], ['22', 'V'], ['23', 'V'], ['24', 'V'], ['29', 'OFF'], ['30', 'OFF'], ['31', 'OFF']];

export function sampleData(now = Date.now()) {
  const flights = ROWS.map(([fn, dep, arr, d1, t1, d2, t2, reg, crew, code, hotel, pf], i) => {
    const f = {
      id: `sample-${i}`, source: 'sample', flightNumber: fn, dep, arr,
      off: fromParts(d1, t1), on: fromParts(d2, t2), to: null, ldg: null,
      type: 'A339', reg, mp: true, me: true, picName: 'SELF', fn: 'pic',
      pf, toD: 0, toN: 0, ldD: 0, ldN: 0, night: 0, nightManual: false,
      crewCode: code, hotel, remarks: crew.some(c => c[2] === 'SF') ? 'Verstärkte Crew (3 Piloten)' : '',
      crew: crew.map(([pk, rank, ar, name, sen, base]) => ({ pk, rank, ar, name, sen, base })),
    };
    f.ifr = block(f);
    f.planned = f.on > now;
    const n = computeNight(dep, arr, f.off, f.on);
    if (n) {
      f.night = n.night;
      if (pf) { n.toNight ? f.toN = 1 : f.toD = 1; n.ldgNight ? f.ldN = 1 : f.ldD = 1; }
    }
    return f;
  });
  const duties = DUTIES.map(([day, code]) => ({ id: `sample-d${day}`, source: 'sample', date: Date.UTC(2026, 11, Number(day)), code, loc: 'FRA' }));
  return { flights, duties, pk: ME[0] };
}
