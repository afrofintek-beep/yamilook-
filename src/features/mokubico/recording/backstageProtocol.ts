export type BackstageKind='chat'|'cue'|'clear';
export type BackstageMessage={type:'backstage';token:string;seq:number;kind:BackstageKind;text:string};
export function cleanBackstage(value:string){return Array.from(value.replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ')).slice(0,500).join('').trim();}
export function readBackstage(value:unknown,token:string,last:number,allowCue:boolean):BackstageMessage|null{
  if(!value||typeof value!=='object')return null;
  const m=value as Record<string,unknown>;
  if(Object.keys(m).sort().join(',')!=='kind,seq,text,token,type'||m.type!=='backstage'||m.token!==token||
    typeof m.seq!=='number'||!Number.isSafeInteger(m.seq)||m.seq<=last||
    (m.kind!=='chat'&&m.kind!=='cue'&&m.kind!=='clear')||(!allowCue&&m.kind!=='chat')||typeof m.text!=='string')return null;
  const text=cleanBackstage(m.text);
  if(m.kind==='clear'?m.text!=='':!text||text!==m.text)return null;
  return {type:'backstage',token,seq:m.seq,kind:m.kind,text};
}
