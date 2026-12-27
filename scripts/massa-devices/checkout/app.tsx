import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {QRCodeSVG} from 'qrcode.react';
import jsQR from 'jsqr';
import {createClient} from '@supabase/supabase-js';
import {startAuthentication,startRegistration} from '@simplewebauthn/browser';
import {encodeTap,decodeTap} from './format';

const client=createClient('https://bloylbicrdmiuemdodpb.supabase.co',
 'sb_publishable_ZH63n58wk2m92Q9gWvzSYA_Wdgd7bM1',
 {auth:{persistSession:false,detectSessionInUrl:false,autoRefreshToken:true}});
const money=(n:number)=>new Intl.NumberFormat('pt-PT',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100)+' Kz';
type Order={id:string;status:string;balanced:boolean;amount:number;seller_name:string;own:boolean;expires_at:string;destination:string;seller_id:string};
type Wallet={merchant:boolean;user_id:string;purchased:number;earned:number};
async function rpc(name:string,args:Record<string,unknown>={}){
 const {data,error}=await client.rpc(name,args);
 if(error||data===null)throw Error('Operação não confirmada. Consulte a referência e os movimentos.');
 return data;
}
const payment=(p_action:string,p_id?:string)=>rpc('payment_point_action',{p_action,p_id:p_id??null});
async function begin(p_action:string,p_id?:string){
 const v=await rpc('massa_key_start',{p_action,p_id:p_id??null});
 if(location.origin!=='https://'+v.rp||window.top!==window.self)throw Error('Origem de teste não reconhecida.');
 return v;
}
async function verify(challenge:string,response:unknown){
 const {data,error}=await client.functions.invoke('massa-tap-verify',{body:{challenge,response}});
 if(error||data?.verified!==true)throw Error('Chave não confirmada. Consulte o estado antes de repetir.');
}
function Camera({received}:{received:(id:string)=>void}){
 const video=useRef<HTMLVideoElement>(null);const [error,msg]=useState('');
 useEffect(()=>{let running=true,media:MediaStream|undefined,timer:number;
 const stop=()=>media?.getTracks().forEach(t=>t.stop());
 (async()=>{
 try{
  media=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false});
  if(!running||!video.current)return stop();
  const v=video.current;v.srcObject=media;await v.play();
  const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true})!;
  const scan=()=>{
   if(!running)return;
   if(v.videoWidth){
    c.width=Math.min(640,v.videoWidth);c.height=Math.round(c.width*v.videoHeight/v.videoWidth);
    ctx.drawImage(v,0,0,c.width,c.height);
    const q=jsQR(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height);
    if(q){try{const id=decodeTap(q.data);stop();received(id);return}catch{msg('Use o QR de cobrança, não a referência de ensaio.');}}
   }
   timer=window.setTimeout(scan,160);
  };scan();
 }catch{stop();if(running)msg('Câmara indisponível. Permita o acesso ou cole o código do pedido.')}
 })();return()=>{running=false;stop();clearTimeout(timer)};
 },[]);
 return <><video ref={video} muted playsInline/>{error&&<p>{error}</p>}</>;
}
function Checkout(){
 const [stage,set]=useState('login'),[busy,wait]=useState(false),guard=useRef(false),[notice,msg]=useState('');
 const [user,who]=useState(''),[factor,setFactor]=useState(''),[uri,show]=useState('');
 const [wallet,save]=useState<Wallet>(),[order,see]=useState<Order>(),[history,list]=useState<Order[]>([]);
 const [scan,camera]=useState(false),[now,tick]=useState(Date.now()),[value,price]=useState('2500');
 const [uncertain,track]=useState(''),[code,paste]=useState('');
 const alive=useRef(0);
 async function run(fn:()=>Promise<void>){
  if(guard.current)return;guard.current=true;wait(true);msg('');alive.current++;
  try{await fn()}catch(e){msg(e instanceof Error&&e.name==='Error'?e.message:'Operação interrompida. Consulte a referência antes de repetir.')}
  finally{guard.current=false;wait(false)}
 }
 async function load(){
  if(!await rpc('has_wallet_access'))throw Error('Conta sem autorização para o ensaio.');
  const s=await payment('overview'); if(s.mode!=='sandbox'||s.currency!=='AOA'||s.wallet.user_id!==user)throw Error('Carteira indisponível.');
  save(s.wallet);list(s.orders.filter((o:any)=>o.description==='NFC · MASSA/KUMBU · TAP · Simulação'&&!o.payment_provider).slice(0,6));
 }
 async function read(id:string){
  const next:Order=await rpc('massa_tap_receipt',{p_id:id});
  if(next.id!==id||next.amount<1||next.amount>2500000)throw Error('Pedido inválido.');
  see(next);tick(Date.now());paste('');
  if((next.balanced&&(!next.own||next.status==='refunded'))||['cancelled','expired'].includes(next.status))track('');
 }
 useEffect(()=>{
   if(!order||order.status!=='pending'||busy||uncertain)return;
   const v=alive.current;let checking=false;
   const clock=setInterval(()=>tick(Date.now()),400);
   const poll=setInterval(async()=>{
    if(checking)return;checking=true;
    try{const next=await rpc('massa_tap_receipt',{p_id:order.id});
     if(v===alive.current&&next.status!=='pending'){see(next);if(next.balanced)track('');await load();}
    }catch{if(v===alive.current){
       msg('Pedido indisponível. Consulte os movimentos.');
       if(Date.parse(order.expires_at)<=Date.now())see({...order,status:'expired'});
     }}
    finally{checking=false}
   },1800);
   return()=>{clearInterval(clock);clearInterval(poll)};
 },[order,busy,uncertain]);
 async function login(form:FormData){
  if(location.protocol!=='https:'||window.top!==window.self)throw Error('Abra o endereço HTTPS de teste no navegador.');
  const {data,error}=await client.auth.signInWithPassword({email:String(form.get('email')).trim(),password:String(form.get('pass'))});
  if(error||!data.user)throw Error('Confirme os dados da conta de teste.');
  if(!await rpc('has_wallet_access'))throw Error('Acesso de teste não autorizado.');
  who(data.user.id);
  const m=await client.auth.mfa.listFactors();if(m.error)throw Error('Segundo factor indisponível.');
  const existing=m.data.totp.find(f=>f.status==='verified');
  if(existing)setFactor(existing.id);else{
   const entry=await client.auth.mfa.enroll({factorType:'totp',friendlyName:'MASSA TAP '+Date.now()});
   if(entry.error)throw Error('Não foi possível inscrever o segundo factor.');
   setFactor(entry.data.id);show(entry.data.totp.uri);
  }
  set('mfa');
 }
 async function second(form:FormData){
   const r=await client.auth.mfa.challengeAndVerify({factorId:factor,code:String(form.get('otp')).trim()});
   if(r.error)throw Error('Código não confirmado. Verifique a hora do aparelho.');
   show('');set('ready');await ready();
 }
 async function ready(){
  const state=await begin('status');
  if(!state.registered){set('key');return}
  await load();set('home');
  if(location.hash){
    const raw=location.hash.slice(1);
    window.history.replaceState(null,'',location.pathname);
    await read(decodeTap(raw));
  }
 }
 async function register(){
  const state=await begin('register');
  const response=await startRegistration({optionsJSON:{
   challenge:state.challenge,rp:{id:state.rp,name:'MASSA TAP · Teste'},
   user:{id:btoa(user),name:'Teste '+user.slice(-6),displayName:'Carteira · '+user.slice(-6)},
   pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],
   authenticatorSelection:{userVerification:'required'},attestation:'none',timeout:80000}});
  await verify(state.challenge,response);await ready();
 }
 async function issue(){
  if(!/^\d{1,5}([.,]\d{1,2})?$/.test(value))throw Error('Valor inválido.');
  const cents=Math.round(Number(value.replace(',','.'))*100);
  if(cents<1||cents>2500000)throw Error('Escolha um valor até 25.000 Kz.');
  const ref=await rpc('massa_tap',{op:'issue',cents,peer:null});await read(ref);await load();
 }
 async function debit(o:Order){
  const act=o.own?'refund':'pay';
  const state=await begin(act,o.id);
  const op=state.operation;
  if(!op||op.action!==act||op.id!==o.id||op.destination!==o.destination||op.amount!==o.amount||op.currency!=='AOA'||
   !state.credential||Date.parse(state.expires_at)<=Date.now())throw Error('Verifique novamente o pedido.');
  const response=await startAuthentication({optionsJSON:{challenge:state.challenge,rpId:state.rp,
    allowCredentials:[{type:'public-key',id:state.credential}],userVerification:'required',timeout:Math.max(1,Date.parse(state.expires_at)-Date.now())}});
  await verify(state.challenge,response);
  track(o.id);
  try{await payment(act,o.id)}finally{await read(o.id);await load()}
 }
 async function resolve(){
  if(!order||!uncertain)return;
  const s=await payment('overview');
  const own=s.orders.find((o:Order)=>o.id===order.id);
  if(own)await read(order.id);
  if(!own&&!order.own&&Date.parse(order.expires_at)+5000<Date.now()&&!s.entries.some((e:{reference:string})=>e.reference===order.id)){
    msg('Sem lançamento no resumo. Confirme os movimentos antes de repetir.');see(undefined);track('');
  }
  await load();
 }
 const seconds=order?Math.max(0,Math.ceil((Date.parse(order.expires_at)-now)/1000)):0;
 return <><output aria-live="polite">{busy?'A verificar…':notice}</output>
 {stage==='login'&&<section><h2>Entrar na carteira de teste</h2><p>Use apenas uma conta autorizada do piloto MASSA.</p><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run(()=>login(f))}}>
 <label>Email de teste<input type="email" name="email" required autoComplete="off"/></label><label>Palavra-passe de teste<input type="password" name="pass" required autoComplete="off"/></label><button disabled={busy}>Continuar</button></form></section>}
 {stage==='mfa'&&<section><h2>Confirmar a sessão</h2>{uri&&<><p>Adicione esta conta ao autenticador. Não partilhe nem guarde uma captura deste QR.</p><QRCodeSVG value={uri} size={220} includeMargin/><details><summary>Introdução manual</summary>{new URL(uri).searchParams.get('secret')}</details></>}
 <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run(()=>second(f))}}><label>Código do autenticador<input name="otp" required inputMode="numeric" maxLength={6} autoComplete="one-time-code"/></label><button disabled={busy}>Confirmar sessão</button></form></section>}
 {stage==='ready'&&<button disabled={busy} onClick={()=>run(ready)}>Verificar carteira</button>}
 {stage==='key'&&<section><h2>Proteger a carteira</h2><p>Registe a chave antes de criar o primeiro pedido. Confirme no próprio aparelho.</p><button disabled={busy} onClick={()=>run(register)}>Registar chave de teste</button></section>}
 {stage==='home'&&wallet&&<><section><small>{wallet.merchant?'COMERCIANTE':'CLIENTE'}　·　…{user.slice(-6)}</small><div id="cash">{money(wallet.purchased+wallet.earned)}</div>
 {!order&&!uncertain&&<>{wallet.merchant?<><label>Valor em Kz<input inputMode="decimal" value={value} onChange={e=>price(e.target.value)}/></label><button disabled={busy} onClick={()=>run(issue)}>Gerar QR de cobrança · 30 s</button></>:<>
 <button disabled={busy} onClick={()=>camera(!scan)}>{scan?'Parar câmara':'Ler cobrança por QR'}</button>
 {scan&&<Camera received={id=>{camera(false);void run(()=>read(id))}}/>}
 <details><summary>Introduzir código do pedido</summary><input value={code} onChange={e=>paste(e.target.value)}/><button disabled={busy} onClick={()=>{camera(false);void run(()=>read(decodeTap(code)))}}>Consultar pedido</button></details></>}</>}
 </section>
 {order&&<section><h2>{money(order.amount)} · teste</h2><p>{order.seller_name} · …{order.seller_id.slice(-6)}</p><small>Pedido {order.id.slice(0,8)}</small>
 {order.status==='pending'&&seconds>0&&!uncertain&&<>{order.own?<><QRCodeSVG includeMargin size={230} value={encodeTap(order.id)}/><details><summary>Código do pedido</summary>{encodeTap(order.id)}</details><button className="alt" disabled={busy} onClick={()=>run(async()=>{await payment('cancel',order.id);await read(order.id)})}>Cancelar cobrança</button></>:<><p>Verifique o comerciante e o valor. A leitura ainda não debitou a carteira.</p><button disabled={busy||wallet.purchased+wallet.earned<order.amount} onClick={()=>run(()=>debit(order))}>Autorizar {money(order.amount)} com a chave</button></>}</>}
 <div id="state">{order.balanced&&order.status==='paid'?'Pago · movimentos reconciliados':order.balanced&&order.status==='refunded'?'Reembolsado · movimentos reconciliados':order.status==='cancelled'?'Pedido cancelado':order.status==='expired'||(order.status==='pending'&&seconds===0)?'Prazo terminado · consulte os movimentos':order.status==='pending'?'Pendente · '+seconds+' s':'Verificar movimentos'}</div>
 {order.own&&order.balanced&&order.status==='paid'&&!uncertain&&<button disabled={busy} onClick={()=>run(()=>debit(order))}>Devolver {money(order.amount)} a …{order.destination.slice(-6)} com a chave</button>}
 <button className="alt" disabled={busy} onClick={()=>run(async()=>{if(uncertain)return resolve();await load();await read(order.id)})}>Actualizar estado e saldo</button>
 {!uncertain&&<button className="alt" disabled={busy} onClick={()=>{alive.current++;see(undefined);void run(load)}}>Voltar à carteira</button>}</section>}
 {uncertain&&<p>Resultado por confirmar. Consulte o mesmo pedido antes de repetir.</p>}
 {!order&&!scan&&<section><h2>Últimos pedidos</h2>{history.map(o=><button key={o.id} disabled={busy} className="alt" onClick={()=>run(()=>read(o.id))}>{o.id.slice(0,8)} · {money(o.amount)}</button>)}<button disabled={busy} onClick={()=>run(load)}>Actualizar carteira</button></section>}</>}
 {stage!=='login'&&<button className="alt" disabled={busy} onClick={()=>run(async()=>{await client.auth.signOut({scope:'local'});location.reload()})}>Terminar sessão</button>}
 <p><small>Sem dinheiro real. Não entregue mercadorias. A sessão fica apenas na memória deste navegador.</small></p></>;
}
createRoot(document.getElementById('root')!).render(<Checkout/>);
