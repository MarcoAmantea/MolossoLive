import {useEffect,useRef,useState} from 'react';
import {AppState,Platform,Pressable,Text,View} from 'react-native';
import {Audio} from 'expo-av';
import * as FS from 'expo-file-system/legacy';
import {Mic,Pause,Play} from 'lucide-react-native';
import {a,Action} from '../arena/Common';
import {s} from '../Stadium';
import {bar} from '@/lib/barSocial';

const dispose=(uri?:string|null)=>{if(uri?.startsWith('file:'))void FS.deleteAsync(uri,{idempotent:true}).catch(()=>{})};
const bars=[9,14,7,19,24,17,11,15,20,12,8,16,24,30,18,14,9,13,16,10,26,21,28,12,16,8,20,23,11,8,15,7];
export function Listen({uri,voice=false,auto=false}:{uri:string;voice?:boolean;auto?:boolean}){
 const ref=useRef<Audio.Sound|null>(null),[playing,show]=useState(false),[fraction,seek]=useState(0),[error,tell]=useState(false);
 const loading=useRef(false),[rate,speed]=useState(1);
 useEffect(()=>{
   if(!auto)return;
   const t=setTimeout(()=>void play(),20);
   return ()=>clearTimeout(t);
 },[uri,auto]);
 async function faster(){
   if(loading.current)return;
   const next=rate===2?1:rate+.5;
   try{await ref.current?.setRateAsync(next,true);speed(next)}
   catch{tell(true)}
 }
 useEffect(()=>()=>{const sound=ref.current;ref.current=null;void sound?.unloadAsync().catch(()=>{})},[uri]);
 async function play(){
  if(loading.current)return;
  loading.current=true;tell(false);
  try{
   if(!ref.current){
    const sound=new Audio.Sound();ref.current=sound;
    sound.setOnPlaybackStatusUpdate(v=>{
      if(!v.isLoaded||sound!==ref.current)return;
      show(v.isPlaying);seek(v.didJustFinish?0:v.positionMillis/(v.durationMillis||1));
    });
    try{
      const state=await sound.loadAsync({uri},{progressUpdateIntervalMillis:120,rate,shouldCorrectPitch:true});
      if(voice&&state.isLoaded&&(state.durationMillis??0)>21000){
        await sound.unloadAsync();throw Error('duration');
      }
    }catch(e){if(ref.current===sound)ref.current=null;throw e}
    if(sound!==ref.current){await sound.unloadAsync();return}
   }
   if(playing)await ref.current.pauseAsync();
   else if(!fraction)await ref.current.replayAsync({rate,shouldCorrectPitch:true});else await ref.current.playAsync();
  }catch{tell(true)}finally{loading.current=false}
 }
 return <><View style={[s.row,{gap:6}]}><Pressable accessibilityRole="button" accessibilityLabel={playing?'Pausa':'Ascolta'} onPress={play} style={[s.row,a.chip,s.flex,{height:50,paddingHorizontal:7}]}>
  {playing?<Pause color="white"/>:<Play color="white"/>}
  <View style={[s.flex,{flexDirection:'row',alignItems:'center',gap:2}]}>{bars.map((height,i)=>
    <View key={i} style={{flex:1,borderRadius:4,height,backgroundColor:i<bars.length*fraction?'#FFCF87':'#95838A'}}/>
  )}</View>
 </Pressable>
 {voice&&<Pressable accessibilityRole="button" accessibilityLabel={'Velocità '+rate+'x'} onPress={()=>void faster()} style={{height:44,minWidth:42,alignItems:'center',justifyContent:'center'}}>
   <Text style={a.gold}>{rate}×</Text>
 </Pressable>}</View>{error&&<Text style={a.gold}>Audio non disponibile.</Text>}</>
}
export function Voice({id,send,busy,review}:{id?:string;review?:(id:string)=>Promise<{audio:string}>;send:(value:string,seconds:number)=>Promise<void>;busy:boolean}){
 const started=useRef(0);
 const rec=useRef<Audio.Recording|null>(null),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),alive=useRef(true);
 const file=useRef<string|null>(null),lock=useRef(false),[uri,set]=useState(''),[msg,tell]=useState(''),[seconds,tick]=useState(0),[recording,show]=useState(false);
 useEffect(()=>{
   alive.current=true;
   if(id)void (review?review(id):bar<{audio:string}>('listen',{id})).then(async v=>{
    if(!alive.current)return;
    if(Platform.OS==='web'){set('data:audio/mp4;base64,'+v.audio);return}
    const path=FS.cacheDirectory+'bar-'+Date.now()+'.m4a';
    await FS.writeAsStringAsync(path,v.audio,{encoding:FS.EncodingType.Base64});
    if(alive.current){file.current=path;set(path)}else dispose(path);
   }).catch(()=>tell('Vocale scaduto o non disponibile.'));
   const sub=AppState.addEventListener('change',state=>{if(state!=='active'&&rec.current)void stop()});
   return ()=>{alive.current=false;sub.remove();clearTimeout(timer.current);dispose(file.current);if(rec.current)void stop()};
 },[id]);
 async function stop(){
   const r=rec.current;if(!r)return;
   const elapsed=Date.now()-started.current;
   rec.current=null;lock.current=true;clearTimeout(timer.current);
   try{
    const v=await r.stopAndUnloadAsync(),path=r.getURI();
    const duration=v.durationMillis||elapsed;
    if(!alive.current||!path||duration<350){dispose(path);tell('Registra almeno un secondo.');return}
    file.current=path;tick(Math.max(1,Math.min(20,Math.ceil(duration/1000))));set(path);
   }catch{dispose(r.getURI());tell('Registrazione troppo breve. Riprova.')}
   finally{await Audio.setAudioModeAsync({allowsRecordingIOS:false}).catch(()=>{});show(false);lock.current=false}
 }
 async function start(){
  if(lock.current||rec.current)return;
  lock.current=true;tell('');tick(0);
  try{
    if(!(await Audio.requestPermissionsAsync()).granted){tell('Abilita il microfono nelle impostazioni del telefono.');return}
    if(!alive.current)return;
    await Audio.setAudioModeAsync({allowsRecordingIOS:true,playsInSilentModeIOS:true});
    const std=Audio.RecordingOptionsPresets.HIGH_QUALITY!;
    const {recording:r}=await Audio.Recording.createAsync({...std,
      android:{...std.android,numberOfChannels:1,sampleRate:24000,bitRate:48000},
      ios:{...std.ios,numberOfChannels:1,sampleRate:24000,bitRate:48000}},
      v=>{if(v.isRecording)tick(Math.min(20,Math.floor(v.durationMillis/1000)))},150);
    started.current=Date.now();rec.current=r;
    if(!alive.current||AppState.currentState!=='active'){await stop();return}
    show(true);timer.current=setTimeout(()=>void stop(),19800);
  }catch{await Audio.setAudioModeAsync({allowsRecordingIOS:false}).catch(()=>{});tell('Microfono non disponibile. Riprova.')}
  finally{lock.current=false}
 }
 async function submit(){
  try{const content=await FS.readAsStringAsync(uri,{encoding:FS.EncodingType.Base64});
   if(content.length>240000){tell('File troppo grande. Prova con un vocale più breve.');return}
   await send(content,seconds);
  }catch{tell('Registrazione non disponibile.')}
 }
 if(id)return uri?<Listen uri={uri} voice auto={!review}/>:<Text style={a.sub}>{msg||'Apro il vocale…'}</Text>;
 if(Platform.OS==='web')return <Text style={a.sub}>Qui puoi ascoltare i vocali. Per registrarli usa l’app per iPhone o Android.</Text>;
 return <>
  <Text style={a.sub}>Fino a 20 secondi · 5 vocali in 24 ore. Solo dopo l’invio il Bar potrà ascoltarti per 48 ore. Evita dati privati e voci di altre persone.</Text>
  <View style={[s.row,{alignSelf:'center',padding:12}]}><Mic color={recording?'#FF526A':'#FFCA7A'}/><Text style={a.heading}>0:{String(seconds).padStart(2,'0')}</Text></View>
  {!!msg&&<Text style={a.gold}>{msg}</Text>}
  {uri?<><Listen uri={uri} voice/><Action disabled={busy} onPress={submit}>Invia al Bar</Action><Action secondary disabled={busy} onPress={()=>{dispose(uri);set('');tick(0);tell('')}}>Elimina e riprova</Action></>:
   <Action onPress={()=>void (recording?stop():start())}>{recording?'Ferma e riascolta':'Avvia registrazione'}</Action>}
 </>
}
