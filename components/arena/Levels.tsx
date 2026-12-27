import {useEffect,useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import {grade,useFan} from '@/lib/fan';
import {terrace} from '@/services/terrace';
import {Sticker} from './Sticker';
import {Action,a} from './Common';
import {s} from '../Stadium';

const stages=[1,5,10,20,30,50];
export function Levels({xp}:{xp:number}){
 const [open,toggle]=useState(false);
 const progress=grade(xp);
 return <View style={{gap:10}}>
  <Pressable accessibilityRole="button" accessibilityState={{expanded:open}} onPress={()=>toggle(!open)} style={[s.row,a.chip]}>
   <Text style={[a.gold,s.flex]}>★ Come diventare una leggenda</Text><Text style={a.gold}>{open?'−':'＋'}</Text>
  </Pressable>
  {open&&<>
    <Text style={a.gold}>{xp} XP · {progress.next}</Text>
    <Text style={a.sub}>Ogni 100 XP sali di un livello. Dal 5, ogni nuovo grado ti regala una bustina speciale nell’Album.</Text>
    {stages.map(n=><View key={n} style={[s.row,a.entry]}>
     <Text style={a.gold}>{n<=Number(progress.level)?'✓':'☆'} {n}</Text>
     <Text style={[s.flex,n<=Number(progress.level)?s.label:a.sub]}>{grade((n-1)*100).title}</Text>
     <Text style={a.sub}>{(n-1)*100} XP</Text>
    </View>)}
    <Text style={a.sub}>Una bustina gratis al giorno. Scambia i doppioni per trovare le mancanti. La tua ultima copia resta al sicuro.</Text>
    <Text style={a.gold}>Tre missioni in Sfide del giorno valgono altre tre figurine.</Text>
  </>}
 </View>
}

type Packs=Record<number,number[]>;
export function Rewards({reload,reveal}:{reload:()=>Promise<unknown>;reveal:(id:number)=>void}){
 const {info}=useFan();
 const [packs,set]=useState<Packs>(),[busy,wait]=useState(false),[error,tell]=useState(false);
 const [prize,show]=useState<number[]>();
 const xp=info?.xp??0;
 useEffect(()=>{
  let active=true;
  if(xp>=400)void terrace<Packs>('packs').then(v=>{if(active)set(v)}).catch(()=>{if(active)tell(true)});
  return ()=>{active=false};
 },[xp>=400,info?.player]);
 const next=stages.find(n=>n>1&&xp>=100*(n-1)&&!packs?.[n]);
 async function take(level?:number){
  wait(true);tell(false);
  try{
   const updated=await terrace<Packs>('packs',{level});
   set(updated);
   if(level){show(updated[level]);await reload()}
  }catch{tell(true)}finally{wait(false)}
 }
 return <>
  <Levels xp={xp}/>
  {error?<Action secondary disabled={busy} onPress={()=>void take()}>Aggiorna premi</Action>:packs&&next?
    <Action disabled={busy} onPress={()=>void take(next)}>{'★ Apri la bustina del livello '+next}</Action>:null}
  {prize&&<View style={a.panel}><Text style={a.kicker}>Due rare e una leggendaria!</Text>
   <View style={[s.row,{justifyContent:'space-between',gap:0}]}>{prize.map(id=><Sticker id={id} key={id} open={()=>reveal(id)}/>)}</View>
  </View>}
 </>
}
