// Imported photos, kept in IndexedDB on this phone only.
const open = () => new Promise((resolve, reject) => {
  const q = indexedDB.open('g-vision', 1);
  q.onupgradeneeded = () => q.result.createObjectStore('photos', { autoIncrement: true });
  q.onsuccess = () => resolve(q.result);
  q.onerror = () => reject(q.error);
});
async function run(mode, job) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', mode), req = job(tx.objectStore('photos'));
    tx.oncomplete = () => { db.close(); resolve(req?.result); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
  });
}
export const all = async () => (await run('readonly', s => s.getAll())).reverse();
export const clear = () => run('readwrite', s => s.clear());
export async function add(files) {
  let added = 0;
  for (const file of files) {
    try {
      const bmp = await createImageBitmap(file), k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
      canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
      bmp.close();
      const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.85));
      await run('readwrite', s => s.add({ blob }));
      added++;
    } catch (err) { console.warn('Could not add', file.name, err); }
  }
  return added;
}
