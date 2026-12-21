import {createClient} from 'npm:@supabase/supabase-js@2.90.1';
import {SignJWT,importPKCS8} from 'npm:jose@5.9.6';
const headers={'Access-Control-Allow-Origin':'https://www.yamilook.com','Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const env=(k:string)=>Deno.env.get(k) || '';
const note='Há novidades na YAMILOOK. Abre as Notificações para consultar a actualização e gerir os teus avisos.';
const link='https://www.yamilook.com/notifications';
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers});
 const reply=(status:number,more=false)=>Response.json({more},{status,headers});
 if(req.method!=='POST')return reply(405);
 const auth=req.headers.get('Authorization')||'';
 const client=createClient(env('SUPABASE_URL'),env('SUPABASE_ANON_KEY'),{global:{headers:{Authorization:auth}}});
 const {data:{user}}=await client.auth.getUser(auth.replace(/^Bearer /i,''));
 if(!user)return reply(401);
 const {campaign}=await req.json().catch(()=>({}));
 if(typeof campaign!=='string'||!/^[a-f0-9-]{36}$/.test(campaign))return reply(400);
 const check=await client.rpc('yl_admin',{op:'list'});
 if(check.error)return reply(403);
 const svc=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'));
 const args={actor:user.id,campaign};
 for(let i=0;i<5;i++){
 const {data:d,error}=await svc.rpc('yl_dispatch',args);
 if(error)return reply(503);
 if(!d)return reply(200);
 let mail_result='failed',push_result='failed';
 if(d.email&&env('RESEND_API_KEY')&&env('YAMILOOK_INVITE_EMAIL_FROM')){
 try{
 const res=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env('RESEND_API_KEY'),'Content-Type':'application/json','Idempotency-Key':campaign+'-'+d.uid},body:JSON.stringify({from:env('YAMILOOK_INVITE_EMAIL_FROM'),to:[d.email],subject:'Novidades da YAMILOOK',text:note+' '+link}),signal:AbortSignal.timeout(5000)});
 if(res.ok)mail_result='accepted';
 }catch{}
 await new Promise(resolve=>setTimeout(resolve,650));
 }
 if(d.token&&/^[a-f0-9]{64,200}$/.test(d.token)){
 try{
 const key=await importPKCS8(env('APNS_PRIVATE_KEY').replace(/\\n/g,'\n'),'ES256');
 const jwt=await new SignJWT({}).setProtectedHeader({alg:'ES256',kid:env('APNS_KEY_ID')}).setIssuer(env('APNS_TEAM_ID')).setIssuedAt().sign(key);
 const res=await fetch('https://api.push.apple.com/3/device/'+d.token,{method:'POST',headers:{authorization:'bearer '+jwt,'apns-topic':'com.yamilook.app','apns-push-type':'alert','apns-collapse-id':campaign,'apns-expiration':'0','content-type':'application/json'},body:JSON.stringify({aps:{alert:{title:'YAMILOOK',body:note}},type:'release'}),signal:AbortSignal.timeout(5000)});
 if(res.ok)push_result='accepted';
 }catch{}
 }
 const done=await svc.rpc('yl_dispatch',{...args,recipient:d.uid,mail_result,push_result});
 if(done.error)return reply(503);
 }
 return reply(200,true);
});