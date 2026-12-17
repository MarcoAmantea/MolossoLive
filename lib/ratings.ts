import type { Match, Player } from '@/services/club';

export type Ballot = Record<string,number>;
export type RatingTotal = {
  player_id: string; vote_count: number; rating_sum: number; players?: {name: string};
};

export function validRating(value: number) {
  return typeof value === 'number' && value >= 4 && value <= 10 && Number.isInteger(value * 2);
}

export function seasonRoster(game: Match, players: Player[]) {
  const day = new Date(game.kickoff);
  const season = day.getUTCFullYear() - (day.getUTCMonth() < 6 ? 1 : 0);
  const date=day.toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'});
  return players.filter(p => p.season === season && (!p.departed_on||date<p.departed_on));
}

export function personalTotals(roster: Player[], ratings: Ballot): RatingTotal[] {
  return roster.flatMap(p => {
    const value = ratings[p.id];
    return value !== undefined && validRating(value)
      ? [{player_id:p.id, vote_count:1, rating_sum:value}] : [];
  });
}

export function summarize(roster: Player[], totals: RatingTotal[]) {
  const names = new Map(roster.map(p=>[p.id,p.name]));
  let sum = 0, count = 0;
  const ranked = totals.filter(t => t.vote_count > 0).map(t => {
    sum += Number(t.rating_sum);
    count += Number(t.vote_count);
    return {
      id:t.player_id, name:names.get(t.player_id) ?? t.players?.name ?? 'Giocatore',
      average:t.rating_sum/t.vote_count, votes:t.vote_count,
    };
  }).sort((a,b) => b.average-a.average || b.votes-a.votes || a.name.localeCompare(b.name,'it'));
  return {average:count ? sum/count : null, count, ranked};
}

export type Summary = ReturnType<typeof summarize>;
export const displayRating = (n: number) => n.toFixed(1).replace('.',',');
