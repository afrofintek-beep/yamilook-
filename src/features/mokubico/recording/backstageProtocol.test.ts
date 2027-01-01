import {describe,it,expect} from 'vitest';
import {cleanBackstage,readBackstage} from './backstageProtocol';
const m={type:'backstage',token:'lease',seq:2,kind:'chat',text:'Olá'};
describe('backstage protocol',()=>{
  it('accepts scoped chat in both directions',()=>{expect(readBackstage(m,'lease',1,true)).toEqual(m);expect(readBackstage(m,'lease',1,false)).toEqual(m);});
  it('rejects wrong lease and replay',()=>{expect(readBackstage(m,'other',1,true)).toBeNull();expect(readBackstage(m,'lease',2,true)).toBeNull();});
  it('only accepts cues and clear in director-to-host direction',()=>{const cue={...m,kind:'cue'};expect(readBackstage(cue,'lease',1,false)).toBeNull();expect(readBackstage(cue,'lease',1,true)).toEqual(cue);expect(readBackstage({...m,kind:'clear',text:''},'lease',1,true)).not.toBeNull();});
  it('bounds text and rejects unknown fields',()=>{expect(cleanBackstage('a'.repeat(501))).toHaveLength(500);expect(readBackstage({...m,text:'a'.repeat(501)},'lease',1,true)).toBeNull();expect(readBackstage({...m,record:true},'lease',1,true)).toBeNull();});
  it('rejects control characters and empty messages',()=>{expect(readBackstage({...m,text:'A\u202eB'},'lease',1,true)).toBeNull();expect(readBackstage({...m,text:''},'lease',1,true)).toBeNull();});
});
