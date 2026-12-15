import { TeamBadge } from './TeamBadge';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { theme } from '@/constants/theme';
import offline from '@/constants/offline.json';
import { supabase } from '@/lib/supabase';
import { fixtures, standings, liveStreams, players, type Match, type Player, type Team, type Article } from '@/services/club';
import { leagueTable } from '@/lib/matchday';

const { colors, typography, spacing, surfaces } = theme;
export const s = StyleSheet.create({
  card: { ...surfaces.card, padding: spacing.lg, gap: spacing.md },
  row: { flexDirection:'row', alignItems:'center', gap:spacing.sm },
  line: { paddingVertical:spacing.md, gap:spacing.xs, borderTopColor:colors.border,borderTopWidth:1 },
  body: { ...typography.body,color:colors.text },
  meta: { ...typography.body,fontSize:13,color:colors.textSecondary },
  label: { ...typography.label,color:colors.text },
  gold: { color:colors.gold },
  title: { ...typography.title,color:colors.text },
  tab: { paddingVertical:spacing.sm,paddingHorizontal:spacing.md,borderRadius:theme.radii.pill,backgroundColor:colors.border },
  active: { backgroundColor:colors.primary },
  flex: { flex:1 },
});
export const date = (iso:string) => new Date(iso).toLocaleString('it-IT',{
  day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Rome',
});
export const cached = 'Dati offline del '+date(offline.date)+' · ora italiana';
export function Score({game}:{game:Match}) {
 const live=game.status==='live';
 return <View style={{gap:spacing.sm}}>
   <Text style={[s.meta,live&&s.gold]}>{live?'IN DIRETTA':game.status==='finished'?'FINALE':'IN PROGRAMMA'} · {date(game.kickoff)}</Text>
   <View style={s.row}>
     <TeamBadge name={game.home} size={22}/>
     <Text style={[s.label,s.flex]}>{game.home}</Text>
     <Text style={s.title}>{game.status==='scheduled'?'vs':game.home_score+' – '+game.away_score}</Text>
     <Text style={[s.label,s.flex,{textAlign:'right'}]}>{game.away}</Text>
      <TeamBadge name={game.away} size={22}/>
   </View>
 </View>;
}

type ClubData = { date: string; matches: Match[]; teams: Team[]; articles: Article[]; players: Player[] };
const fallback: ClubData={ ...offline, articles: [], matches:offline.matches as Match[] };
const ClubContext = createContext<{
  data: ClubData; local: boolean; previousMatches:boolean; error: string; update: () => Promise<void>; fallbackKeys: string[];
} | null>(null);

export function useClub() {
  const context = useContext(ClubContext);
  if (!context) throw Error('ClubProvider assente');
  return context;
}

export function ClubProvider({ children }: PropsWithChildren) {
 const [data,setData]=useState(fallback);
 const [fallbackKeys,setFallbackKeys]=useState(['matches','teams','articles','players']);
 const [error,setError]=useState('');
 const lastMatches=useRef<Match[]>(fallback.matches);
 const loading = useRef(false);
 const queued = useRef(false);
 const update=useCallback(async()=>{
    if(!supabase)return;
    if(loading.current){queued.current=true;return}
    loading.current=true;
    try{
      const missing: string[] = [];
      const read = async <T,>(key: string, query: () => Promise<T[]>, cache: T[]) => {
        try {
          const result = await query();
          if (result.length || key==='articles') return result;
        } catch { /* each section can independently fall back */ }
        missing.push(key);
        return cache;
      };
      const [matches,teams,roster,articles]=await Promise.all([
        read('matches',fixtures,lastMatches.current),
        read('teams',async()=>leagueTable(await standings()),fallback.teams),
        read('players',players,fallback.players),
        read('articles',liveStreams,fallback.articles),
      ]);
      if(!missing.includes('matches'))lastMatches.current=matches;
      setData({date:new Date().toISOString(),matches,teams,players:roster,articles});
      setFallbackKeys(missing);
      setError(missing.length ? 'Alcuni dati sono offline. Tocca per riprovare.' : '');
    }catch{ setError('Aggiornamento non riuscito. Tocca per riprovare.'); }
    finally {
      loading.current=false;
      if(queued.current){queued.current=false;void update()}
    }
 },[]);
 useEffect(()=>{
   if (!supabase) return;
   void update();
   const db=supabase;
   let debounce: ReturnType<typeof setTimeout>;
   function changed(){
     clearTimeout(debounce);
     debounce=setTimeout(()=>{if(AppState.currentState==='active')void update()},250);
   }
   const channel=db.channel('molosso-matchday')
     .on('postgres_changes',{event:'*',schema:'public',table:'matches'},changed)
     .on('postgres_changes',{event:'*',schema:'public',table:'standings'},changed)
     .on('postgres_changes',{event:'*',schema:'public',table:'news_videos'},changed)
     .on('postgres_changes',{event:'*',schema:'public',table:'players'},changed)
     .subscribe(status=>{if(status==='SUBSCRIBED')changed()});
   const timer=setInterval(()=>{if(AppState.currentState==='active')void update()},60000);
   const sub=AppState.addEventListener('change',v=>{if(v==='active')void update()});
   return ()=>{clearInterval(timer);clearTimeout(debounce);sub.remove();void db.removeChannel(channel)};
 },[update]);
 return <ClubContext.Provider value={{data,local:fallbackKeys.includes('matches'),previousMatches:data.matches!==fallback.matches,error,update,fallbackKeys}}>{children}</ClubContext.Provider>;
}
