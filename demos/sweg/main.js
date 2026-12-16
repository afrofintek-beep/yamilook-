import {createSwegSimulator} from '../../supabase/functions/_shared/sweg-simulator.ts';
import {pdf} from './pdf.js';

const $ = selector => document.querySelector(selector);
const simulator = createSwegSimulator();
const states = {Pending:'Pendente',Issued:'Emitido',Rejected:'Rejeitado'};
const key = 'sweg.demo.v1';
const merchants = ['SIM-A','SIM-B'];
const channels = ['YAMILOOK','KOSOLOLA'];
const valid = r => merchants.includes(r.m) && channels.includes(r.channel) &&
  Number.isInteger(r.qty) && r.qty>0 && r.qty<=999 && Number.isInteger(r.cents) &&
  r.cents>0 && r.cents<=100000000 && Object.hasOwn(states,r.ft) &&
  (r.nc===null || (Number.isInteger(r.order) && r.ft==='Issued' && Object.hasOwn(states,r.nc)));
let rows = [];
try {
  const data = JSON.parse(sessionStorage.getItem(key));
  if(Array.isArray(data) && data.every(valid)) rows=data;
} catch { /* memory only */ }

function documentFor(r,index,credit=false){
  const ledger = simulator(r.m);
  const sale = {channel:r.channel, payment:'SIM-'+(index+1), confirmed:true,
    items:[{sku:'ART-01',quantity:r.qty,cents:r.cents}]};
  const invoice = ledger.invoice(sale);
  const doc = credit ? ledger.credit(sale,invoice.payload.documentNo) : invoice;
  const state = credit ? r.nc : r.ft;
  if(state !== 'Pending') ledger.resolve(doc.payload.documentNo,state);
  const base = r.qty*r.cents;
  const tax = Math.round(base*14/100);
  return {payload:doc.payload,channel:r.channel,payment:sale.payment,merchant:r.m,
    state,base,tax,total:base+tax,credit};
}

function render(){
  try { sessionStorage.setItem(key, JSON.stringify(rows)); }
  catch { $('aside').textContent='Sem valor fiscal. Histórico apenas em memória até recarregar.'; }
  const list=$('#list');
  list.replaceChildren();
  const docs=[];
  rows.forEach((r,i)=>{
    if(r.m!==$('#merchant').value) return;
    docs.push([r,documentFor(r,i)]);
  });
  rows.map((r,i)=>({r,i})).filter(({r})=>r.nc && r.m===$('#merchant').value).sort((a,b)=>a.r.order-b.r.order).forEach(({r,i})=>{
    docs.push([r,documentFor(r,i,true)]);
  });
  for(const [r,d] of docs.reverse()){
    const no=d.payload.documentNo;
    const info=d.channel+' · '+d.payment+' · '+d.payload.documentDate;
    if(!(no+' '+info).toLowerCase().includes($('#search').value.trim().toLowerCase())) continue;
    if($('#filter').value && $('#filter').value!==d.state) continue;
    const el=document.createElement('article');
    const title=document.createElement('div');
    title.textContent=no;
    const sub=document.createElement('small');
    sub.textContent=info;
    title.append(sub);
    const amount=document.createElement('strong');
    amount.textContent=(d.credit?'−':'')+(d.total/100).toLocaleString('pt-PT',{minimumFractionDigits:2})+' Kz';
    el.append(title,states[d.state],amount);
    const action=(label,fn)=>{
      const b=document.createElement('button');
      b.textContent=label;
      b.onclick=fn;
      el.append(b);
    };
    if(d.state==='Pending'){
      for(const [label,next] of [['Aprovar','Issued'],['Rejeitar','Rejected']]){
        action(label,()=>{r[d.credit?'nc':'ft']=next;render();});
      }
    } else if(d.state==='Issued'){
      action('Ver PDF',()=>preview(d));
      if(!d.credit && !r.nc) action('Nota de crédito integral',()=>{r.order=rows.filter(x=>x.nc).length;r.nc='Pending';render();});
    }
    list.append(el);
  }
  if(!list.childElementCount) list.textContent='Sem documentos para esta selecção.';
}
function preview(d){
  const url=URL.createObjectURL(pdf(d));
  $('#open').href=$('#save').href=$('iframe').src=url;
  $('#save').download='DEMO-'+d.payload.documentNo.replace(/[^A-Z0-9]/g,'-')+'.pdf';
  $('dialog').onclose=()=>URL.revokeObjectURL(url);
  $('dialog').showModal();
}
$('#close').onclick=()=>$('dialog').close();
$('form').onsubmit=e=>{
  e.preventDefault();
  const row={m:$('#merchant').value,channel:$('#channel').value,qty:Number($('#qty').value),
    cents:Math.round(Number($('#price').value)*100),ft:'Pending',nc:null};
  if(!valid(row)) return;
  rows.push(row);
  $('#filter').value=$('#search').value='';
  render();
};
for(const id of ['#merchant','#filter','#search']) $(id).oninput=render;
render();
