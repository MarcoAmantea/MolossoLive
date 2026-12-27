import {desktopWidth,useDesktop,Columns,Column} from '@/components/desktop/layout';
import {Rankings,CommunityLink,StatsLink,Fixtures} from '@/components/desktop/Overview';
import {Studio} from '@/components/media/Studio';
import {VideoModal} from '@/components/media/VideoModal';
import type {StudioShow} from '@/lib/matchday';
import {useVisibleEffect} from '@/lib/useVisibleEffect';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { CalendarDays, Trophy, ChevronRight, Star, Newspaper } from 'lucide-react-native';
import {CurvaHeat} from '@/components/live/CurvaHeat';
import { s, useClub } from '@/components/Stadium';
import { barGap, barHeight } from '@/components/TabPage';
import { LiveHeader, Matchday } from '@/components/live/Matchday';
import { RadioCard, RadioDock } from '@/components/live/Radio';
import { Commentary } from '@/components/live/Commentary';
import { colors } from '@/constants/theme';
import {useBroadcast} from '@/components/live/VideoLink';
import { onMatchday, matchVideo, radioStations, type Station, featuredMatch, leagueTable, isClub } from '@/lib/matchday';
import { supabase } from '@/lib/supabase';

export default function Live() {
  const { bottom } = useSafeAreaInsets();
  const [show,watch]=useState<StudioShow|null>(null);
  const {data,shows,local,calendarLoading,calendarNote,fallbackKeys,error,update,refreshMatch} = useClub();
  const [now,setNow] = useState(Date.now);
  const [listening,listen] = useState<Station|null>(null);
  const [report,setReport]=useState(true);
  const [refreshing,setRefreshing] = useState(false);
  useVisibleEffect(useCallback(()=>{
    const tick=()=>setNow(Date.now());
    tick();
    const timer=setInterval(tick,15000);
    return ()=>{clearInterval(timer);listen(null)};
  },[]));
  const refresh = useCallback(async()=>{
    setRefreshing(true);
    try { await update(); } finally {setRefreshing(false);setNow(Date.now())}
  },[update]);
  const kickoff = useCallback(()=>{setNow(Date.now());void refreshMatch()},[refreshMatch]);
  const game = calendarLoading?undefined:featuredMatch(data.matches, now);
  useEffect(()=>setReport(true),[game?.id,game?.status]);
  const rank = useMemo(()=>leagueTable(data.teams).find(t=>isClub(t.team)),[data.teams]);
  const streams = fallbackKeys.includes('matches') ? [] : radioStations(fallbackKeys.includes('articles')?[]:data.articles,now,game);
  const official=useBroadcast(!fallbackKeys.includes('matches')&&onMatchday(now,game)?game?.id:undefined);
  const video=official?.url?official:fallbackKeys.includes('matches')||fallbackKeys.includes('articles')?undefined:matchVideo(data.articles,now,game);
  const selectStation=(id:string)=>listen(streams.find(item=>item.id===id)?.station??null);
  const playing=streams.find(item=>item.station===listening);
  const alternate=streams.find(item=>item.station!==listening);
  const desktop=useDesktop();
  const clearance=desktop?0:bottom+barHeight+barGap;
  useEffect(()=>{
    if(listening && !playing)listen(null);
  },[listening,playing]);
  return <LinearGradient style={s.flex} colors={['#390E19','#130D11',colors.background]} locations={[0,0.28,0.6]}>
    <SafeAreaView style={s.flex} edges={['top','left','right']}>
      <ScrollView style={s.flex} contentContainerStyle={[l.page,desktop&&{maxWidth:desktopWidth,paddingHorizontal:24,paddingTop:24}, {paddingBottom:playing?18:clearance+26}]}
        refreshControl={supabase?<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="white"/>:undefined}>
        <Columns>
        <Column weight={1.78}>
        {!desktop&&<LiveHeader live={!local&&game?.status==='live'} />}
        {local&&!calendarLoading&&<Pressable disabled={!supabase||refreshing} onPress={refresh}
          accessibilityRole={supabase?'button':'text'} accessibilityHint={supabase?'Riprova a sincronizzare il calendario':undefined}>
          <Text style={l.note} accessibilityLiveRegion="polite">{calendarNote}</Text>
        </Pressable>}
        {calendarLoading?<View style={[s.card,{minHeight:208,justifyContent:'center',alignItems:'center',gap:12}]}>
          <ActivityIndicator size="large" color="#FFCC74"/>
          <Text style={s.label} accessibilityLiveRegion="polite">Aggiorno il calendario…</Text>
        </View>:game ? <Matchday key={game.id} game={game} now={now} onZero={kickoff}
          expanded={report} onToggle={()=>setReport(!report)}/> :
          <Text style={s.body}>In attesa del prossimo incontro.</Text>}
        {game?.status==='finished'&&<View style={s.row}>
          <Pressable style={[l.link,{backgroundColor:'#F7CE84',flex:1.35}]} accessibilityRole="button"
            onPress={()=>router.push({pathname:'/partita',params:{id:game.id}})}>
            <Star size={16} color="#421826" fill="#421826"/><Text style={[l.label,{color:'#32131A'}]}>Vota i giocatori</Text>
          </Pressable>
          <Pressable style={l.link} accessibilityRole="button" onPress={()=>router.push({pathname:'/gazzetta',params:{id:game.id}})}>
            <Newspaper size={17} color="#FFD495"/><Text style={l.label}>Gazzetta</Text>
          </Pressable>
        </View>}
        {!playing&&(shows.length&&!streams.length&&!video?.url&&!onMatchday(now,game)
          ? <Studio shows={shows} open={watch}/>
          : <RadioCard tv={video} streams={streams} onListen={selectStation}/> )}
        {!desktop&&<View style={s.row}>
          <Pressable accessibilityRole="button" style={l.tile} onPress={()=>router.push({pathname:'/campionato',params:{vista:'calendario'}})}>
            <View style={s.row}><CalendarDays size={20} color="#FF8799"/><Text style={[s.flex,l.label]}>Calendario</Text></View>
            <View style={s.row}><Text style={[l.hint,s.flex]}>Gare e risultati</Text><ChevronRight size={14} color="#F48694"/></View>
          </Pressable>
          <Pressable accessibilityRole="button" style={l.tile} onPress={()=>router.push({pathname:'/campionato',params:{vista:'classifica'}})}>
            <View style={s.row}><Trophy size={20} color="#FFD495"/><Text style={[s.flex,l.label]}>Classifica</Text></View>
            <View style={s.row}><Text style={[l.hint,s.flex]}>{rank?rank.position+'ª  ·  '+rank.points+' punti':'Girone'}</Text><ChevronRight size={14} color="#FFD495"/></View>
          </Pressable>
        </View>}
        {game?.status==='live'&&<>
          {!fallbackKeys.includes('matches')&&<CurvaHeat key={game.id} id={game.id}/>}
          {report&&<Pressable style={l.calendar} accessibilityRole="button" onPress={()=>router.push({pathname:'/partita',params:{id:game.id}})}>
            <Text style={[s.label,s.gold]}>Formazione e voto in diretta  ›</Text>
          </Pressable>}
          {report&&<Commentary key={game.id} game={game}/>}
        </>}
        {!!error&&<Pressable onPress={refresh} accessibilityRole="button"><Text style={s.gold}>{error}</Text></Pressable>}
        {desktop&&<Fixtures focus={game?.id}/>}
        </Column>
        {desktop&&<Column>
          <Rankings/>
          <StatsLink/>
          <CommunityLink/>
        </Column>}
        </Columns>
      </ScrollView>
      {show&&<VideoModal item={show} onClose={()=>watch(null)}/>}
      {playing && <View style={{paddingBottom:clearance+8}}>
        <RadioDock key={playing.id} stream={playing} alternate={alternate} onListen={selectStation} close={()=>listen(null)}/>
      </View>}
    </SafeAreaView>
  </LinearGradient>;
}

const l=StyleSheet.create({
  page:{width:'100%',maxWidth:570,alignSelf:'center',paddingHorizontal:15,paddingTop:10,gap:10},
  link:{...s.row,flex:1,justifyContent:'center',paddingHorizontal:6,minHeight:48,borderRadius:15,backgroundColor:'#421826',gap:6},
  tile:{flex:1,gap:6,paddingHorizontal:12,paddingVertical:13,borderRadius:18,backgroundColor:'#1D191F',borderWidth:1,borderColor:'#FFFFFF20'},
  label:{fontSize:14,fontWeight:'800',color:'white',flexShrink:1},
  hint:{fontSize:12,color:'#D6C6D0'},
  calendar:{padding:14,gap:12,borderRadius:17,backgroundColor:'#161519',borderColor:'#FFFFFF16',borderWidth:1},
  note:{fontSize:12,color:'#B8ACB7',textAlign:'center'},
});
