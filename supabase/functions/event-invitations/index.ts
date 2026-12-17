// Authenticated organiser endpoint. Only the isolated project receives event RPCs.
import {createClient} from 'npm:@supabase/supabase-js@2.90.1';
const env=(k:string)=>Deno.env.get(k)||'';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Cache-Control':'no-store'};
const deny=()=>Response.json({error:'event_unavailable'},{status:403,headers});
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response(null,{headers});
  if(req.method!=='POST')return deny();
  try{
    const auth=env('SUPABASE_URL');
    const db=env('NATIVE_EVENT_ISOLATED_URL');
    const origin=env('NATIVE_EVENT_ORIGIN');
    if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(db)||new URL(auth).origin===db||
       /rfayqekonkovfbkwjjum|dvagmwmmuvheexhgtbys/.test(db)||
       new URL(origin).origin!==origin||!origin.startsWith('https://'))return deny();
    const jwt=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
    if(!jwt)return deny();
    const client=createClient(auth,env('SUPABASE_ANON_KEY'));
    const {data:{user},error}=await client.auth.getUser(jwt);
    if(error||!user||user.id!==env('NATIVE_EVENT_ORGANISER_ID'))return deny();
    const {action}=await req.json();
    if(!['status','issue','close'].includes(action))return deny();
    const isolated=createClient(db,env('NATIVE_EVENT_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});
    const result=await isolated.rpc('native_manage',{operation:action});
    if(result.error||!result.data)return deny();
    const {ticket,...state}=result.data;
    return Response.json({...state,...(ticket&&state.status==='open'?{url:origin+'/evento#'+ticket}:{})},{headers});
  }catch{return deny()}
});
