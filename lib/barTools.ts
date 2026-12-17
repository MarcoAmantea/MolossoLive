import type {ChatMessage} from './chat';

export function folded(value:string){
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('it-IT').trim();
}
export function findMessages(rows:ChatMessage[],query:string,stars:string[],onlySaved:boolean){
  const words=folded(query).split(/\s+/);
  return rows.filter(m=>{
    if(onlySaved&&!stars.includes(m.id))return false;
    const text=folded('@'+m.nickname+' '+m.message);
    return words.every(w=>text.includes(w));
  });
}
export function suggestions(rows:ChatMessage[],draft:string,me:string){
  const match=/(?:^|\s)@([^\s@]{0,24})$/.exec(draft);
  if(!match)return [];
  const query=folded(match[1]??''), seen=new Set<string>();
  return rows.filter(m=>{
    if(m.author_id===me||seen.has(m.author_id))return false;
    seen.add(m.author_id);
    return folded(m.nickname).startsWith(query);
  }).slice(0,6);
}
export function barPulse(rows:ChatMessage[],now:number){
  const active=rows.filter(m=>Date.parse(m.created_at)>now-5*60*1000);
  const fans=new Set(active.map(m=>m.author_id)).size;
  const reactions=active.reduce((count,m)=>count+Object.values(m.reactions??{}).reduce((s,n)=>s+n,0),0);
  const percent=Math.min(100,active.length*3+fans*5+Math.min(25,reactions*2));
  const label=percent>=80?'Delirio rossonero':percent>=60?'Curva in fiamme':percent>=35?'Curva calda':percent>0?'Al bancone':'Bar tranquillo';
  return {percent,label,fans,reactions,count:active.length};
}
export function dailyPlayer(players:{name:string;role:string}[],day:string){
  const list=Array.from(new Map(players.map(p=>[p.name,p])).values()).sort((a,b)=>a.name.localeCompare(b.name,'it'));
  if(list.length<4)return null;
  let seed=Number(day.replaceAll('-',''))||1910;
  for(let i=list.length-1;i>0;i--){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const j=seed%(i+1);
    [list[i],list[j]]=[list[j]!,list[i]!];
  }
  const answer=list[0]!,choices=list.slice(0,4).sort((a,b)=>a.name.localeCompare(b.name,'it'));
  const letters=answer.name.toLocaleUpperCase('it').replace(/\s/g,'').split('').sort().join(' ');
  return {answer,choices,letters};
}
