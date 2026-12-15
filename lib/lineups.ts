import type { Match, Player } from '@/services/club';

export type Report = {
  source:string;
  rows:string[][];
  subs:{out:string; name:string; minute?:number}[];
};
export type Lineup = {
  source:string;
  rows:Player[][];
  subs:{out:Player; player:Player; minute?:number}[];
  participants:Player[];
};
export type Post = {date:string; link:string; content:{rendered:string}};

export const surname = (name:string) => name.trim().replace(/^\S+\s+/,'');
const key=(name:string)=>name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z]/g,'');
const aliases:Record<string,string> = {casaribertona:'casari',bonninvasquez:'bonnin'};
function playerFor(name:string, roster:Player[]) {
  const clean=key(name.replace(/^[a-z]\.\s+/i,''));
  const matches=roster.filter(p=>key(p.name)===clean || key(surname(p.name))===(aliases[clean]??clean));
  if(matches.length===1)return matches[0];
}

// A surname must map to exactly one season UUID, never silently pick a namesake.
export function resolveLineup(report:Report|undefined, roster:Player[]): Lineup|undefined {
  if(!report || !/^https:\/\/(www\.nocerinalive\.it|calciowebpuglia\.it|www\.forzanocerina\.it|www\.tuttoseried\.com|www\.risorgimentonocerino\.net)\//.test(report.source))return;
  const rows:Player[][]=[];
  const participants:Player[]=[];
  for(const row of report.rows) {
    if(!row.length || row.length>5)return;
    const line:Player[]=[];
    for(const name of row) {
      const player=playerFor(name,roster);
      if(!player || participants.includes(player))return;
      line.push(player);
      participants.push(player);
    }
    rows.push(line);
  }
  if(participants.length!==11 || rows[0]?.length!==1 || rows[0][0]?.role!=='Portiere')return;
  const subs:Lineup['subs']=[];
  for(const swap of report.subs){
    const player=playerFor(swap.name,roster);
    const out=playerFor(swap.out,roster);
    if(!out || !participants.includes(out) || subs.some(s=>s.out===out) ||
       !player || participants.includes(player))return;
    participants.push(player);
    subs.push({out,player,minute:swap.minute});
  }
  return {source:report.source,rows,subs,participants};
}

const plain=(html:string)=>html.replace(/<[^>]*>/g,' ').replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(Number(n)))
  .replace(/&nbsp;/gi,' ').replace(/&(?:rsquo|apos);/gi,"'").replace(/&ndash;/gi,'–').replace(/\s+/g,' ').trim();

// Only use match reports for the correct opponent and match day. Refuse previews,
// unused bench lists and unrecognised substitutions instead of filling the field.
export function readReport(post:Post,game:Match,roster:Player[]):Report|undefined {
  const day=Date.parse(game.kickoff.slice(0,10));
  const delay=Date.parse(post.date.slice(0,10))-day;
  const official=/(?:formazion[ei]|undici)[-_ ]ufficial[ei]/i.test(post.link+' '+plain(post.content.rendered).slice(0,480));
  if((game.status!=='finished'&&(!official||delay!==0))||!Number.isFinite(delay)||delay<0||delay>2*86400000||
    /probabil|convocat|pronostic|anteprima|pre-partita|pagelle/i.test(post.link))return;
  const body=plain(post.content.rendered);
  if(game.status!=='finished'&&/probabil[ei] formazion|ipotetico undici/i.test(body))return;
  const opponent=key(/nocerina/i.test(game.home)?game.away:game.home);
  const section=/\bnocerina\s*(?:\([\d -]+\))?\s*[:–—-]\s*/ig;
  for(const match of body.matchAll(section)){
    const index=match.index??0;
    if(!key(body.slice(Math.max(0,index-650),index+700)).includes(opponent))continue;
    const text=body.slice(index+match[0].length,index+match[0].length+520);
    const end=text.search(/\s+(?:a disp(?:osizione)?[.: ]|in panchina|panchina[: ]|all(?:enatore)?[.: ]|a disposizione|riserve:|arbitro:|marcatori:|reti:)/i);
    if(end<0)continue;
    const list=text.slice(0,end).replace(/\(\s*cap\.?\s*\)/gi,'').replace(/[.,; ]+$/,'');
    const subs:Report['subs']=[];
    const lines:string[][]=[];
    let valid=true;
    for(const line of list.split(';')){
      const row:string[]=[];
      for(const token of line.split(',')){
        const part=token.trim().match(/^([^()]+?)(?:\s*\(\s*(?:dal\s+)?(\d{1,3})[’′'°´]?\s*([ps]\.?\s*t\.?)?\s+([^()]+?)\s*\))?$/i);
        if(!part?.[1]){valid=false;break}
        const player=playerFor(part[1],roster);
        if(!player){valid=false;break}
        const name=surname(player.name);
        row.push(name);
        if(part[4]){
          const minute=Number(part[2])+(/^s/i.test(part[3]??'')?45:0);
          const entered=playerFor(part[4],roster);
          if(!entered||minute<1||minute>130){valid=false;break}
          subs.push({name:surname(entered.name),out:name,minute});
        }
      }
      lines.push(row);
    }
    if(!valid || (!subs.length&&game.status==='finished'))continue;
    let rows=lines;
    if(lines.length<4){
      const names=lines.flat();
      rows=['Portiere','Difensore','Centrocampista','Attaccante'].map(role=>
        names.filter(n=>playerFor(n,roster)?.role===role));
    }
    const result={rows,subs:subs.sort((a,b)=>(a.minute??0)-(b.minute??0)),source:post.link};
    if(resolveLineup(result,roster))return result;
  }
}
