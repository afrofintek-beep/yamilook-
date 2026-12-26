import { describe, it, expect } from 'vitest';
const resources = import.meta.glob('../../i18n/{interface,admin-interface}/*.json', { eager: true, import: 'default' }) as Record<string, Record<string,string>>;
const keys = ["Gestão KUMOSI","Segurança e sistema","Gestão","Administração","Actualizar pedidos","A carregar utilizadores...","Pesquisar utilizadores","Nenhum utilizador corresponde aos filtros e à pesquisa.","Confirmar","Cancelar","Histórico de operações","Administrar acessos KUMOSI","A aguardar aprovação","Acesso autorizado","Acesso expirado","Acesso recusado","Acesso suspenso","Aprovar por 30 dias","Recusar","Suspender","Não foi possível confirmar o acesso."];
describe('KUMOSI central administration translations', () => {
 for (const lang of ["pt","en","fr","ar","am","ln","sw","sn","yo","zu"]) it('covers all admin labels in '+lang, () => {
  const copy = {...resources['../../i18n/interface/'+lang+'.json'], ...resources['../../i18n/admin-interface/'+lang+'.json']};
  for (const key of keys) { expect(copy[key], key).toBeTruthy(); if(lang !== 'pt') expect(copy[key],key).not.toBe(key); }
  expect(new Intl.DateTimeFormat(lang,{timeZone:'Africa/Luanda'}).format(new Date('2026-12-25T10:00:00Z'))).toBeTruthy();
 });
});
