import AsyncStorage from '@react-native-async-storage/async-storage';
import { bounded, readCalendar, validCalendar } from '@/lib/calendarCache';
import {syncWidget} from '@/lib/widget';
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
const cacheKey='molossolive.calendar.v1.'+(process.env.EXPO_PUBLIC_SUPABASE_URL||'demo');
const ClubContext = createContext<{
  data: ClubData; local: boolean; calendarLoading:boolean; calendarNote:string; error: string; update: () => Promise<void>; fallbackKeys: string[];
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
 const [calendarLoading,waitForCalendar]=useState(!!supabase);
 const [calendarNote,note]=useState(cached);
 const saved=useRef('');
 const ready=useRef(false);
 const loading = useRef(false);
 const queued = useRef(false);
 const update=useCallback(async()=>{
    if(!supabase||!ready.current)return;
    if(loading.current){queued.current=true;return}
    loading.current=true;
    const read=async<T,>(get:()=>Promise<T[]>,empty=false)=>{
      try{const rows=await bounded(get());if(rows.length||empty)return rows}catch{}
    };
    try{
      const extras=Promise.all([read(async()=>leagueTable(await standings())),read(players),read(liveStreams,true)]);
      const matches=await read(fixtures);
      if(validCalendar(matches)){
        const savedAt=new Date().toISOString();
        setData(old=>({...old,date:savedAt,matches}));
        setFallbackKeys(old=>old.filter(k=>k!=='matches'));
        note('Calendario salvato il '+date(savedAt)+' · ora italiana');
        const json=JSON.stringify(matches);
        syncWidget(matches);
        if(saved.current!==json){
          saved.current=json;
          void AsyncStorage.setItem(cacheKey,JSON.stringify({savedAt,matches})).catch(()=>{
            if(saved.current===json)saved.current='';
          });
        }
      }else{
        setFallbackKeys(old=>old.includes('matches')?old:[...old,'matches']);
      }
      waitForCalendar(false);
      const [teams,roster,articles]=await extras;
      const missing=[...(!validCalendar(matches)?['matches']:[]),...(!teams?['teams']:[]),
        ...(!roster?['players']:[]),...(!articles?['articles']:[])];
      setData(old=>({...old,teams:teams??old.teams,players:roster??old.players,articles:articles??[]}));
      setFallbackKeys(missing);
      setError(missing.length?'Alcuni dati sono offline. Tocca per riprovare.':'');
    }finally{
      waitForCalendar(false);
      loading.current=false;
      if(queued.current){queued.current=false;void update()}
    }
 },[]);
 useEffect(()=>{
   if (!supabase) return;
   let active=true;
   // Load disk before enabling refresh, so a slow local read can never undo a network update.
   void bounded(AsyncStorage.getItem(cacheKey),1200).then(raw=>{
     if(!active)return;
     const snapshot=readCalendar(raw,offline.date);
     if(!snapshot)return;
     setData(old=>({...old,date:snapshot.savedAt,matches:snapshot.matches}));
     note('Calendario salvato il '+date(snapshot.savedAt)+' · ora italiana');
     saved.current=JSON.stringify(snapshot.matches);
     waitForCalendar(false);
   }).catch(()=>{}).finally(()=>{if(active){ready.current=true;void update()}});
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
   return ()=>{active=false;clearInterval(timer);clearTimeout(debounce);sub.remove();void db.removeChannel(channel)};
 },[update]);
 return <ClubContext.Provider value={{data,local:fallbackKeys.includes('matches'),calendarLoading,calendarNote,error,update,fallbackKeys}}>{children}</ClubContext.Provider>;
}
