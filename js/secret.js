// Verschlüsselte Ablage für Geheimnisse (z. B. den privaten Cube-Kalenderlink).
// Ein AES-256-GCM-Schlüssel wird auf dem Gerät erzeugt und als „nicht exportierbar“
// in einer eigenen IndexedDB gespeichert: Der Browser kann damit ver- und entschlüsseln,
// aber der Schlüssel selbst lässt sich nicht auslesen. Sicherungsdateien enthalten
// weder den Schlüssel noch den verschlüsselten Wert.
const DB = 'flybook-secret';
let dbp;
function open() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
const op = (mode, fn) => open().then(db => new Promise((res, rej) => {
  const t = db.transaction('kv', mode), q = fn(t.objectStore('kv'));
  t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error);
}));
const get = k => op('readonly', s => s.get(k));
const set = (k, v) => op('readwrite', s => s.put(v, k));
const del = k => op('readwrite', s => s.delete(k));

async function key() {
  let k = await get('key');
  if (!k) {
    k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await set('key', k);
  }
  return k;
}

export async function saveSecret(name, value) {
  if (!value) return del('s:' + name);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(value));
  return set('s:' + name, { iv, ct });
}

export async function loadSecret(name) {
  const rec = await get('s:' + name);
  if (!rec) return '';
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: rec.iv }, await key(), rec.ct);
  return new TextDecoder().decode(pt);
}

export const hasSecret = async name => !!(await get('s:' + name));
export const deleteSecret = name => del('s:' + name);
