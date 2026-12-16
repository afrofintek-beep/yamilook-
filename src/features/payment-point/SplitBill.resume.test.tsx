// @vitest-environment jsdom
import { it, expect, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { SplitBill } from './SplitBill';
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:'owner'}})}));
vi.mock('@/hooks/useContacts',()=>({useContacts:()=>({contacts:[]})}));
vi.mock('@/components/ui/button',()=>({Button:'button'}));
vi.mock('@/components/ui/input',()=>({Input:'input'}));
vi.mock('./ReceiveOptions',()=>({ContactPicker:()=> <p>Destinatários</p>}));
vi.mock('./api',()=>({money:(n:number)=>String(n),orderLink:(id:string)=>id,paymentAction:vi.fn(),parseAmount:Number}));
it('keeps all participants visible while sharing and restores the draft after returning',()=>{
 sessionStorage.setItem('massa-split-draft:owner',JSON.stringify({expires:Date.now()+100000,total:'30',chosen:['a','b'],parts:[
 {id:'self',label:'Eu',amount:1000,ready:false},{id:'a',label:'Ana',amount:1000,ready:true},{id:'b',label:'Bia',amount:1000,ready:false}]}));
 const navigate=vi.fn();
 render(<SplitBill onShare={navigate}/>);
 fireEvent.click(screen.getByText('Enviar na conversa'));
 expect(screen.getByText('Destinatários')).toBeTruthy();
 expect(screen.getByText('Bia · 1000')).toBeTruthy();
 expect(screen.getByText('Criar pedido de teste')).toBeTruthy();
 expect(navigate).not.toHaveBeenCalled();
 cleanup();
 render(<SplitBill/>);
 expect(screen.getByText('Ana · 1000')).toBeTruthy();
 expect(screen.getByText('Bia · 1000')).toBeTruthy();
 cleanup();sessionStorage.clear();
});
