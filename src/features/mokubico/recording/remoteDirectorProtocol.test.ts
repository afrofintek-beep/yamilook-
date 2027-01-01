import {describe,it,expect} from 'vitest';
import {validateCommand,type Grant} from './remoteDirectorProtocol';
const g:Grant={peer:'director',sid:'sid1',token:'token',expires:1000,seq:2};
const sender={identity:'director',sid:'sid1'};
const msg={type:'apply',token:'token',seq:3,shot:'director',focus:'c:guest',solo:true};
const sources=new Set(['c:guest']);
describe('remote director commands',()=>{
  it('accepts only the scoped composition',()=>expect(validateCommand(g,sender,msg,500,sources)).toEqual({shot:'director',focus:'c:guest',solo:true}));
  it('rejects other participants, replaced sessions and revoked grants',()=>{
    expect(validateCommand(g,{...sender,identity:'guest'},msg,500,sources)).toBeNull();
    expect(validateCommand(g,{...sender,sid:'sid2'},msg,500,sources)).toBeNull();
    expect(validateCommand(null,sender,msg,500,sources)).toBeNull();
  });
  it('rejects expired, replayed and wrong-token commands',()=>{
    expect(validateCommand(g,sender,msg,1000,sources)).toBeNull();
    expect(validateCommand(g,sender,{...msg,seq:2},500,sources)).toBeNull();
    expect(validateCommand(g,sender,{...msg,token:'wrong'},500,sources)).toBeNull();
  });
  it('rejects unknown sources and privileged fields',()=>{
    expect(validateCommand(g,sender,{...msg,focus:'c:unknown'},500,sources)).toBeNull();
    expect(validateCommand(g,sender,{...msg,stop:true},500,sources)).toBeNull();
    expect(validateCommand(g,sender,{...msg,type:'stop'},500,sources)).toBeNull();
  });
});
