import {useVisibleEffect} from '@/lib/useVisibleEffect';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Image,Pressable,StyleSheet,Text,View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {router} from 'expo-router';
import * as Browser from 'expo-web-browser';
import {a,Action} from '../arena/Common';
import {s,date} from '../Stadium';
import {TeamBadge} from '../TeamBadge';
import {SharePrint} from '../SharePrint';
import {RatingPitch} from '../RatingPitch';
import {useLineup} from '@/lib/useLineup';
import {supporter} from '@/lib/fan';
import type {Match,Player} from '@/services/club';

type Poll={mine:string|null;votes:Record<string,number>};
export function Field({game,roster,local}:{game:Match;roster:Player[];local:boolean}){
 const {lineup,loading,reload}=useLineup(game,roster,local);
 const [poll,set]=useState<Poll>(),[busy,wait]=useState(false),[error,tell]=useState('');
 const live=game.status==='live',voting=live&&!local;
 const members=roster;
 const total=Object.values(poll?.votes??{}).reduce((a,b)=>a+b,0);
 const leader=members.filter(p=>poll?.votes[p.id]).sort((a,b)=>(poll?.votes[b.id]??0)-(poll?.votes[a.id]??0))[0];
 const revision=useRef(0);
 useVisibleEffect(useCallback(()=>{
   if(!voting)return;
   function refresh(){
    const seq=revision.current;
    void supporter<Poll>('poll',{game:game.id}).then(p=>{if(seq===revision.current)set(p)}).catch(()=>{});
   }
   refresh();const timer=setInterval(refresh,20000);
   return ()=>{revision.current++;clearInterval(timer)};
 },[voting,game.id]));
 async function vote(p:Player){
  if(!voting||busy)return;
  wait(true);tell('');revision.current++;
  try{set(await supporter<Poll>('vote',{choice:p.id,game:game.id}))}
  catch{tell('Voto non registrato. Controlla la rete e lo stato della partita.')}
  finally{revision.current++;wait(false)}
 }
 return <View style={a.panel}>
   <Text style={a.heading}>{live?'Molosso in campo':'Formazione della Nocerina'}</Text>
   {voting&&<Text style={a.sub}>{lineup?'Tocca un giocatore in campo':'Scegli un nome dalla rosa'} per votare il migliore in diretta. Puoi cambiare voto.</Text>}
   {leader&&<Text style={a.gold}>★ {members.filter(p=>poll?.votes[p.id]===poll?.votes[leader.id]).map(p=>p.name).join(' · ')}  —  {poll?.votes[leader.id]} su {total} voti</Text>}
   {!!poll?.mine&&<Text style={s.label}>Il tuo voto · {roster.find(p=>p.id===poll.mine)?.name}</Text>}
   {!!error&&<Text style={a.gold}>{error}</Text>}
   {lineup?<><RatingPitch lineup={lineup} values={{}} disabled={!voting||busy} open={vote}/>
    <Pressable onPress={()=>void Browser.openBrowserAsync(lineup.source)}><Text style={a.gold}>Formazione pubblicata · Fonte ↗</Text></Pressable></>:
    <><Text style={a.sub}>{loading?'Cerco gli undici titolari…':'Formazione ufficiale in attesa di conferma.'}</Text>
    {!loading&&!local&&<Action secondary onPress={reload}>Cerca aggiornamenti</Action>}
    {voting&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{roster.map(p=>
     <Pressable key={p.id} style={[a.chip,poll?.mine===p.id&&{backgroundColor:'#A8102B'}]} disabled={busy} onPress={()=>void vote(p)}>
       <Text style={s.label}>{p.name}{poll?.votes[p.id]?' · '+poll.votes[p.id]:''}</Text>
     </Pressable>)}</View>}</>}
   <Action onPress={()=>router.push('/chat')}>Entra nel Bar del Molosso</Action>
 </View>
}
export function ResultPrint({game}:{game:Match}){
 const ref=useRef<View>(null);
 return <View style={{gap:10}}>
   <View ref={ref} collapsable={false} style={{overflow:'hidden',borderRadius:20,backgroundColor:'#140E17',borderColor:'#A97D58',borderWidth:1}}>
    <Image source={require('../../assets/matchday/san-francesco-sera.jpg')} style={{position:'absolute',top:0,left:0,width:'100%',height:'100%'}}/>
    <LinearGradient style={StyleSheet.absoluteFill} colors={['#280D16AA','#170C18AA','#100910FA']}/>
    <View style={{padding:18,gap:18}}><Text style={a.kicker}>MOLOSSO LIVE   /   RISULTATO FINALE</Text>
    <View style={s.row}>{[game.home,game.away].map((team,i)=><View key={team} style={[s.flex,{alignItems:'center',gap:8}]}>
     <TeamBadge name={team} size={61}/><Text adjustsFontSizeToFit numberOfLines={1} style={a.heading}>{team}</Text>
     <Text style={{fontWeight:'900',color:'white',fontSize:47}}>{i?game.away_score:game.home_score}</Text>
    </View>)}</View>
    <Text style={[a.gold,{textAlign:'center'}]}>{game.competition} · {date(game.kickoff)}</Text></View>
   </View>
   <SharePrint target={ref} name={'MolossoLive-'+game.id}/>
 </View>
}
