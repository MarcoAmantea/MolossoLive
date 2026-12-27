import {Rewards} from './Levels';
import {Tilt} from './Tilt';
import { useEffect,useRef,useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { ArrowLeftRight, X } from 'lucide-react-native';
import { cards,albumCounts,cardName } from '@/lib/arena';
import { s } from '../Stadium';
import { Action,a,gold,type ArenaProps } from './Common';
import { Sticker } from './Sticker';

export function Pack(){
  return <LinearGradient colors={['#FFDF97','#8B501B','#FFE9B7','#BD7428','#FFE9A7']} start={{x:0,y:0}} end={{x:1,y:.3}} style={c.pack}>
    <LinearGradient colors={['#1E0F16','#B20B22','#240C15']} start={{x:0,y:0}} end={{x:1,y:1}} style={c.wrapper}>
      {[0,1,2].map(n=><View key={n} style={[c.band,{left:(n*35)-2}]}/>)}
      <Text style={[a.kicker,{fontSize:9}]}>MolossoLive</Text>
      <Image source={require('../../assets/images/mascot.png')} resizeMode="contain" style={{width:67,height:70}}/>
      <Text style={[a.gold,{fontStyle:'italic'}]}>1910</Text>
    </LinearGradient>
  </LinearGradient>
}

function Choices({title,ids,selected,pick}:{title:string;ids:number[];selected:number;pick:(id:number)=>void}){
  return <>
    <Text style={a.kicker}>{title}</Text>
    <View style={[s.row,{flexWrap:'wrap'}]}>{ids.map(id=><Pressable accessibilityRole="button" key={id}
      accessibilityState={{selected:id===selected}} onPress={()=>pick(id)} style={[a.chip,id===selected&&{backgroundColor:'#A91331'}]}>
      <Text style={s.label}>{cardName(id)}</Text></Pressable>)}</View>
  </>;
}

function Exchange({data,run,busy}:ArenaProps){
  const {missing,doubles}=albumCounts(data.cards);
  const own=data.offers.find(o=>o.player===data.me);
  const other=data.offers.filter(o=>o.player!==data.me);
  const [give,setGive]=useState(0),[want,setWant]=useState(0);
  const [note,setNote]=useState('');
  return <>
    {!!note&&<Text accessibilityLiveRegion="polite" style={a.gold}>{note}</Text>}
    {own&&<View style={a.panel}><Text style={a.kicker}>La tua proposta</Text>
      <Text style={s.label}>Offri {cardName(own.give)} per {cardName(own.want)}</Text>
      <Action disabled={busy} secondary onPress={()=>void run('cancel',{id:own.id}).then(ok=>ok&&setNote('Proposta ritirata.'))}>Ritira proposta</Action>
    </View>}
    <View style={a.panel}>
      <Text style={a.heading}>Scambi disponibili · {other.length}</Text>
      {!other.length&&<Text style={a.sub}>Qui trovi le proposte compatibili con i tuoi doppioni. L’ultima copia resta sempre tua.</Text>}
      {other.map(o=><View key={o.id} style={{gap:8}}>
        <Text style={a.gold}>{o.name}</Text>
        <View style={[s.row,{justifyContent:'space-evenly'}]}><Sticker id={o.want}/><ArrowLeftRight color={gold}/><Sticker id={o.give}/></View>
        <Action disabled={busy} onPress={()=>void run('trade',{id:o.id}).then(ok=>ok&&setNote('Scambio riuscito! Hai ricevuto '+cardName(o.give)+'.'))}>
          {'Cedi '+cardName(o.want)+' per '+cardName(o.give)}
        </Action>
      </View>)}
    </View>
    <View style={a.panel}><Text style={a.heading}>Proponi uno scambio</Text>
      {!missing.length?<Text style={a.gold}>Hai completato la collezione!</Text>:!doubles.length?<Text style={a.sub}>Apri altre bustine per trovare il tuo primo doppione.</Text>:<>
        <Choices title="Offri" ids={doubles} selected={give} pick={setGive}/>
        <Choices title="Cerchi" ids={missing} selected={want} pick={setWant}/>
        <Action disabled={busy||!doubles.includes(give)||!missing.includes(want)} onPress={()=>void run('offer',{give,want}).then(ok=>{
          if(ok){setNote('Proposta pubblicata.');setGive(0);setWant(0)}
        })}>{own?'Sostituisci proposta':'Pubblica proposta'}</Action>
      </>}
    </View>
  </>;
}

export function Album(props:ArenaProps){
  const {data,run,busy}=props;
  const [legend,flash]=useState(0);
  const [market,toggle]=useState(false),[selected,select]=useState(0);
  const glow=useRef(new Animated.Value(0)).current;
  useEffect(()=>{
    if(!legend)return;
    const pulse=Animated.sequence([Animated.timing(glow,{toValue:1,duration:450,useNativeDriver:true}),
      Animated.timing(glow,{toValue:0,duration:850,useNativeDriver:true})]);
    pulse.start();return ()=>pulse.stop();
  },[legend,glow]);
  useEffect(()=>flash(0),[data.day]);
  const scale=useRef(new Animated.Value(1)).current;
  const {owned,doubles}=albumCounts(data.cards);
  async function unpack(){
    Animated.timing(scale,{toValue:.78,duration:160,useNativeDriver:true}).start();
    const ok=await run('pack',{day:data.day});
    if(ok){flash(ok.pack?.find(id=>id>20)??0);void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});scale.setValue(.15)}
    Animated.spring(scale,{toValue:1,tension:60,friction:6,useNativeDriver:true}).start();
  }
  return <>
    <View style={s.row}>
      <View style={s.flex}><Text style={a.heading}>{owned} / {cards.length} figurine</Text>
        <View style={c.meter}><View style={{backgroundColor:gold,width:`${100*owned/cards.length}%`,height:5}}/></View>
      </View>
      <Action secondary onPress={()=>{toggle(!market);select(0)}}>{market?'Il mio album':'Scambi · '+doubles.length}</Action>
    </View>
    {market?<Exchange {...props}/>:selected?<View style={[a.panel,{alignItems:'center'}]}>
      <Pressable onPress={()=>select(0)} accessibilityLabel="Chiudi figurina" style={[a.chip,{alignSelf:'flex-end'}]}><X color="white" size={19}/></Pressable>
      <View style={{width:'80%',maxWidth:245}}><Tilt enabled={selected>20&&!!data.cards[selected]}><Sticker id={selected} large count={data.cards[selected]??0}/></Tilt></View>
      <Text style={a.gold}>{cards[selected-1]?.[1]}</Text>
      <Text style={a.sub}>{data.cards[selected]?'Copie in album · '+data.cards[selected]:'Da collezionare'}</Text>
      <Action onPress={()=>select(0)} secondary>Torna alla raccolta</Action>
    </View>:<>
      <LinearGradient colors={['#59321B','#2B141B','#191217']} style={a.panel}>
        {legend>0&&<Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill,{borderRadius:20,overflow:'hidden',opacity:glow}]}>
          <LinearGradient colors={['#FFDC75AD','#C6671811','#FFDC7580']} style={StyleSheet.absoluteFill}/>
        </Animated.View>}
        <Text style={[a.kicker,{textAlign:'center'}]}>{legend?'★ Leggendaria · '+cardName(legend)+' ★':'La bustina di oggi'}</Text>
        <Animated.View style={[c.grid,{transform:[{scale}]}]}>
          {data.pack?data.pack.map(id=><Sticker key={id} id={id} count={data.cards[id]??0} open={()=>select(id)}/>):<View style={{marginHorizontal:'auto',transform:[{rotate:'-7deg'}]}}><Pack/></View>}
        </Animated.View>
        {data.pack?<Text style={[a.sub,{textAlign:'center'}]}>Prossima bustina a mezzanotte, ora italiana.</Text>:<>
          <Text style={[a.sub,{textAlign:'center'}]}>Tre figurine, di cui una rara o leggendaria.</Text>
          <Action disabled={busy} onPress={unpack}>Apri la bustina gratis</Action></>}
      </LinearGradient>
      <Rewards reload={()=>run('state')} reveal={select}/>
      <Text style={a.heading}>{owned===cards.length?'Album completo!':'La tua raccolta'}</Text>
      <View style={c.grid}>{cards.map((v,i)=><Sticker id={i+1} key={i} open={()=>select(i+1)} count={data.cards[i+1]??0}/>)}</View>
    </>}
  </>
}
const c=StyleSheet.create({
  pack:{width:114,height:154,paddingHorizontal:3,paddingVertical:10,borderRadius:4},
  wrapper:{flex:1,alignItems:'center',justifyContent:'space-evenly',overflow:'hidden'},
  band:{position:'absolute',backgroundColor:'#140E18A8',height:200,width:16,transform:[{rotate:'27deg'}]},
  meter:{borderRadius:5,overflow:'hidden',backgroundColor:'#42383C',marginTop:8},
  grid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:10},
});
