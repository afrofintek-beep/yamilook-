export type Entitlement = {state?:string;plan?:string;expires_at?:string|null}|null;
export function mayShare(input:{mokubico:boolean;publish:boolean;session:boolean;admin:boolean;grant:Entitlement},now=Date.now()):boolean {
 return input.mokubico && input.publish && input.session && (input.admin || (input.grant?.state==='approved' && ['trial','courtesy'].includes(input.grant.plan??'') && Date.parse(input.grant.expires_at??'')>now));
}
export function allowedSources(mokubico:boolean,publish:boolean,share:boolean):string[]|undefined {
 return mokubico && publish ? (share?['camera','microphone','screen_share']:['camera','microphone']) : undefined;
}
