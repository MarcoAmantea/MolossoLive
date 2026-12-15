import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { CalendarDays, ChevronDown, ChevronUp } from 'lucide-react-native';
import { BarCard } from '@/components/live/BarCard';
import { cached, Score, s, useClub } from '@/components/Stadium';
import { barGap, barHeight } from '@/components/TabPage';
import { LiveHeader, Matchday } from '@/components/live/Matchday';
import { RadioCard, RadioDock } from '@/components/live/Radio';
import { Commentary } from '@/components/live/Commentary';
import { League } from '@/components/live/League';
import { colors } from '@/constants/theme';
import { radioStations, chooseMatch, leagueTable } from '@/lib/matchday';
import { supabase } from '@/lib/supabase';

export default function Live() {
  const { bottom } = useSafeAreaInsets();
  const {data,local,previousMatches,fallbackKeys,error,update} = useClub();
  const [now,setNow] = useState(Date.now);
  const [listening,listen] = useState<string|null>(null);
  const [panel,setPanel] = useState<'calendar'|'league'|'report'|null>(null);
  const expanded=panel==='calendar';
  const [refreshing,setRefreshing] = useState(false);
  useFocusEffect(useCallback(()=>{
    const tick=()=>setNow(Date.now());
    tick();
    const timer=setInterval(tick,15000);
    const sub=AppState.addEventListener('change',value=>{if(value==='active')tick();else if(value==='background')listen(null)});
    return ()=>{clearInterval(timer);sub.remove();listen(null)};
  },[]));
  const refresh = useCallback(async()=>{
    setRefreshing(true);
    try { await update(); } finally {setRefreshing(false);setNow(Date.now())}
  },[update]);
  const kickoff = useCallback(()=>{setNow(Date.now());void update()},[update]);
  const game = chooseMatch(data.matches, now);
  useEffect(()=>{
    if(game?.status!=='live'&&panel==='report')setPanel(null);
  },[game?.status,panel]);
  const table = useMemo(()=>leagueTable(data.teams),[data.teams]);
  const streams = fallbackKeys.includes('articles') || fallbackKeys.includes('matches')
    ? [] : radioStations(data.articles,now,game);
  const playing=streams.find(item=>item.id===listening);
  const alternate=streams.find(item=>item.id!==listening);
  const clearance=bottom+barHeight+barGap;
  useEffect(()=>{
    if(listening && !playing)listen(null);
  },[listening,playing]);
  const calendar=useMemo(()=>{
    const time=(m:typeof data.matches[number])=>Date.parse(m.kickoff);
    return [...data.matches.filter(m=>m.status!=='finished').sort((a,b)=>time(a)-time(b)),
      ...data.matches.filter(m=>m.status==='finished').sort((a,b)=>time(b)-time(a))];
  },[data.matches]);
  const Arrow=expanded?ChevronUp:ChevronDown;
  return <LinearGradient style={s.flex} colors={['#390E19','#130D11',colors.background]} locations={[0,0.28,0.6]}>
    <SafeAreaView style={s.flex} edges={['top','left','right']}>
      <ScrollView style={s.flex} contentContainerStyle={[l.page,{paddingBottom:playing?18:clearance+26}]}
        refreshControl={supabase?<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="white"/>:undefined}>
        <LiveHeader live={game?.status==='live'} />
        <BarCard/>
        {game ? <Matchday key={game.id} game={game} now={now} onZero={kickoff}
          expanded={panel==='report'} onToggle={()=>setPanel(panel==='report'?null:'report')}/> :
          <Text style={s.body}>In attesa del prossimo incontro.</Text>}
        {game?.status==='live'&&panel==='report'&&<>
          <Pressable style={l.calendar} accessibilityRole="button" onPress={()=>router.push({pathname:'/partita',params:{id:game.id}})}>
           <Text style={[s.label,s.gold]}>Formazione e voto in diretta  ›</Text>
          </Pressable>
          <Commentary key={game.id} game={game}/>
        </>}
        {local && <Text style={l.note}>{previousMatches?'Connessione assente · Ultimo risultato disponibile':cached}</Text>}
        {!playing && <RadioCard streams={streams} onListen={listen}/>}
        {!!error && <Pressable onPress={refresh} accessibilityRole="button"><Text style={s.gold}>{error}</Text></Pressable>}
        <View style={l.calendar}>
          <Pressable style={s.row} onPress={()=>setPanel(expanded?null:'calendar')} accessibilityRole="button"
            accessibilityState={{expanded}}>
            <CalendarDays size={18} color="#FF8799"/>
            <Text style={[s.label,s.flex]}>Calendario e risultati</Text>
            <Arrow size={19} color="white"/>
          </Pressable>
          {expanded && calendar.map(m=><Pressable key={m.id} style={s.line} accessibilityRole="button"
            onPress={()=>router.push({pathname:'/partita',params:{id:m.id}})}>
            <Score game={m}/><Text style={s.meta}>{m.competition} · Dettagli ›</Text>
          </Pressable>)}
        </View>
        <League teams={table} expanded={panel==='league'} toggle={()=>setPanel(panel==='league'?null:'league')}/>
        {panel==='league' && <Text style={l.note}>Fonte · NocerinaLive.it{fallbackKeys.includes('teams')?' · '+cached:''}</Text>}
      </ScrollView>
      {playing && <View style={{paddingBottom:clearance+8}}>
        <RadioDock key={playing.id} stream={playing} alternate={alternate} onListen={listen} close={()=>listen(null)}/>
      </View>}
    </SafeAreaView>
  </LinearGradient>;
}

const l=StyleSheet.create({
  page:{width:'100%',maxWidth:570,alignSelf:'center',paddingHorizontal:15,paddingTop:10,gap:10},
  calendar:{padding:14,gap:12,borderRadius:17,backgroundColor:'#161519',borderColor:'#FFFFFF16',borderWidth:1},
  note:{fontSize:12,color:'#B8ACB7',textAlign:'center'},
});
