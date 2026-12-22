import type { Match, Player } from '@/services/club';
import type { RatingTotal } from './ratings';

export type Scorer={name:string;team:string;goals:number};
export type Sheet={season:number;source:string;checked_at:string;scorers:Scorer[];
 coverage?:{base:number;pending:number;done:Record<string,{url:string;score:string;own:number}>}|null};
export type Assist={match_id:string;credit_no:number;player:string;source:string};
export type Total=RatingTotal&{match_id:string};
export type Appearance={starters:string[];subs:string[];source:string};
export type Move={season:number;name:string;from_team:string;to_team:string;moved_on:string;goals:number;roster_name:string|null};
export type Correction=Scorer&{season:number};
export type ListRow={name:string;team:string;value:number;detail:string;clubs?:string[];links?:{url:string;label:string}[]};

export function rank(rows:ListRow[]){
 const sorted=[...rows].sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name,'it'));
 let position=0;
 return sorted.map((row,i)=>{
   if(!i||row.value!==sorted[i-1]?.value)position=i+1;
   return {...row,position};
 });
}
export function normalized(s:string){
 return s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
}
export function tableRows(sheet:Sheet,moves:Move[]=[],corrections:Correction[]=[]){
 const remaining=new Set(sheet.scorers);
 const results:ListRow[]=[];
 const changes=moves.filter(m=>m.season===sheet.season).sort((a,b)=>a.moved_on.localeCompare(b.moved_on));
 const edits=corrections.filter(c=>c.season===sheet.season);
 const keys=new Set([...changes,...edits].map(m=>normalized(m.name)));
 for(const key of keys){
   const history=changes.filter(m=>normalized(m.name)===key);
   const last=history.at(-1), edit=edits.find(e=>normalized(e.name)===key);
   const team=last?.to_team??edit!.team;
   const clubs=[...new Set([...history.map(h=>h.from_team),team])];
   const feed=[...remaining].filter(p=>normalized(p.name)===key&&clubs.includes(p.team));
   feed.forEach(p=>remaining.delete(p));
   const locked=history.reduce((s,m)=>s+m.goals,0);
   const current=feed.find(p=>p.team===team)?.goals??0;
   // A single row normally contains the season total. Two club rows are separate.
   const added=feed.length>1||current<locked?current:current-locked;
   const value=edit?Math.max(locked,edit.goals):locked+added;
   if(!value)continue;
   const detail=history.length?[...history.map(m=>m.from_team+' '+m.goals),team+' '+(value-locked)].join('  ·  '):team;
   results.push({name:last?.name??edit!.name,team,clubs,value,detail});
 }
 return rank([...results,...[...remaining].map(p=>({name:p.name,team:p.team,value:p.goals,detail:p.team}))]);
}
export function fixturesOf(matches:Match[],year:number){
 return matches.filter(m=>m.status==='finished'&&new RegExp('^d-'+year+'-\\d+$').test(m.id)
    &&(m.home==='Nocerina'||m.away==='Nocerina')&&m.home_score!=null&&m.away_score!=null)
    .sort((a,b)=>Date.parse(a.kickoff)-Date.parse(b.kickoff));
}
export function seasonForm(games:Match[]){
 let scored=0,conceded=0,wins=0,draws=0;
 const results=games.map(g=>{
   const [gf,ga]=g.home==='Nocerina'?[g.home_score!,g.away_score!]:[g.away_score!,g.home_score!];
   scored+=gf;conceded+=ga;
   if(gf>ga){wins++;return 'V'}
   if(gf===ga){draws++;return 'P'}
   return 'S';
 });
 return {scored,conceded,wins,draws,losses:games.length-wins-draws,results:results.slice(-5)};
}
export function playerStats(games:Match[],players:Player[],sheets:Record<string,Appearance>,credits:Assist[],votes:Total[]){
 const completed=new Map(games.map(g=>[g.id,g]));
 const creditsSeen=new Set<string>();
 const roster=players.map(p=>({...p,starts:0,sub:0,links:[] as {url:string;label:string}[],sum:0,count:0}));
 const byId=new Map(roster.map(p=>[p.id,p]));
 let covered=0;
 for(const g of games){
   const line=sheets[g.id];if(!line)continue;
   const ids=new Set([...line.starters,...line.subs]);
   if(line.starters.length!==11||ids.size!==11+line.subs.length||[...ids].some(id=>!byId.has(id)))continue;
   covered++;
   for(const id of line.starters)byId.get(id)!.starts++;
   for(const id of line.subs)byId.get(id)!.sub++;
 }
 for(const v of votes){
   const p=byId.get(v.player_id);
   if(p&&completed.has(v.match_id)&&v.vote_count>0&&v.rating_sum>=4*v.vote_count&&v.rating_sum<=10*v.vote_count){
     p.sum+=Number(v.rating_sum);p.count+=Number(v.vote_count);
   }
 }
 for(const a of credits){
   const g=completed.get(a.match_id);
   if(!g||!/^https:\/\//.test(a.source)||a.credit_no<1||a.credit_no>(g.home==='Nocerina'?g.home_score!:g.away_score!))continue;
   const key=a.match_id+'-'+a.credit_no;
   const options=roster.filter(p=>[p.name,p.name.replace(/^\S+\s+/,'')].some(s=>normalized(s)===normalized(a.player)));
   if(options.length!==1||creditsSeen.has(key))continue;
   creditsSeen.add(key);
   options[0]!.links.push({url:a.source,label:g.home+' – '+g.away});
 }
 const rows=(metric:'assists'|'games'|'ratings')=>rank(roster.flatMap(p=>{
   const base={name:p.name,team:'Nocerina'};
   if(metric==='assists')return p.links.length?[{...base,value:p.links.length,detail:p.role,links:p.links}]:[];
   if(metric==='games')return p.starts+p.sub?[{...base,value:p.starts+p.sub,detail:p.starts+' da titolare · '+p.sub+' da subentrato'}]:[];
   return p.count?[{...base,value:Math.round(100*p.sum/p.count)/100,detail:p.role+' · '+p.count+(p.count===1?' voto':' voti')}]:[];
 }));
 return {covered,assists:rows('assists'),games:rows('games'),ratings:rows('ratings')};
}
