import {describe,it,expect} from 'vitest';
import {editorialBlocks,reviewWindow,editorialDescription} from './editorialSuggestions';
describe('editorial suggestions',()=>{
 it('uses only existing block references',()=>{const b=editorialBlocks('[00:00] A proposta não foi aprovada.\n\n[05:00] Próxima questão.');expect(b.map(x=>x.start)).toEqual([0,300]);expect(b[0].text).toBe('A proposta não foi aprovada.');});
 it('does not invent timestamps for plain text',()=>expect(editorialBlocks('Sem marca temporal')).toEqual([]));
 it('bounds windows to actual duration',()=>{expect(reviewWindow(300,90,340)).toEqual({start:300,end:340});expect(reviewWindow(300,60,299)).toBeNull();expect(reviewWindow(0,45,100)).toBeNull();});
 it('preserves negations in descriptions',()=>{const [b]=editorialBlocks('[00:00] Não foi aprovado.');expect(editorialDescription('Programa',b)).toContain('Não foi aprovado.');});
});
