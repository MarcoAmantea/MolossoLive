import type {Sheet,Scorer} from './seasonStats';

export const leagueURL=(year:number)=>'https://www.calciotel.it/classifica-marcatori/serie-d-girone-h/00021/'+year;
const pretty=(s:string)=>s.trim().replace(/&#0*39;|&apos;/gi,"'").replace(/\s+/g,' ').toLowerCase()
 .replace(/(^|[ '’-])([a-zà-ÿ])/g,(_,p,x)=>p+x.toUpperCase());
const teams:Record<string,string>={"Nardo'":"Nardò",Ischia:'Ischia Isola Verde','Real Agro Aversa':'Real Normanna'};

// Read text and goal counts only. No HTML from the source enters a WebView.
export function readScorerPage(html:string,season:number):Sheet{
 if(html.length>2000000||!html.includes('Serie D girone H — Stagione '+season+'/'+(season+1)))throw Error('season');
 const rows:Scorer[]=[];
 for(const tr of html.split(/<tr\b/i).slice(1)){
   const row=tr.split('</tr>',1)[0]!;
   if(!row.includes('/rosa-squadra/'))continue;
   const goals=Number(row.match(/<td\b[^>]*>\s*<span[^>]*>\s*(\d+)\s*<\/span>/i)?.[1]);
   const pair=/<span\b[^>]*>([^<>]+)<\/span>\s*<span\b[^>]*>\s*\(<a href="\/rosa-squadra\/[^"]*?-00021\/(\d{4})"[^>]*>([^<>]+)<\/a>/gi;
   let m;
   while((m=pair.exec(row))){
     if(Number(m[2])!==season)throw Error('season');
     const club=pretty(m[3]!);
     rows.push({name:pretty(m[1]!),team:teams[club]??club,goals});
   }
 }
 const sheet={source:leagueURL(season),season,checked_at:new Date().toISOString(),scorers:rows};
 if(!validSheet(sheet,season)||rows.length!==html.split('href="/rosa-squadra/').length-1)throw Error('partial');
 return sheet;
}

export function validSheet(s:Sheet|undefined,year:number,prior?:Sheet):s is Sheet{
 if(!s||s.season!==year||s.source!==leagueURL(year)||!Number.isFinite(Date.parse(s.checked_at))||
   !Array.isArray(s.scorers)||!s.scorers.length||s.scorers.length>1500)return false;
 const seen=new Set<string>(),clubs=new Set<string>();
 if(s.coverage&&(!Number.isInteger(s.coverage.base)||!Number.isInteger(s.coverage.pending)||
   !s.coverage.done||typeof s.coverage.done!=='object'||
   Object.values(s.coverage.done).some(v=>typeof v?.url!=='string'||!v.url.startsWith('https://'))))return false;
 if(prior?.season===year&&prior.coverage&&(!s.coverage||s.coverage.base!==prior.coverage.base||
    Object.keys(prior.coverage.done).some(k=>!s.coverage?.done[k])))return false;
 for(const p of s.scorers){
   if(!p||typeof p.name!=='string'||p.name.length<2||p.name.length>90||typeof p.team!=='string'||!p.team||
    p.team.length>60||!Number.isInteger(p.goals)||p.goals<1||p.goals>100)return false;
   const key=p.name+'|'+p.team;
   if(seen.has(key))return false;
   seen.add(key);clubs.add(p.team);
 }
 if(prior?.season===year&&(Date.parse(s.checked_at)<=Date.parse(prior.checked_at)||
    s.scorers.length<prior.scorers.length*.95||prior.scorers.some(p=>!clubs.has(p.team))))return false;
 return clubs.has('Nocerina')&&clubs.size>=9&&clubs.size<=18&&s.scorers.some(p=>p.goals===1);
}
