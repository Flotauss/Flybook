// Lokale Speicherung in IndexedDB (bleibt auf dem Gerät). Einstellungen in localStorage.
const DB = 'flybook', VER = 1;
let dbp;

function open() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('flights')) db.createObjectStore('flights', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('duties')) db.createObjectStore('duties', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

function tx(store, mode, fn) {
  return open().then(db => new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const out = fn(s);
    t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
    t.onerror = () => rej(t.error);
  }));
}

export const getAll = store => tx(store, 'readonly', s => s.getAll());
export const put = (store, obj) => tx(store, 'readwrite', s => s.put(obj));
export const putMany = (store, list) => tx(store, 'readwrite', s => { list.forEach(o => s.put(o)); });
export const remove = (store, id) => tx(store, 'readwrite', s => s.delete(id));
export const clear = store => tx(store, 'readwrite', s => s.clear());

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

const SKEY = 'flybook.settings';
export const DEFAULT_SETTINGS = { name: '', licence: '', pk: '', base: 'FRA', opening: null, seeded: false };
export function loadSettings() {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SKEY) || '{}') }; }
  catch { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(s) {
  try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch {}
}

/** Bittet den Browser, die Daten nicht automatisch zu löschen. */
export async function persist() {
  try { return await navigator.storage?.persist?.(); } catch { return false; }
}
