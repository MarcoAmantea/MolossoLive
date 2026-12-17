import {useVisibleEffect} from '@/lib/useVisibleEffect';

import {nextBoundary} from '@/lib/refreshPolicy';
import { useState,useCallback } from 'react';
import { Pressable, Text, View,StyleSheet } from 'react-native';
import { Plus,Minus } from 'lucide-react-native';
import { date,s } from '../Stadium';
import { TeamBadge } from '../TeamBadge';
import { Action,Ranking,a,type ArenaProps } from './Common';

function Counter({label,value,set}:{label:string;value:number;set:(n:number)=>void}){
  return <View style={c.side}>
    <TeamBadge name={label} size={56}/>
    <Text numberOfLines={1} adjustsFontSizeToFit style={s.label}>{label}</Text>
    <Text style={c.score}>{value}</Text>
    <View style={s.row}>{[-1,1].map(n=>{
      const Icon=n>0?Plus:Minus;
      const disabled=value+n<0||value+n>20;
      return <Pressable key={n} accessibilityLabel={(n===1?'Aggiungi gol ':'Togli gol ')+label} accessibilityRole="button"
        disabled={disabled} onPress={()=>set(value+n)} style={[c.sign,disabled&&{opacity:0.35}]}><Icon size={21} color="white"/></Pressable>;
    })}</View>
  </View>;
}

export function Predictions({data,run,busy}:ArenaProps){
  const {match,pick}=data;
  const [home,setHome]=useState(pick?.[0]??0),[away,setAway]=useState(pick?.[1]??0);
  const [now,tick]=useState(Date.now);
  useVisibleEffect(useCallback(()=>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    function check(){
      const time=Date.now();
      tick(time);
      const delay=nextBoundary(time,[Date.parse(match?.kickoff??'')]);
      if(delay!==null)timer=setTimeout(check,delay);
    }
    check();
    return ()=>clearTimeout(timer);
  },[match?.kickoff]));
  const locked=!match||Date.parse(match.kickoff)<=now;
  const saved=pick?.[0]===home&&pick[1]===away;
  return <>
    <View style={a.panel}>
      <Text style={[a.kicker,{textAlign:'center'}]}>{match?date(match.kickoff):'Calendario'}</Text>
      {match&&!locked?<><View style={s.row}>
        <Counter label={match.home} value={home} set={setHome}/>
        <Text style={c.versus}>–</Text>
        <Counter label={match.away} value={away} set={setAway}/>
      </View>
      <Action secondary={saved} disabled={busy||saved} onPress={()=>void run('pick',{match:match.id,home,away})}>
        {saved?'✓ Pronostico salvato':pick?'Aggiorna il pronostico':'Conferma il pronostico'}
      </Action>
      <Text style={[a.sub,{textAlign:'center'}]}>{pick&&!saved?'Salvato '+pick.join(' – ')+' · ':''}Puoi modificarlo fino al calcio d’inizio.</Text></>:<>
        <Text style={s.body}>{locked&&match?'Tempo scaduto.':'Nessuna gara in programma.'}</Text>
        <Action secondary onPress={()=>void run('state')}>Aggiorna calendario</Action>
      </>}
    </View>
    <View style={a.panel}>
      <Text style={a.heading}>Come si vince</Text>
      <Text style={a.sub}><Text style={a.gold}>5 punti</Text> per il risultato esatto, <Text style={a.gold}>2</Text> per il solo esito. I punti arrivano al risultato finale.</Text>
      <Text style={a.sub}>Il primo esito giusto vale il distintivo Intenditore. Indovina il risultato esatto per diventare Oracolo nel Bar.</Text>
    </View>
    <Ranking me={data.me} rows={data.seasonal} title={'Stagione '+data.season+'/'+String(data.season+1).slice(-2)}/>
    {!!data.past.length&&<View style={a.panel}><Text style={a.heading}>I tuoi pronostici</Text>
      {data.past.map(p=><View key={p.kickoff+p.host} style={a.entry}>
        <Text style={s.label}>{p.host} – {p.guest}</Text>
        <Text style={a.sub}>Tu {p.home}–{p.away}   ·   {p.points===null?'In attesa del finale':'Finale '+p.home_score+'–'+p.away_score+'   ·   +'+p.points+' pt'}</Text>
      </View>)}
    </View>}
  </>;
}
const c=StyleSheet.create({
  side:{flex:1,alignItems:'center',gap:7},
  score:{color:'white',fontSize:47,fontWeight:'900',fontVariant:['tabular-nums']},
  versus:{fontSize:28,color:'#FF8293',fontWeight:'900'},
  sign:{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:'#50313B'},
});
