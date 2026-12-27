import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Audio } from 'expo-av';
import { ArrowUpRight, Headphones, Mic, Square, X } from 'lucide-react-native';
import { radioAudioUrl,type Broadcast } from '@/lib/matchday';
import { Pulse } from './Matchday';
import { Player } from './Player';

const audioFeeds={
  NocerinaLive: radioAudioUrl(process.env.EXPO_PUBLIC_NOCERINALIVE_AUDIO_URL),
  ForzaNocerina: radioAudioUrl(process.env.EXPO_PUBLIC_FORZANOCERINA_AUDIO_URL),
};
const levels=[4,8,15,7,17,26,12,6,9,21,15,10,5,11,7,3];

function Wave({live=true}:{live?:boolean}){
  const bars=<View style={r.wave} accessible={false}>
    {levels.map((h,i)=><View key={i} style={{width:2,height:h,borderRadius:2,
      backgroundColor:i<5?'#FF3E59':i<10?'#FFB865':'#F45363'}}/>)}
  </View>;
  return live?<Pulse>{bars}</Pulse>:<View style={{opacity:.45}}>{bars}</View>;
}

export function RadioCard({streams,onListen,tv}:{tv?:import('./VideoLink').Tv;streams:Broadcast[];onListen:(id:string)=>void}){
  const {width,fontScale}=useWindowDimensions();
  const [linkError,fail]=useState(false);
  const live=streams.length>0||!!tv?.url;
  if(!live)return <View style={[r.shell,r.panel,{backgroundColor:'#1C181E',borderColor:'#FFFFFF16'}]}>
    <Mic size={19} color="#AE9BA7"/>
    <Text style={[r.title,r.fill]}>Segui la partita</Text>
    <View style={r.offline}/><Text accessibilityLiveRegion="polite" style={r.offText}>Offline</Text>
  </View>;
  return <LinearGradient style={[r.shell,{padding:11,gap:9,borderColor:'#DB4158'}]}
    colors={['#731328','#391321','#201117']} start={{x:0,y:0}} end={{x:1,y:.7}}>
    <View style={r.row}>
      <Mic size={19} color="#FFE7CE"/>
      <Text style={[r.title,r.fill]}>Segui la partita</Text>
      {width>=380&&fontScale<=1.05&&<Wave/>}
      <Text style={r.station}>{streams.length?'IN DIRETTA':'VIDEO'}</Text>
    </View>
    <View style={[r.row,{flexWrap:'wrap'}]}>
      {streams.map(stream=><Pressable key={stream.id} onPress={()=>onListen(stream.id)}
        accessibilityRole="button" accessibilityLabel={'Ascolta la radiocronaca di '+stream.station}
        style={({pressed})=>[r.action,pressed&&{opacity:.73}]}>
        <Headphones size={16} color="#2C0D11" strokeWidth={2.6}/>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[r.cta,{flexShrink:1}]}>
          {streams.length===1&&!tv?.url?'Ascolta · ':''}{stream.station}
        </Text>
      </Pressable>)}
      {!!tv?.url&&<Pressable style={[r.action,{backgroundColor:'#F7E7E6'}]} accessibilityRole="link"
        onPress={()=>{fail(false);void Linking.openURL(tv.url!).catch(()=>fail(true))}}>
        <ArrowUpRight size={17} color="#2C0D11"/><Text style={r.cta}>{tv.paid?'Video a pagamento':'Guarda video'}</Text>
      </Pressable>}
    </View>
    {linkError&&<Text style={r.detail}>Link video non disponibile.</Text>}
  </LinearGradient>;
}

// A dedicated radio feed, if supplied by the station, is independent of YouTube.
function AudioFeed({uri,onVideo}:{uri:string;onVideo:()=>void}){
  const [state,setState]=useState<'connecting'|'playing'|'failed'>('connecting');
  useEffect(()=>{
    let active=true;
    const sound=new Audio.Sound();
    let timeout:ReturnType<typeof setTimeout>|undefined=setTimeout(fail,18000);
    function release(){
      active=false;
      clearTimeout(timeout);
      sound.setOnPlaybackStatusUpdate(null);
      void sound.unloadAsync().catch(()=>{});
    }
    function fail(){
      if(!active)return;
      release();
      setState('failed');
    }
    sound.setOnPlaybackStatusUpdate(status=>{
      if(!active)return;
      if(!status.isLoaded){if(status.error)fail();return}
      if(status.didJustFinish){fail();return}
      if(status.isPlaying){
        clearTimeout(timeout);
        timeout=undefined;
        setState('playing');
      }else if(status.isBuffering){
        timeout??=setTimeout(fail,18000);
        setState('connecting');
      }
    });
    void sound.loadAsync({uri},{shouldPlay:false},false).then(async()=>{
      if(!active){await sound.unloadAsync();return}
      await sound.playAsync();
    }).catch(fail);
    return release;
  },[uri]);
  return <View style={r.row}>
    {state==='connecting'?<ActivityIndicator color="#FFD891"/>:state==='playing'?<Wave/>:null}
    <Text style={[r.detail,r.fill]}>{state==='playing'?'Solo audio':state==='failed'?'Audio non disponibile':'Connessione…'}</Text>
    <Pressable accessibilityRole="button" onPress={onVideo} style={r.link}>
      <Text style={r.linkText}>YouTube</Text>
    </Pressable>
  </View>;
}

export function RadioDock({stream,alternate,onListen,close}:{
  stream:Broadcast;alternate?:Broadcast;onListen:(id:string)=>void;close:()=>void;
}){
  const audioUrl=audioFeeds[stream.station];
  const [video,setVideo]=useState(!audioUrl);
  const [failed,setFailed]=useState(false);
  const [linkFailed,setLinkFailed]=useState(false);
  const watch='https://www.youtube.com/watch?v='+stream.id;
  return <View style={r.dock}>
    <View style={r.row}>
      <View style={r.fill}>
        <Text style={r.station}>{stream.station} · IN ONDA</Text>
        <Text style={r.detail} numberOfLines={1}>{linkFailed?'Link non disponibile':failed?'Player non disponibile':stream.title}</Text>
      </View>
      {video&&<Pressable accessibilityRole="link" accessibilityLabel="Apri su YouTube" style={r.link}
        onPress={()=>Linking.openURL(watch).catch(()=>setLinkFailed(true))}>
        <Text style={r.linkText}>YouTube</Text><ArrowUpRight color="#FFD18B" size={16}/>
      </Pressable>}
      <Pressable accessibilityRole="button" accessibilityLabel="Ferma la radiocronaca" onPress={close} style={r.close}>
        {video?<X size={21} color="white"/>:<Square size={15} fill="white" color="white"/>}
      </Pressable>
    </View>
    {alternate&&<Pressable accessibilityRole="button" onPress={()=>onListen(alternate.id)} style={r.link}>
      <Headphones size={16} color="#FFD18B"/><Text style={r.linkText}>Passa a {alternate.station}</Text>
    </Pressable>}
    {!video&&audioUrl?<AudioFeed uri={audioUrl} onVideo={()=>setVideo(true)}/>:
      !failed&&<View style={r.video}><Player id={stream.id} onFailure={()=>setFailed(true)}/></View>}
  </View>;
}

const r=StyleSheet.create({
  shell:{borderRadius:18,overflow:'hidden',borderWidth:1,borderColor:'#743145'},
  panel:{flexDirection:'row',alignItems:'center',paddingHorizontal:11,paddingVertical:12,gap:9},
  row:{flexDirection:'row',alignItems:'center',gap:9},
  fill:{flex:1,minWidth:0},
  offline:{width:7,height:7,borderRadius:4,backgroundColor:'#978B95'},
  offText:{color:'#C5B9C1',fontWeight:'700',fontSize:13},
  title:{fontSize:16,color:'#FFF6F4',fontWeight:'900',letterSpacing:-.35},
  station:{fontWeight:'700',fontSize:11,color:'#FFD18B',marginTop:1},
  wave:{height:26,flexDirection:'row',gap:1,alignItems:'center'},
  action:{flex:1,minWidth:126,justifyContent:'center',minHeight:44,backgroundColor:'#FFD28A',paddingHorizontal:6,borderRadius:16,flexDirection:'row',gap:5,alignItems:'center'},
  cta:{color:'#2C0D11',fontSize:13,fontWeight:'900'},
  detail:{fontSize:13,fontWeight:'700',lineHeight:18,color:'#F8EBEF'},
  dock:{width:'100%',maxWidth:510,alignSelf:'center',backgroundColor:'#201018',borderTopWidth:1,borderColor:'#A82B46',paddingHorizontal:12,paddingVertical:5,borderTopLeftRadius:18,borderTopRightRadius:18},
  close:{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:'#9C1633'},
  video:{width:'100%',minHeight:200,aspectRatio:16/9,backgroundColor:'black',marginTop:5},
  link:{minHeight:44,flexDirection:'row',alignItems:'center',gap:4,justifyContent:'center'},
  linkText:{color:'#FFD18B',fontWeight:'700',fontSize:13},
});
