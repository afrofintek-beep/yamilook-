import type { Notes, Permission } from './meeting';
export type RecordingSpace = 'MOKUBICO' | 'ACADEMIA';

// Preserve the original MOKUBICO database and keep both persistent and
// in-memory archives separate, even for the same account on one device.
export function archiveKey(owner: string, space: RecordingSpace) {
  return space === 'ACADEMIA' ? 'academia:' + owner : owner;
}

export type Clip = { id: string; title: string; date: number; blob: Blob; grant?: Permission; notes?: Notes };
export const changed = 'mokubico:clips';
const fallback = new Map<string, Clip[]>();

async function transaction<T>(owner: string, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('mokubico-clips-' + owner, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('clips', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('clips', 'readwrite');
      const result = action(tx.objectStore('clips'));
      tx.oncomplete = () => resolve(result.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export async function saveClip(owner: string, clip: Clip) {
  try {
    await transaction(owner, s => s.put(clip));
    return true;
  } catch {
    fallback.set(owner, [...fallback.get(owner) ?? [], clip]);
    return false;
  } finally { window.dispatchEvent(new Event(changed)); }
}

export async function listClips(owner: string) {
  const saved: Clip[] = await transaction(owner, s => s.getAll()).catch(() => []);
  const volatile = fallback.get(owner) ?? [];
  return { clips: saved.concat(volatile).sort((a,b) => b.date - a.date), volatile: !!volatile.length };
}

export async function removeClip(owner: string, clip: Clip) {
  const temp = fallback.get(owner) ?? [];
  if (temp.includes(clip)) fallback.set(owner, temp.filter(c => c !== clip));
  else await transaction(owner, s => s.delete(clip.id));
  window.dispatchEvent(new Event(changed));
}

// Update only an existing clip. An in-flight response must never undo deletion.
export async function saveNotes(owner: string, id: string, notes: Notes) {
  const temp = fallback.get(owner)?.find(c => c.id === id);
  if (temp) temp.notes = notes;
  else {
    let found = false;
    await transaction(owner, store => {
      const read = store.get(id);
      read.onsuccess = () => {
        if (read.result?.grant) {
          found = true;
          store.put({...read.result,notes});
        }
      };
      return read;
    });
    if (!found) throw new Error('missing');
  }
  window.dispatchEvent(new Event(changed));
}
