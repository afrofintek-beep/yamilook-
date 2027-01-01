export type EditorialBlock={start:number;text:string;heading:string};
export function editorialBlocks(transcript:string):EditorialBlock[]{
 const matches=[...transcript.matchAll(/^\[(\d{2,}):([0-5]\d)\]\s*/gm)];
 const blocks:EditorialBlock[]=[];
 for(let i=0;i<matches.length;i++){
  const m=matches[i],start=Number(m[1])*60+Number(m[2]);
  if(!Number.isSafeInteger(start)||start<0||blocks.some(b=>b.start===start))continue;
  const text=transcript.slice(m.index!+m[0].length,matches[i+1]?.index??transcript.length).trim();
  if(!text)continue;
  const heading=Array.from(text.replace(/\s+/g,' ')).slice(0,90).join('');
  blocks.push({start,text,heading});
 }
 return blocks.sort((a,b)=>a.start-b.start);
}
export function reviewWindow(start:number,duration:number,clipDuration:number){
 if(!Number.isFinite(start)||!Number.isFinite(clipDuration)||start<0||start>=clipDuration||![30,60,90].includes(duration))return null;
 return {start,end:Math.min(start+duration,clipDuration)};
}
export function editorialDescription(title:string,block:EditorialBlock){
 return title+'\n\n'+Array.from(block.text.replace(/\s+/g,' ')).slice(0,350).join('')+'\n\nExcerto da transcrição — confirmar com a gravação antes de publicar.';
}
