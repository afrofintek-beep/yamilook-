import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import assert from 'node:assert/strict';
const mod = stripTypeScriptTypes(readFileSync(new URL('./format.ts',import.meta.url),'utf8'));
const {encodeTap,decodeTap}=await import('data:text/javascript;base64,'+Buffer.from(mod).toString('base64'));
const devices=['capacitor://localhost','capacitor://localhost','https://localhost'];
for (let i=0;i<3;i++) for(let j=0;j<3;j++) if(i!==j){
  global.window={location:{origin:devices[i]}};
  const id=crypto.randomUUID(), payload=encodeTap(id);
  global.window.location.origin=devices[j];
  assert.equal(decodeTap(payload),id);
  const trial=id.slice(0,14)+'8'+id.slice(15);
  for (const bad of [id,trial,payload.replace(id,trial),payload+'\n',payload+'?value=100',
    payload.replace('TEST','LIVE'),payload.replace(':1:',':2:'),'https://localhost/'+id,'',null])
    assert.throws(()=>decodeTap(bad));
}
console.log('6 directions, 60 invalid payloads rejected');
