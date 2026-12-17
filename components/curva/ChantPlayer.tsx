import {ReportLink} from '@/components/Community';
import { useCallback, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Audio, type AVPlaybackStatus } from 'expo-av';
import Slider from '@react-native-community/slider';
import { Download, Pause, Play } from 'lucide-react-native';
import { playSource, saveRecording, type Recording } from '@/lib/chantAudio';
import { s } from '@/components/Stadium';

function clock(ms:number,total=false){
  const seconds=total?Math.round(ms/1000):Math.floor(ms/1000);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}
export function useChantPlayer(){
  const sound=useRef<Audio.Sound|undefined>(undefined);
  const current=useRef<Recording|undefined>(undefined);
  const version=useRef(0);
  const [track,select]=useState<Recording>();
  const [status,setStatus]=useState<AVPlaybackStatus>();
  const [error,setError]=useState('');
  const stop=useCallback(()=>{
    version.current++;
    current.current=undefined;
    const previous=sound.current;
    sound.current=undefined;
    previous?.setOnPlaybackStatusUpdate(null);
    if(previous)void previous.unloadAsync().catch(()=>{});
    select(undefined);
    setStatus(undefined);
  },[]);
  useFocusEffect(useCallback(()=>{
    const listener=AppState.addEventListener('change',next=>{if(next!=='active')stop()});
    return ()=>{listener.remove();stop()};
  },[stop]));
  async function toggle(item:Recording){
    const same=item===current.current;
    if(!same)stop();
    const wanted=version.current;
    setError('');
    try{
      if(same){
        const snd=sound.current;
        if(!snd)return;
        if(status?.isLoaded&&status.isPlaying)await snd.pauseAsync();
        else if(status?.isLoaded && status.durationMillis && status.positionMillis>=status.durationMillis-100)await snd.replayAsync();
        else await snd.playAsync();
        return;
      }
      current.current=item;
      select(item);
      const source=await playSource(item);
      if(wanted!==version.current)return;
      const result=await Audio.Sound.createAsync(source,{shouldPlay:false,progressUpdateIntervalMillis:250});
      if(wanted!==version.current){await result.sound.unloadAsync();return}
      sound.current=result.sound;
      result.sound.setOnPlaybackStatusUpdate(next=>{
        if(wanted!==version.current)return;
        if(!next.isLoaded&&next.error){stop();setError('Riproduzione interrotta. Riprova.');return}
        setStatus(next);
      });
      await result.sound.playAsync();
    }catch{if(wanted===version.current){stop();setError('Impossibile riprodurre questo coro.')}}
  }
  async function seek(item:Recording,ms:number){
    if(item!==current.current)return;
    try{await sound.current?.setPositionAsync(Math.round(ms))}
    catch{if(item===current.current)setError('Posizione non disponibile.')}
  }
  return {track,status,toggle,seek,stop,error};
}

export function ChantPlayer({player,item,title,context}:{player:ReturnType<typeof useChantPlayer>;item:Recording;title:string;context?:string}){
  const [saving,setSaving]=useState(false);
  const [notice,setNotice]=useState('');
  const [drag,setDrag]=useState<number>();
  const state=item===player.track?player.status:undefined;
  const playing=state?.isLoaded&&state.isPlaying;
  const duration=state?.isLoaded?state.durationMillis??0:0;
  const position=state?.isLoaded?state.positionMillis:0;
  const Glyph=playing?Pause:Play;
  async function save(){
    if(saving)return;
    setSaving(true);setNotice('');
    try{setNotice(await saveRecording(item))}
    catch(e){setNotice(/cancel|annull/i.test(String(e))?'':'Impossibile salvare il coro. Riprova.')}
    finally{setSaving(false)}
  }
  return <View style={c.box}>
    <View style={s.row}>
      <Pressable onPress={()=>void player.toggle(item)} accessibilityRole="button"
        accessibilityLabel={(playing?'Pausa ':'Ascolta ')+title} style={c.play}>
        <Glyph color="white" fill="white" size={18}/>
      </Pressable>
      <View style={s.flex}>
        <Text style={c.title}>{title}</Text>
        {!!context&&<Text style={c.context}>{context}</Text>}
        {duration>0?<><Slider style={{height:31}} value={drag??position} maximumValue={duration} minimumValue={0}
          minimumTrackTintColor="#F34054" maximumTrackTintColor="#72696E" thumbTintColor="white"
          onSlidingStart={setDrag} onValueChange={setDrag} onSlidingComplete={v=>{void player.seek(item,v).finally(()=>setDrag(undefined))}}
          accessibilityLabel={'Posizione '+title}/>
          <Text style={c.time}>{clock(drag??position)} / {clock(duration,true)}</Text></>:
          <Text style={c.time}>{player.track===item?'Caricamento…':item.seconds?clock(item.seconds*1000):'Dai tifosi'}</Text>}
      </View>
      <Pressable onPress={()=>void save()} accessibilityRole="button" disabled={saving}
        accessibilityLabel={'Scarica '+title} style={c.save}><Download color={saving?'#95868A':'white'} size={21}/></Pressable>
    </View>
    {item.source===null&&<ReportLink kind="coro" subject={title+' · '+item.file}/>}
    {!!notice&&<Text accessibilityLiveRegion="polite" style={s.meta}>{notice}</Text>}
  </View>;
}
const c=StyleSheet.create({
  title:{color:'white',fontSize:16,fontWeight:'800'},
  context:{marginTop:3,fontSize:13,lineHeight:17,color:'#F7CF92'},
  box:{borderWidth:1,borderColor:'#493239',paddingVertical:14,backgroundColor:'#221D21',borderRadius:18,padding:8,gap:6},
  play:{backgroundColor:'#C50A2D',width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center'},
  save:{width:44,height:44,alignItems:'center',justifyContent:'center'},
  time:{fontSize:12,color:'#DED4D8',fontVariant:['tabular-nums'],marginTop:4},
});
