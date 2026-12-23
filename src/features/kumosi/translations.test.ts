import {readFileSync} from 'node:fs';
import {it,expect} from 'vitest';
import {appLanguages} from '@/i18n/afroloc-languages';
import keys from './translation-keys.json';
it('covers every KUMOSI key in all active languages without Portuguese fallback',()=>{
 for(const {code} of appLanguages){const d=JSON.parse(readFileSync(`src/i18n/interface/${code}.json`,'utf8'));for(const key of keys){expect(d[key],`${code}: ${key}`).toBeTruthy();if(code!=='pt')expect(d[key],`${code}: ${key}`).not.toBe(key);}}
});
