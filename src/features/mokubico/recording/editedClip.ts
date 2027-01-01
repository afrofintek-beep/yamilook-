import type {Clip} from './archive';
export function canEdit(clip:Clip){
 return !clip.partial&&!clip.segments&&clip.blob.size>=64&&clip.blob.type.startsWith('video/');
}
export function editedClip(source:Clip,file:File,id:string,date:number):Clip{
 if(!canEdit(source)||!id||id===source.id||file.size<64||!file.type.startsWith('video/'))throw Error('invalid edited recording');
 // Never copy the source consent grant or transcript to changed media.
 return {id,title:source.title+' · Edição',date,blob:file,sourceId:source.id};
}
