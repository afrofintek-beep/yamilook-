// @vitest-environment jsdom
import { afterEach,it,expect,vi } from 'vitest';
import { render,screen,fireEvent,cleanup } from '@testing-library/react';
import { JuntosCapture } from './JuntosCapture';
vi.mock('@/components/ui/button',()=>({Button:'button'}));
vi.mock('@/components/ui/input',()=>({Input:'input'}));
vi.mock('@/components/ui/textarea',()=>({Textarea:'textarea'}));
vi.mock('./AmountInput',()=>({AmountInput:({onValueChange,...props}:any)=><input {...props} onChange={e=>onValueChange(e.target.value)}/>}));
afterEach(cleanup);
it('requires a separate confirmation for voice and receipt import',()=>{
 const receipt=vi.fn(),command=vi.fn();
 render(<JuntosCapture onReceipt={receipt} onCommand={command}/>);
 fireEvent.click(screen.getByText('Fotografia ou voz'));
 fireEvent.change(screen.getByLabelText('Instrução por voz ou texto'),{target:{value:'Total cinquenta mil'}});
 expect(command).not.toHaveBeenCalled();
 fireEvent.click(screen.getByText('Aplicar instrução'));
 expect(command).toHaveBeenCalledWith({kind:'total',total:'50000'});
 fireEvent.change(screen.getByLabelText('Texto da factura'),{target:{value:'Água 2.500,00\nTOTAL 2.500,00'}});
 fireEvent.click(screen.getByText('Rever leitura'));
 expect(receipt).not.toHaveBeenCalled();
 fireEvent.click(screen.getByText('Adicionar produtos revistos'));
 expect(receipt.mock.calls[0][0][0].value).toBe('2500');
});
it('stops speech recognition when leaving the component',()=>{
 const abort=vi.fn();
 const Constructor=vi.fn(function(this:any){this.start=vi.fn();this.abort=abort;});
 Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:Constructor});
 const view=render(<JuntosCapture onReceipt={vi.fn()} onCommand={vi.fn()}/>);
 fireEvent.click(screen.getByText('Fotografia ou voz'));fireEvent.click(screen.getByText('Ditar instrução'));
 expect(Constructor).toHaveBeenCalledTimes(1);view.unmount();expect(abort).toHaveBeenCalledTimes(1);
 delete (window as any).SpeechRecognition;
});

