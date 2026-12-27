import {useDesktop} from '../desktop/layout';
import {useVisibleEffect} from '@/lib/useVisibleEffect';
import { MatchClock } from './MatchClock';
import { CreatorSignature } from './CreatorSignature';
import { TeamBadge } from '../TeamBadge';
import { useRef, useState, type PropsWithChildren } from 'react';
import { AccessibilityInfo, Animated, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useCallback } from 'react';
import { Menu, ChevronRight, MapPin } from 'lucide-react-native';
import { typography } from '@/constants/theme';
import { EventSummary, Scorers } from './Commentary';
import { awaitingKickoff, isClub, remaining } from '@/lib/matchday';
import type { Match } from '@/services/club';
import { StadiumLights } from './StadiumLights';

export function Pulse({ children }: PropsWithChildren) {
  const opacity = useRef(new Animated.Value(1)).current;
  useVisibleEffect(useCallback(() => {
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
  },[opacity]));
  return <Animated.View style={{opacity}}>{children}</Animated.View>;
}


export function LiveHeader({ live }: { live: boolean }) {
  const {width}=useWindowDimensions();
  return <View style={h.row}>
    <Image source={require('../../assets/images/mascot.png')} resizeMode="contain" style={{width:40,height:44}}/>
    <CreatorSignature live={live} width={width}/>
    <Pressable onPress={()=>router.push('/menu')} accessibilityRole="button"
      accessibilityLabel="Menu" accessibilityHint="Profilo, impostazioni, notifiche e pagelle"
      style={({pressed})=>[h.menu,pressed&&{opacity:.7}]}>
      <Menu size={18} color="#FFCE98"/><Text style={h.menuLabel}>Menu</Text>
    </Pressable>
  </View>;
}

function Team({ name,wide }: { name:string;wide:boolean }) {
  return <View style={h.side}>
    <TeamBadge name={name} size={wide?100:70}/>
    <Text numberOfLines={2} adjustsFontSizeToFit style={[h.team,wide&&{fontSize:21},{textAlign:'center'}]}>{name}</Text>
  </View>;
}

function Countdown({ kickoff, onZero }: {kickoff:string;onZero:()=>void}) {
  const [now,setNow]=useState(Date.now);
  useVisibleEffect(useCallback(()=>{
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
  const {width,height}=useWindowDimensions();
  const live=game.status==='live';
  const wide=useDesktop();
  const scoreSize=(game.home_score??0)>=10||(game.away_score??0)>=10?26:width<360?31:39;
  const compact=!wide&&live&&(height<760||width<355);
  const waiting=awaitingKickoff(game,now);
  const scheduled=game.status==='scheduled';
  const home=isClub(game.home);
  return <Pressable accessibilityRole="button" accessibilityState={live?{expanded}:undefined} onPress={()=>live?onToggle():router.push({pathname:'/partita',params:{id:game.id}})}>
    <LinearGradient style={h.hero} colors={['#78162B','#471320','#110E14']} locations={[0,0.44,0.75]}>
      {home?<View style={[StyleSheet.absoluteFill,{backgroundColor:'#100E13'}]} pointerEvents="none">
        {/* Keep the floodlit pitch behind the score as commentary grows. */}
        <View style={{height:wide?320:compact?200:242}}>
          <Image accessible={false} source={require('../../assets/matchday/san-francesco-sera.jpg')}
            resizeMode="cover" style={{width:'100%',height:'100%'}}/>
          <LinearGradient style={StyleSheet.absoluteFill} colors={['#47091BD9','#18081442','#180B1488','#100E13']}
            locations={[0,.36,.59,.92]}/>
          <LinearGradient style={StyleSheet.absoluteFill} start={{x:0,y:.5}} end={{x:1,y:.5}}
            colors={['#21081370','#16061000','#15071363','#16061000','#21081370']}/>
        </View>
      </View>:<StadiumLights/>}
      <View style={[h.gameContent,wide&&{padding:24,gap:17},compact&&{padding:12,gap:9}]}>
        <View style={h.row}>
          <Text style={[h.heading,wide&&{fontSize:25},compact&&{fontSize:17}]}>MATCHDAY</Text>
          {live&&<View style={h.badge}><Pulse><View style={h.dot}/></Pulse><Text style={h.badgeText}>LIVE</Text></View>}
          <Text style={[h.league,compact&&{fontSize:11}]} numberOfLines={2} adjustsFontSizeToFit>{game.competition}</Text>
          {!live&&<ChevronRight color="white" size={16}/>}
        </View>
        <View style={[h.teams,wide&&{minHeight:155},compact&&{minHeight:100,paddingTop:3}]}>
          <Team wide={wide} name={game.home}/>
          <View style={[h.score,wide&&{minHeight:112}]}>
            <Text style={scheduled?[h.versus,wide&&{fontSize:44}]:[h.result,{fontSize:wide?scoreSize+16:scoreSize}]} adjustsFontSizeToFit numberOfLines={1}
              accessibilityLiveRegion="polite">{scheduled?'VS':game.home_score+' – '+game.away_score}</Text>
            {!scheduled&&<MatchClock game={game} style={live?[h.minute,{fontSize:width<360?11:12}]:h.unit}/>}
          </View>
          <Team wide={wide} name={game.away}/>
        </View>
        {!scheduled&&<Scorers game={game}/>}
        <View style={h.bottom}>
          {!live&&<Text style={h.date}>{dateFormat.format(new Date(game.kickoff))}</Text>}
          <View style={[h.row,{justifyContent:'center',gap:5}]}>
            <MapPin size={14} color="#EE9CA7" />
            <Text style={h.muted}>{home?"Stadio San Francesco d'Assisi":'In trasferta'}</Text>
          </View>
          {waiting&&<MatchClock game={game} style={h.waiting}/>}
          {scheduled && !waiting && <Countdown kickoff={game.kickoff} onZero={onZero}/>}
        </View>
        {live&&<EventSummary game={game} expanded={expanded}/>}
      </View>
    </LinearGradient>
  </Pressable>;
}

const h=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:9},
  menu:{flexDirection:'row',alignItems:'center',gap:6,borderRadius:18,paddingHorizontal:12,minHeight:44,backgroundColor:'#FFFFFF0D',borderWidth:1,borderColor:'#FFFFFF26'},
  menuLabel:{color:'white',fontSize:13,fontWeight:'800'},
  badge:{flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:9,paddingVertical:6,backgroundColor:'#D51034',borderRadius:20},
  dot:{width:6,height:6,borderRadius:3,backgroundColor:'white'},
  badgeText:{fontSize:11,fontWeight:'900',color:'white',letterSpacing:1},
  hero:{borderRadius:24,borderColor:'#B23A50',borderWidth:1,overflow:'hidden'},
  gameContent:{padding:15,gap:13},
  heading:{...typography.display,letterSpacing:-.6,fontSize:21,color:'white',paddingRight:2},
  league:{flex:1,textAlign:'right',fontWeight:'700',fontSize:12,color:'#FFE1E3'},
  teams:{flexDirection:'row',alignItems:'flex-start',paddingTop:10,minHeight:116},
  side:{flex:1,alignItems:'center',gap:6},
  team:{...typography.label,color:'white',fontSize:16,textShadowColor:'#12050A',textShadowRadius:5},
  score:{width:'34%',alignItems:'center',minHeight:80,justifyContent:'center'},
  versus:{...typography.display,color:'#FFF2E5',textShadowColor:'#12050A',textShadowRadius:8,fontSize:30,paddingRight:4},
  result:{...typography.score,fontSize:39,textShadowColor:'#12050A',textShadowRadius:8,color:'white',letterSpacing:-1},
  bottom:{alignItems:'center',gap:5},
  date:{fontSize:14,fontWeight:'800',color:'white',textTransform:'uppercase',letterSpacing:1},
  muted:{fontSize:13,lineHeight:19,color:'#C8BFC4',flexShrink:1},
  minute:{color:'#FFE093',fontWeight:'900',textAlign:'center',fontSize:14},
  waiting:{color:'#FFE093',fontWeight:'800',fontSize:14,marginTop:8,textAlign:'center'},
  clock:{flexDirection:'row',alignSelf:'stretch',marginTop:10,paddingVertical:11,borderWidth:1,borderColor:'#FFFFFF17',borderRadius:15,backgroundColor:'#231D24'},
  cell:{flex:1,alignItems:'center',gap:2},
  divider:{borderLeftColor:'#FFFFFF20',borderLeftWidth:1},
  digit:{...typography.score,color:'#FFDF92',fontSize:27},
  unit:{fontSize:10,letterSpacing:1,fontWeight:'700',color:'#D2C7CD'},
});
