import {describe,it,expect} from 'vitest';
import {makeVtt} from './subtitles';
const cue={id:'a',start:1000,end:3500,original:'Não foi aprovado.',translated:'It was not approved.'};
describe('Studio subtitles',()=>{
 it('preserves original and translation with exact reviewed timestamps',()=>expect(makeVtt([cue],10,'bilingual')).toContain('00:00:01.000 --> 00:00:03.500\nNão foi aprovado.\nIt was not approved.'));
 it('rejects overlaps and out-of-range cues',()=>{expect(()=>makeVtt([cue,{...cue,id:'b',start:2000,end:4000}],10,'original')).toThrow();expect(()=>makeVtt([cue],3,'original')).toThrow();});
 it('requires translation for bilingual export',()=>{expect(()=>makeVtt([{...cue,translated:''}],10,'bilingual')).toThrow();expect(makeVtt([{...cue,translated:''}],10,'original')).toContain(cue.original);});
 it('escapes markup and prevents extra cue blocks',()=>expect(makeVtt([{...cue,original:'<b>Nome</b>\n\nTexto & valor'}],10,'original')).toContain('&lt;b&gt;Nome&lt;/b&gt;\nTexto &amp; valor'));
});
