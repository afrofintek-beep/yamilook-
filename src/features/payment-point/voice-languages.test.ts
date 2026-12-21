import { assert, it } from 'vitest';
import { asDraftCommand, voiceHelp } from './voice-languages';
import { voiceCommand } from './juntos-capture';
import { respond, type Turn } from './juntos-dialogue';

it('interprets the displayed commands in all ten languages', () => {
  const people = [{id:'a',name:'Ana'}];
  for (const lang of ['pt','en','fr','ln','sw','am','ar','sn','yo','zu']) {
   const help=voiceHelp(lang);
   const [total,title,count,add,remove,summaryCmd,reset,fixAmount,fixTitle,clear]=help.guide.split(' · ');
   const run=(state:Turn, text:string)=>respond(state,asDraftCommand(text,lang),people);
   const start={title:'',total:'',chosen:[]};
   const s=run(start,total);
   assert.equal(s.total,'30000',lang);
   const t=run(s,title);
   assert.ok(t.title,lang);
   const u=run(t,count);
   assert.equal(u.expected,4,lang);
   const a=run(u,add);
   assert.deepEqual(a.chosen,['a'],lang);
   assert.deepEqual(run(a,remove).chosen,[],lang);
   assert.deepEqual(run(a,clear).chosen,[],lang);
   assert.equal(run(a,summaryCmd).total,'30000');
   assert.equal(run(a,reset).total,'');
   assert.equal(run(a,fixAmount).total,'');
   assert.equal(run(a,fixTitle).title,'');
   const item=voiceCommand(asDraftCommand(help.item,lang));
   assert.ok(item?.kind==='item',lang);
   assert.equal(item.item.quantity,'3');
   assert.equal(item.item.value,'2500');
   assert.equal(voiceCommand(asDraftCommand(help.quick.split(' · ')[2],lang))?.kind,'equal',lang);
  }
  assert.equal(asDraftCommand('Titre Café à Luanda','fr'),'título Café à Luanda');
  assert.equal(asDraftCommand('Total thirty thousand','en'),'total 30000');
  assert.equal(asDraftCommand('Total trente mille','fr'),'total 30000');
  assert.equal(asDraftCommand('Motángo mobimba nkóto ntuku misato','ln'),'total 30000');
  assert.equal(asDraftCommand('المجموع ٣٠٠٠٠','ar'),'total 30000');
  assert.equal(asDraftCommand('Nous sommes quatre','fr'),'somos 4');
  assert.equal(asDraftCommand('Tozali minei','ln'),'somos 4');
  assert.equal(asDraftCommand('Send 5000 to Ana','en'),'');
  assert.equal(asDraftCommand('Payer Ana','fr'),'');
  assert.equal(asDraftCommand('Tindá 5000','ln'),'');
  
});
