import {dueFeeds,feedQueue,feeds,matchWindow,minute,scoreFallbackMs,type Feed} from '@/lib/refreshPolicy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { bounded, readCalendar, validCalendar } from '@/lib/calendarCache';
import {syncWidget,syncStandings} from '@/lib/widget';
import { TeamBadge } from './TeamBadge';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { theme } from '@/constants/theme';
import offline from '@/constants/offline.json';
import { supabase } from '@/lib/supabase';
import { fixtures, standings, liveStreams, players, type Match, type Player, type Team, type Article } from '@/services/club';
import { leagueTable, studioShows, type StudioShow } from '@/lib/matchday';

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
  data: ClubData; shows:StudioShow[]; local: boolean; calendarLoading:boolean; calendarNote:string; error: string; update: () => Promise<void>; refreshMatch:()=>Promise<void>; fallbackKeys: string[];
} | null>(null);

export function useClub() {
  const context = useContext(ClubContext);
  if (!context) throw Error('ClubProvider assente');
  return context;
}

export function ClubProvider({ children }: PropsWithChildren) {
 const [data,setData]=useState(fallback);
 const [fallbackKeys,setFallbackKeys]=useState(['matches','teams','articles','players']);
 const [failed,fail]=useState<string[]>([]);
 const [calendarLoading,waitForCalendar]=useState(!!supabase);
 const [calendarNote,note]=useState(cached);
 const run=useRef<(keys:readonly Feed[],urgent?:boolean)=>Promise<void>>(async()=>{});
 const update=useCallback(()=>run.current(feeds,true),[]);
 const refreshMatch=useCallback(()=>run.current(['matches']),[]);
 useEffect(()=>{
   const db=supabase;
   if(!db)return;
   let alive=true,ready=false,foreground=false,restore=true;
   let games=fallback.matches,stored='';
   const last:Partial<Record<Feed,number>>={};
   const versions:Partial<Record<Feed,string>>={};
   const timers:Partial<Record<Feed,ReturnType<typeof setTimeout>>>={};
   let timer:ReturnType<typeof setInterval>|undefined;
   let watchdog:ReturnType<typeof setTimeout>|undefined;
   let connected=false;
   function watchScore(){
     clearTimeout(watchdog);
     if(!foreground||!alive)return;
     const delay=scoreFallbackMs(games,Date.now(),connected);
     watchdog=setTimeout(()=>{
       if(!foreground||!alive)return;
       const now=Date.now();
       const interval=scoreFallbackMs(games,now,connected);
       if(interval<minute && now-(last.matches??0)>=interval-250)void run.current(['matches']);
       watchScore();
     },delay);
   }
   let channel:ReturnType<typeof db.channel>|undefined;
   function mark(key:Feed,ok:boolean){
     const toggle=(old:string[])=>ok?old.includes(key)?old.filter(k=>k!==key):old:old.includes(key)?old:[...old,key];
     setFallbackKeys(toggle);
     fail(toggle);
   }
   const queue=feedQueue(async(key,current)=>{
     try{
       const started=Date.now();
       const read={matches:fixtures,teams:async()=>leagueTable(await standings()),players,articles:liveStreams};
       const rows=await bounded<Match[]|Player[]|Team[]|Article[]>(read[key]());
       if(!current())return;
       if(key!=='articles'&&!rows.length)throw Error('empty');
       const json=JSON.stringify(rows);
       const now=Date.now();
       if(key==='matches'){
         if(!validCalendar(rows))throw Error('calendar');
         const savedAt=new Date(now).toISOString();
         const entering=!matchWindow(games,now)&&matchWindow(rows,now);
         games=rows;
         watchScore();
         // Re-arm the foreground goal indicator on resume even if the score didn't change.
         if(restore||versions.matches!==json){
           setData(old=>({...old,date:savedAt,matches:rows}));
           restore=false;
         }
         if(stored!==json){
           stored=json;
           note('Calendario salvato il '+date(savedAt)+' · ora italiana');
           void AsyncStorage.setItem(cacheKey,JSON.stringify({savedAt,matches:rows})).catch(()=>{
             if(stored===json)stored='';
           });
         }
         if(versions.matches!==json)syncWidget(rows);
         if(entering)void run.current(['articles']);
       }else if(versions[key]!==json){
         if(key==='teams')syncStandings(rows as Team[]);
         setData(old=>({...old,[key]:rows}));
       }
       versions[key]=json;last[key]=started;
       mark(key,true);
     }catch{
       if(current()){delete last[key];mark(key,false)}
     }finally{
       if(current()&&key==='matches')waitForCalendar(false);
     }
   });
   run.current=async(keys,urgent=false)=>{
     if(!alive||!ready||!foreground)return;
     await Promise.all(keys.map(key=>queue.request(key,urgent)));
   };
   function changed(key:Feed){
     // Coalesce row batches, never postpone a score behind a standings update.
     if(timers[key]!=null)return;
     timers[key]=setTimeout(()=>{
       delete timers[key];
       void run.current([key],true);
     },key==='matches'?40:250);
   }
   function stop(){
     foreground=false;
     queue.reset();
     clearInterval(timer);
     clearTimeout(watchdog);
     for(const k of feeds){clearTimeout(timers[k]);delete timers[k]}
     const previous=channel;channel=undefined;
     if(previous)void db!.removeChannel(previous);
   }
   function start(){
     if(!alive||foreground||!ready)return;
     foreground=true;restore=true;
     const live=db!.channel('molosso-matchday');
     channel=live;
     connected=false;
     let joined=false;
     function listen(key:Feed,table:string){
       live.on('postgres_changes',{event:'*',schema:'public',table},()=>{if(channel===live)changed(key)});
     }
     listen('matches','matches');listen('teams','standings');
     listen('articles','news_videos');listen('players','players');
     live.subscribe(status=>{
       if(channel!==live)return;
       connected=status==='SUBSCRIBED';
       watchScore();
       if(!connected)return;
       // Cover the gap between the initial snapshot and joining Realtime.
       if(joined)void update();
       else changed('matches');
       joined=true;
     });
     watchScore();
     void update();
     timer=setInterval(()=>{
       void run.current(dueFeeds(games,last,Date.now()));
     },minute);
   }
   const sub=AppState.addEventListener('change',state=>{
     if(state==='active')start();else stop();
   });
   void bounded(AsyncStorage.getItem(cacheKey),1200).then(raw=>{
     if(!alive)return;
     const snapshot=readCalendar(raw,offline.date);
     if(!snapshot)return;
     games=snapshot.matches;
     setData(old=>({...old,date:snapshot.savedAt,matches:snapshot.matches}));
     note('Calendario salvato il '+date(snapshot.savedAt)+' · ora italiana');
     stored=JSON.stringify(snapshot.matches);
     waitForCalendar(false);
   }).catch(()=>{}).finally(()=>{
     ready=true;
     if(AppState.currentState==null||AppState.currentState==='active')start();
   });
   return ()=>{alive=false;stop();sub.remove()};
 },[update]);
 const error=failed.length?'Alcuni dati sono offline. Tocca per riprovare.':'';
 // Only arm a local expiry while a show is confirmed. No additional feed or polling.
 const [revision,recheck]=useState(0);
 const unavailable=fallbackKeys.includes('articles')||fallbackKeys.includes('matches');
 const shows=useMemo(()=>unavailable?[]:studioShows(data.articles,data.matches,Date.now()),
   [data.articles,data.matches,unavailable,revision]);
 useEffect(()=>{
   if(!shows.length)return;
   const now=Date.now();
   const starts=data.matches.filter(g=>g.status==='scheduled').map(g=>Date.parse(g.kickoff)-90*60000).filter(t=>t>now);
   const expires=Math.min(...shows.map(s=>s.expires),...starts);
   const timer=setTimeout(()=>recheck(n=>n+1),Math.max(1,expires-now+1));
   const listener=AppState.addEventListener('change',state=>{if(state==='active')recheck(n=>n+1)});
   return ()=>{clearTimeout(timer);listener.remove()};
 },[shows,data.matches]);
 return <ClubContext.Provider value={{data,shows,local:fallbackKeys.includes('matches'),calendarLoading,calendarNote,error,update,refreshMatch,fallbackKeys}}>{children}</ClubContext.Provider>;
}
