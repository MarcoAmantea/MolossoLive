import {useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,AppState,Platform,StyleSheet,Switch,Text,View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {Audio} from 'expo-av';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';

import {matchIncidents} from '@/lib/matchday';
import {Celebration} from '../arena/Penalties';
import {s,useClub} from '../Stadium';
import {a} from '../arena/Common';

const key='molosso.goal-show';
export function GoalToggle(){
 const [enabled,set]=useState(true),[failed,warn]=useState(false);
 useEffect(()=>{void AsyncStorage.getItem(key).then(v=>set(v!=='off')).catch(()=>warn(true))},[]);
 return <View style={a.panel}><View style={s.row}>
   <Text style={[s.flex,s.label]}>Esultanza in app</Text>
   <Switch {...(Platform.OS==='web'?{activeThumbColor:'white'}:{})} accessibilityLabel="Esultanza in app" value={enabled} onValueChange={v=>{
     set(v);warn(false);void AsyncStorage.setItem(key,v?'on':'off').catch(()=>{set(!v);warn(true)});
   }} trackColor={{true:'#CB1939',false:'#52454D'}} thumbColor="white"/>
 </View><Text style={a.sub}>{failed?'Preferenza non salvata. Riprova.':'Coriandoli, vibrazione e un breve boato per i gol della Nocerina con l’app aperta.'}</Text></View>
}
export function GoalShow(){
 const {data,local}=useClub();
 const [goal,show]=useState(''),[reduce,limit]=useState(false);
 const last=useRef(new Map<string,number>()),ready=useRef(false);
 useEffect(()=>{
   const listener=AppState.addEventListener('change',state=>{if(state!=='active'){ready.current=false;show('')}});
   return ()=>listener.remove();
 },[]);
 useEffect(()=>{
   if(local||AppState.currentState!=='active')return;
   const game=data.matches.find(g=>g.status==='live');
   const fresh=ready.current;ready.current=true;
   if(!game)return;
   const score=(game.home==='Nocerina'?game.home_score:game.away_score)??0;
   const seen=last.current.get(game.id)??0;
   last.current.set(game.id,Math.max(score,seen));
   if(!fresh||score<=seen)return;
   void Promise.all([AsyncStorage.getItem(key),AccessibilityInfo.isReduceMotionEnabled().catch(()=>false)]).then(([mode,reduced])=>{
     if(mode==='off'||AppState.currentState!=='active')return;
     const scorer=matchIncidents(game).filter(e=>e.kind==='goal'&&e.side&&game[e.side]==='Nocerina').at(-1);
     limit(reduced);show(game.home+'   '+game.home_score+' – '+game.away_score+'   '+game.away+(scorer?.player?'\n'+scorer.player:''));
   }).catch(()=>{});
 },[data.matches,local]);
 useEffect(()=>{
  if(!goal)return;
  let alive=true,sound:Audio.Sound|undefined;
  if(Platform.OS!=='web')void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
  void Audio.Sound.createAsync(require('../../assets/audio/boato-gol.wav'),{volume:.43}).then(async v=>{
   if(!alive){await v.sound.unloadAsync();return}
   sound=v.sound;await sound.playAsync();
  }).catch(()=>{});
  const timer=setTimeout(()=>show(''),2350);
  return ()=>{alive=false;clearTimeout(timer);void sound?.unloadAsync().catch(()=>{})};
 },[goal]);
 if(!goal)return null;
 return <View pointerEvents="none" style={[StyleSheet.absoluteFill,{zIndex:100,justifyContent:'center',alignItems:'center'}]}>
   <LinearGradient colors={['#9C0D2AFA','#1E0A14F7']} style={[a.panel,{width:'88%',maxWidth:410,alignItems:'center',paddingVertical:28,borderColor:'#FFE9AC'}]}>
    <Text style={a.kicker}>NOCERINA  ·  1910</Text>
    <Text accessibilityLiveRegion="polite" style={{color:'#FFF2D6',fontWeight:'900',fontStyle:'italic',fontSize:47}}>GOOOL!</Text>
    <Text style={[s.label,{textAlign:'center'}]}>{goal}</Text>
   </LinearGradient>
   {!reduce&&<Celebration/>}
 </View>
}
