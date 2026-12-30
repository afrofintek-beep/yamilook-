// Local-only A/V rehearsal. Real production projection UI, LiveKit SDK,
// audio/video tracks, browser and SFU. Auth and the two room listings are
// fixture data. Run the separate SQL admission tests before this script.
import assert from 'node:assert/strict';
import { createHmac,randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';

const groups=[{id:randomUUID(),code:'SALA-A',guests:5},{id:randomUUID(),code:'SALA-B',guests:1}];
const media=groups.map(x=>'mok-'+x.id+'-1000');
const endpoint='ws://127.0.0.1:7880';
function testToken(room,sub,publish) {
  // Standard loopback --dev credentials, no deployment secrets.
  assert(media.includes(room));
  const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
  const time=Math.floor(Date.now()/1000);
  const content=encode({alg:'HS256',typ:'JWT'})+'.'+encode({
    iss:'devkey',sub,name:sub,nbf:time-10,exp:time+420,
    video:{room,roomJoin:true,canPublish:publish,canSubscribe:!publish,canPublishData:false}
  });
  return content+'.'+createHmac('sha256','secret').update(content).digest('base64url');
}

const app=await build({
  stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {Room,RemoteAudioTrack,Track} from 'livekit-client';
    import Projection from './src/features/mokubico/components/ReveillonProjection';
    const audio=new AudioContext({sampleRate:48000});
    const signals=[];
    const attach=RemoteAudioTrack.prototype.attach;
    RemoteAudioTrack.prototype.attach=function(...args){
      const el=attach.apply(this,args);
      const meter=audio.createAnalyser();
      meter.fftSize=4096;
      const stream=audio.createMediaStreamSource(new MediaStream([this.mediaStreamTrack]));
      stream.connect(meter);
      signals.push({el,meter,stream,track:this.mediaStreamTrack});
      return el;
    };
    window.levels=()=>{
      return signals.filter(s=>s.track.readyState==='live' && !s.track.muted && !s.el.paused && !s.el.muted && s.el.srcObject).map(({meter})=>{
        const bins=new Float32Array(meter.frequencyBinCount);
        meter.getFloatFrequencyData(bins);
        const peak=Math.max(...bins);
        return peak < -65?0:Math.round(bins.indexOf(peak)*audio.sampleRate/meter.fftSize);
      }).sort((a,b)=>a-b);
    };
    window.startSource=async({url,token,hz,tint})=>{
      const source=new Room({adaptiveStream:false,dynacast:false});
      window.source=source;
      await source.connect(url,token,{autoSubscribe:false});
      await audio.resume();
      const canvas=document.createElement('canvas');
      canvas.width=320;canvas.height=180;
      const ctx=canvas.getContext('2d');
      let frame=0;
      const draw=()=>{
        ctx.fillStyle=tint;ctx.fillRect(0,0,320,180);
        ctx.fillStyle='#fff';ctx.fillRect((frame++*7)%300,8,18,28);
      };
      draw();
      const interval=setInterval(draw,100);
      const video=canvas.captureStream(10).getVideoTracks()[0];
      const tone=audio.createOscillator(),gain=audio.createGain(),out=audio.createMediaStreamDestination();
      tone.frequency.value=hz;gain.gain.value=.15;tone.connect(gain);gain.connect(out);tone.start();
      const mic=out.stream.getAudioTracks()[0];
      await source.localParticipant.publishTrack(video,{source:Track.Source.Camera,simulcast:false,videoCodec:'vp8'});
      await source.localParticipant.publishTrack(mic,{source:Track.Source.Microphone,dtx:false});
      window.closeSource=async()=>{clearInterval(interval);tone.stop();video.stop();mic.stop();await source.disconnect()};
    };
    window.decoded=()=>Array.from(document.querySelectorAll('video')).map(v=>{
      const canvas=document.createElement('canvas');canvas.width=4;canvas.height=4;
      const ctx=canvas.getContext('2d');
      if(v.videoWidth)ctx.drawImage(v,0,0,4,4);
      return {frames:v.getVideoPlaybackQuality().totalVideoFrames,playing:v.readyState>=2&&!v.paused,
        pixel:[...ctx.getImageData(2,2,1,1).data].slice(0,3)};
    });
    if(location.pathname==='/booth')createRoot(document.getElementById('app')).render(<Projection/>);
  `},
  bundle:true,format:'iife',platform:'browser',jsx:'automatic',write:false,
  define:{'process.env.NODE_ENV':'"production"'},
  plugins:[{name:'local-test-only',setup(build){
    build.onResolve({filter:/^@\//},({path})=>path==='@/components/live/VideoTrack'
      ?{path:process.cwd()+'/src/components/live/VideoTrack.tsx'}:{path,namespace:'fixtures'});
    build.onLoad({filter:/.*/,namespace:'fixtures'},()=>({contents:`
      export const useAuth=()=>({user:{id:'operator'},profile:{display_name:'operator'}});
      export const holdCallUpdates=()=>()=>{}, useCallCaptureAlerts=()=>{},uiText=v=>v,logger={error:()=>{}},Button='button';
      export const supabase={
        rpc:(name,args)=>window.mockRPC(name,args),
        auth:{getSession:async()=>({data:{session:{access_token:'loopback-session'}}})},
        functions:{invoke:async(name,args)=>window.localCreds(args.body.roomName)}
      };
    `}));
  }}],
});
if(process.argv.includes('--compile-only')){
  console.log('Rehearsal browser bundle compiled');process.exit(0);
}
const server=createServer((req,res)=>{
  if(req.url==='/test.js'){res.setHeader('Content-Type','text/javascript');res.end(app.outputFiles[0].contents);return}
  res.setHeader('Content-Type','text/html');
  res.end('<!doctype html><html><meta charset="utf-8"><style>video{width:240px;height:135px}.h-0{height:0;overflow:hidden}.fixed{position:fixed;inset:0;background:black}</style><div id="app"></div><script src="/test.js"></script></html>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const root='http://127.0.0.1:'+server.address().port;
const palette=['#dd3333','#33dd33','#3333dd','#dddd33','#dd33dd','#33dddd','#eb893b','#973b69'];
let browser;
try {
 browser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
 const context=await browser.newContext({permissions:['microphone','camera'],viewport:{width:1280,height:720}});
 const publishers=[];
 context.on('page',p=>p.on('pageerror',e=>console.log(e.name,e.message.slice(0,130))));
 for(let i=0;i<8;i++){const p=await context.newPage();await p.goto(root+'/source');publishers.push(p);}
 async function addSource(index,slot) {
  const p=publishers[index];
  p.on('console',m=>{if(m.type()==='error'||m.type()==='warning') console.log('publisher',index,m.text().split('http')[0].slice(0,90));});
  console.log('Joining source',index);
  await p.evaluate(a=>window.startSource(a),{url:endpoint,token:testToken(media[slot],'test-'+index,true),hz:400+index*150,tint:palette[index]});
 }
 const desk=await context.newPage();
 const errors=[];
 desk.on('pageerror',e=>errors.push(e.name));
 let selected=null;
 await desk.exposeFunction('mockRPC',async(name,args)=>{
  if(name==='get_public_profiles_by_ids')return {data:[]};
  assert.equal(name,'ci27_booth');
  if(args.p_action==='list')return {data:{rooms:groups}};
  const slot=groups.findIndex(r=>r.id===args.p_room);assert(slot>=0);
  if(args.p_action==='start')selected=slot;
  if(args.p_action==='stop'){selected=null;return {data:{stopped:true}};}
  return selected===slot?{data:{media:media[slot]}}:{error:true};
 });
 await desk.exposeFunction('localCreds',name=>{
  assert.equal(media[selected],name);
  return {data:{token:testToken(name,'operator',false),url:endpoint}};
 });
 desk.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log('desk',m.text().split('http')[0].slice(0,100));});
 await desk.goto(root+'/booth');
 async function show(slot,indices) {
  console.log('Viewing',groups[slot].code);
  await desk.bringToFront();
  await desk.getByText('Sala '+groups[slot].code,{exact:true}).locator('..').getByRole('button').click();
  await desk.getByRole('button',{name:'Projectar em ecrã inteiro'}).click({timeout:25000});
  await measure(slot,indices);
 }
 async function measure(slot,indices) {
  const expected=indices.map(i=>400+i*150).sort((a,b)=>a-b);
  let measured,previous=[];
  const end=Date.now()+30000;
  while(Date.now()<end){
    measured=await desk.evaluate(()=>({frames:window.decoded(),hz:window.levels(),full:!!document.fullscreenElement,stage:document.fullscreenElement?.innerText||''}));
    const {frames,hz,full,stage}=measured;
    const correct=frames.length===indices.length && frames.every((v,i)=>v.playing && v.frames>(previous[i]??0)) &&
      indices.every(i=>{
        const rgb=palette[i].slice(1).match(/../g).map(s=>parseInt(s,16));
        return frames.some(f=>rgb.every((c,j)=>Math.abs(c-f.pixel[j])<48));
      });
    if(correct && full && previous.length===frames.length && hz.length===expected.length && expected.every((f,i)=>Math.abs(f-hz[i])<=24)){
      assert(!/test-|operator|SALA-|PRIVATE/.test(stage));
      console.log('PASS '+groups[slot].code+' in motion='+frames.length+' decoded tones Hz='+hz.join(',')+' fullscreen=yes');
      return;
    }
    previous=frames.map(f=>f.frames);
    await desk.waitForTimeout(500);
  }
  console.log(JSON.stringify(measured));throw Error('Expected '+indices.length+' moving video tiles + matching tones in '+groups[slot].code);
 }
 async function leave(){
  await desk.locator('video').first().click();
  await desk.getByText('Sala SALA-A',{exact:true}).waitFor();
  await desk.waitForFunction(()=>!document.fullscreenElement && !document.querySelector('video') && window.levels().length===0,null,{timeout:10000});
  assert.equal(selected,null);console.log('PASS stopped, no tracks retained');
 }
 await addSource(0,0);await addSource(1,0);
 await show(0,[0,1]);
 for (let i=2;i<6;i++) await addSource(i,0);
 await desk.bringToFront();await measure(0,[0,1,2,3,4,5]);
 await leave();
 await addSource(6,1);await addSource(7,1);
 await show(1,[6,7]);await leave();
 await show(0,[0,1,2,3,4,5]);await leave();
 assert.deepEqual(errors,[]);
 console.log('PASS two rooms A -> B -> A; no browser exceptions');
} finally {
 await browser?.close();server.closeAllConnections();server.close();
}
