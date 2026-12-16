import type { Item } from './juntos';

const numberWords: Record<string,number> = {
 zero:0,um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10,
 onze:11,doze:12,treze:13,catorze:14,quatorze:14,quinze:15,dezasseis:16,dezessete:17,dezassete:17,
 dezoito:18,dezanove:19,vinte:20,trinta:30,quarenta:40,cinquenta:50,sessenta:60,setenta:70,oitenta:80,noventa:90,
 cem:100,cento:100,duzentos:200,trezentos:300,quatrocentos:400,quinhentos:500,seiscentos:600,setecentos:700,oitocentos:800,novecentos:900,
};
export const plain = (s:string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function readKz(raw:string): string | null {
 const text=plain(raw).replace(/\b(kwanzas?|kz|aoa)\b/g,'').trim();
 let value:number;
 if (/^\d{1,3}(?:[. ]\d{3})+(?:,\d{1,2})?$/.test(text) || /^\d+(?:,\d{1,2})?$/.test(text))
   value=Number(text.replace(/[. ]/g,'').replace(',','.'));
 else if (/^\d+\.\d{1,2}$/.test(text)) value=Number(text);
 else {
   let sum=0,block=0,used=false;
   for(const word of text.split(/\s+/)){
     if(word==='e')continue;
     if(word==='mil'){sum+=(block||1)*1000;block=0;used=true;}
     else if(word in numberWords){block+=numberWords[word];used=true;}
     else return null;
   }
   if(!used)return null;
   value=sum+block;
 }
 if(!Number.isFinite(value)||value<=0||value>1000000)return null;
 return String(Math.round(value*100)/100).replace('.',',');
}
export type Capture = {items:Item[];total?:string;unread:string[]};
export function receiptDraft(raw:string):Capture {
 const result:Capture={items:[],unread:[]};
 for(const source of raw.slice(0,20000).split(/\r?\n/).filter(s=>s.trim())){
   const line=source.trim(), normalized=plain(line);
   const match=line.match(/^(.+?)\s+((?:\d{1,3}(?:[. ]\d{3})+|\d+)(?:[,.]\d{1,2})?)\s*(?:Kz|AOA)?$/i);
   if(!match){result.unread.push(line);continue;}
   const amount=readKz(match[2]);if(!amount){result.unread.push(line);continue;}
   if(/^(total(?: a pagar)?|valor total)\b/.test(normalized)){result.total=amount;continue;}
   if(/\b(iva|imposto|subtotal|sub-total|troco|desconto|nif|telefone|multicaixa|dinheiro|pagamento|taxa)\b/.test(normalized)){
     result.unread.push(line);continue;
   }
   if(result.items.length>=50){result.unread.push(line);continue;}
   // OCR columns vary. Preserve each printed line total as one item for review.
   result.items.push({label:match[1].slice(0,120),value:amount,quantity:'1',ids:[]});
 }
 return result;
}
export type VoiceCommand = {kind:'title';title:string}|{kind:'total';total:string}|{kind:'equal'}|{kind:'item';item:Item};
export function voiceCommand(raw:string):VoiceCommand|null {
 const text=raw.trim().replace(/[.!?]$/,'');
 const p=plain(text);
 if(/^(dividir igualmente|divisao igual|divid[ae] (?:a conta )?(?:igualmente|em partes iguais))$/.test(p))return {kind:'equal'};
 const title=text.match(/^(?:t[ií]tulo|nome da despesa)\s+(.+)$/i);
 if(title)return {kind:'title',title:title[1].slice(0,70)};
 const total=text.match(/^(?:(?:o )?total(?: da (?:conta|factura|despesa))?(?: (?:é|foi)(?: de)?)?|(?:a )?(?:conta|factura|despesa) (?:é|foi|ficou)(?: em| de)?|paguei)\s+(.+)$/i);
 if(total){const amount=readKz(total[1]);return amount?{kind:'total',total:amount}:null;}
 const item=text.match(/^adicionar\s+(.+?)\s+(?:a|por)\s+(.+)$/i);
 if(!item)return null;
 const amount=readKz(item[2]);if(!amount)return null;
 const quantity=item[1].match(/^(\d+|um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez)\s+(.+)$/i);
 const q=quantity ? Number(quantity[1]) || numberWords[plain(quantity[1])] : 1;
 if(!q||q>999)return null;
 return {kind:'item',item:{label:(quantity?quantity[2]:item[1]).slice(0,120),quantity:String(q),value:amount,ids:[]}};
}

