import { useState,useEffect,lazy,Suspense } from 'react'
import { BrowserRouter,Routes,Route,Link,Navigate,useParams } from 'react-router-dom'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/hooks/useAuth'
import { ActiveCallProvider } from '@/components/calls/ActiveCallProvider'
const Feed=lazy(()=>import('@/pages/Feed'))
const Chat=lazy(()=>import('@/pages/Chat'))
const Room=lazy(()=>import('@/features/mokubico/routes/MokubicoConversa'))
const Addresses=lazy(()=>import('@/features/afroloc-experience/AfrolocExperience'))
function EventChat({id}:{id:string}){return useParams().conversationId===id?<Chat/>:<Navigate to="/evento" replace/>}
type Access={room:string;chat:string;expires:string}
export default function GuestRoot(){
 const {user,loading}=useAuth()
 const [access,set]=useState<Access|null>(null)
 const [error,fail]=useState('')
 const [busy,wait]=useState(false)
 useEffect(()=>{
   if(!user)return
   let live=true
   let timer:number
   async function check(){
    const {data,error}=await supabase.rpc('native_access' as never)
    if(!live)return
    const grant=data as unknown as Access
    if(error||!grant?.room||!grant.chat||!(Date.parse(grant.expires)>Date.now())){
      set(null);fail('Acesso indisponível ou encerrado.');return
    }
    set(grant)
    timer=window.setTimeout(check,Math.min(5000,Date.parse(grant.expires)-Date.now()))
   }
   void check()
   return ()=>{live=false;clearTimeout(timer);set(null)}
 },[user?.id])
 if(loading)return <p>A ligar…</p>
 if(!user)return <form className="mx-auto max-w-sm p-6 space-y-4" onSubmit={async e=>{
   e.preventDefault()
   if(busy)return
   const ticket=location.hash.slice(1)
   // A permanent /convite-confianca or /register link never goes to native-entry.
   if(location.pathname!=='/evento'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(ticket)){
     fail('Abra o convite de confiança no endereço original da YAMILOOK.');return
   }
   wait(true)
   try{
    const name=new FormData(e.currentTarget).get('name')
    const {data,error}=await supabase.functions.invoke('native-entry',{body:{name,ticket}})
    if(error||!data?.hash)throw Error()
    const result=await supabase.auth.verifyOtp({type:'magiclink',token_hash:data.hash})
    if(result.error)throw result.error
    history.replaceState(null,'','/evento')
   }catch{fail('Não foi possível entrar. Confirme o convite e a alcunha.')}
   finally{wait(false)}
 }}>
 <h1>AFROFINTEK LIVE</h1><input name="name" required maxLength={32} placeholder="Alcunha"/>
 <button disabled={busy}>Entrar</button><p role="alert">{error}</p></form>
 if(user.app_metadata.native_guest!==true||!access)return <p>{error||'A validar o convite…'}</p>
 return <BrowserRouter><Suspense fallback={<p>A abrir…</p>}><ActiveCallProvider>
 <Routes>
 <Route path="/evento" element={<nav className="grid gap-5 p-6"><h1>AFROFINTEK LIVE</h1>
 <Link to="/feed">YAMILOOK</Link><Link to={'/chat/'+access.chat}>KOSOLOLA</Link>
 <Link to={'/mokubico/conversa/'+access.room}>MOKUBICO</Link>
 <Link to="/afroloc/enderecos">AFROLOC</Link></nav>}/>
 <Route path="/feed" element={<Feed/>}/>
 <Route path="/chat/:conversationId" element={<EventChat id={access.chat}/>}/> 
 <Route path={'/mokubico/conversa/'+access.room} element={<Room id={access.room} minimized={false} acceptedSalaInvite onPin={()=>{}}/>}/>
 <Route path="/afroloc/enderecos" element={<Addresses/>}/>
 <Route path="*" element={<Navigate to="/evento" replace/>}/>
 </Routes>
 <Link className="fixed right-3 top-1/2 z-[9999] rounded-full bg-teal-800 p-2 text-white" to="/evento">Menu</Link>
 </ActiveCallProvider></Suspense></BrowserRouter>
}
