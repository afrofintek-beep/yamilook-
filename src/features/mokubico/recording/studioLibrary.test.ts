import {describe,it,expect} from 'vitest';
import {canAdd,MAX_BYTES,MAX_ITEMS} from './studioLibrary';
const image={type:'image/png',size:1024};
const entry=(size:number)=>({file:{size} as Blob});
describe('Studio library',()=>{
 it('accepts supported bounded media',()=>expect(canAdd([],image)).toBe(true));
 it('rejects unsupported formats and oversized files',()=>{expect(canAdd([],{type:'application/pdf',size:1024})).toBe(false);expect(canAdd([],{type:'video/mp4',size:51*1024*1024})).toBe(false);});
 it('enforces item count',()=>expect(canAdd(Array.from({length:MAX_ITEMS},()=>entry(1)),image)).toBe(false));
 it('enforces total bytes',()=>{expect(canAdd([entry(MAX_BYTES-1024)],image)).toBe(true);expect(canAdd([entry(MAX_BYTES-1023)],image)).toBe(false);});
});
