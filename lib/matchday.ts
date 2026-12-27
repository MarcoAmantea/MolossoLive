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

// The score feed has no referee stopwatch. Anchor to shared timestamps, never
// count local ticks, so reopening the app or resuming from sleep stays in sync.
export function matchClock(game:Match,now:number) {
  return clockReading(game,now).text;
}
export function clockReading(game:Match,now:number):{text:string;period:number;seconds?:number;extra?:number} {
  const stopped=(text:string,period=0)=>({text,period});
  if(game.status==='finished')return stopped('Finale',3);
  if(game.status==='scheduled'){
    if(!awaitingKickoff(game,now))return stopped('In programma');
    const seconds=Math.floor((now-Date.parse(game.kickoff))/1000);
    if(seconds>=3600)return stopped('Inizio da confermare');
    const display=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
    return stopped('Inizio da confermare\n+'+display+' dall’orario previsto');
  }
  const manual=game.desk?.clock;
  if(manual?.phase==='break')return stopped('Intervallo',1);
  if(manual && Number.isFinite(Date.parse(manual.at))){
    const seconds=manual.seconds+Math.max(0,Math.floor((now-Date.parse(manual.at))/1000));
    const end=manual.phase==='second'?5400:2700;
    const label=manual.phase==='second'?'2° tempo':'1° tempo';
    const display=(n:number)=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
    if(seconds>end+30*60)return stopped('In diretta');
    const text=seconds>=end?'Recupero'+(manual.added?' +'+manual.added+'′':'')+'\n'+end/60+'+'+display(seconds-end):label+'\n'+display(seconds);
    return {text,period:manual.phase==='second'?2:0,seconds,extra:manual.added};
  }
  const report=game.commentary?.status==='live'?game.commentary:undefined;
  if(report?.phase==='end')return stopped('In attesa del finale',2);
  if(report?.phase==='break')return stopped('Intervallo',1);
  const scheduled=Date.parse(game.kickoff);
  const seen=Date.parse(game.live_since??'');
  const confirmed=Date.parse(report?.first_since??'');
  const start=Number.isFinite(confirmed)&&confirmed<=now?confirmed:
    Number.isFinite(seen)&&(seen<scheduled||seen>scheduled+5*60000)?seen:scheduled;
  if(!Number.isFinite(start)||!Number.isFinite(now))return stopped('In diretta');
  const elapsed=Math.max(0,Math.floor((now-start)/1000));
  // Without a phase signal, budget three minutes for first-half stoppage
  // and a 15-minute break. Never label that estimate as a confirmed whistle.
  const pause=(45+(report?.first_added??3))*60;
  const observed=Date.parse(report?.checked??'');
  const announced=report?.phase==='second';
  const second=announced||elapsed>=pause+900;
  const freshFirst=report?.phase==='first' && now-observed<4*60000 && (report.minute??0)>=45;
  if(!second && !freshFirst && elapsed>=pause)return stopped('≈ Intervallo',1);
  const restart=Date.parse(report?.second_since??'');
  const origin=Number.isFinite(restart)?restart:start+(pause+900)*1000;
  let seconds=second?2700+Math.max(0,Math.floor((now-origin)/1000)):elapsed;
  // A published minute is a lower bound. Keep it anchored to its first
  // observation rather than restarting the timer on every score refresh.
  if(report?.minute && Number.isFinite(observed) && observed<=now && announced===second){
    const floor=60*(report.minute+(report.added??0)-1);
    seconds=Math.max(seconds,floor+Math.floor((now-observed)/1000));
  }
  if(seconds>=120*60)return stopped('In diretta');
  const end=second?5400:2700;
  const extra=second?report?.second_added:report?.first_added;
  const pad=(n:number)=>String(n).padStart(2,'0');
  const display=(n:number)=>pad(Math.floor(n/60))+':'+pad(n%60);
  const text=seconds>=end?'Recupero'+(extra?' +'+extra+'′':'')+'\n≈ '+(end/60)+'+'+display(seconds-end):
    (second?'2° tempo':'1° tempo')+'\n≈ '+display(seconds);
  return {text,period:second?2:0,seconds,extra};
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

// Keep the final score and post-match actions on the home screen for the matchday.
export function featuredMatch(matches:Match[],now:number) {
  const next=chooseMatch(matches,now);
  if(!next||next.status!=='scheduled'||Date.parse(next.kickoff)-now<=90*60000)return next;
  const last=finishedGames(matches).find(m=>Date.parse(m.kickoff)<=now);
  return last&&now-Date.parse(last.kickoff)<12*3600000?last:next;
}

export function frontPage(game:Match){
  if(game.status!=='finished'||game.home_score==null||game.away_score==null)throw Error('Missing final score');
  const difference=(game.home_score-game.away_score)*(isClub(game.home)?1:-1);
  const headline=difference>0?(difference>=3?'Trionfo rossonero!':'Ruggito molosso!')
    :difference===0?'Finisce in parità':'Nocerina battuta';
  const goals=matchIncidents(game).filter(e=>e.kind==='goal'&&e.player.trim()).slice().reverse().map(e=>
    (e.minute==null?'':e.minute+(e.added?'+'+e.added:'')+'′ ')+e.player+(e.side?' ('+game[e.side]+')':''));
  return {headline,goals,missing:goals.length<game.home_score+game.away_score};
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
function confirmed(items:Article[],now:number,video=false) {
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
    const isVideo=/diretta video|video diretta|diretta tv|telecronaca|live streaming/i.test(title)&&!/radio|studio stadio|audio/i.test(title);
    if(isVideo!==video)continue;
    const id=youtubeId(a.url);
    if(id&&![...found.values()].some(s=>s.id===id))found.set(station,{id,title,station});
  }
  return found;
}

export function onMatchday(now:number,game?:Match){
  if(!game||game.status==='finished')return false;
  const kickoff=Date.parse(game.kickoff);
  return Number.isFinite(kickoff)&&italianDay.format(kickoff)===italianDay.format(now)&&
    now>=kickoff-90*60000&&now<kickoff+4*3600000;
}
export type StudioShow = Article & {videoId:string; station:Station; expires:number};
export function studioShows(items:Article[],games:Match[],now:number):StudioShow[] {
  if(!items.some(a=>a.studio_checked_at) || games.some(g=>g.status==='live'||onMatchday(now,g)))return [];
  const shows:StudioShow[]=[];
  for(const a of items){
    if(!a.studio_checked_at||a.is_live||!a.title?.trim()||a.kind==='diretta')continue;
    const station=stationFor(a.source),videoId=youtubeId(a.url),checked=Date.parse(a.studio_checked_at);
    if(!station||!videoId||!Number.isFinite(checked)||checked>now+60000||now>=checked+360000)continue;
    if(!shows.some(s=>s.station===station||s.videoId===videoId))
      shows.push({...a,station,videoId,expires:checked+360000});
  }
  return shows.sort((a,b)=>a.station.localeCompare(b.station));
}

export function matchVideo(items:Article[],now:number,game?:Match){
  if(!game||!onMatchday(now,game))return;
  const opponent=isClub(game.home)?game.away:game.home;
  const stream=[...confirmed(items,now,true).values()].find(v=>v.title.toLowerCase().includes(opponent.toLowerCase())&&
    !game.desk?.[v.station]&&game.desk?.NocerinaLive!==v.id&&game.desk?.ForzaNocerina!==v.id);
  if(stream)return {url:'https://www.youtube.com/watch?v='+stream.id,paid:false};
}
export function radioStations(items:Article[],now:number,game?:Match):Broadcast[]{
  if(!game||!onMatchday(now,game))return [];
  const byName=confirmed(items,now);
  for(const station of ['NocerinaLive','ForzaNocerina'] as const){
    const id=game.desk?.[station];
    if(id==='off')byName.delete(station);
    else if(id&&/^[\w-]{11}$/.test(id)){
      for(const [name,item] of byName)if(item.id===id)byName.delete(name);
      byName.set(station,{id,station,title:game.home+' – '+game.away+' · Regia Live'});
    }
  }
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
