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

export type Editorial = {title:string;subtitle:string;caption:string;ticker:string;sponsor:string;names:boolean;clock:boolean};
export type EditorialCommand = {kind:'graphics';graphics:Editorial}|{kind:'scene';scene:'cameras'|'opening'|'closing'|'media'};
export function validateEditorial(grant:Grant|null,sender:{identity:string;sid:string},value:unknown,now:number):EditorialCommand|null{
 if(!grant||grant.peer!==sender.identity||grant.sid!==sender.sid||now>=grant.expires||!value||typeof value!=='object')return null;
 const m=value as Record<string,unknown>;
 if(m.type!=='editorial'||m.token!==grant.token||typeof m.seq!=='number'||!Number.isSafeInteger(m.seq)||m.seq<=grant.seq)return null;
 if(m.kind==='scene'&&Object.keys(m).sort().join(',')==='kind,scene,seq,token,type'&&(m.scene==='cameras'||m.scene==='opening'||m.scene==='closing'||m.scene==='media'))return {kind:'scene',scene:m.scene};
 if(m.kind!=='graphics'||Object.keys(m).sort().join(',')!=='graphics,kind,seq,token,type'||!m.graphics||typeof m.graphics!=='object')return null;
 const g=m.graphics as Record<string,unknown>;
 if(Object.keys(g).sort().join(',')!=='caption,clock,names,sponsor,subtitle,ticker,title')return null;
 for(const key of ['title','subtitle','caption','ticker','sponsor'])if(typeof g[key]!=='string'||(g[key] as string).length>(key==='ticker'?160:80))return null;
 if(typeof g.names!=='boolean'||typeof g.clock!=='boolean')return null;
 return {kind:'graphics',graphics:g as Editorial};
}
