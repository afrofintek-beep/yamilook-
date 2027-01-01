export type Cue={id:string;start:number;end:number;original:string;translated:string};
export type SubtitleMode='original'|'translated'|'bilingual';
function timestamp(ms:number){
 const n=Math.round(ms),h=Math.floor(n/3600000),m=Math.floor(n/60000)%60,s=Math.floor(n/1000)%60;
 return [h,m,s].map(v=>String(v).padStart(2,'0')).join(':')+'.'+String(n%1000).padStart(3,'0');
}
function safe(text:string){return text.trim().replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,' ').replace(/\r\n?/g,'\n').replace(/\n\s*\n/g,'\n').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
export function makeVtt(cues:Cue[],duration:number,mode:SubtitleMode){
 if(!Number.isFinite(duration)||duration<=0||!cues.length||cues.length>1000)throw Error('duration');
 const sorted=[...cues].sort((a,b)=>a.start-b.start);let previous=0;
 const body=sorted.map(c=>{
  if(!Number.isSafeInteger(c.start)||!Number.isSafeInteger(c.end)||c.start<previous||c.end<=c.start||c.end>Math.floor(duration*1000))throw Error('timing');
  const original=safe(c.original),translated=safe(c.translated);
  if(!original||(mode!=='original'&&!translated)||c.original.length>500||c.translated.length>500)throw Error('text');
  previous=c.end;
  return timestamp(c.start)+' --> '+timestamp(c.end)+'\n'+(mode==='original'?original:mode==='translated'?translated:original+'\n'+translated);
 });
 return 'WEBVTT\n\n'+body.join('\n\n')+'\n';
}
