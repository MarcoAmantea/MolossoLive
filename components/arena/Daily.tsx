import {useBarRole} from '@/components/BarAdmin';
import {useEffect,useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {Check,ChevronRight,Gift,Brain,UserRoundSearch,CalendarDays} from 'lucide-react-native';
import {useFan,grade,todayRome} from '@/lib/fan';
import {questions} from '@/lib/museum';
import {cards} from '@/lib/arena';
import {supabase} from '@/lib/supabase';
import {a,Action,gold} from './Common';
import {Art,Sticker} from './Sticker';
import {s} from '../Stadium';

const games=[['today','Domanda del giorno',CalendarDays],['guess','Indovina il Molosso',UserRoundSearch],['memory','Memory rossonero',Brain]] as const;
const tasks=[...games,['shots','Cinque rigori',Gift],['pack','Apri il pacchetto',Gift],['quiz','Quiz completo',Gift]] as const;
type Task=typeof games[number][0];
function shuffle<T>(list:T[]){
 const copy=list.slice();
 for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j]!,copy[i]!]}
 return copy;
}
function Memory({win}:{win:()=>void}){
 const [deck]=useState(()=>shuffle([9,10,11,12,16,24,9,10,11,12,16,24]));
 const [first,choose]=useState<number>(),[other,turn]=useState<number>(),[found,keep]=useState<number[]>([]),[moves,count]=useState(0);
 useEffect(()=>{
   if(other===undefined)return;
   const timer=setTimeout(()=>{turn(undefined);choose(undefined)},820);
   return ()=>clearTimeout(timer);
 },[other]);
 function flip(i:number){
   const id=deck[i]!;
   if(i===first||other!==undefined||found.includes(id))return;
   if(first===undefined){choose(i);return}
   count(n=>n+1);
   if(deck[first]===id){
    keep([...found,id]);choose(undefined);if(found.length===5)win();
   }else turn(i);
 }
 return <View style={a.panel}>
   <View style={s.row}><Text style={[a.heading,s.flex]}>{found.length} / 6 coppie</Text><Text style={a.gold}>{moves} {moves===1?'mossa':'mosse'}</Text></View>
   <View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:9}}>
    {deck.map((id,i)=>{
     const visible=i===first||i===other||found.includes(id);
     return <Pressable key={i} accessibilityRole="button" accessibilityLabel={visible?cards[id-1]![0]:'Carta '+(i+1)}
      onPress={()=>flip(i)} style={{width:'23%',aspectRatio:.76}}>
      <LinearGradient colors={visible?['#FFD490','#83532C']:['#AE1736','#370F22','#180F1C']} style={{flex:1,borderRadius:10,padding:3,borderWidth:1,borderColor:found.includes(id)?'#FFD589':'#A63954',justifyContent:'center',alignItems:'center'}}>
       {visible?<Art id={id}/>:<Text style={{color:'#FFE1AA',fontSize:18,fontWeight:'900',fontStyle:'italic'}}>1910</Text>}
      </LinearGradient>
     </Pressable>
    })}
   </View>
 </View>
}
function Question({guess,seed,win}:{guess:boolean;seed:number;win:()=>void}){
 const q=questions[seed%questions.length]!,player=cards[seed%8]!;
 const [choices]=useState(()=>guess?shuffle([player[0],...shuffle(cards.slice(0,8).filter(c=>c!==player).map(c=>c[0])).slice(0,3)]):q.choices);
 const answer=guess?player[0]:q.choices[q.answer]!;
 const [hints,reveal]=useState(1),[choice,pick]=useState('');
 const clues=[player[1],player[0].replaceAll(' ','').length+' lettere','Inizia per '+player[0][0]];
 return <View style={a.panel}>
   <Text style={a.kicker}>{guess?'Chi si nasconde dietro la maglia?':'Archivio · '+q.year}</Text>
   {guess?<><View style={{width:84,height:95,alignSelf:'center'}}><Art id={seed%8+1}/>{hints<3&&!choice&&<Text style={{position:"absolute",top:35,left:27,width:30,height:30,borderRadius:15,textAlign:"center",fontWeight:"900",fontSize:22,color:gold,backgroundColor:"#281526"}}>?</Text>}</View>
    {clues.slice(0,hints).map((clue,i)=><Text key={clue} style={s.label}>{i+1}  ·  {clue}</Text>)}
    {!choice&&hints<3&&<Action secondary onPress={()=>reveal(hints+1)}>Altro indizio</Action>}</>:<Text style={a.heading}>{q.prompt}</Text>}
   {choices.map(label=><Pressable key={label} accessibilityRole="button" disabled={!!choice}
    style={[a.chip,{paddingVertical:15},!!choice&&label===answer&&{backgroundColor:'#155641'},choice===label&&label!==answer&&{backgroundColor:'#94203B'}]}
    onPress={()=>{pick(label);if(label===answer)win()}}><Text style={s.label}>{label}</Text></Pressable>)}
   {!!choice&&<Text style={a.gold}>{choice===answer?'Esatto!':'Era '+answer+'.'} {!guess&&q.fact}</Text>}
 </View>
}
export function DailyLink({open}:{open:()=>void}){
 const {info,linked}=useFan();
 const role=useBarRole(linked?info?.player:undefined);
 return <Pressable accessibilityRole="button" onPress={open}>
  <LinearGradient colors={['#562139','#24141F','#361620']} start={{x:0,y:0}} end={{x:1,y:1}} style={[a.panel,s.row,{borderColor:'#A96946'}]}>
    <Gift color={gold} size={26}/><View style={[s.flex,{gap:5}]}>
     <Text style={a.heading}>Sfide del giorno</Text>
     <Text style={a.sub}>{info?'Liv. '+grade(info.xp,role?.can_manage).level+'  ·  '+(info.bonus?'Premio ritirato':Math.min(3,info.tasks.length)+'/3 per il bonus'):'Memory, indizi e domanda'}</Text>
    </View><ChevronRight color={gold} size={20}/>
  </LinearGradient>
 </Pressable>
}
export function Daily({reload}:{reload:()=>void}){
 const {change,info,error}=useFan();
 const [task,open]=useState<Task>(),[round,reset]=useState(0),[won,win]=useState(false),[busy,wait]=useState(false);
 const day=todayRome(),seed=Math.floor(Date.parse(day)/86400000);
 const done=info?.day===day?info.tasks:[];
 const bonus=info?.day===day?info.bonus:null;
 function finish(){
   win(true);
   void change('complete',{day,task});
 }
 return <>
  {task?<>{task==='memory'?<Memory key={round} win={finish}/>:<Question key={day+'-'+round} guess={task==='guess'} seed={seed} win={finish}/>}
   {won&&<Text style={a.gold}>{done.includes(task)?'✓ Missione di oggi completata':supabase?error?'Premio non sincronizzato':'Sincronizzo…':'Bravo! Allenamento offline'}</Text>}
   <Action onPress={()=>{reset(round+1);win(false)}}>Riprova</Action>
   <Action secondary onPress={()=>{open(undefined);win(false)}}>Tutte le sfide</Action>
  </>:<>
   <LinearGradient colors={['#702534','#33172C','#1E141E']} style={a.panel}>
    <View style={s.row}><Gift color={gold}/><Text style={[a.heading,s.flex]}>Pacchetto bonus</Text><Text style={a.gold}>{Math.min(done.length,3)} / 3</Text></View>
    <View style={s.row}>{[0,1,2].map(n=><View key={n} style={[s.flex,{height:5,borderRadius:4,backgroundColor:done.length>n?gold:'#FFFFFF22'}]}/>)}</View>
    {bonus?<><View style={[s.row,{justifyContent:'space-between'}]}>{bonus.map(id=><Sticker key={id} id={id}/>)}</View><Text style={a.gold}>Aggiunte all’album!</Text></>:
     <Text style={a.sub}>{supabase?'Completa tre missioni entro mezzanotte per ricevere tre figurine. Ogni sfida vale una volta al giorno.':'Allenamento offline · I premi richiedono la connessione.'}</Text>}
    {!bonus&&done.length>=3&&<Action disabled={busy} onPress={()=>{wait(true);void change('bonus',{day}).then(f=>{if(f)reload()}).finally(()=>wait(false))}}>Ritira le figurine</Action>}
   </LinearGradient>
   {games.map(([id,label,Icon])=><Pressable accessibilityRole="button" key={id} onPress={()=>open(id)} style={[a.panel,s.row]}>
    <Icon color={gold}/><Text style={[s.label,s.flex]}>{label}</Text>{done.includes(id)?<Check color="#7BEEAB"/>:<ChevronRight color="white"/>}
   </Pressable>)}
   <View style={a.panel}><Text style={a.kicker}>Valgono anche in Arena</Text>
    {tasks.slice(3).map(([id,label])=><Text key={id} style={done.includes(id)?a.gold:a.sub}>{done.includes(id)?'✓ ':'○ '}{label}</Text>)}
   </View>
  </>}
  {!!error&&<><Text style={a.gold}>{error}</Text>
   <Action secondary onPress={()=>void (won&&task?change('complete',{day,task}):change())}>Riprova sincronizzazione</Action></>}
 </>
}
