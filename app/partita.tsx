import {useVisibleEffect} from '@/lib/useVisibleEffect';
import {Action} from '@/components/arena/Common';
import {Field,ResultPrint} from '@/components/live/MatchExtras';
import { useCallback, useMemo, useState } from 'react';
import {useDesktop} from '@/components/desktop/layout';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '@/constants/theme';
import offline from '@/constants/offline.json';
import { s, Score, useClub } from '@/components/Stadium';
import { supabase } from '@/lib/supabase';
import { Commentary } from '@/components/live/Commentary';
import { MatchClock } from '@/components/live/MatchClock';
import { RatingBoard } from '@/components/RatingBoard';
import { seasonRoster } from '@/lib/ratings';
import { matchById, type Match } from '@/services/club';

export default function Partita(){
 const {id}=useLocalSearchParams<{id:string}>();
 const {data,calendarNote,calendarLoading,fallbackKeys,refreshMatch}=useClub();
 const [now,setNow]=useState(Date.now);
 const [archive,setArchive]=useState<Match>();
 const [error,setError]=useState('');
 const current=data.matches.find(g=>g.id===id);
 const game=calendarLoading?undefined:current??(archive?.id===id?archive:undefined);
 const available=useMemo(()=>game?seasonRoster(game,data.players):[],[game?.kickoff,!!game,data.players]);
 const roster=useMemo(()=>available.length||!game?available:seasonRoster(game,offline.players),[available,game?.kickoff]);
 const local=fallbackKeys.includes('matches')||fallbackKeys.includes('players')||!available.length;
 // Live and the detail page share one subscription, one score and one roster.
 useVisibleEffect(useCallback(()=>{
   void refreshMatch();
 },[id,refreshMatch]));
 useVisibleEffect(useCallback(()=>{
   setError('');
   if(current||calendarLoading)return;
   if(!supabase||!/^[a-z0-9-]{3,80}$/.test(id)){setError('Partita non trovata.');return}
   let alive=true;
   // Direct links to an older game outside the shared 100-match calendar.
   void matchById(id).then(found=>{
     if(!alive)return;
     if(found)setArchive(found);else setError('Partita non trovata.');
   }).catch(()=>{if(alive)setError('Connessione non disponibile. Riprova tra poco.')});
   return ()=>{alive=false};
 },[id,!!current,calendarLoading]));
 useVisibleEffect(useCallback(()=>{
   if(game?.status!=='scheduled')return;
   const start=Date.parse(game.kickoff);
   let timer:ReturnType<typeof setTimeout>;
   function check(){
     const time=Date.now();
     setNow(time);
     if(time<start)timer=setTimeout(check,Math.min(start-time,2_000_000_000));
     else void refreshMatch();
   }
   check();
   return ()=>clearTimeout(timer);
 },[game?.status,game?.kickoff,refreshMatch]));
 const desktop=useDesktop();
 return <LinearGradient colors={theme.gradients.stadium} style={s.flex}><SafeAreaView style={s.flex}>
   <ScrollView contentContainerStyle={{width:'100%',maxWidth:desktop?830:540,alignSelf:'center',padding:16,gap:20}}>
    <Pressable onPress={()=>router.canGoBack()?router.back():router.replace('/')} accessibilityRole="button"><Text style={s.label}>‹ MolossoLive</Text></Pressable>
    {game?.status==='finished'&&<Action secondary onPress={()=>router.push({pathname:'/gazzetta',params:{id:game.id}})}>Sfoglia la Gazzetta del Molosso</Action>}
    {game?.status==='finished'&&<Commentary game={game} collapsible/>}
    {game?.status==='finished'
      ? <RatingBoard key={game.id+String(local)} game={game} local={local} roster={roster}/>
      : game ? <View style={s.card}><Text style={s.title}>{game.competition}</Text><Score game={game}/>
        {(game.status==='live'||Date.parse(game.kickoff)<=now)&&<MatchClock game={game} style={s.gold}/>}</View>
      : !error&&<Text style={s.meta}>Caricamento…</Text>}
    {game?.status==='finished'&&<ResultPrint game={game}/>}
    {game&&game.status!=='finished'&&<Field key={game.id} game={game} roster={roster} local={local}/>}
    {game?.status==='live'&&<Commentary game={game}/>}
    {!calendarLoading&&local&&game?.status!=='finished'&&<Text style={s.meta}>{calendarNote}</Text>}
    {!!error&&<Text accessibilityRole="alert" style={s.gold}>{error}</Text>}
   </ScrollView>
 </SafeAreaView></LinearGradient>;
}
