import { useCallback, useRef, useState } from 'react';
import { Animated, AppState, ImageBackground, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Audio } from 'expo-av';
import * as Haptics from 'expo-haptics';
import Slider from '@react-native-community/slider';
import { LinearGradient } from 'expo-linear-gradient';
import { Drum, UsersRound, Megaphone, Siren, Square, Hand, Timer, Play, Repeat2, Volume2, AudioLines } from 'lucide-react-native';
import { s } from '@/components/Stadium';

const sounds = [
  { title:'Boato gol', Icon:AudioLines, color:'#FFF', gain:.92, loop:false, source:require('../../assets/audio/boato-gol.wav') },
  { title:'Tamburi', Icon:Drum, color:'#FF6678', gain:.84, loop:true, source:require('../../assets/audio/tamburo.wav') },
  { title:'Battimani', Icon:Hand, color:'#FFC875', gain:.56, loop:true, source:require('../../assets/audio/applausi.wav') },
  { title:'Curva piena', Icon:UsersRound, color:'#71E1C1', gain:.58, loop:true, source:require('../../assets/audio/curva.wav') },
  { title:'Trombe', Icon:Megaphone, color:'#FFD36A', gain:.43, loop:false, source:require('../../assets/audio/tromba.wav') },
  { title:'Sirena', Icon:Siren, color:'#FF7185', gain:.38, loop:false, source:require('../../assets/audio/sirena.wav') },
  { title:'Triplice fischio', Icon:Timer, color:'#A6CFFF', gain:.45, loop:false, source:require('../../assets/audio/finale.wav') },
] as const;
type Item = typeof sounds[number];
const hero = sounds[0];
function impact(){
  if(Platform.OS!=='web')void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(()=>{});
}
function Pad({item,active,onHit}:{item:Item;active:boolean;onHit:()=>void}) {
  const scale=useRef(new Animated.Value(1)).current;
  const {color,Icon,title}=item;
  function press(){
    scale.stopAnimation();
    Animated.sequence([
      Animated.timing(scale,{toValue:.91,duration:55,useNativeDriver:Platform.OS!=='web'}),
      Animated.spring(scale,{toValue:1,speed:30,bounciness:11,useNativeDriver:Platform.OS!=='web'}),
    ]).start();
    impact();
    onHit();
  }
  return <Animated.View style={[styles.pad,{transform:[{scale}]}]}>
    <Pressable onPress={press} accessibilityRole="button" accessibilityState={{selected:active}}
      accessibilityLabel={(active?'Ferma ':'Riproduci ')+title} style={s.flex}>
      <LinearGradient start={{x:0,y:0}} end={{x:1,y:1}} colors={[color+(active?'85':'32'),'#161419']}
        style={[styles.face,{borderColor:color+(active?'FF':'52')}]}>
        <View style={[s.row,{justifyContent:'space-between'}]}>
          <Icon size={28} color={color} strokeWidth={2}/>
          {active?<Square size={15} fill={color} color={color}/>:item.loop?
            <Repeat2 size={17} color="#DFD7DB"/>:<Play size={14} color="#DED7DD"/>}
        </View>
        <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
        <View style={styles.bars}>
          {[3,5,9,15,7,18,11,6,14,9,16,6,12,8,4,9,5,3].map((h,i)=>
            <View key={i} style={{width:3,borderRadius:2,height:h,backgroundColor:color+(active?'FF':'77')}}/>)}
        </View>
      </LinearGradient>
    </Pressable>
  </Animated.View>;
}

export function Soundboard() {
  const cache=useRef(new Map<Item,Promise<Audio.Sound>>());
  const live=useRef(new Map<Item,symbol>());
  const [mix,setMix]=useState<Item[]>([]);
  const [error,setError]=useState('');
  const [level,setLevel]=useState(.75);
  const volume=useRef(.75);
  const loading=useCallback((item:Item)=>{
    const existing=cache.current.get(item);
    if(existing)return existing;
    const pending=Audio.Sound.createAsync(item.source,{shouldPlay:false,volume:0,isLooping:item.loop})
      .then(({sound})=>sound);
    cache.current.set(item,pending);
    void pending.catch(()=>{if(cache.current.get(item)===pending)cache.current.delete(item)});
    return pending;
  },[]);
  const gain=useCallback((item:Item)=>{
    const count=Math.max(1,live.current.size);
    return volume.current*item.gain/Math.sqrt(count)*(item.loop&&live.current.has(hero) ? .68 : 1);
  },[]);
  const balance=useCallback(()=>{
    for(const [item,key] of live.current){
      void cache.current.get(item)?.then(snd=>{
        if(live.current.get(item)===key)return snd.setVolumeAsync(gain(item));
      }).catch(()=>{});
    }
  },[gain]);
  const stop=useCallback((item?:Item)=>{
    const targets=item?[item]:Array.from(live.current.keys());
    for(const pad of targets){
      live.current.delete(pad);
      void cache.current.get(pad)?.then(sound=>{
        sound.setOnPlaybackStatusUpdate(null);
        return sound.stopAsync();
      }).catch(()=>{});
    }
    setMix([...live.current.keys()]);
    balance();
  },[balance]);
  useFocusEffect(useCallback(()=>{
    sounds.forEach(loading);
    const listener=AppState.addEventListener('change',state=>{if(state!=='active')stop()});
    return ()=>{
      listener.remove();
      stop();
      cache.current.forEach(p=>void p.then(sound=>sound.unloadAsync()).catch(()=>{}));
      cache.current.clear();
    };
  },[loading,stop]));

  async function hit(item:Item){
    if(live.current.has(item)){stop(item);return}
    const key=Symbol(item.title);
    live.current.set(item,key);
    setError('');
    setMix([...live.current.keys()]);
    balance();
    try{
      const snd=await loading(item);
      if(live.current.get(item)!==key)return;
      snd.setOnPlaybackStatusUpdate(status=>{
        if(live.current.get(item)!==key)return;
        if(!status.isLoaded&&status.error){stop(item);setError('Audio non disponibile. Riprova.')}
        else if(status.isLoaded && status.didJustFinish && !item.loop)stop(item);
      });
      await snd.setStatusAsync({positionMillis:0,volume:gain(item),shouldPlay:true,isLooping:item.loop});
    }catch{
      if(live.current.get(item)===key){stop(item);setError('Impossibile riprodurre '+item.title+'. Riprova.')}
    }
  }
  const cheering=mix.includes(hero);
  const loops=sounds.filter(i=>i.loop);
  const full=loops.every(item=>mix.includes(item));
  return <View style={{gap:12}}>
    <Pressable accessibilityRole="button" accessibilityLabel={cheering?'Ferma Boato gol':'Riproduci Boato gol'}
      accessibilityState={{selected:cheering}} onPress={()=>{impact();void hit(hero)}}>
      <ImageBackground source={require('../../assets/matchday/tramonto.png')} style={styles.hero} imageStyle={{width:'100%',height:'100%'}}>
        <LinearGradient colors={['#0802080C',cheering?'#A20927CD':'#0B0309DC']} style={styles.shade}>
          <View style={s.flex}>
            <Text style={styles.kicker}>SAN FRANCESCO</Text>
            <Text style={styles.goal}>{cheering?'GOOOL!':'Boato gol'}</Text>
          </View>
          <View style={styles.play}>{cheering?<Square fill="white" color="white"/>:<Play fill="white" color="white"/>}</View>
        </LinearGradient>
      </ImageBackground>
    </Pressable>
    <View style={[s.row,{gap:10}]}>
      <Pressable style={[styles.control,s.flex,full&&styles.on]} accessibilityRole="button" accessibilityState={{selected:full}}
        onPress={()=>{impact();for(const pad of loops){if(full)stop(pad);else if(!live.current.has(pad))void hit(pad)}}}>
        <AudioLines color="#FFB5BE" size={18}/><Text style={styles.cta}>{full?'Ferma la base':'Scalda la curva'}</Text>
      </Pressable>
      <Pressable style={styles.control} disabled={!mix.length} accessibilityRole="button" accessibilityLabel="Ferma tutto" onPress={()=>stop()}>
        <Square size={13} color={mix.length?'white':'#8F8589'} fill={mix.length?'white':'#8F8589'}/>
        <Text style={[styles.cta,!mix.length&&{color:'#A89EA1'}]}>Stop</Text>
      </Pressable>
    </View>
    <View style={styles.grid}>
      {sounds.slice(1).map(item=><Pad key={item.title} item={item} active={mix.includes(item)} onHit={()=>void hit(item)}/>)}
    </View>
    <View style={s.row}>
      <Volume2 size={20} color="white"/>
      <Slider minimumValue={0} maximumValue={1} step={.05} value={level} accessibilityLabel="Volume della soundboard"
        onValueChange={v=>{volume.current=v;setLevel(v);balance()}} minimumTrackTintColor="#FF465E" maximumTrackTintColor="#4C4045"
        thumbTintColor="white" style={{flex:1,height:40}}/>
      <Text style={s.label}>{Math.round(level*100)}%</Text>
    </View>
    <Text style={error?s.gold:s.meta} accessibilityLiveRegion="polite">{error||
      (mix.length?mix.map(i=>i.title).join('  ·  '):'I primi tre suoni si ripetono. Combinali con gli effetti.')}</Text>
  </View>;
}
const styles=StyleSheet.create({
  hero:{height:145,borderRadius:20,overflow:'hidden'},
  shade:{flex:1,flexDirection:'row',alignItems:'flex-end',padding:16},
  goal:{color:'white',fontSize:32,fontWeight:'900',fontStyle:'italic',letterSpacing:-1},
  kicker:{fontSize:11,fontWeight:'900',color:'#FFE5B6',letterSpacing:2},
  play:{width:52,height:52,borderRadius:26,alignItems:'center',justifyContent:'center',backgroundColor:'#DF1233',borderWidth:2,borderColor:'#FFE7DF'},
  control:{...s.row,paddingHorizontal:13,minHeight:44,borderRadius:14,justifyContent:'center',borderWidth:1,borderColor:'#5F333E',backgroundColor:'#2C1A20'},
  cta:{color:'#FFF',fontWeight:'800',fontSize:14,flexShrink:1},
  on:{backgroundColor:'#8A1531'},
  grid:{flexDirection:'row',flexWrap:'wrap',gap:10},
  pad:{flexBasis:'45%',flexGrow:1},
  face:{flex:1,borderRadius:18,borderWidth:1,gap:8,padding:13},
  title:{...s.label,fontSize:16},
  bars:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',height:18},
});
