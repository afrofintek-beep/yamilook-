import {createClient} from 'npm:@supabase/supabase-js@2'
const origin=Deno.env.get('NATIVE_EVENT_ORIGIN')
const headers={'Access-Control-Allow-Origin':origin||'null','Access-Control-Allow-Headers':'apikey, authorization, content-type, x-client-info','Cache-Control':'no-store'}
const denied=()=>Response.json({error:'Convite indisponível'},{status:403,headers})
Deno.serve(async req=>{
 const url=Deno.env.get('SUPABASE_URL')!
 if(!origin||req.headers.get('origin')!==origin||url!==Deno.env.get('NATIVE_EVENT_ISOLATED_URL')||
 ['rfayqekonkovfbkwjjum','dvagmwmmuvheexhgtbys'].includes(new URL(url).hostname.split('.')[0]))return denied()
 if(req.method==='OPTIONS')return new Response(null,{headers})
 if(req.method!=='POST')return denied()
 const db=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}})
 let cleanup=''
 try{
  const {ticket,name}=await req.json()
  if(typeof ticket!=='string'||ticket!==Deno.env.get('NATIVE_EVENT_TICKET')||typeof name!=='string'||!name.trim()||name.length>32)return denied()
  const check=await db.rpc('native_available',{ticket_id:ticket})
  if(check.error||check.data!==true)return denied()
  const email=crypto.randomUUID()+'@guest.invalid'
  const result=await db.auth.admin.createUser({email,email_confirm:true,app_metadata:{native_guest:true}})
  if(result.error||!result.data.user)return denied()
  cleanup=result.data.user.id
  const link=await db.auth.admin.generateLink({type:'magiclink',email})
  if(link.error||!link.data.properties.hashed_token)return denied()
  const joined=await db.rpc('native_admit',{ticket_id:ticket,person_id:cleanup,alias_name:name.trim()})
  if(joined.error)return denied()
  cleanup=''
  return Response.json({hash:link.data.properties.hashed_token},{headers})
 }catch{return denied()}
 finally{if(cleanup)await db.auth.admin.deleteUser(cleanup)}
})
