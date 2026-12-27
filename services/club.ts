import { validRating, type Ballot, type RatingTotal } from '@/lib/ratings';
import { client, identify } from '@/lib/supabase';

export type Incident = {
  kind:'goal'|'yellow'|'red'|'sub'; minute:number|null; added?:number; player:string;
  out?:string; side?:'home'|'away'; source:string;
};
export type Commentary = {
  checked:string; status:'live'|'finished'; home:number; away:number;
  first_added?:number; second_added?:number; first_since?:string; second_since?:string;
  phase?:'first'|'break'|'second'|'end'; minute?:number; added?:number;
  events:Incident[];
};
export type Desk = {
  rev?:string;aligned_from?:string;score?:boolean;events?:boolean;
  clock?:{phase:'first'|'second'|'break';seconds:number;at:string;added?:number};
  NocerinaLive?:string;ForzaNocerina?:string;
};
export type Match = {
  desk?:Desk|null;
  live_since?:string|null; commentary?:Commentary|null;
  id: string; kickoff: string; home: string; away: string; competition: string;
  home_score: number | null; away_score: number | null; status: 'scheduled' | 'live' | 'finished';
};
export type Team = {
  season: number; position: number; team: string; points: number; played: number; difference: number;
  won?: number | null; drawn?: number | null; lost?: number | null;
};
export type Player = { id: string; name: string; role: string; season: number; departed_on?:string|null };
export type Article = {
  title: string; source: string; kind: string; published_at: string; url: string;
  is_live?: boolean | null; live_checked_at?: string | null; studio_checked_at?: string | null;
};
async function rows<T>(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as T[];
}
export const fixtures = () => rows<Match>(client().from('matches').select('*').order('kickoff', {ascending:false}).limit(100));
export const matchById = async (id: string) => (await rows<Match>(client().from('matches').select('*').eq('id',id)))[0];
export const standings = () => rows<Team>(client().from('standings').select('*').order('season',{ascending:false}).order('position'));
export const players = () => rows<Player>(client().from('players').select('*').or('active.eq.true,departed_on.not.is.null').order('season',{ascending:false}).order('name'));
export async function liveStreams() {
  const active = () => client().from('news_videos').select('*');
  try {
    return await rows<Article>(active().or('is_live.eq.true,studio_checked_at.not.is.null')
      .order('live_checked_at',{ascending:false}));
  } catch (e) {
    // Older databases still support radio.
    if ((e as {code?:string})?.code !== '42703') throw e;
    return rows<Article>(active().eq('is_live',true).order('live_checked_at',{ascending:false}));
  }
}
export async function showById(id:string) {
  if(!/^[\w-]{11}$/.test(id))return;
  const [article]=await rows<Article>(client().from('news_videos').select('*')
    .eq('url','https://www.youtube.com/watch?v='+id).limit(1));
  if(article) return {...article,videoId:id};
}

export type MediaFilter = 'all' | 'video' | 'news';
export const publishers = {
  NocerinaLive: ['NocerinaLive','YouTube · Nocerina Live'],
  ForzaNocerina: ['ForzaNocerina','YouTube · ForzaNocerina'],
} as const;
export type Publisher = keyof typeof publishers;
export type SourceFilter = 'all' | Publisher;
export const mediaPageSize = 24;

function mediaQuery(filter:MediaFilter, source:SourceFilter) {
  let query = client().from('news_videos').select('*');
  // The DB accepts canonical youtube.com/watch?v= links and the two RSS domains.
  const youtube = 'https://%youtube.com/watch?v=%';
  if (filter === 'video') query = query.ilike('url',youtube);
  if (filter === 'news') query = query.not('url','ilike',youtube);
  if (source!=='all') query=query.in('source',publishers[source]);
  return query.order('published_at',{ascending:false}).order('url',{ascending:true});
}

export async function mediaPage(filter: MediaFilter, offset: number, signal: AbortSignal, source: SourceFilter='all') {
  const records = await rows<Article>(mediaQuery(filter,source)
    .range(offset,offset+mediaPageSize).abortSignal(signal));
  const entries = records.slice(0,mediaPageSize);
  const more = records.length > mediaPageSize;
  // A lead from outside the first page must not advance the archive offset.
  let extra:Article[]=[];
  if(offset===0 && source==='all' && more){
    const missing=(Object.keys(publishers) as Publisher[]).find(p=>
      !entries.some(item=>publishers[p].some(name=>name===item.source)));
    if(missing)extra=await rows<Article>(mediaQuery(filter,missing).limit(1).abortSignal(signal)).catch(()=>[]);
  }
  return {entries,more,extra};
}
export async function votes(matchId: string) {
  if (!(await client().auth.getSession()).data.session) return {};
  const data = await rows<{player_id:string;rating:number}>(client().from('fan_ratings')
    .select('player_id,rating').eq('match_id',matchId));
  return Object.fromEntries(data.map(v => [v.player_id,v.rating]));
}
export function ratingTotals(matchId: string) {
  return rows<RatingTotal>(client().from('rating_totals')
    .select('player_id,vote_count,rating_sum,players(name)').eq('match_id',matchId).gt('vote_count',0));
}

export async function submitRatings(matchId: string, ratings: Ballot) {
  const scores = Object.values(ratings);
  if (!scores.length || !scores.every(validRating)) throw Error('Voti non validi');
  await identify();
  const {error} = await client().rpc('submit_ratings',{p_match_id:matchId,p_ratings:ratings});
  if (error) throw error;
}

export async function registerToken(token: string, platform: string) {
  await identify();
  const { error } = await client().rpc('register_device',{p_token:token,p_platform:platform});
  if (error) throw Error(error.message === 'device_already_linked' ? 'device_already_linked' : 'registration_failed');
}

export async function goalAlerts(enabled: boolean | null = null) {
  await identify();
  const { data, error } = await client().rpc('goal_alerts', { p_enabled: enabled });
  if (error || typeof data !== 'boolean') throw Error('Avvisi non disponibili');
  return data;
}

export async function notificationTopics(topics:import('@/lib/notifications').Topic[]|null=null) {
  await identify();
  const {data,error}=await client().rpc('notification_topics',{p_topics:topics});
  if(!error && data == null)throw Error('device_missing');
  if(error||!Array.isArray(data))throw Error('Impostazioni non disponibili');
  return data as import('@/lib/notifications').Topic[];
}
