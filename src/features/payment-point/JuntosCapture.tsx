import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { receiptDraft, voiceCommand, type VoiceCommand } from './juntos-capture';
import { AmountInput } from './AmountInput';
import type { Item } from './juntos';

type Speech = {lang:string;continuous:boolean;interimResults:boolean;start:()=>void;stop:()=>void;abort:()=>void;
 onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;onerror:(()=>void)|null;onend:(()=>void)|null};
type SpeechWindow = Window & {SpeechRecognition?:new()=>Speech;webkitSpeechRecognition?:new()=>Speech};

export function JuntosCapture({onReceipt,onCommand}:{onReceipt:(items:Item[],total?:string)=>void;onCommand:(c:VoiceCommand)=>void}){
 const [raw,setRaw]=useState(''),[rows,setRows]=useState<Item[]>([]),[total,setTotal]=useState('');
 const [unread,setUnread]=useState<string[]>([]),[voice,setVoice]=useState(''),[status,setStatus]=useState('');
 const [busy,setBusy]=useState(false),[listening,setListening]=useState(false);
 const speech=useRef<Speech|null>(null),worker=useRef<{terminate:()=>Promise<unknown>}|null>(null);
 const alive=useRef(true),generation=useRef(0),lock=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;generation.current++;speech.current?.abort();void worker.current?.terminate();};},[]);
 function analyse(){const draft=receiptDraft(raw);setRows(draft.items);setTotal(draft.total||'');setUnread(draft.unread);}
 async function photo(file:File){
   if(lock.current)return;
   if(!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)||file.size>12*1024*1024){setStatus('Escolhe uma imagem até 12 MB.');return;}
   lock.current=true;setBusy(true);setStatus('A preparar imagem…');const run=++generation.current;
   let url='';let w:Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>>|null=null;
   try{
     url=URL.createObjectURL(file);
     const img=new Image();img.src=url;await img.decode();
     if(img.width*img.height>40000000)throw Error('large');
     const scale=Math.min(1,2200/Math.max(img.width,img.height));
     const canvas=document.createElement('canvas');canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);
     const ctx=canvas.getContext('2d');if(!ctx)throw Error('canvas');
     ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
     const {createWorker}=await import('tesseract.js');
     w=await createWorker('por+eng',1,{logger:m=>{if(alive.current&&run===generation.current)setStatus('A ler factura · '+Math.round(m.progress*100)+'%');}});
     worker.current=w;
     if(!alive.current||run!==generation.current)return;
     const result=await w.recognize(canvas.toDataURL('image/png'));
     if(alive.current&&run===generation.current){
       setRaw(result.data.text);const draft=receiptDraft(result.data.text);setRows(draft.items);setTotal(draft.total||'');setUnread(draft.unread);
       setStatus('Leitura concluída. Confere os produtos, o total e as linhas não reconhecidas.');
     }
   }catch{if(alive.current)setStatus('Não foi possível ler a imagem. Experimenta uma fotografia nítida em JPG ou introduz o texto.');}
   finally{if(url)URL.revokeObjectURL(url);try{await w?.terminate();}catch{}worker.current=null;lock.current=false;if(alive.current)setBusy(false);}
 }
 function record(){
   const Constructor=(window as SpeechWindow).SpeechRecognition||(window as SpeechWindow).webkitSpeechRecognition;
   if(!Constructor){setStatus('Voz indisponível neste navegador. Usa o ditado do teclado no campo abaixo.');return;}
   try{
     const s=new Constructor();speech.current=s;s.lang='pt-PT';s.continuous=false;s.interimResults=false;
     s.onresult=e=>{if(alive.current)setVoice(Array.from(e.results).map(x=>x[0].transcript).join(' '));};
     s.onerror=()=>{if(alive.current){setListening(false);setStatus('Não foi possível reconhecer a voz. Verifica a permissão do microfone ou usa o teclado.');}};
     s.onend=()=>{if(alive.current)setListening(false);};s.start();setListening(true);setStatus('');
   }catch{setStatus('Reconhecimento de voz indisponível. Usa o ditado do teclado.');}
 }
 const command=voiceCommand(voice);
 return <details className="rounded-2xl border p-4 space-y-3">
  <summary className="cursor-pointer font-semibold">Fotografia ou voz</summary>
  <p className="text-sm">A fotografia é lida no dispositivo. O primeiro uso descarrega o leitor e precisa de internet. Confere os resultados antes de adicionar.</p>
  <label className="block">Fotografar factura<input className="block w-full" type="file" accept="image/*" capture="environment" disabled={busy} onChange={e=>{if(e.target.files?.[0])void photo(e.target.files[0]);e.target.value='';}}/></label>
  <label className="block">Escolher imagem<input className="block w-full" type="file" accept="image/*" disabled={busy} onChange={e=>{if(e.target.files?.[0])void photo(e.target.files[0]);e.target.value='';}}/></label>
  <Textarea aria-label="Texto da factura" maxLength={20000} value={raw} onChange={e=>setRaw(e.target.value)}/>
  <Button variant="outline" disabled={busy||!raw.trim()} onClick={analyse}>Rever leitura</Button>
  {rows.map((row,i)=><div key={i} className="space-y-2 border-t pt-2">
    <Input aria-label={'Produto lido '+(i+1)} value={row.label} onChange={e=>setRows(rows.map((r,j)=>i===j?{...r,label:e.target.value}:r))}/>
    <AmountInput aria-label={'Valor lido '+(i+1)} value={row.value} onValueChange={value=>setRows(rows.map((r,j)=>i===j?{...r,value}:r))}/>
    <Button variant="ghost" onClick={()=>setRows(rows.filter((_,j)=>i!==j))}>Retirar linha</Button>
  </div>)}
  {rows.length>0&&<>
    <label>Total lido (opcional)<AmountInput value={total} onValueChange={setTotal}/></label>
    <p className="text-sm">Cada linha usa o valor total impresso. Revê quantidades e descontos. Os produtos serão acrescentados e os consumidores escolhidos depois.</p>
    <Button disabled={busy||rows.some(r=>!r.label.trim()||!r.value)} onClick={()=>{onReceipt(rows,total||undefined);setRows([]);setStatus('Produtos adicionados ao rascunho.');}}>Adicionar produtos revistos</Button>
  </>}
  {!!unread.length&&<details><summary>Linhas por rever ({unread.length})</summary><pre className="whitespace-pre-wrap break-words text-xs">{unread.join('\n')}</pre></details>}
  <hr/><p className="text-sm">A voz usa o serviço do navegador e pode enviar áudio ao fornecedor. Só começa ao tocar em Ditar.</p>
  <Button variant="outline" disabled={busy} onClick={()=>listening?speech.current?.stop():record()}>{listening?'Parar':'Ditar instrução'}</Button>
  <Textarea aria-label="Instrução por voz ou texto" value={voice} maxLength={500} onChange={e=>setVoice(e.target.value)} placeholder="Adicionar três águas a 2500 kwanzas"/>
  <p className="text-xs">Exemplos — «Total cinquenta mil», «Título Jantar», «Dividir igualmente» ou «Adicionar três águas a 2500 kwanzas».</p>
  {command&&<p className="text-sm">Proposta · {command.kind==='item'?command.item.quantity+' × '+command.item.label+' · '+command.item.value+' Kz cada':command.kind==='title'?command.title:command.kind==='total'?command.total+' Kz':'Divisão igual'}</p>}
  <Button disabled={!command||listening||busy} onClick={()=>{if(command){onCommand(command);setVoice('');setStatus('Instrução aplicada ao rascunho.');}}}>Aplicar instrução</Button>
  {!command&&voice&&<p>Não reconheci a instrução. Ajusta o texto usando um dos exemplos.</p>}
  <p role="status">{status}</p>
 </details>;
}

