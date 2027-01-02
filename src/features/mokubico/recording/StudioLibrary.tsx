import {useEffect,useState} from 'react';
import {uiText} from '@/i18n/ui-copy';
import {addMedia,deleteMedia,listMedia,type Category,type Entry} from './studioLibrary';
const categories:{id:Category;label:string}[]=[{id:'opening',label:'Abertura'},{id:'closing',label:'Encerramento'},{id:'photo',label:'Fotografias'},{id:'video',label:'Vídeos'},{id:'slide',label:'Slides em imagem'},{id:'logo',label:'Logótipos em imagem'}];
export function StudioLibrary({owner,program,live,blocked,select}:{owner:string;program:string;live:boolean;blocked:boolean;select:(file:File)=>void}){
 const [entries,setEntries]=useState<Entry[]>([]);
 const [category,setCategory]=useState<Category>('photo');
 const [filter,setFilter]=useState<Category|'all'>('all');
 const [busy,setBusy]=useState(false);
 const [status,setStatus]=useState('');
 const [confirm,setConfirm]=useState('');
 const [rights,setRights]=useState(false);
 useEffect(()=>{let active=true;setEntries([]);void listMedia(owner,program).then(e=>{if(active)setEntries(e);},()=>{if(active)setStatus(uiText("Armazenamento local indisponível"));});return()=>{active=false;};},[owner,program]);
 async function add(file:File){
  if(!rights||busy||live)return;setBusy(true);
  try{await addMedia(owner,program,file,category);setEntries(await listMedia(owner,program));setStatus(uiText("Guardado neste dispositivo"));}
  catch{setStatus(uiText("Não foi possível guardar. Verifica formato, limite ou espaço disponível."));}
  finally{setBusy(false);}
 }
 async function remove(id:string){
  if(busy||live)return;setBusy(true);
  try{await deleteMedia(owner,program,id);setEntries(await listMedia(owner,program));setConfirm('');setStatus(uiText("Removido da mediateca"));}
  catch{setStatus(uiText("Não foi possível remover"));}
  finally{setBusy(false);}
 }
 const css='min-h-11 rounded-lg border bg-background p-2 text-foreground';
 return <details open className="w-full min-w-0 rounded-lg border p-2">
  <summary className="cursor-pointer font-semibold">{uiText("Mediateca ONJANGO STUDIO · piloto")}</summary>
  <p>{uiText("Ficheiros locais deste programa e conta. Não sincronizados nem protegidos por encriptação própria. Não guardar conteúdos confidenciais em dispositivos partilhados.")}</p>
  <p>{entries.length}/30 · {(entries.reduce((n,e)=>n+e.file.size,0)/1024/1024).toFixed(1)}/200 MB</p>
  {!live&&<div className="grid gap-2">
   <label>{uiText("Categoria")}<select className={css} value={category} onChange={e=>setCategory(e.target.value as Category)}>{categories.map(c=><option key={c.id} value={c.id}>{uiText(c.label)}</option>)}</select></label>
   <label><input type="checkbox" checked={rights} onChange={e=>setRights(e.target.checked)}/>{uiText("Confirmo que tenho autorização para guardar e utilizar estes ficheiros.")}</label>
   <input aria-label={uiText("Adicionar ficheiro à mediateca")} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" disabled={!rights||busy} onChange={e=>{const f=e.target.files?.[0];if(f)void add(f);e.target.value='';}}/>
  </div>}
  <label>{uiText("Filtrar conteúdos")}<select className={css} value={filter} onChange={e=>setFilter(e.target.value as Category|'all')}><option value="all">{uiText("Todos")}</option>{categories.map(c=><option key={c.id} value={c.id}>{uiText(c.label)}</option>)}</select></label>
  <div className="max-h-56 overflow-auto">{entries.filter(e=>filter==='all'||e.category===filter).map(e=><div key={e.id} className="flex flex-wrap items-center gap-2 border-b py-2">
   <span className="min-w-0 flex-1 break-all">{e.name} · {uiText(categories.find(c=>c.id===e.category)?.label||'Conteúdo')}</span>
   <button type="button" className={css} disabled={blocked||busy} onClick={()=>select(new File([e.file],e.name,{type:e.file.type}))}>{uiText("Preparar para o programa")}</button>
   {!live&&(confirm===e.id?<><button type="button" className={css} disabled={busy} onClick={()=>void remove(e.id)}>{uiText("Confirmar remoção")}</button><button type="button" className={css} onClick={()=>setConfirm('')}>{uiText("Cancelar")}</button></>:<button type="button" className={css} disabled={busy} onClick={()=>setConfirm(e.id)}>{uiText("Remover")}</button>)}
  </div>)}</div>
  <p role="status">{status}</p>
 </details>;
}
