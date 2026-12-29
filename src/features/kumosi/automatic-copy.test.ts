import { expect, it } from 'vitest';
import { proximityCopy } from './automatic-copy';
it('provides the proximity instructions and both role states in ten languages',()=>{
 const languages = ['pt','en','fr','am','ar','sw','ln','yo','sn','zu'];
 for (const lang of languages) {
  const messages = proximityCopy(lang);
  for (const text of Object.values(messages)) expect(text.trim()).not.toBe('');
  if(lang !== 'pt') expect(messages.instructions).not.toBe(proximityCopy('pt').instructions);
 }
});
