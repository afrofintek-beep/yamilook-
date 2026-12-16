import { expect,it } from 'vitest';
import { receiptDraft,voiceCommand,readKz } from './juntos-capture';
it('extracts printed item totals and separates tax and invoice total',()=>{
 const r=receiptDraft('Restaurante\nÁgua 2.500,00\nFrango 15.000,00\nIVA 14% 2.149,12\nTOTAL 17.500,00');
 expect(r.items.map(i=>i.value)).toEqual(['2500','15000']);
 expect(r.total).toBe('17500');expect(r.unread).toContain('IVA 14% 2.149,12');
});
it('does not infer ambiguous numbers',()=>{
 expect(readKz('1,234')).toBeNull();expect(readKz('12e3')).toBeNull();
 expect(readKz('1.000,50')).toBe('1000,5');
});
it('understands Portuguese spoken amounts and product quantities',()=>{
 expect(voiceCommand('Total cinquenta mil kwanzas')).toEqual({kind:'total',total:'50000'});
 expect(voiceCommand('Adicionar três águas a dois mil e quinhentos kwanzas')).toEqual({kind:'item',item:{label:'águas',quantity:'3',value:'2500',ids:[]}});
 expect(voiceCommand('Título Jantar')).toEqual({kind:'title',title:'Jantar'});
});
it('never treats instructions as payment authorisation',()=>{
 expect(voiceCommand('Pagar cinquenta mil agora')).toBeNull();
 expect(voiceCommand('Enviar dinheiro para Ana')).toBeNull();
});

