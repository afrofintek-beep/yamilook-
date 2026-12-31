import {publicAfrolocUrl} from '../sharing/public-afroloc';
import {communityReturn} from '../academia/community-links';
import {maguelaLoginReturn} from '../maguela-login/request';
export function afrolocReturn(search:string){
 const next=new URLSearchParams(search).get('next')||'';
 if(next === '/reveillon?sala=1') return next;
 const maguela=maguelaLoginReturn(next);
 if(maguela) return maguela;
 const sharedAddress=next.match(/^\/afroloc\/partilhar\/([A-Za-z0-9-]+)$/);
 if(sharedAddress && publicAfrolocUrl(sharedAddress[1])) return '/afroloc/partilhar/'+sharedAddress[1].toUpperCase();
 if(next === '/meus-negocios' || next === '/meus-negocios?abrir=1') return next;
 if(next === '/app/dangereux/') return next;
 if(/^\/notifications(?:\?(?:tab=requests|request=[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}))?$/i.test(next)) return next;
 return ['/afroloc','/afroloc/cartao','/afroloc/enderecos'].includes(next)||/^\/afroloc\/acesso\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?:#njila)?$/i.test(next)?next:communityReturn(search);
}
