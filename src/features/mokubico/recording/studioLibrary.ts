import {validVisual} from './StudioMedia';
export type Category='opening'|'closing'|'photo'|'video'|'slide'|'logo';
export type Entry={id:string;name:string;category:Category;file:Blob;created:number};
export const MAX_BYTES=200*1024*1024,MAX_ITEMS=30;
export function canAdd(entries:Pick<Entry,'file'>[],file:Pick<File,'size'|'type'>){
 return validVisual(file)&&entries.length<MAX_ITEMS&&entries.reduce((n,e)=>n+e.file.size,0)+file.size<=MAX_BYTES;
}
async function db(owner:string,program:string){
 if(!owner||!program)throw Error('scope');
 return new Promise<IDBDatabase>((resolve,reject)=>{
  const r=indexedDB.open('studio-library-v1:'+JSON.stringify([owner,program]),1);
  r.onupgradeneeded=()=>r.result.createObjectStore('media',{keyPath:'id'});
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('blocked'));
 });
}
export async function listMedia(owner:string,program:string):Promise<Entry[]>{
 const d=await db(owner,program);
 try{return await new Promise((resolve,reject)=>{const t=d.transaction('media','readonly');const r=t.objectStore('media').getAll();r.onsuccess=()=>resolve(r.result as Entry[]);r.onerror=()=>reject(r.error);});}
 finally{d.close();}
}
export async function addMedia(owner:string,program:string,file:File,category:Category){
 const d=await db(owner,program);
 try{await new Promise<void>((resolve,reject)=>{
  const t=d.transaction('media','readwrite'),s=t.objectStore('media'),r=s.getAll();
  r.onsuccess=()=>{if(!canAdd(r.result,file)){t.abort();return;}s.add({id:crypto.randomUUID(),name:file.name.slice(0,160),category,file,created:Date.now()} satisfies Entry);};
  t.oncomplete=()=>resolve();t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('limit'));
 });}finally{d.close();}
}
export async function deleteMedia(owner:string,program:string,id:string){
 const d=await db(owner,program);
 try{await new Promise<void>((resolve,reject)=>{const t=d.transaction('media','readwrite');t.objectStore('media').delete(id);t.oncomplete=()=>resolve();t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}
 finally{d.close();}
}
