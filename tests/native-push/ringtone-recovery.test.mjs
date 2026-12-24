import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';

test('five incoming calls recover after pending resume, without late ringing', async t => {
  t.mock.timers.enable({apis:['setInterval','setTimeout']});
  const source = readFileSync('src/hooks/useRingtone.tsx','utf8')
    .replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const noop = () => {};
  let starts = 0, late;
  const context = {
    state:'running', currentTime:0,
    createGain:()=>({connect:noop,disconnect:noop,gain:{setValueAtTime:noop,linearRampToValueAtTime:noop}}),
    createOscillator:()=>({frequency:{},connect:noop,disconnect:noop,start:()=>starts++,stop:noop}),
  };
  const hook = new Function('getSharedAudioContext', `
    const useRef=current=>({current}), useCallback=f=>f, useEffect=()=>{},
      useSettings=()=>({}), isVibrationSupported=()=>false;
    ${stripTypeScriptTypes(source)}
    return useRingtone;
  `)(()=>context);
  const ring = hook({vibrationEnabled:false});
  const flush = () => new Promise(resolve=>setImmediate(resolve));
  for (let i=1;i<=5;i++) {
    if (i>1) {
      context.state='interrupted';
      context.resume=()=>new Promise(resolve=>{late=resolve});
    }
    ring.startRingtone();
    if (i>1) {
      t.mock.timers.tick(1300);
      await flush();
      context.state='running';
      t.mock.timers.tick(1700);
      await flush();
    }
    assert.equal(starts,2*i);
    ring.stopRingtone();
    late?.();
    await flush();
    assert.equal(starts,2*i);
  }
  context.state='suspended';
  ring.startRingtone();
  ring.stopRingtone();
  context.state='running';
  late();
  await flush();
  t.mock.timers.tick(6000);
  assert.equal(starts,10);
});
