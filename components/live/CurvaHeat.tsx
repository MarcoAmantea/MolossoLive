import {useCallback,useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,Animated,Platform,Pressable,StyleSheet,Text,View} from 'react-native';
import Svg,{Defs,RadialGradient,Stop,Circle} from 'react-native-svg';
import {useVisibleEffect} from '@/lib/useVisibleEffect';

import {LinearGradient} from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import {Flame} from 'lucide-react-native';
import {supabase,identify} from '@/lib/supabase';
import {temperature,type Heat} from '@/lib/heat';
import {s} from '@/components/Stadium';

function Flares(){
  const time=useRef(new Animated.Value(0)).current;
  useEffect(()=>{
    let active=true;
    const animation=Animated.timing(time,{toValue:1,duration:2600,useNativeDriver:Platform.OS!=='web'});
    void AccessibilityInfo.isReduceMotionEnabled().then(reduced=>{if(active&&!reduced)animation.start()}).catch(()=>{});
    return ()=>{active=false;animation.stop()};
  },[time]);
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill,{
    opacity:time.interpolate({inputRange:[0,.16,.68,1],outputRange:[0,.85,.58,0]}),
    transform:[{translateY:time.interpolate({inputRange:[0,1],outputRange:[45,-65]})},
      {scale:time.interpolate({inputRange:[0,1],outputRange:[.85,1.35]})}]}]}>
    <Svg width="100%" height="180" viewBox="0 0 360 180" preserveAspectRatio="none">
      <Defs>{['#FF2046','#120912'].map((color,i)=><RadialGradient key={i} id={'flare'+i}>
        <Stop offset="0" stopColor={color}/><Stop offset="1" stopColor={color} stopOpacity={0}/>
      </RadialGradient>)}</Defs>
      {Array.from({length:16},(_,i)=><Circle key={i} cx={i*24} cy={60+Math.sin(i*3)*38} r={62+(i%3)*15} fill={'url(#flare'+(i%2)+')'}/>)}
    </Svg>
  </Animated.View>
}
export function CurvaHeat({id,compact=false}:{id:string;compact?:boolean}){
  const [heat,set]=useState<Heat>(),[now,tick]=useState(Date.now);
  const [until,lock]=useState(0),[busy,wait]=useState(false),[error,tell]=useState('');
  const sending=useRef(false);
  const merge=useCallback((h:Heat)=>set(old=>old&&old.cheers>=h.cheers?old:h),[]);
  useVisibleEffect(useCallback(()=>{
    const db=supabase;
    if(!db)return;
    let active=true;
    async function read(){
      const {data,error}=await db!.from('curva_heat').select('*').eq('match_id',id).maybeSingle();
      if(active&&data)merge(data as Heat);
      if(active)tell(error?'Temperatura non aggiornata.':'');
    }
    const channel=db.channel('curva-'+id).on('postgres_changes',
      {event:'*',schema:'public',table:'curva_heat',filter:'match_id=eq.'+id},
      e=>{if(active&&e.eventType!=='DELETE')merge(e.new as Heat)})
      .subscribe(status=>{if(status==='SUBSCRIBED')void read()});
    const poll=setInterval(()=>void read(),30000);
    void read();
    return ()=>{active=false;clearInterval(poll);void db.removeChannel(channel)};
  },[id,merge]));
  const moving=until>now||(!compact&&temperature(heat,now).value>0);
  useVisibleEffect(useCallback(()=>{
    tick(Date.now());
    if(!moving)return;
    const clock=setInterval(()=>tick(Date.now()),1000);
    return ()=>clearInterval(clock);
  },[moving]));
  async function cheer(){
    if(!supabase||sending.current||until>Date.now())return;
    sending.current=true;wait(true);tell('');
    try{
      await identify();
      const {data,error}=await supabase.rpc('cheer',{p_match:id});
      if(error){
        if(error.message==='wait_cheer'){lock(Date.now()+3000);return}
        tell(error.message==='not_live'?'La partita non è in diretta.':'Incitamento non inviato. Riprova.');return;
      }
      merge(data as Heat);tick(Date.now());lock(Date.now()+3000);
      if(Platform.OS!=='web')void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(()=>{});
    }catch{tell('Controlla la rete e riprova.')}
    finally{sending.current=false;wait(false)}
  }
  const {value,label}=temperature(heat,now);
  const seconds=Math.max(0,Math.ceil((until-now)/1000));
  if(compact)return <View style={{alignItems:'center',gap:4}}><Pressable disabled={busy||seconds>0} onPress={cheer} accessibilityRole="button" style={[s.row,c.button]}>
    <Flame color="#FFE7A6" size={18}/><Text style={s.label}>{seconds?seconds+' s':'Esulta!'} · {heat?.cheers??0} in partita</Text>
  </Pressable>{!!error&&<Text style={s.meta}>{error}</Text>}</View>;
  return <LinearGradient style={c.panel} colors={['#461525','#20161B']} start={{x:0,y:0}} end={{x:1,y:1}}>
    {value>=95&&<Flares/>}
    <View style={s.row}>
      <View style={[s.flex,{gap:3}]}>
        <Text style={c.title}>Temperatura della Curva</Text>
        <Text style={c.level} accessibilityLiveRegion="polite">{label}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Incita la Nocerina" disabled={busy||seconds>0}
        onPress={cheer} style={({pressed})=>[c.button,(pressed||seconds>0)&&{backgroundColor:'#772339'}]}>
        <Flame color="#FFE7A6" size={18}/><Text style={s.label}>{seconds?seconds+' s':busy?'…':'Incita'}</Text>
      </Pressable>
    </View>
    <View style={c.track} accessibilityRole="progressbar" accessibilityValue={{min:0,max:100,now:value}}>
      <LinearGradient colors={['#FFC776','#FF5327','#FF1044']} start={{x:0,y:0}} end={{x:1,y:0}} style={{width:`${value}%`,height:7}}/>
    </View>
    {!!error&&<Text style={s.meta}>{error}</Text>}
  </LinearGradient>
}
const c=StyleSheet.create({
  panel:{gap:10,padding:14,borderRadius:18,overflow:'hidden',borderWidth:1,borderColor:'#853345'},
  title:{fontSize:12,color:'#F4D6DC',fontWeight:'600'},
  level:{fontWeight:'900',color:'#FFD18C',fontSize:16},
  track:{backgroundColor:'#FFFFFF20',borderRadius:5,overflow:'hidden'},
  button:{...s.row,gap:5,paddingHorizontal:12,minHeight:44,backgroundColor:'#CB1537',borderRadius:15,justifyContent:'center',minWidth:88}
});
