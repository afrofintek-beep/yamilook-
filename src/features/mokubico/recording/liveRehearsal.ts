export const gates=['consent','audience','program','audio','recording','stop'] as const;
export type Gate=typeof gates[number];
export type Question={id:string;text:string;state:'pending'|'approved'|'rejected'};
export function rehearsalReady(checked:Gate[],title:string){
 return !!title.trim()&&gates.every(g=>checked.includes(g));
}
export function moderate(questions:Question[],id:string,state:'approved'|'rejected'){
 return questions.map(q=>q.id===id&&q.state==='pending'?{...q,state}:q);
}
