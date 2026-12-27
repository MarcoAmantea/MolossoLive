import { useState,useRef,useEffect } from 'react';
import { Animated,AppState,Easing,Pressable,ScrollView,StyleSheet,Text,View,type GestureResponderEvent } from 'react-native';
import { Volume2,VolumeX } from 'lucide-react-native';
import { Audio } from 'expo-av';
import * as Haptics from 'expo-haptics';
import {Duel,DuelTable} from './Duel';
import { aimAt,field,practiceShot,tally,type Aim,type Shot } from '@/lib/arena';
import { arena } from '@/services/arena';
import { a,Action,gold,Ranking,type ArenaProps } from './Common';
import { s } from '../Stadium';
import { Pitch } from './Pitch';
import {useReviewAfterGame} from '@/lib/reviews';

const tracks=[require('../../assets/cori/ovunque-ti-seguirem.mp3'),require('../../assets/audio/tamburo.wav'),require('../../assets/audio/boato-gol.wav')];
function useCrowd(enabled:boolean){
  const audio=useRef<Audio.Sound[]>([]);
  useEffect(()=>{
    if(!enabled)return;
    let active=true;
    const start=()=>tracks.forEach(async(source,i)=>{
      try{
        const {sound}=await Audio.Sound.createAsync(source,{volume:i===0?.19:.68,isLooping:i===0});
        if(!active)return void sound.unloadAsync().catch(()=>{});
        audio.current[i]=sound;
        if(!i&&AppState.currentState!=='background')await sound.playAsync();
      }catch{}
    });
    start();
    const sub=AppState.addEventListener('change',state=>{
      if(state==='active')void audio.current[0]?.playAsync().catch(()=>{});
      else audio.current.forEach(sound=>void sound.pauseAsync().catch(()=>{}));
    });
    return ()=>{active=false;sub.remove();audio.current.forEach(sound=>void sound.unloadAsync().catch(()=>{}));audio.current=[]};
  },[enabled]);
  return (i:number)=>{if(enabled&&AppState.currentState!=='background')void audio.current[i]?.replayAsync().catch(()=>{})};
}
type Props=Omit<ArenaProps,'data'>&{data?:ArenaProps['data'];record:(day:string,number:number,shot:Shot)=>void};
const tabs=['Tira','Classifica','Sfide'];
export function Penalties({data,busy,run,record}:Props){
  const [page,setPage]=useState(data?.duels.some(d=>d.incoming&&!d.accepted)?2:0),[practice,setPractice]=useState(!data);
  useEffect(()=>{if(!data)setPractice(true)},[data]);
  const training=practice||!data;
  const [free,setFree]=useState<Shot[]>([]),[sound,toggle]=useState(true);
  const [target,focus]=useState('');
  const rival=data?.duels.find(d=>d.player===target&&d.accepted);
  const play=useCrowd(sound&&(page===0||page===2&&!!rival));
  const [width,resize]=useState(0);
  const [message,tell]=useState('');
  const [aim,setAim]=useState<Aim>({x:0,y:0}),[marker,mark]=useState<Aim>();
  const [ball,setBall]=useState<Shot>();
  const [result,show]=useState('');
  const t=useRef(new Animated.Value(0)).current;
  const lock=useRef(false),alive=useRef(true);
  const [waiting,wait]=useState(false);
  const reset=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;clearTimeout(reset.current);t.stopAnimation()}},[t]);
  const shots=training?free:data.shots;
  const ended=!training&&shots.length>=5;
  const playedHere=useRef(false);
  useReviewAfterGame(ended&&playedHere.current&&page===0);
  const pending=data?.duels.filter(d=>d.incoming&&!d.accepted).length??0;
  function point(e:GestureResponderEvent){
    const {locationX,locationY}=e.nativeEvent;
    if(!width||locationY>width*.81||lock.current||ended||(!training&&busy))return undefined;
    return aimAt(locationX/width,locationY/width);
  }
  async function kick(e:GestureResponderEvent){
    const target=point(e);
    mark(undefined);
    if(!target)return;
    lock.current=true;wait(true);tell('');
    try{
      const shot=training?practiceShot(target):await arena('shoot',{day:data.day,shot:shots.length+1,...target});
      if(!alive.current)return;
      setAim(target);setBall(shot);play(1);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(()=>{});
      Animated.timing(t,{toValue:1,duration:540,easing:Easing.out(Easing.quad),useNativeDriver:true}).start(({finished})=>{
        if(!alive.current||!finished)return;
        if(shot.outcome==='goal'){
          play(2);
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
        }
        show({goal:'GOOOL!',save:'PARATO!',out:'FUORI!'}[shot.outcome]);
        if(training)setFree([...shots.slice(-4),shot]);
        else {playedHere.current=true;record(data.day,shots.length+1,shot)}
        reset.current=setTimeout(()=>{
          t.setValue(0);setBall(undefined);show('');lock.current=false;wait(false);
        },1100);
      });
    }catch(error){
      tell(error instanceof Error?error.message:'Tiro non confermato.');
      await run('state');lock.current=false;wait(false);
    }
  }
  return <View style={[s.flex,{gap:10}]}>
    <View style={s.row}>{tabs.map((tab,i)=><Pressable accessibilityRole="button" disabled={waiting} key={tab} onPress={()=>{setPage(i);tell('');if(i)void run('state')}}
      style={[s.flex,a.chip,{paddingHorizontal:1,alignItems:'center',backgroundColor:i===page?'#B80C30':'#30232C'}]}>
      <Text style={s.label}>{tab}{i===2&&!!pending?' · '+pending:''}</Text>
    </Pressable>)}</View>
    {page===0?<><View style={s.row}>
      <Text style={[a.gold,s.flex]}>{training?'Allenamento':tally(shots)+' gol'}</Text>
      {[0,1,2,3,4].map(n=><View key={n} style={[c.dot,{backgroundColor:!shots[n]?'#393239':shots[n].outcome==='goal'?'#65EBA4':'#F4475E'}]}/>)}
      <Pressable onPress={()=>toggle(!sound)} style={a.chip} accessibilityLabel={sound?'Silenzia stadio':'Attiva audio'}>{sound?<Volume2 size={18} color={gold}/>:<VolumeX size={18} color="white"/>}</Pressable>
    </View>
    <View style={{flex:1,alignItems:'center',justifyContent:'center'}} onLayout={e=>{
      const {height,width}=e.nativeEvent.layout;
      resize(Math.max(0,Math.floor(Math.min(width,height/field.height,460))));
    }}>
      {width>0&&<View>
        <Pitch width={width} t={t} aim={aim} marker={marker} shot={ball}/>
        {result==='GOOOL!'&&<Celebration/>}
        <View style={c.score} pointerEvents="none">
          <Text style={[a.kicker,{color:'white'}]}>{training?'Tiri liberi':'San Francesco  ·  '+shots.length+' / 5'}</Text>
        </View>
        <View style={[StyleSheet.absoluteFill,{touchAction:'none'} as any]} accessible accessibilityLabel="Porta dei rigori"
          onStartShouldSetResponder={()=>true} onResponderGrant={e=>mark(point(e))} onResponderMove={e=>mark(point(e))}
          onResponderTerminationRequest={()=>false} onResponderTerminate={()=>mark(undefined)} onResponderRelease={kick}/>
        {(!!result||ended||waiting&&!ball)&&<View pointerEvents="none" style={c.result}>
          <Text accessibilityLiveRegion="polite" style={c.shout}>{result||(waiting?'…':tally(shots)+' GOL SU 5')}</Text>
        </View>}
      </View>}
    </View>
    <Text style={[a.sub,{textAlign:'center'}]}>{message||(ended?'Altri cinque tiri a mezzanotte, ora italiana.':'Trascina il pallone o tocca un punto della porta.')}</Text>
    {data?<Action secondary disabled={waiting} onPress={()=>{setPractice(!practice);tell('');setFree([])}}>{training?'Serie del giorno':'Allenamento libero'}</Action>:
      <Text style={[a.gold,{textAlign:'center'}]}>Allenamento offline · Tiri illimitati</Text>}
    </>:<ScrollView contentContainerStyle={{gap:12,paddingBottom:24}}>
      {!data?<Action onPress={()=>void run('state')}>Riprova a connetterti</Action>:page===1?<>
        <Ranking title="Gol della settimana" rows={data.weekly} me={data.me} challenge={async target=>{
          if(!busy&&await run('challenge',{day:data.day,target}))setPage(2);
        }}/>
        <Text style={a.sub}>Cinque tiri al giorno. La classifica riparte il lunedì. Segna cinque gol in una serie per ottenere il distintivo Cecchino.</Text>
      </>:<>
        {rival?<Duel key={data.day+rival.player} target={rival.player} day={data.day} name={rival.name} play={play} close={()=>focus('')}/>:<>
        <Text style={a.heading}>Duelli di oggi</Text>
        <Text style={a.sub}>Sfida dal Bar o dalla classifica. Cinque tiri a testa, poi a oltranza. Stessa direzione? Parata! Finite entro mezzanotte italiana.</Text>
        {data.duels.map(d=><View style={a.panel} key={d.player}>
          <Text style={a.gold}>Tu contro {d.name}</Text>
          {d.accepted?<Action onPress={()=>focus(d.player)}>Entra in campo</Action>:
            d.incoming?<Action disabled={busy} onPress={()=>void run('accept',{target:d.player,day:data.day}).then(next=>{if(next)focus(d.player)})}>Accetta sfida</Action>:<Text style={a.sub}>Invito inviato · In attesa</Text>}
        </View>)}
        {!data.duels.length&&<Text style={a.gold}>Ancora nessuna sfida oggi.</Text>}
        <DuelTable/></>}
      </>}
    </ScrollView>}
  </View>;
}
export function Celebration(){
  const fall=useRef(new Animated.Value(0)).current;
  useEffect(()=>{
    const animation=Animated.timing(fall,{toValue:1,duration:1080,easing:Easing.linear,useNativeDriver:true});
    animation.start();
    return ()=>animation.stop();
  },[fall]);
  return <View style={[StyleSheet.absoluteFill,{borderRadius:22,overflow:'hidden'}]} pointerEvents="none">
    {Array.from({length:34},(_,i)=><Animated.View key={i} style={{
      position:'absolute',top:(i%4)*-26,left:((i*37)%99+'%') as any,
      width:5,height:10,backgroundColor:['#FFCC5B','#FF213C','#FEF2D7'][i%3],
      opacity:fall.interpolate({inputRange:[0,.67,1],outputRange:[1,1,0]}),
      transform:[
        {translateY:fall.interpolate({inputRange:[0,1],outputRange:[0,310+(i%7)*46]})},
        {translateX:fall.interpolate({inputRange:[0,.52,1],outputRange:[0,i%2?17:-17,0]})},
        {rotate:fall.interpolate({inputRange:[0,1],outputRange:[i*65+'deg',i*65+620+'deg']})}
      ]
    }}/>)}
  </View>;
}
const c=StyleSheet.create({
  score:{position:'absolute',top:14,alignSelf:'center',backgroundColor:'#140E18DF',borderRadius:18,padding:10},
  dot:{width:15,height:15,borderRadius:8,borderColor:'#FFE7DA52',borderWidth:1},
  result:{position:'absolute',top:'61%',alignSelf:'center',backgroundColor:'#130C14E8',paddingHorizontal:20,paddingVertical:9,borderRadius:14},
  shout:{color:gold,fontSize:24,fontWeight:'900',fontStyle:'italic'},
});
