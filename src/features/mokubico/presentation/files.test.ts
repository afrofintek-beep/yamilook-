import { describe, expect, it, vi } from 'vitest';
import type { Room } from 'livekit-client';
import { format, receive, sendDocument, topic } from './files';

describe('MOKUBICO · documentos', () => {
  it('limits types, names and bytes', () => {
    for (const ext of ['PDF','pptx','docx','xlsx']) expect(format('a.'+ext, 1024)).toBeTruthy();
    for (const name of ['a.exe','a.pdf.html','../a.pdf','a\u202e.docx']) expect(format(name, 5)).toBeUndefined();
    for (const size of [0, -1, 10485761]) expect(format('a.pdf',size)).toBeUndefined();
  });
  it('addresses current people and excludes the screen publisher', async () => {
    const sendFile = vi.fn();
    const room = { remoteParticipants: new Map([['screen:h',{}]]), localParticipant:{sendFile} } as unknown as Room;
    const file = new File(['data'],'A.pdf');
    await expect(sendDocument(room,file)).rejects.toThrow();
    room.remoteParticipants.set('guest', {} as never);
    await sendDocument(room,file);
    expect(sendFile).toHaveBeenCalledWith(file,{topic,destinationIdentities:['guest'],mimeType:'application/pdf'});
  });
  it('requires the host and a complete stream, and detaches on exit', async () => {
    const registerByteStreamHandler = vi.fn(), unregisterByteStreamHandler = vi.fn();
    const ready = vi.fn(), error = vi.fn();
    const dispose = receive({registerByteStreamHandler,unregisterByteStreamHandler} as unknown as Room,'h',ready,error);
    const run = registerByteStreamHandler.mock.calls[0][1];
    const reader = {info:{name:'A.pdf',size:2}, async *[Symbol.asyncIterator]() { yield new Uint8Array([1,2]); },
      withAbortSignal() { return this; }};
    await run(reader,{identity:'guest'});
    expect(ready).not.toHaveBeenCalled();
    await run(reader,{identity:'h'});
    expect(ready.mock.calls[0][0].size).toBe(2);
    reader.info.size = 3;
    await run(reader,{identity:'h'});
    expect(error).toHaveBeenCalledOnce();
    dispose();
    expect(unregisterByteStreamHandler).toHaveBeenCalledWith(topic);
  });
});
