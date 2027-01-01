import type { Notes, Permission } from './meeting';
export type Clip = { sourceId?: string; segments?: number; partial?: boolean; id: string; title: string; date: number; blob: Blob; grant?: Permission; notes?: Notes };
export const changed = 'mokubico:clips';
const fallback = new Map<string, Clip[]>();

async function transaction<T>(owner: string, action: (store: IDBObjectStore) => IDBRequest<T>, journal = false, readOnly = false): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open((journal ? 'mokubico-parts-' : 'mokubico-clips-') + owner, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('clips', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('clips', readOnly ? 'readonly' : 'readwrite');
      const result = action(tx.objectStore('clips'));
      tx.oncomplete = () => resolve(result.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export async function saveClip(owner: string, clip: Clip) {
  try {
    await transaction(owner, s => s.put(clip));
    const copy: Clip | undefined = await transaction(owner, s => s.get(clip.id), false, true);
    if (!copy?.blob || copy.blob.size !== clip.blob.size) throw new Error('incomplete copy');
    // Force a read of the persisted backing file, not just its metadata.
    if (copy.blob.size && !(await copy.blob.slice(-1).arrayBuffer()).byteLength) throw new Error('unreadable copy');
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
    id, title: group[0].title, date: group[group.length - 1].date, segments: group.length, partial: true,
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

// A failed read of one recording must not hide the other sessions.
export async function listClips(owner: string, inspect = false) {
  const volatile = fallback.get(owner) ?? [];
  const clips = [...volatile];
  let errors = 0;
  let gaps = 0;
  const keys = async (parts: boolean) => {
    try { return await transaction(owner, s => s.getAllKeys(), parts, true); }
    catch { errors++; return []; }
  };
  const complete = new Set(volatile.map(c => c.id));
  for (const key of await keys(false)) {
    if (complete.has(String(key))) continue;
    try {
      const clip: Clip = await transaction(owner, s => s.get(key), false, true);
      if (!clip?.blob?.size) { errors++; continue; }
      clips.push(clip);
      if (!clip.partial && clip.blob.size >= 64) complete.add(clip.id);
    } catch { errors++; }
  }
  const counts = new Map<string, number>();
  for (const key of await keys(true)) {
    if (!Array.isArray(key) || typeof key[0] !== 'string') { errors++; continue; }
    counts.set(key[0], (counts.get(key[0]) ?? 0) + 1);
  }
  for (const [id, count] of counts) {
    if (!inspect && complete.has(id)) continue;
    const parts: Part[] = [];
    // Bounded reads keep long sessions out of a single IndexedDB response.
    for (let start = 0; start < count;) {
      const limit = Math.min(16, count-start);
      try {
        const batch: Part[] = await transaction(owner, s =>
          s.getAll(IDBKeyRange.bound([id,start],[id,start+limit-1])), true, true);
        for (const part of batch) {
          if (part.id[1] !== parts.length || !part.blob?.size) break;
          parts.push(part);
        }
        if (parts.length !== start + limit) { gaps++; break; }
        start += limit;
      } catch { errors++; break; }
    }
    if (!parts.length) continue;
    try {
      const [candidate] = recover(parts, new Set());
      if (candidate) clips.push(candidate);
    } catch { errors++; }
  }
  return { clips: clips.sort((a,b) => b.date - a.date), volatile: !!volatile.length,
    errors, gaps, sessions: counts.size };
}

export async function removeClip(owner: string, clip: Clip) {
  if (clip.segments) {
    await clearParts(owner, clip.id);
  } else {
    const temp = fallback.get(owner) ?? [];
    if (temp.includes(clip)) fallback.set(owner, temp.filter(c => c !== clip));
    else await transaction(owner, s => s.delete(clip.id));
  }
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
