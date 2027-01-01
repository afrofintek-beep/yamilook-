import type { Settings } from './composition';
export type RemoteShot = Pick<Settings,'shot'|'focus'|'solo'>;
export type Grant = { peer:string; sid:string; token:string; expires:number; seq:number };
export function validateCommand(grant:Grant|null, sender:{identity:string;sid:string}, value:unknown, now:number, sources:ReadonlySet<string>): RemoteShot|null {
  if (!grant || grant.peer!==sender.identity || grant.sid!==sender.sid || now>=grant.expires || !value || typeof value!=='object') return null;
  const m=value as Record<string,unknown>;
  if (Object.keys(m).sort().join(',')!=='focus,seq,shot,solo,token,type' || m.type!=='apply' || m.token!==grant.token ||
      typeof m.seq!=='number' || !Number.isSafeInteger(m.seq) || m.seq<=grant.seq ||
      (m.shot!=='gallery' && m.shot!=='speaker' && m.shot!=='director') ||
      typeof m.focus!=='string' || typeof m.solo!=='boolean') return null;
  if (m.shot==='director' ? (!sources.has(m.focus)) : (m.focus!=='' || m.solo)) return null;
  return {shot:m.shot,focus:m.focus,solo:m.solo};
}
