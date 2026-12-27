import type {Match} from '@/services/club';

export const feeds=['matches','teams','articles','players'] as const;
export type Feed=typeof feeds[number];
export const minute=60000;

export function inPlayWindow(matches:Match[],now:number){
  return matches.some(g=>g.status==='live'||(g.status==='scheduled'&&
    now>=Date.parse(g.kickoff)-2*minute&&now<Date.parse(g.kickoff)+240*minute));
}

// Realtime is primary. A lost event or a silent socket must not leave the
// scoreboard stuck until the next full refresh.
export function scoreFallbackMs(matches:Match[],now:number,connected:boolean){
  return inPlayWindow(matches,now)?(connected?15000:5000):minute;
}

// Change events and pull-to-refresh bypass this policy. Match fallback is never slowed.
export function matchWindow(matches:Match[],now:number){
  return matches.some(m=>m.status==='live'||m.status==='scheduled'&&
    now>=Date.parse(m.kickoff)-92*minute&&now<Date.parse(m.kickoff)+240*minute);
}
export function dueFeeds(matches:Match[],last:Partial<Record<Feed,number>>,now:number){
  const hot=matchWindow(matches,now);
  const minutes={matches:1,teams:hot?1:5,articles:hot?1:10,players:15};
  return feeds.filter(k=>minutes[k]===1||last[k]==null||now<last[k]||now-last[k]>=minutes[k]*minute-1000);
}

// A slow metadata request must never block a goal. Share overlapping periodic reads,
// but let an event supersede an earlier request whose snapshot may predate the change.
export function feedQueue(read:(key:Feed,current:()=>boolean)=>Promise<void>){
  const pending=new Map<Feed,Promise<void>>();
  function request(key:Feed,urgent=false){
    const running=pending.get(key);
    if(running&&!urgent)return running;
    const valid=()=>pending.get(key)===job;
    const job:Promise<void>=Promise.resolve().then(()=>valid()?read(key,valid):undefined)
      .finally(()=>{if(valid())pending.delete(key)});
    pending.set(key,job);
    return job;
  }
  return {request,reset:()=>pending.clear()};
}

// The timer sleeps entirely when there is no future boundary to display.
export function nextBoundary(now:number,deadlines:number[]){
 const next=Math.min(...deadlines.filter(t=>t>now));
 return Number.isFinite(next)?Math.min(next-now,2_000_000_000):null;
}
