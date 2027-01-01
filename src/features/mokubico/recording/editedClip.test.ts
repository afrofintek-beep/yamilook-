import {describe,it,expect} from 'vitest';
import {canEdit,editedClip} from './editedClip';
import type {Clip} from './archive';
const file=new File([new Uint8Array(128)],'video.mp4',{type:'video/mp4'});
const source:Clip={id:'original',title:'Programa',date:1,blob:file};
describe('Studio edited copies',()=>{
 it('creates a separate version and leaves original intact',()=>{const copy=editedClip(source,file,'edition',2);expect(copy.id).toBe('edition');expect(copy.sourceId).toBe('original');expect(source.title).toBe('Programa');expect(source.id).toBe('original');});
 it('never inherits notes or consent grant',()=>{const original={...source,grant:{room:'mok-test',recording:'original',members:['a']},notes:{} as NonNullable<Clip['notes']>};const copy=editedClip(original,file,'edition',2);expect(copy.grant).toBeUndefined();expect(copy.notes).toBeUndefined();});
 it('rejects partial, recovered and audio recordings',()=>{expect(canEdit({...source,partial:true})).toBe(false);expect(canEdit({...source,segments:2})).toBe(false);expect(canEdit({...source,blob:new Blob(['audio'],{type:'audio/mp4'})})).toBe(false);});
 it('rejects same ID and invalid output',()=>{expect(()=>editedClip(source,file,'original',2)).toThrow();expect(()=>editedClip(source,new File([],'empty.mp4',{type:'video/mp4'}),'edition',2)).toThrow();});
});
