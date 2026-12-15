import {useBarRole} from '@/components/BarAdmin';
import {Avatar,useFan,grade} from '@/lib/fan';
import { CreatorSignature } from './CreatorSignature';
import { TeamBadge } from '../TeamBadge';
import { useEffect, useRef, useState, useSyncExternalStore, type PropsWithChildren } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Bell, BellOff, ChevronRight, MapPin } from 'lucide-react-native';
import { getAlertStatus, watchAlertStatus } from '@/lib/notifications';
import { colors, typography } from '@/constants/theme';
import { EventSummary } from './Commentary';
import { awaitingKickoff, matchClock, isClub, remaining } from '@/lib/matchday';
import type { Match } from '@/services/club';
import { StadiumLights } from './StadiumLights';

export function Pulse({ children }: PropsWithChildren) {
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let active = true;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(opacity,{toValue:0.73,duration:850,useNativeDriver:true}),
      Animated.timing(opacity,{toValue:1,duration:850,useNativeDriver:true}),
    ]));
    function motion(reduced: boolean) {
      if (!active) return;
      if (reduced) { animation.stop(); opacity.setValue(1); }
      else animation.start();
    }
    void AccessibilityInfo.isReduceMotionEnabled().then(motion).catch(()=>undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged',motion);
    return () => {active=false; sub.remove(); animation.stop()};
  },[opacity]);
  return <Animated.View style={{opacity}}>{children}</Animated.View>;
}


export function LiveHeader({ live }: { live: boolean }) {
  const {width}=useWindowDimensions();
  const {info,linked}=useFan();
  const role=useBarRole(linked?info?.player:undefined);
  const state=useSyncExternalStore(watchAlertStatus,getAlertStatus,getAlertStatus);
  const Icon=state==='off'||state==='denied'||state==='later'?BellOff:Bell;
  return <View style={{gap:12}}>
    <View style={h.row}>
      <Pressable onPress={()=>router.push('/profilo')} accessibilityRole="button" accessibilityLabel="Tessera del tifoso">
        <Avatar value={info?.avatar}/><Text style={{position:'absolute',bottom:-4,right:-4,fontSize:10,fontWeight:'900',color:'#270E16',backgroundColor:'#FFCF80',paddingHorizontal:4,borderRadius:6}}>{info?grade(info.xp,role?.can_manage).level:'+'}</Text>
      </Pressable>
      <CreatorSignature live={live} width={width}/>
      {live && <Pulse><View style={h.badge}><View style={h.dot}/><Text style={h.badgeText}>LIVE</Text></View></Pulse>}
      <Pressable onPress={()=>router.push('/impostazioni')} accessibilityRole="button"
        accessibilityLabel="Impostazioni notifiche" style={h.bell}>
        <Icon size={20} color={state==='on'?colors.gold:'white'}/>
      </Pressable>
    </View>
  </View>;
}

function Team({ name }: { name:string }) {
  return <View style={h.side}>
    <TeamBadge name={name}/>
    <Text numberOfLines={2} adjustsFontSizeToFit style={[h.team,{textAlign:'center'}]}>{name}</Text>
  </View>;
}

function Countdown({ kickoff, onZero }: {kickoff:string;onZero:()=>void}) {
  const [now,setNow]=useState(Date.now);
  useFocusEffect(useCallback(()=>{
    function tick(){
      const time=Date.now();
      setNow(time);
      if(time>=Date.parse(kickoff)){ clearInterval(timer); onZero(); }
    }
    const timer=setInterval(tick,1000);
    tick();
    return ()=>clearInterval(timer);
  },[kickoff,onZero]));
  const values=remaining(kickoff,now);
  return <View style={h.clock}>
    {['GIORNI','ORE','MIN','SEC'].map((unit,i)=><View key={unit} style={[h.cell,i>0&&h.divider]}>
      <Text style={h.digit}>{values[i]}</Text><Text style={h.unit}>{unit}</Text>
    </View>)}
  </View>;
}

const dateFormat = new Intl.DateTimeFormat('it-IT',{
  weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Rome',
});
export function Matchday({game,onZero,now,expanded,onToggle}:{game:Match;onZero:()=>void;now:number;expanded:boolean;onToggle:()=>void}) {
  const live=game.status==='live';
  const waiting=awaitingKickoff(game,now);
  const scheduled=game.status==='scheduled';
  const home=isClub(game.home);
  return <Pressable accessibilityRole="button" accessibilityState={live?{expanded}:undefined} onPress={()=>live?onToggle():router.push({pathname:'/partita',params:{id:game.id}})}>
    <LinearGradient style={h.hero} colors={['#78162B','#471320','#110E14']} locations={[0,0.44,0.75]}>
      <StadiumLights/>
      <View style={h.gameContent}>
        <View style={h.row}>
          <Text style={h.heading}>MATCHDAY</Text>
          <Text style={h.league} numberOfLines={1} adjustsFontSizeToFit>{game.competition}</Text>
          {!live&&<ChevronRight color="white" size={16}/>}
        </View>
        <View style={h.teams}>
          <Team name={game.home}/>
          <View style={h.score}>
            <Text style={scheduled?h.versus:h.result} adjustsFontSizeToFit numberOfLines={1}
              accessibilityLiveRegion="polite">{scheduled?'VS':game.home_score+' – '+game.away_score}</Text>
            {!scheduled&&<Text style={live?h.minute:h.unit} numberOfLines={2} adjustsFontSizeToFit>{live?matchClock(game,now):'FINALE'}</Text>}
          </View>
          <Team name={game.away}/>
        </View>
        <View style={h.bottom}>
          <Text style={h.date}>{dateFormat.format(new Date(game.kickoff))}</Text>
          <View style={[h.row,{justifyContent:'center',gap:5}]}>
            <MapPin size={14} color="#EE9CA7" />
            <Text style={h.muted}>{home?"Stadio San Francesco d'Assisi":'In trasferta'}</Text>
          </View>
          {waiting&&<Text style={h.waiting} accessibilityLiveRegion="polite">In attesa del calcio d’inizio</Text>}
          {scheduled && !waiting && <Countdown kickoff={game.kickoff} onZero={onZero}/>}
        </View>
        {live&&<EventSummary game={game} expanded={expanded}/>}
      </View>
    </LinearGradient>
  </Pressable>;
}

const h=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:9},
  bell:{width:44,height:44,backgroundColor:'#FFFFFF0C',borderWidth:1,borderColor:'#FFFFFF28',borderRadius:22,alignItems:'center',justifyContent:'center'},
  badge:{flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:9,paddingVertical:6,backgroundColor:'#D51034',borderRadius:20},
  dot:{width:6,height:6,borderRadius:3,backgroundColor:'white'},
  badgeText:{fontSize:11,fontWeight:'900',color:'white',letterSpacing:1},
  hero:{borderRadius:24,borderColor:'#FFFFFF26',borderWidth:1,overflow:'hidden'},
  gameContent:{padding:16,gap:15},
  heading:{...typography.display,letterSpacing:-.6,fontSize:21,color:'white',paddingRight:2},
  league:{flex:1,textAlign:'right',fontWeight:'700',fontSize:12,color:'#FFE1E3'},
  teams:{flexDirection:'row',alignItems:'flex-start',paddingTop:10,minHeight:116},
  side:{flex:1,alignItems:'center',gap:6},
  team:{...typography.label,color:'white'},
  score:{width:'31%',alignItems:'center',height:80,justifyContent:'center'},
  versus:{...typography.display,color:'#FFE1D6',fontSize:28,paddingRight:4},
  result:{...typography.score,fontSize:36,color:'white',letterSpacing:-1},
  bottom:{alignItems:'center',gap:5},
  date:{fontSize:14,fontWeight:'800',color:'white',textTransform:'uppercase',letterSpacing:1},
  muted:{fontSize:13,lineHeight:19,color:'#C8BFC4',flexShrink:1},
  minute:{color:'#FFE093',fontWeight:'900',textAlign:'center',fontSize:14},
  waiting:{color:'#FFE093',fontWeight:'800',fontSize:14,marginTop:8,textAlign:'center'},
  clock:{flexDirection:'row',alignSelf:'stretch',marginTop:10,paddingVertical:11,borderWidth:1,borderColor:'#FFFFFF17',borderRadius:15,backgroundColor:'#FFFFFF08'},
  cell:{flex:1,alignItems:'center',gap:2},
  divider:{borderLeftColor:'#FFFFFF20',borderLeftWidth:1},
  digit:{...typography.score,color:'#FFDF92',fontSize:27},
  unit:{fontSize:10,letterSpacing:1,fontWeight:'700',color:'#D2C7CD'},
});
