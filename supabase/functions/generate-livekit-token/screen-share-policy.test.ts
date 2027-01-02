import { describe,it,expect } from 'vitest';
import { mayShare,allowedSources } from './screen-share-policy';
const now=Date.parse('2027-01-02');
const base={mokubico:true,publish:true,session:true,admin:false,grant:null};
describe('screen share pilot',()=>{
 it('allows admin only with valid session and media rights',()=>{expect(mayShare({...base,admin:true},now)).toBe(true);expect(mayShare({...base,admin:true,session:false},now)).toBe(false);expect(mayShare({...base,admin:true,publish:false},now)).toBe(false)});
 it.each(['trial','courtesy'])('allows active %s',plan=>expect(mayShare({...base,grant:{state:'approved',plan,expires_at:'2027-02-01'}},now)).toBe(true));
 it.each(['pending','revoked','suspended','denied'])('denies %s',state=>expect(mayShare({...base,grant:{state,plan:'trial',expires_at:'2027-02-01'}},now)).toBe(false));
 it('denies missing or expired grant',()=>{expect(mayShare(base,now)).toBe(false);expect(mayShare({...base,grant:{state:'approved',plan:'trial',expires_at:'2027-01-01'}},now)).toBe(false)});
 it('preserves other room grants and ordinary audio/video',()=>{expect(allowedSources(false,true,false)).toBeUndefined();expect(allowedSources(true,false,false)).toBeUndefined();expect(allowedSources(true,true,false)).toEqual(['camera','microphone']);expect(allowedSources(true,true,true)).toContain('screen_share')});
});
