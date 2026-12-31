export type Permission = { room: string; recording: string; members: string[] };
export type Notes = { transcript: string; minutes: string; reviewed: boolean };
export type Operation = 'allow' | 'withdraw' | 'transcribe' | 'minutes';

export function encodeAudio(buffer: AudioBuffer, offset: number) {
  const count = Math.min(buffer.length - offset, 300 * 16000);
  if (buffer.sampleRate !== 16000 || count <= 0 || !buffer.numberOfChannels) throw new Error('audio');
  const pcm = new ArrayBuffer(44 + count*2);
  const view = new DataView(pcm);
  const tag = (index: number, name: string) => new Uint8Array(pcm,index,4).set(new TextEncoder().encode(name));
  tag(0,'RIFF'); tag(8,'WAVE'); tag(12,'fmt '); tag(36,'data');
  view.setUint32(4,36+2*count,true);
  view.setUint32(16,16,true);
  view.setUint16(20,1,true);
  view.setUint16(22,1,true);
  view.setUint32(24,16000,true);
  view.setUint32(28,32000,true);
  view.setUint16(32,2,true);
  view.setUint16(34,16,true);
  view.setUint32(40,2*count,true);
  const channels = Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  for (let i=0; i<count; i++) {
    let sample = 0;
    for (const channel of channels) sample += channel[i+offset];
    view.setInt16(44+i*2, Math.round(32767*Math.max(-1,Math.min(1,sample/channels.length))),true);
  }
  return new Blob([pcm],{type:'audio/wav'});
}

export async function transcribe(blob: Blob, send: (audio: Blob, part: number, total: number) => Promise<string>) {
  const ctx = new OfflineAudioContext(1,1,16000);
  const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
  const step = 300*16000;
  const total = Math.ceil(audio.length/step);
  const parts: string[] = [];
  for (let i=0; i<total; i++) {
    const text = await send(encodeAudio(audio,i*step),i+1,total);
    parts.push('['+String(i*5).padStart(2,'0')+':00] '+text);
  }
  return parts.join('\n\n');
}
