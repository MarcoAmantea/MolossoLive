import {Action} from '@/components/arena/Common';
import {Field,ResultPrint} from '@/components/live/MatchExtras';
import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, Text, View } from 'react-native';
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
import { matchById, players, type Match, type Player } from '@/services/club';

export default function Partita(){
 const {id}=useLocalSearchParams<{id:string}>();
 const {data,calendarNote,calendarLoading}=useClub();
 const calendar=useRef(data.matches);
 calendar.current=data.matches;
 const [now,setNow]=useState(Date.now);
 const [fetched,setGame]=useState<Match>();
 const game=fetched??(calendarLoading?undefined:data.matches.find(g=>g.id===id));
 const [local,setLocal]=useState(true);
 const [roster,setRoster]=useState<Player[]>([]);
 const [error,setError]=useState('');
 useEffect(()=>{
  let active=true;
  let onlineBallot=false,hasRemote=false,version=0;
  async function load(){
   const request=++version;
   try{
    const remote=supabase?await matchById(id).catch(()=>undefined):undefined;
    const g=remote??calendar.current.find(g=>g.id===id);
    if(!active||request!==version)return;
    const team=g&&remote?await players().catch(()=>[]):[];
    if(!active||request!==version)return;
    const available=g?seasonRoster(g,team):[];
    if((hasRemote&&!remote)||(onlineBallot&&g?.status==='finished'&&!available.length)){
      setError('Connessione non disponibile. Riprovo tra poco.');
      return;
    }
    hasRemote=!!remote;
    onlineBallot=available.length>0;
    setLocal(!remote||!available.length);
    setRoster(available.length?available:g?seasonRoster(g,offline.players):[]);
    setGame(remote);setError(g?'':'Partita non trovata.');
   }catch{if(active)setError('Connessione non disponibile. Riprova tra poco.')}
  }
  void load();
  const timer=setInterval(()=>{if(AppState.currentState==='active')void load()},60000);
  const tick=setInterval(()=>setNow(Date.now()),15000);
  const foreground=AppState.addEventListener('change',s=>{if(s==='active'){setNow(Date.now());void load()}});
  const channel=supabase&&/^[a-z0-9-]{3,80}$/.test(id)?supabase.channel('partita-'+id)
    .on('postgres_changes',{event:'UPDATE',schema:'public',table:'matches',filter:'id=eq.'+id},()=>void load())
    .subscribe(status=>{if(status==='SUBSCRIBED')void load()}):null;
  return ()=>{
    active=false;clearInterval(timer);clearInterval(tick);foreground.remove();
    if(channel&&supabase)void supabase.removeChannel(channel);
  };
 },[id,calendarLoading]);
 return <LinearGradient colors={theme.gradients.stadium} style={s.flex}><SafeAreaView style={s.flex}>
   <ScrollView contentContainerStyle={{width:'100%',maxWidth:540,alignSelf:'center',padding:16,gap:20}}>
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
