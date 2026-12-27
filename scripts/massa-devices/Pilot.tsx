import React,{useRef,useState,useEffect} from 'react';
import {registerPlugin,Capacitor} from '@capacitor/core';
import {QRCodeSVG} from 'qrcode.react';
import jsQR from 'jsqr';

const tap=registerPlugin<{start(opts:{order?:string}):Promise<{id:string}>;stop():Promise<void>}>('MassaTap');
const android=Capacitor.getPlatform()==='android';
const format=/^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export default function Pilot({children}:{children:React.ReactNode}) {
 const [open,setOpen]=useState(false), [id,setId]=useState(''), [notice,msg]=useState(''), [camera,show]=useState(false);
 const [left,time]=useState(0);
 const video=useRef<HTMLVideoElement>(null), seq=useRef(0), stream=useRef<MediaStream|null>(null);
 function stop(){
  seq.current++;
  if(android) void tap.stop().catch(()=>{});
  stream.current?.getTracks().forEach(t=>t.stop()); stream.current=null;
  show(false);time(0);
 }
 useEffect(()=>()=>stop(),[]);
 useEffect(()=>{
  if(!left) return;
  const timer=setTimeout(()=>{if(left>1)time(left-1);else{stop();setId('');msg('Tempo esgotado. Gere outra referência.');}},1000);
  return ()=>clearTimeout(timer);
 },[left]);
 async function start(kind:string){
  stop();setId('');time(30);
  const n=seq.current;
  function received(value:string){
   if(n!==seq.current || !format.test(value))return;
   stop();setId(value);msg('Leitura concluída. Compare o código com o outro ecrã. Não houve débito.');
  }
  try {
   if(kind==='send'){
    const value=crypto.randomUUID().replace(/^(.{14})./,(_,prefix)=>prefix+'8');
    setId(value);msg(android?'Aproxime os aparelhos ou mostre o QR.':'Apresente o QR.');
    if(android)await tap.start({order:value});
   }else if(kind==='read'){
    msg('Aproxime a traseira dos dois Android desbloqueados.');
    const result=await tap.start({});
    if(n!==seq.current)return;
    if(!format.test(result.id))throw Error();
    received(result.id);
   }else{
    show(true);msg('Aponte a câmara ao QR de ensaio.');
    const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false});
    if(n!==seq.current){s.getTracks().forEach(t=>t.stop());return;}
    stream.current=s;
    const v=video.current!;
    v.srcObject=s;await v.play();
    const c=document.createElement('canvas');const ctx=c.getContext('2d')!;
    function scan(){
     if(n!==seq.current)return;
     if(v.videoWidth){
      c.width=480;c.height=Math.round(480*v.videoHeight/v.videoWidth);
      ctx.drawImage(v,0,0,c.width,c.height);
      const q=jsQR(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height);
      if(q && format.test(q.data)){received(q.data);return;}
     }
     setTimeout(scan,180);
    }
    scan();
   }
  }catch{
   if(n!==seq.current)return;
   if(kind==='send')msg('NFC indisponível. Mostre o QR.');
   else{stop();msg('Leitura indisponível. Confirme as permissões e tente novamente.');}
  }
 }
 if(open)return <>{children}</>;
 return <main className="h-full overflow-auto bg-[#062e31] text-white" style={{paddingTop:'max(28px, env(safe-area-inset-top))'}}>
 <section className="max-w-md mx-auto p-6 space-y-5">
 <p className="text-xs tracking-widest text-teal-200">KOSOLOLA　 /　 PILOTO</p>
 <h1 className="font-bold text-4xl">MASSA TAP</h1>
 <p>Teste de proximidade entre dois telemóveis. Sem dinheiro e sem acesso à carteira.</p>
 {id && <div className="bg-white rounded-2xl text-center text-[#062e31] p-4">
 {left>0 && <QRCodeSVG className="mx-auto" value={id} size={172} includeMargin/>}
 <strong className="text-3xl tracking-widest">{id.slice(0,8).toUpperCase()}</strong></div>}
 <video muted playsInline ref={video} className={camera?'w-full max-h-56 rounded-xl':'hidden'}/>
 <p role="status" className="text-teal-200">{notice} {left>0 && left+' s'}</p>
 {left>0?<button className="w-full rounded-xl p-4 border" onClick={()=>{stop();setId('');msg('');}}>Cancelar</button>:<>
 <button onClick={()=>start('send')} className="w-full rounded-xl p-4 bg-teal-200 text-[#062e31] font-bold">Gerar referência de teste</button>
 {android && <button onClick={()=>start('read')} className="w-full rounded-xl p-4 border">Ler por NFC</button>}
 <button onClick={()=>start('qr')} className="w-full rounded-xl p-4 border">Ler por QR</button>
 <div className="border-t border-white/20 pt-4 text-sm">A carteira exige uma conta de teste autorizada. Não utilize as credenciais de produção.</div>
 <button onClick={()=>{stop();setOpen(true)}} className="font-bold text-teal-200">Abrir KOSOLOLA de teste →</button></>}
 </section></main>;
}
