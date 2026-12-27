import {useDesktop,Columns,Column} from '../desktop/layout';
import {Daily,DailyLink} from './Daily';
import {useFan} from '@/lib/fan';
import { useState,useRef,useCallback,type ReactNode } from 'react';
import { ActivityIndicator,Image,Modal,Pressable,ScrollView,StyleSheet,Text,View,useWindowDimensions } from 'react-native';
import {useVisibleEffect} from '@/lib/useVisibleEffect';

import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight,ChevronLeft,Landmark,RefreshCw,Trophy,ArrowRight } from 'lucide-react-native';
import { arena } from '@/services/arena';
import { albumCounts,type ArenaAction,type ArenaState,type Shot } from '@/lib/arena';
import { s } from '../Stadium';
import { TabPage } from '../TabPage';
import { a,gold,Action } from './Common';
import { Predictions } from './Predictions';
import { Penalties } from './Penalties';
import { Ball } from './Pitch';
import { Album,Pack } from './Album';

const titles={daily:'Sfide del giorno',rigori:'Rigori al San Francesco',pick:'Pronostici',album:'Album rossonero',quiz:'Quiz',history:'Museo'};
type Game=keyof typeof titles;

export function Arena({quiz,history}:{quiz:ReactNode;history:ReactNode}){
  const {width}=useWindowDimensions();
  const {change}=useFan();
  const narrow=width<370;
  const [game,open]=useState<Game>();
  const [data,set]=useState<ArenaState>();
  const [busy,working]=useState(false),[error,tell]=useState('');
  const [online,status]=useState<boolean>();
  const seq=useRef(0),writing=useRef(false);
  const run=useCallback(async function request(action:ArenaAction,args?:object,quiet=false):Promise<ArenaState|undefined>{
    if(writing.current)return;
    const token=++seq.current;
    writing.current=action!=='state';
    if(!quiet){working(true);tell('')}
    try{
      const next=await arena(action,args);
      if(token===seq.current){set(next);status(true);if(!quiet||action!=="state")void change()}
      return next;
    }catch(e){
      if(token===seq.current){
        if(action==='state')status(false);
        else{
          tell(e instanceof Error?e.message:'Riprova tra poco.');
          try{const fresh=await arena('state');if(token===seq.current){set(fresh);status(true)}}catch{status(false)}
        }
      }
    }finally{
      if(token===seq.current){writing.current=false;working(false)}
    }
  },[change]);
  useVisibleEffect(useCallback(()=>{
    void run('state');
    const timer=setInterval(()=>{void run('state',undefined,true)},45000);
    return ()=>{clearInterval(timer)};
  },[run]));
  function record(day:string,number:number,shot:Shot){
    set(old=>old?.day===day&&old.shots.length===number-1?{...old,shots:[...old.shots,shot]}:old);
    void run('state',undefined,true);
    if(number===5)void change();
  }
  function launch(next?:Game){
    tell('');open(next);if(!next||next==='daily')void change();
    if(next==='pick'||next==='album'||next==='rigori')void run('state',undefined,online!==undefined);
  }
  const desktop=useDesktop();
  const invites=data?.duels.filter(d=>d.incoming&&!d.accepted).length??0;
  const remote=game==='pick'||game==='album'||game==='rigori';
  const props=data?{data,busy,run}:null;
  return <TabPage wide title="Arena Rossonera" compact titleSize={Math.min(36,Math.floor((width-94)/8.1))}>
    <Columns><Column weight={1.5}>
    <Pressable onPress={()=>launch('rigori')} accessibilityRole="button" accessibilityLabel="Gioca ai rigori" style={[c.hero,desktop&&{height:320,padding:24},narrow&&{height:196,padding:13}]}>
      <Image source={require('../../assets/images/arena.png')} style={c.image} resizeMode="cover"/>
      <LinearGradient style={StyleSheet.absoluteFill} colors={['#2008139C','#59101B09','#0E0A14F7']} locations={[0,.42,1]}/>
      <LinearGradient style={StyleSheet.absoluteFill} start={{x:0,y:.5}} end={{x:1,y:.3}} colors={['#180914DB','#330A1300']}/>
      <View style={[s.row,{justifyContent:'space-between'}]}>
        <Text style={a.kicker}>San Francesco</Text>
        <Text style={c.stat}>{invites?invites===1?'1 sfida':invites+' sfide':data&&online?data.shots.length+' / 5 tiri':'Allenamento'}</Text>
      </View>
      <View style={s.flex}/>
      <View style={{position:'absolute',bottom:narrow?36:20,right:narrow?8:15,transform:[{rotate:'-19deg'}]}}><Ball size={desktop?166:narrow?83:111}/></View>
      <Text style={[c.heroTitle,desktop&&{fontSize:66},narrow&&{fontSize:38}]}>RIGORI</Text>
      <View style={[s.row,c.cta,narrow&&{paddingHorizontal:10}]}><Text style={s.label}>{data?.shots.length===5?'Vedi la serie':'Scendi in campo'}</Text><ArrowRight size={17} color="white"/></View>
    </Pressable>
    <View style={{flexDirection:'row',gap:12}}>
      <Pressable style={s.flex} accessibilityRole="button" accessibilityLabel="Pronostici" onPress={()=>launch('pick')}>
        <LinearGradient colors={['#931529','#350F1D','#23151F']} style={c.tile}>
          <View style={c.art}>
            <View style={[s.row,{gap:5,transform:[{rotate:'-7deg'}]}]}>
              <Text style={[c.score,narrow&&{width:36,fontSize:30}]} numberOfLines={1} adjustsFontSizeToFit>{data?.pick?.[0]??'?'}</Text><Text style={a.heading}>–</Text><Text style={[c.score,narrow&&{width:36,fontSize:30}]} numberOfLines={1} adjustsFontSizeToFit>{data?.pick?.[1]??'?'}</Text>
            </View>
          </View>
          <Text style={c.name} adjustsFontSizeToFit numberOfLines={1}>Pronostici</Text>
          <Text style={a.sub}>{data?.pick?'Già giocato':data&&!data.match?'Classifica':'Fai il tuo gioco'}</Text>
        </LinearGradient>
      </Pressable>
      <Pressable style={s.flex} accessibilityRole="button" accessibilityLabel="Album rossonero" onPress={()=>launch('album')}>
        <LinearGradient colors={['#825027','#41261D','#23151B']} style={c.tile}>
          <View style={c.art}>
            {[-16,10].map((deg,i)=><View key={i} style={{position:'absolute',transform:[{translateX:i?10:-10},{scale:.53},{rotate:deg+'deg'}]}}><Pack/></View>)}
          </View>
          <Text style={c.name} adjustsFontSizeToFit numberOfLines={1}>Figurine</Text>
          <Text style={a.gold}>{data?.pack?albumCounts(data.cards).owned+' / 24 raccolte':'Bustina gratis'}</Text>
        </LinearGradient>
      </Pressable>
    </View>
    </Column><Column>
    <DailyLink open={()=>launch('daily')}/>
    {(['quiz','history'] as const).map((id,i)=>{
      const Icon=i?Landmark:Trophy;
      return <Pressable key={id} onPress={()=>launch(id)} accessibilityRole="button" style={[s.row,c.link,narrow&&{paddingHorizontal:10,gap:6}]}>
        <Icon size={22} color={gold}/><Text style={[s.label,s.flex]}>{i?'Museo':'Quiz del Molosso'}</Text>
        {!narrow&&<Text style={a.sub}>{i?'Dal 1910':'30 domande'}</Text>}<ChevronRight color="#C4A5AC" size={17}/>
      </Pressable>;
    })}
    <Pressable accessibilityRole="button" accessibilityLabel="Aggiorna Arena" onPress={()=>void run('state')} style={[s.row,{padding:6,justifyContent:'center'}]}>
      {busy?<ActivityIndicator color={gold} size="small"/>:<RefreshCw size={14} color={gold}/>}
      <Text style={a.sub}>{online&&data?data.name+(data.badge?' · '+data.badge:''):online===false?'Offline · Tocca per riconnetterti':'Connessione…'}</Text>
    </Pressable>
    </Column></Columns>
    {game&&<Modal visible animationType="slide" onRequestClose={()=>launch()}>
      <LinearGradient style={s.flex} colors={['#3E101C','#110F13','#100F12']} locations={[0,.35,1]}>
        <SafeAreaView style={[c.page,desktop&&{maxWidth:game==='album'?850:730}]}>
          <View style={s.row}>
            <Pressable accessibilityRole="button" accessibilityLabel="Torna all’Arena" style={a.chip} onPress={()=>launch()}><ChevronLeft color="white" size={22}/></Pressable>
            <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit style={[a.heading,s.flex]}>{narrow&&game==='rigori'?'Rigori':titles[game]}</Text>
            {remote&&<Pressable accessibilityRole="button" accessibilityLabel="Aggiorna" disabled={busy} style={a.chip} onPress={()=>void run('state')}>
              {busy?<ActivityIndicator color={gold}/>:<RefreshCw color={gold} size={19}/>}
            </Pressable>}
          </View>
          {!!error&&<Text accessibilityRole="alert" style={a.gold}>{error}</Text>}
          {game==='rigori'&&online===undefined?<ActivityIndicator color={gold}/>:game==='rigori'?<Penalties busy={busy} data={online?data:undefined} run={run} record={record}/>:<ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false} contentContainerStyle={{gap:14,paddingBottom:24}}>
            {game==='daily'?<Daily reload={()=>void run('state',undefined,true)}/>:game==='quiz'?quiz:game==='history'?history:online&&props?
              game==='pick'?<Predictions key={props.data.match?.id} {...props}/>:<Album key={props.data.me} {...props}/>:busy?<ActivityIndicator color={gold}/>:<View style={a.panel}>
                <Text style={s.body}>Per giocare qui serve una connessione. Puoi allenarti ai rigori anche offline.</Text>
                <Action onPress={()=>void run('state')}>Riprova</Action>
              </View>}
          </ScrollView>}
        </SafeAreaView>
      </LinearGradient>
    </Modal>}
  </TabPage>;
}
const c=StyleSheet.create({
  page:{flex:1,paddingHorizontal:14,paddingVertical:12,gap:12,width:'100%',maxWidth:550,alignSelf:'center'},
  hero:{height:222,borderRadius:24,borderColor:'#FB90897A',borderWidth:1,overflow:'hidden',padding:17,backgroundColor:'#331820'},
  image:{position:'absolute',width:'100%',height:'100%',top:0,left:0},
  heroTitle:{fontSize:47,fontWeight:'900',fontStyle:'italic',letterSpacing:-2,color:'#FFF',marginBottom:8},
  stat:{fontSize:12,color:'#FFF',fontWeight:'800',paddingHorizontal:10,paddingVertical:6,backgroundColor:'#170F17CC',borderRadius:18},
  cta:{backgroundColor:'#DE1133',paddingVertical:12,paddingHorizontal:14,alignSelf:'flex-start',borderRadius:24},
  tile:{borderRadius:21,padding:14,borderColor:'#FFFFFF24',borderWidth:1,height:184,gap:4},
  art:{height:98,alignItems:'center',justifyContent:'center'},
  score:{backgroundColor:'#190F19',color:'#FFE9CE',fontWeight:'900',fontSize:37,textAlign:'center',width:41,paddingVertical:5,borderRadius:9,borderColor:'#FFCF893B',borderWidth:1},
  name:{fontSize:21,fontWeight:'900',color:'#FFF',letterSpacing:-.6},
  link:{backgroundColor:'#221A20',padding:17,borderColor:'#FFFFFF19',borderWidth:1,borderRadius:17},
});
