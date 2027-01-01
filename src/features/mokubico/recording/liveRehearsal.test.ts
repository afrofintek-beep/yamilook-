import {describe,it,expect} from 'vitest';
import {gates,rehearsalReady,moderate,type Question} from './liveRehearsal';
describe('live rehearsal',()=>{
 it('requires all checks and title',()=>{expect(rehearsalReady([...gates],'Programa')).toBe(true);expect(rehearsalReady(gates.slice(1),'Programa')).toBe(false);expect(rehearsalReady([...gates],' ')).toBe(false);});
 it('only moderates the selected pending question',()=>{const q:Question[]=[{id:'a',text:'Pergunta',state:'pending'},{id:'b',text:'Outra',state:'pending'}];expect(moderate(q,'a','approved').map(x=>x.state)).toEqual(['approved','pending']);expect(q[0].state).toBe('pending');});
 it('does not override a moderation decision',()=>{const q:Question[]=[{id:'a',text:'Pergunta',state:'rejected'}];expect(moderate(q,'a','approved')).toEqual(q);});
});
