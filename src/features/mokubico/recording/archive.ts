import type { Notes, Permission } from './meeting';
export type Clip = { partial?: boolean; id: string; title: string; date: number; blob: Blob; grant?: Permission; notes?: Notes };
export const changed = 'mokubico:clips';
const fallback = new Map<string, Clip[]>();

async function transaction<T>(owner: string, action: (store: IDBObjectStore) => IDBRequest<T>, journal = false): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open((journal ? 'mokubico-parts-' : 'mokubico-clips-') + owner, 1);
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

// A segment is a continuation of the same encoder stream, never a standalone file.
type Part = { id: [string, number]; title: string; date: number; blob: Blob };
export function journal(owner: string, title: string, onFailure: () => void) {
  const streams = new Map<string, { index: number; tail: Promise<void>; failed: boolean }>();
  return {
    append(id: string, blob: Blob) {
      const stream = streams.get(id) ?? { index: 0, tail: Promise.resolve(), failed: false };
      streams.set(id, stream);
      const part: Part = { id: [id, stream.index++], title, date: Date.now(), blob };
      stream.tail = stream.tail.then(async () => {
        if (!stream.failed) await transaction(owner, s => s.put(part), true);
      }).catch(() => { stream.failed = true; onFailure(); });
    },
    async flush(id: string) {
      await streams.get(id)?.tail;
      streams.delete(id);
    }
  };
}

export async function clearParts(owner: string, id: string) {
  await transaction(owner, s => s.delete(IDBKeyRange.bound([id, 0], [id, Infinity])), true);
}

export function recover(parts: Part[], complete: Set<string>): Clip[] {
  // getAll uses compound key order. Never splice across a missing segment.
  const groups = new Map<string, Part[]>();
  for (const part of parts) {
    const [id, number] = part.id;
    if (complete.has(id)) continue;
    const group = groups.get(id) ?? [];
    if (number === group.length) { group.push(part); groups.set(id, group); }
  }
  return Array.from(groups, ([id, group]) => ({
    id, title: group[0].title, date: group[0].date, partial: true,
    blob: new Blob(group.map(p => p.blob), { type: group[0].blob.type })
  }));
}

export async function playable(blob: Blob): Promise<boolean> {
  if (blob.size < 64) return false;
  const player = document.createElement(blob.type.startsWith('audio') ? 'audio' : 'video');
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<boolean>(resolve => {
      const timer = setTimeout(() => resolve(false), 6000);
      const done = (ok: boolean) => { clearTimeout(timer); resolve(ok); };
      player.onloadeddata = () => done(true);
      player.onerror = () => done(false);
      player.muted = true;
      player.preload = 'auto';
      player.src = url;
      player.load();
    });
  } finally {
    player.onloadeddata = player.onerror = null;
    player.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}

export async function listClips(owner: string) {
  const saved: Clip[] = await transaction(owner, s => s.getAll()).catch(() => []);
  const volatile = fallback.get(owner) ?? [];
  const parts: Part[] = await transaction(owner, s => s.getAll(), true).catch(() => []);
  const clips = saved.concat(volatile);
  return { clips: clips.concat(recover(parts, new Set(clips.map(c => c.id)))).sort((a,b) => b.date - a.date), volatile: !!volatile.length };
}

export async function removeClip(owner: string, clip: Clip) {
  await clearParts(owner, clip.id);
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
