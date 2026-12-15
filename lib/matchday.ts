import type { Article, Match, Team } from '@/services/club';

export const isClub = (name: string) => /\bnocerina\b/i.test(name);
export function finishedGames(matches: Match[]) {
  return matches.filter(m => m.status === 'finished' && (isClub(m.home) || isClub(m.away))
    && Number.isFinite(Date.parse(m.kickoff))).sort((a,b)=>Date.parse(b.kickoff)-Date.parse(a.kickoff));
}
const waitWindow=4*60*60*1000;
export function awaitingKickoff(game:Match, now:number) {
  const age=now-Date.parse(game.kickoff);
  return game.status==='scheduled' && age>=0 && age<waitWindow;
}

export function matchClock(game:Match,now:number) {
  if(game.status==='finished')return 'Finale';
  if(game.status==='scheduled')return awaitingKickoff(game,now)?'In attesa del calcio d’inizio':'In programma';
  const report=game.commentary;
  const age=now-Date.parse(report?.checked??'');
  if(report?.status==='live' && age>=-60000 && age<20*60000){
    if(report.phase==='break')return 'Intervallo';
    if(report.phase==='end')return 'In attesa del finale';
    if(report.minute && age<6*60000)
      return 'Ultimo agg. '+report.minute+(report.added?'+'+report.added:'')+'′';
  }
  // Source timestamps are observations, never a certified match clock.
  const scheduled=Date.parse(game.kickoff);
  const seen=Date.parse(game.live_since??'');
  const start=Number.isFinite(seen)&&seen>scheduled+3*60000?seen:scheduled;
  const elapsed=Math.max(0,Math.floor((now-start)/60000));
  if(!Number.isFinite(elapsed)||elapsed>=120)return 'In diretta';
  if(elapsed<45)return '≈ '+(elapsed+1)+'′';
  if(elapsed<60)return '≈ 45′+';
  if(elapsed<105)return '≈ '+(elapsed-14)+'′';
  return '≈ 90′+';
}

export function matchIncidents(game:Match) {
  const report=game.commentary;
  if(!report || game.status==='scheduled')return [];
  // Do not display a scorer from an obsolete score after a correction.
  return report.events.filter(e=>e.kind!=='goal'||(report.home===game.home_score && report.away===game.away_score));
}

export function chooseMatch(games: Match[], now: number) {
  const valid = games.filter(m => (isClub(m.home) || isClub(m.away)) && Number.isFinite(Date.parse(m.kickoff)))
    .sort((a,b) => Date.parse(a.kickoff)-Date.parse(b.kickoff));
  return valid.find(m => m.status === 'live')
    ?? valid.filter(m=>awaitingKickoff(m,now)).at(-1)
    ?? valid.find(m => m.status === 'scheduled' && Date.parse(m.kickoff) > now)
    ?? valid.reverse().find(m => m.status === 'finished');
}

export function remaining(kickoff: string, now: number) {
  const seconds = Math.max(0, Math.ceil((Date.parse(kickoff)-now)/1000));
  return [Math.floor(seconds/86400),Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60]
    .map(n => String(n).padStart(2,'0'));
}

export function leagueTable(teams: Team[]) {
  const season = Math.max(...teams.filter(t=>isClub(t.team)).map(t=>t.season));
  return teams.filter(t=>t.season===season).sort((a,b)=>a.position-b.position);
}

export function zone(position: number, total: number) {
  if (position === 1) return 'Promozione';
  if (position >= 2 && position <= 5) return 'Playoff';
  if (position > total-2) return 'Retrocessione';
  if (position > total-6) return 'Playout';
  return null;
}

const italianDay = new Intl.DateTimeFormat('it-IT', {
  timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function youtubeId(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    const host = url.hostname.replace(/^(www\.|m\.)/,'');
    const id = host === 'youtu.be' ? url.pathname.slice(1)
      : host !== 'youtube.com' ? null
      : url.pathname === '/watch' ? url.searchParams.get('v')
      : url.pathname.match(/^\/(?:live|embed|shorts)\/([\w-]{11})\/?$/)?.[1];
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch { return null; }
}

export function activeStream(items: Article[], now: number) {
  const today = italianDay.format(now);
  for (const article of [...items].sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at))) {
    if (article.is_live === false || (article.is_live !== true && !['live','diretta'].includes(article.kind))) continue;
    const published = Date.parse(article.published_at);
    const checked = Date.parse(article.live_checked_at ?? article.published_at);
    if (!Number.isFinite(published) || !Number.isFinite(checked) || published > now + 60000 ||
        italianDay.format(published) !== today || checked > now + 60000 || now-checked > 6*60000) continue;
    const id = youtubeId(article.url);
    if (id) return { id, title: article.title };
  }
  return null;
}

export type Station='NocerinaLive'|'ForzaNocerina';
export type Broadcast={id:string;title:string;station:Station};

function stationFor(source:string):Station|null{
  const name=source?.trim().replace(/^youtube\s*·\s*/i,'');
  if(/^nocerina\s*live(?:\.it)?$/i.test(name))return 'NocerinaLive';
  if(/^forza\s*nocerina(?:\.it)?$/i.test(name))return 'ForzaNocerina';
  return null;
}

// A video may be announced days ahead. Require a recent on-air confirmation.
function confirmed(items:Article[],now:number) {
  const found=new Map<Station,Broadcast>();
  const newest=[...items].sort((a,b)=>Date.parse(b.live_checked_at??'')-Date.parse(a.live_checked_at??''));
  for(const a of newest){
    const station=stationFor(a.source);
    if(!station||found.has(station)||a.is_live!==true||!a.live_checked_at||!a.title?.trim())continue;
    const checked=Date.parse(a.live_checked_at),published=Date.parse(a.published_at);
    if(!Number.isFinite(checked)||!Number.isFinite(published)||published>now+60000||
      checked>now+60000||now-checked>360000||italianDay.format(checked)!==italianDay.format(now))continue;
    const title=a.title.trim();
    if(/conferenza|intervista|highlights|replica|integrale|sintesi|post[- ]?(?:gara|partita)|calciomercato/i.test(title))continue;
    if(!/radio[\s-]*cronac|diretta studio stadio|cronaca audio|diretta audio|\bnocerina\s*(?:[–—-]|\bvs\b)\s*\w|[\wÀ-ÿ']\s*(?:[–—-]|\bvs\b)\s*nocerina\b/i.test(title))continue;
    const id=youtubeId(a.url);
    if(id&&![...found.values()].some(s=>s.id===id))found.set(station,{id,title,station});
  }
  return found;
}

export function radioStations(items:Article[],now:number,game?:Match):Broadcast[]{
  if(!game||game.status==='finished')return [];
  const kickoff=Date.parse(game.kickoff);
  if(!Number.isFinite(kickoff)||italianDay.format(kickoff)!==italianDay.format(now)||
    now<kickoff-90*60000||now>=kickoff+4*3600000)return [];
  const byName=confirmed(items,now);
  return [byName.get('NocerinaLive'),byName.get('ForzaNocerina')].filter((s):s is Broadcast=>!!s);
}

export function radioAudioUrl(value?:string) {
  if(!value)return null;
  try {
    const url=new URL(value);
    if(url.protocol!=='https:'||url.username||url.password||
      /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|googlevideo\.com)\.?$/i.test(url.hostname))return null;
    return url.href;
  }catch{return null}
}
