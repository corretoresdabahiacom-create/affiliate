// Obras e arquivos já gerados, salvos no próprio aparelho (IndexedDB). Nada vai para nuvem.
const open = () => new Promise((ok, no) => { const r = indexedDB.open("drma", 2);
  r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains("works")) d.createObjectStore("works", { keyPath: "id" }); if (!d.objectStoreNames.contains("assets")) d.createObjectStore("assets"); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async (store, mode, fn) => { const db = await open(); return new Promise((ok, no) => { const t = db.transaction(store, mode); const q = fn(t.objectStore(store)); t.oncomplete = () => ok(q && q.result); t.onerror = () => no(t.error); }); };
export const saveWork = (w) => tx("works", "readwrite", (s) => s.put(w));
export const getWork = (id) => tx("works", "readonly", (s) => s.get(id));
export const listWorks = async () => ((await tx("works", "readonly", (s) => s.getAll())) || []).sort((a, b) => b.created - a.created);
export const deleteWork = (id) => tx("works", "readwrite", (s) => s.delete(id));
// cache de arquivos gerados (imagens, vozes, clipes): se a cota acabar ou o celular travar, a próxima tentativa continua de onde parou
export const assetGet = async (k) => { try { const v = await tx("assets", "readonly", (s) => s.get(k)); return v ? v.blob : null; } catch { return null; } };
export const assetPut = async (k, blob) => { try { await tx("assets", "readwrite", (s) => s.put({ blob, t: Date.now() }, k)); } catch {} };
export const assetPrune = async (maxAgeMs = 7 * 864e5) => { try { const db = await open(); await new Promise((ok) => { const t = db.transaction("assets", "readwrite"), s = t.objectStore("assets"), q = s.openCursor(); q.onsuccess = () => { const c = q.result; if (!c) return; if (Date.now() - (c.value.t || 0) > maxAgeMs) c.delete(); c.continue(); }; t.oncomplete = ok; t.onerror = ok; }); } catch {} };
export const hashStr = (str) => { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36); };
