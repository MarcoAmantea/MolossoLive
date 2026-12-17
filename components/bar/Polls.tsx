import {useVisibleEffect} from '@/lib/useVisibleEffect';

import {useCallback,useState} from 'react';
import {View,Text,Pressable,TextInput} from 'react-native';
import {type Poll} from '@/lib/barSocial';
import {blocked} from '@/lib/chat';
import {s} from '../Stadium';
import {a,Action,gold} from '../arena/Common';
import {field} from './Identity';

export type Run=(op:string,args:object,toast?:string)=>Promise<void>;
export function Period({seconds,choose,game,poll=false}:{seconds:number;choose:(n:number)=>void;game?:string;poll?:boolean}){
 const choices=poll?[3600,7200,86400,...(game?[45,120]:[])]:[3600,86400,...(game?[-1]:[]),0];
 return <View style={{flexDirection:'row',gap:6,flexWrap:'wrap'}}>{choices.map(n=><Pressable accessibilityRole="button" accessibilityState={{selected:n===seconds}} key={n} onPress={()=>choose(n)} style={[a.chip,{borderWidth:1,borderColor:n===seconds?gold:'transparent',minHeight:42}]}>
  <Text style={n===seconds?a.gold:a.sub}>{n===-1?'Fine gara':n===0?'Finché lo rimuovo':n<3600?'Lampo · '+n+' s':n/3600+' h'}</Text></Pressable>)}</View>
}
export function Compose({game,busy,run}:{game?:string;busy:boolean;run:Run}){
 const [question,ask]=useState(''),[choices,set]=useState(['','']),[seconds,choose]=useState(3600);
 const opts=choices.map(x=>x.trim()).filter(Boolean);
 const valid=question.trim().length>=4&&opts.length>=2&&new Set(opts.map(x=>x.toLowerCase())).size===opts.length&&![question,...opts].some(blocked);
 return <>
  <TextInput style={field} placeholder="La domanda per i tifosi" maxLength={120} value={question} onChangeText={ask} placeholderTextColor="#C5B9C1"/>
  {choices.map((v,i)=><TextInput key={i} style={field} placeholder={'Risposta '+(i+1)} value={v} maxLength={42} onChangeText={t=>set(choices.map((old,j)=>j===i?t:old))} placeholderTextColor="#C5B9C1"/>)}
  {choices.length<4&&<Action secondary onPress={()=>set([...choices,''])}>Aggiungi risposta</Action>}
  <Period seconds={seconds} choose={choose} game={game} poll/>
  <Text style={a.sub}>{seconds<3600?'A tempo scaduto, indica la risposta corretta. +10 XP a chi indovina.':'Un voto per tifoso. Risultati in diretta, anche dal pulsante +.'}</Text>
  <Action disabled={!valid||busy||(!game&&seconds<3600)} onPress={()=>void run('poll',{question,choices:opts,seconds,game},'Sondaggio pubblicato.')}>Pubblica nel Bar</Action>
 </>
}
export function Results({poll:p,offset,admin,busy,run}:{poll:Poll;offset:number;admin:boolean;busy:boolean;run:Run}){
 const [now,tick]=useState(Date.now),[confirm,ask]=useState<number>();
 const left=Math.max(0,Math.ceil((Date.parse(p.ends)-now-offset)/1000));
 useVisibleEffect(useCallback(()=>{
   let timer:ReturnType<typeof setTimeout>|undefined;
   function update(){
     const time=Date.now();
     tick(time);
     const ms=Date.parse(p.ends)-offset-time;
     const step=ms>120000?60000:1000;
     if(ms>0)timer=setTimeout(update,ms%step||step);
   }
   update();
   return ()=>clearTimeout(timer);
 },[p.ends,offset]));
 const total=Object.values(p.counts??{}).reduce((x,y)=>x+y,0);
 return <>
  <Text style={a.kicker}>{p.game?'Lampo · 10 XP':'Sondaggio'} · {left?(left>120?Math.ceil(left/60)+' min':left+' s'):'Chiuso'} · {total} voti</Text>
  <Text style={a.heading}>{p.question}</Text>
  {p.choices.map((v,i)=>{
    const pct=Math.round((p.counts?.[i]??0)*100/(total||1));
    return <Pressable key={i} accessibilityRole="button" disabled={busy||!left||p.mine!=null} onPress={()=>void run('vote',{id:p.id,choice:i})} style={{padding:14,overflow:'hidden',borderRadius:13,backgroundColor:'#362831',borderWidth:1,borderColor:p.mine===i?gold:'transparent'}}>
    <View style={{backgroundColor:'#991733',position:'absolute',top:0,bottom:0,left:0,width:`${pct}%`}}/>
    <View style={s.row}><Text style={[s.flex,s.label]}>{p.answer===i?'🏆 ':p.mine===i?'✓ ':''}{v}</Text><Text style={a.gold}>{pct}%</Text></View>
    </Pressable>
  })}
  <Text style={a.sub}>{p.answer!=null?(p.mine===p.answer?'Hai indovinato! +10 XP':'Risposta corretta · '+p.choices[p.answer]):p.mine!=null?'Voto registrato.':left?'Tocca una risposta per votare. Il voto è definitivo.':'Votazioni concluse.'}</Text>
  {admin&&(left>0?<Action secondary disabled={busy} onPress={()=>void run('end',{id:p.id})}>Chiudi il voto</Action>:<>
   {!!p.game&&p.answer==null&&<><Text style={a.gold}>Regia · scegli la risposta esatta</Text>
   {p.choices.map((v,i)=><Action key={i} secondary disabled={busy} onPress={()=>ask(i)}>{v}</Action>)}
   {confirm!=null&&<Action disabled={busy} onPress={()=>void run('resolve',{id:p.id,choice:confirm})}>{'Assegna 10 XP a chi ha scelto “'+p.choices[confirm]+'”'}</Action>}</>}
   <Action secondary disabled={busy} onPress={()=>void run('dismiss',{id:p.id},'Sondaggio archiviato.')}>{p.game&&p.answer==null?'Annulla sfida senza assegnare XP':'Archivia risultati'}</Action>
  </>)}
 </>
}
