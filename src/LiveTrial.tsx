import React,{useEffect,useState} from 'react'
import {QRCodeSVG} from 'qrcode.react'
import {supabase} from '@/integrations/supabase/client'

const channels=['YAMILOOK','MOKUBICO','AFROLOC','KOSOLOLA']
const prompts=['Publicar no mural','Propor um tema para a sala','Descrever um local fictício','Enviar mensagem ao grupo']
async function request(op:string,key_id:string|null,value_text='',room='',seats=50){
 const {data,error}=await (supabase.rpc as any)('event_trial',{op,key_id,value_text,room,seats})
 if(error) throw Error(error.message)
 return data
}
const style=`
.trial{font:16px system-ui;color:#132b39;background:#f4f8f7;margin:1rem auto;padding:20px;max-width:540px;border-radius:22px;overflow-wrap:anywhere}
.trial *{box-sizing:border-box}
.trial h2{font-size:26px;font-weight:750;margin:12px 0}
.trial small{font-weight:700;color:#00695e;letter-spacing:1px}
.trial button,.trial input{font:inherit;border:1px solid #b7ceca;border-radius:12px;padding:12px;background:white;color:#143d42;width:100%;margin:5px 0}
.trial button{cursor:pointer;font-weight:650;font-size:14px}
.trial button.active{background:#00665d;color:white}
.trial nav{display:grid;grid-template-columns:1fr 1fr;gap:4px}
.trial article{background:white;padding:14px;margin:8px 0;border-radius:12px}
.trial p{margin:12px 0;line-height:1.45}
.trial svg{display:block;margin:auto;max-width:100%;height:auto}
`
export default function LiveTrial({host=false}:{host?:boolean}){
 const invite=location.hash.slice(1)
 const storage=host?'trial-host':'trial-'+invite
 const [key,setKey]=useState(()=>sessionStorage.getItem(storage))
 const [info,show]=useState<any>(null)
 const [msg,error]=useState('')
 const [tab,select]=useState(0)
 const [busy,wait]=useState(false)
 const room=channels[tab]
 const link=location.origin+'/evento-live#'+key
 function save(k:string|null){
   if(k)sessionStorage.setItem(storage,k)
   else sessionStorage.removeItem(storage)
   setKey(k);show(null)
 }
 useEffect(()=>{
   if(!key)return
   let gone=false
   async function refresh(){
     try{
       const state=await request(host?'status':'read',key,'',room)
       if(!gone)show(state)
     }catch(e){
       if(!gone && String(e).includes('no rows')){save(null);error('Sessão encerrada.')}
       else if(!gone)error('Ligação indisponível. A tentar novamente…')
     }
   }
   refresh()
   const timer=setInterval(refresh,5000)
   return ()=>{gone=true;clearInterval(timer)}
 },[key,room,host])
 async function submit(ev:React.FormEvent<HTMLFormElement>){
   ev.preventDefault()
   if(busy)return
   const form=ev.currentTarget
   const data=new FormData(form)
   const value=String(data.get('text')).trim()
   if(!value)return
   wait(true);error('')
   try{
     if(!key)save(await request(host?'create':'join',host?null:invite,value,'',Number(data.get('seats')||50)))
     else {show(await request('post',key,value,room));form.reset()}
   }catch(e){
     error(/full/.test(String(e))?'Lotação atingida.':/duplicate/.test(String(e))?'Escolha outra alcunha.':/slow/.test(String(e))?'Aguarde um segundo.':'Operação indisponível. Verifique o convite ou a ligação.')
   }finally{wait(false)}
 }
 return <section className="trial"><style>{style}</style>
 <small>AFROFINTEK · LIVE / ENSAIO</small>
 <h2>{info?.title||(host?'Criar evento':'Entrar no evento')}</h2>
 {!key?<form onSubmit={submit}>
 <p>{host?'QR válido por 30 minutos. A sessão termina 24 horas após a criação.':'Use uma alcunha. Todos os participantes do evento podem ler o que partilhar.'}</p>
 <input required name="text" maxLength={host?80:32} placeholder={host?'Nome do evento':'Alcunha'}/>
 {host&&<label>Lugares<input type="number" name="seats" min={1} max={500} defaultValue={50} required/></label>}
 <button disabled={busy} className="active">{host?'Gerar QR':'Entrar'}</button></form>:
 !info?<p>A ligar…</p>:host?<>
 <p>{info.count} de {info.capacity} participantes</p>
 {info.open&&info.active?<><QRCodeSVG value={link} size={320} marginSize={4}/><a href={link} target="_blank" rel="noopener">Abrir como convidado</a></>:<p>Entradas encerradas</p>}
 <button onClick={async()=>{if(confirm('Encerrar e apagar os dados do evento?'))try{await request('close',key);save(null)}catch{error('Não foi possível encerrar.')}}}>Encerrar evento</button></>:<>
 <p>Olá, {info.name}. Este espaço é partilhado pelo grupo.</p>
 <nav>{channels.map((name,i)=><button key={name} disabled={busy} className={tab===i?'active':''} onClick={()=>{if(tab!==i){show(null);select(i);error('')}}}>{name}</button>)}</nav>
 <p>{prompts[tab]}</p>
 {tab===1&&<p>Sala de texto experimental, sem áudio ou vídeo.</p>}
 {tab===2&&<p>O QR contém apenas a descrição. Use dados fictícios.</p>}
 <form onSubmit={submit}><input required maxLength={350} name="text" placeholder={prompts[tab]}/><button disabled={busy} className="active">Partilhar</button></form>
 {[...info.items].reverse().map(item=><article key={item.id}><b>{item.nickname}</b><p>{item.body}</p>{tab===2&&<QRCodeSVG size={180} marginSize={4} value={'Local experimental · '+item.body}/>}</article>)}
 </>}
 {msg&&<p role="alert">{msg}</p>}
 </section>
}
