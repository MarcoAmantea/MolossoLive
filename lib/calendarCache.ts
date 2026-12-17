import type { Match } from '../services/club';

export type CalendarSnapshot={savedAt:string;matches:Match[]};
export function validCalendar(rows:unknown):rows is Match[]{
  if(!Array.isArray(rows)||!rows.length||rows.length>100)return false;
  const ids=new Set<string>();
  for(const g of rows){
    if(!g||typeof g.id!=='string'||!g.id||ids.has(g.id)||typeof g.kickoff!=='string'||
      !Number.isFinite(Date.parse(g.kickoff))||typeof g.home!=='string'||typeof g.away!=='string'||
      typeof g.competition!=='string'||(g.home==='Nocerina')===(g.away==='Nocerina')||
      !['scheduled','live','finished'].includes(g.status)||
      (g.status!=='scheduled'&&(!Number.isInteger(g.home_score)||!Number.isInteger(g.away_score)))||
      (g.commentary?.events!=null&&!Array.isArray(g.commentary.events)))return false;
    ids.add(g.id);
  }
  return true;
}

export function readCalendar(raw:string|null,bundledAt:string):CalendarSnapshot|undefined{
  try {
    const data=JSON.parse(raw??'null');
    if(data&&typeof data.savedAt==='string'&&Date.parse(data.savedAt)>=Date.parse(bundledAt)&&validCalendar(data.matches)){
      // An abandoned live clock must not hide a later fixture on offline restarts.
      data.matches=data.matches.filter((m:Match)=>m.status!=='live'||Date.now()-Date.parse(m.kickoff)<4*3600000);
      if(data.matches.length)return data;
    }
  }catch{/* An interrupted local write should not block startup. */}
}

// A connection can hang without rejecting (especially when switching networks).
export async function bounded<T>(task:Promise<T>,ms=8000):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try {
    return await Promise.race([task,new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(Error('timeout')),ms);
    })]);
  }finally{clearTimeout(timer)}
}
