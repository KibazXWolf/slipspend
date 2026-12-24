// Everything is kept on the phone in IndexedDB: spending records, slip pictures and settings.
const NAME = 'slipspend';
const VERSION = 1;
let opening;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(NAME, VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('tx')) d.createObjectStore('tx', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('images')) d.createObjectStore('images');
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => { opening = null; reject(r.error); };
  });
  return opening;
}

const ask = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
const done = (t) => new Promise((resolve, reject) => { t.oncomplete = () => resolve(); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error); });

async function run(stores, mode, fn) {
  const d = await open();
  const t = d.transaction(stores, mode);
  const out = fn(t);
  await done(t);
  return out instanceof IDBRequest ? out.result : out;
}

export const db = {
  allTx: () => run('tx', 'readonly', (t) => t.objectStore('tx').getAll()),
  putTx: (tx) => run('tx', 'readwrite', (t) => { t.objectStore('tx').put(tx); }),
  putMany: (list) => run('tx', 'readwrite', (t) => { const s = t.objectStore('tx'); list.forEach((x) => s.put(x)); }),
  addSlip: (tx, image) => run(['tx', 'images'], 'readwrite', (t) => {
    t.objectStore('tx').put(tx);
    if (image) t.objectStore('images').put(image, tx.id);
  }),
  deleteTx: (id) => run(['tx', 'images'], 'readwrite', (t) => { t.objectStore('tx').delete(id); t.objectStore('images').delete(id); }),
  getImage: async (id) => { const d = await open(); return ask(d.transaction('images').objectStore('images').get(id)); },
  getMeta: async (key) => { const d = await open(); return ask(d.transaction('meta').objectStore('meta').get(key)); },
  setMeta: (key, value) => run('meta', 'readwrite', (t) => { t.objectStore('meta').put(value, key); }),
  clearAll: () => run(['tx', 'images', 'meta'], 'readwrite', (t) => { ['tx', 'images', 'meta'].forEach((s) => t.objectStore(s).clear()); }),
};
