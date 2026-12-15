import type { Match } from '@/services/club';

export const frameNames = ['San Francesco Live','Prima Pagina Gazzetta del Molosso','Figurina Storica 1910','San Francesco 1910'] as const;
export type FrameName = typeof frameNames[number];

const day = new Intl.DateTimeFormat('it-IT',{timeZone:'Europe/Rome',day:'2-digit',month:'2-digit',year:'numeric'});
const time = new Intl.DateTimeFormat('it-IT',{timeZone:'Europe/Rome',hour:'2-digit',minute:'2-digit'});

export function photoMatch(games:Match[],now:number) {
  const valid = games.filter(g=>Number.isFinite(Date.parse(g.kickoff)) && /\bnocerina\b/i.test(g.home+' '+g.away))
    .sort((a,b)=>Date.parse(b.kickoff)-Date.parse(a.kickoff));
  return valid.find(g=>g.status==='live')
    ?? valid.find(g=>day.format(Date.parse(g.kickoff))===day.format(now))
    ?? valid.find(g=>g.status==='finished')
    ?? valid.reverse().find(g=>Date.parse(g.kickoff)>now);
}

export function matchStamp(game:Match | undefined,now:number) {
  if (!game) return {date:day.format(now),score:'',label:'MATCHDAY'};
  const date = Date.parse(game.kickoff);
  const score = game.status==='scheduled' ? time.format(date) : game.home_score+' – '+game.away_score;
  return {date:day.format(date), score:game.home+'   '+score+'   '+game.away,
    label:game.status==='scheduled' ? 'CALCIO D’INIZIO' : game.status==='live' ? 'IN DIRETTA' : 'FINALE'};
}
