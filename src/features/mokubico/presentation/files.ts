import type { Room } from 'livekit-client';

export const topic = 'mokubico.document.v1';
const limit = 10 * 1024 * 1024;
const formats: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
export const accept = Object.keys(formats).map(ext => '.' + ext).join(',');
export function format(name: string, size?: number) {
  if (!size || size > limit || size < 1 || !Number.isInteger(size) ||
      !/^[^/\\\u0000-\u001f\u202a-\u202e\u2066-\u2069]{1,180}\.(pdf|docx|xlsx|pptx)$/i.test(name)) return;
  return formats[name.split('.').pop()!.toLowerCase()];
}

export async function sendDocument(room: Room, file: File) {
  const mimeType = format(file.name, file.size);
  const targets = [...room.remoteParticipants.keys()].filter(id => !id.startsWith('screen:'));
  if (!mimeType || !targets.length) throw Error('document');
  await room.localParticipant.sendFile(file, { topic, destinationIdentities: targets, mimeType });
}

export function receive(room: Room, host: string, ready: (file: File) => void, failed: () => void) {
  let current: AbortController | undefined;
  let closed = false;
  room.registerByteStreamHandler(topic, async (reader, sender) => {
    const { name, size } = reader.info;
    const type = format(name, size);
    if (closed || sender.identity !== host || !type || current) {
      await reader[Symbol.asyncIterator]().return().catch(() => {});
      return;
    }
    const abort = current = new AbortController();
    const timer = setTimeout(() => abort.abort(), 90000);
    try {
      const chunks: ArrayBuffer[] = [];
      let total = 0;
      for await (const chunk of reader.withAbortSignal(abort.signal)) {
        total += chunk.byteLength;
        if (total > size! || chunks.length >= 4096 || !chunk.length) throw Error('size');
        chunks.push(new Uint8Array(chunk).buffer);
      }
      if (total !== size || abort.signal.aborted) throw Error('incomplete');
      if (!closed) ready(new File(chunks, name, { type }));
    } catch { if (!closed) failed(); }
    finally { clearTimeout(timer); current = undefined; }
  });
  return () => { closed = true; current?.abort(); room.unregisterByteStreamHandler(topic); };
}
