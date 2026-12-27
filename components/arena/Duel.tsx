import {useCallback,useEffect,useRef,useState} from 'react';
import {Animated,Pressable,Text,View,useWindowDimensions} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {terrace} from '@/services/terrace';
import {useVisibleEffect} from '@/lib/useVisibleEffect';
import {Pitch} from './Pitch';
import {a,Action,gold} from './Common';
import {s} from '../Stadium';

type State={turn:number;game:number;sender:boolean;mine:number;theirs:number;shoot:boolean;waiting:boolean;
 last:null|{shot:number;save:number;sender:boolean};won:boolean|null;replay:boolean|null;wins:number;losses:number};
type Props={target:string;day:string;name:string;play:(index:number)=>void;close:()=>void};

export function Duel({target,day,name,play,close}:Props){
 const [state,set]=useState<State>(),[busy,lock]=useState(false),[error,tell]=useState('');
 const current=useRef<State|undefined>(undefined),seq=useRef(0),working=useRef(false);
 const t=useRef(new Animated.Value(0)).current;
 const size=useWindowDimensions();
 const width=Math.max(100,Math.min(size.width-84,250,Math.round(size.height*.29)));
 const load=useCallback(async(move?:object)=>{
   if(working.current)return;
   working.current=true;
   const token=++seq.current;
   if(move)lock(true);
   try{
    const next=await terrace<State>('duel',{target,day,...move});
    if(token!==seq.current)return;
    tell('');current.current=next;set(next);
   }catch(e){if(token===seq.current)tell(e instanceof Error?e.message:'Riprova')}
   finally{if(token===seq.current){lock(false);working.current=false}}
 },[day,target]);
 useVisibleEffect(useCallback(()=>{
   void load();
   const timer=setInterval(()=>{
    if(current.current?.waiting||current.current?.replay===true)void load();
   },3000);
   return ()=>{clearInterval(timer);seq.current++;working.current=false};
 },[load]));
 const last=state?.last;
 const scored=last&&last.shot!==last.save;
 const lastMine=last&&last.sender===state?.sender;
 const replayKey=state?.game+'-'+state?.turn;
 useEffect(()=>{
   t.setValue(0);
   if(!last)return;
   play(1);
   const anim=Animated.timing(t,{toValue:1,duration:670,useNativeDriver:true});
   anim.start(({finished})=>{if(finished&&scored)play(2)});
   return ()=>anim.stop();
 },[replayKey]);
 const move=(args:object)=>void load({game:state?.game,turn:state?.turn,...args});
 return <LinearGradient colors={['#5C1024','#20151E','#151117']} style={a.panel}>
   <View style={s.row}><Text style={[a.kicker,s.flex]}>DUELLO · {state?.game??1}</Text>
    <Pressable accessibilityRole="button" onPress={close} style={a.chip}><Text style={a.gold}>Tutte le sfide</Text></Pressable></View>
   {!!error&&<Text accessibilityRole="alert" style={a.gold}>{error}</Text>}
   {state?<View style={{gap:10}}>
    <View style={s.row}><Text style={[s.flex,s.label]}>Tu</Text>
     <Text style={{color:gold,fontSize:30,fontWeight:'900'}}>{state.mine} – {state.theirs}</Text>
     <Text numberOfLines={1} style={[s.flex,s.label,{textAlign:'right'}]}>{name}</Text></View>
    <Text style={[a.gold,{textAlign:'center'}]} accessibilityLiveRegion="polite">
     {state.won!==null?state.won?'🏆 Hai vinto!':'Vince '+name:
     (state.turn>=10?'Oltranza':('Serie '+(1+Math.floor(state.turn/2))+'/5'))+' · '+(state.shoot?'Sei il rigorista':'Sei il portiere')}</Text>
    <View style={{alignSelf:'center',borderRadius:18,overflow:'hidden'}}>
     <Pitch width={width} t={t} aim={{x:(last?.shot??0)*70,y:44}}
      shot={last?{outcome:scored?'goal':'save',keeper:last.save*70}:undefined}/>
    </View>
    {last&&<Text style={[a.sub,{textAlign:'center'}]}>{scored?lastMine?'Gol tuo!':'Gol di '+name:lastMine?'Parata di '+name:'Che parata!'}</Text>}
    {state.won!==null?state.game<5&&(state.replay===true?<Text style={a.gold}>Rivincita proposta</Text>:
      <Action disabled={busy} onPress={()=>move({replay:true})}>{state.replay===false?'Accetta la rivincita':'Proponi la rivincita'}</Action>):
     state.waiting?<Text style={a.gold}>Scelta segreta inviata. Aspettiamo {name}…</Text>:<>
      <Text style={a.sub}>{state.shoot?'Dove tiri?':'Dove ti tuffi?'} Entrambi vedete la porta da qui.</Text>
      <View style={{flexDirection:'row',gap:6}}>{['Sinistra','Centro','Destra'].map((label,i)=>
       <Pressable key={label} disabled={busy} accessibilityRole="button" onPress={()=>move({pick:i-1})}
        style={[s.flex,{alignItems:'center',backgroundColor:'#BC1031',paddingVertical:14,borderRadius:14}]}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={s.label}>{label}</Text></Pressable>)}</View></>}
    <Text style={a.sub}>Scontri diretti · {state.wins} vinte · {state.losses} perse</Text>
   </View>:!error&&<Text style={a.sub}>Entriamo in campo…</Text>}
   <Action secondary disabled={busy} onPress={()=>void load()}>Aggiorna duello</Action>
 </LinearGradient>
}

export function DuelTable(){
 const [rows,set]=useState<{name:string;score:number}[]>([]);
 useEffect(()=>{void terrace<typeof rows>('table').then(set).catch(()=>{})},[]);
 return rows.length?<View style={a.panel}><Text style={a.kicker}>Vittorie della settimana</Text>
 {rows.map((r,i)=><View key={i} style={s.row}><Text style={[s.label,s.flex]}>{i+1}. {r.name}</Text><Text style={a.gold}>{r.score}</Text></View>)}</View>:null;
}
