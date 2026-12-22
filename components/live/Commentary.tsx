import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ArrowDownUp, ArrowUpRight, ChevronDown, ChevronUp, Goal, ListOrdered } from 'lucide-react-native';
import * as Browser from 'expo-web-browser';
import type { Incident, Match } from '@/services/club';
import { matchIncidents } from '@/lib/matchday';
import { TeamBadge } from '../TeamBadge';

const labels={goal:'Gol',yellow:'Ammonizione',red:'Espulsione',sub:'Cambio'};
const tint={goal:'#FFD16C',yellow:'#FFCF44',red:'#FF5D6A',sub:'#70E2BF'};
function Minute({event}:{event:Incident}){
  return <Text style={c.time}>{event.minute==null?'—':event.minute+(event.added?'+'+event.added:'')+'′'}</Text>;
}

function Icon({kind}:{kind:Incident['kind']}){
  if(kind==='goal')return <Goal size={19} color={tint.goal}/>;
  if(kind==='sub')return <ArrowDownUp size={17} color={tint.sub}/>;
  return <View style={[c.card,{backgroundColor:tint[kind]}]}/>;
}

export function Scorers({game}:{game:Match}){
  const events=matchIncidents(game).filter(e=>e.kind==='goal').reverse();
  const total=(game.home_score??0)+(game.away_score??0);
  if(!total)return null;
  const format=(e:Incident)=>e.player+(e.minute==null?'':' '+e.minute+(e.added?'+'+e.added:'')+'′');
  const unknown=events.filter(e=>!e.side);
  return <View style={{gap:4}} accessibilityLiveRegion="polite">
    {events.some(e=>e.side)&&<View style={{flexDirection:'row',gap:12,alignItems:'flex-start'}}>
      {(['home','away'] as const).map(side=>
        <Text key={side} style={[c.scorer,{textAlign:side==='home'?'left':'right',flex:1}]}
          accessibilityLabel={game[side]+' '+events.filter(e=>e.side===side).map(format).join(', ')}>
          {events.filter(e=>e.side===side).map(format).join(' · ')}
        </Text>)}
    </View>}
    {!!unknown.length&&<Text style={c.scorer}>{unknown.map(format).join(' · ')}</Text>}
    {events.length<total&&<Text style={[c.caption,{textAlign:'center'}]}>
      {game.status==='live'?'In attesa di conferma '+(total-events.length===1?'del marcatore':'dei marcatori'):'Marcatori parziali'}
    </Text>}
  </View>;
}

export function EventSummary({game,expanded}:{game:Match;expanded:boolean}){
  const first=matchIncidents(game)[0];
  const Arrow=expanded?ChevronUp:ChevronDown;
  return <View style={c.strip}>
    {first?<><Minute event={first}/><Icon kind={first.kind}/>
      <Text style={c.latest} numberOfLines={1}>{labels[first.kind]} · {first.player}</Text></>:
      <><ListOrdered size={17} color="#FFCE80"/><Text style={c.latest}>Cronaca della partita</Text></>}
    {!!first&&<Text style={c.more}>Cronaca</Text>}
    <Arrow size={16} color="#FFD083"/>
  </View>;
}

export function Commentary({game,collapsible=false}:{game:Match;collapsible?:boolean}){
  const [open,setOpen]=useState(!collapsible);
  const [failed,setFailed]=useState(false);
  const events=matchIncidents(game);
  const goals=events.filter(e=>e.kind==='goal').length;
  const missing=(game.home_score??0)+(game.away_score??0)-goals;
  const sources=[...new Set(events.map(e=>e.source))].filter(url=>/^https:\/\/(?:www\.nocerinalive\.it|calciowebpuglia\.it|www\.iamcalcio\.it|www\.realforio\.it)\//.test(url));
  const Arrow=open?ChevronUp:ChevronDown;
  if(game.status==='scheduled'||(game.status==='finished'&&!events.length))return null;
  const heading=<View style={c.row}>
    <ListOrdered size={19} color="#FFD083"/><Text style={c.heading}>Cronaca</Text>
    {collapsible?<Arrow color="#FFF" size={18}/>:<Text style={c.caption}>Più recenti in alto</Text>}
  </View>;
  return <View style={c.panel}>
    {collapsible?<Pressable accessibilityRole="button" accessibilityState={{expanded:open}} onPress={()=>setOpen(!open)}>{heading}</Pressable>:heading}
    {!open&&goals>0&&<View style={{gap:4}}>
      <Text style={{color:'#FFFFFFBE',fontSize:12,textAlign:'center'}}>{game.home}  {game.home_score} – {game.away_score}  {game.away}</Text>
      <Scorers game={game}/>
    </View>}
    {open&&<>
      {missing>0?<Text style={c.caption}>{game.status==='live'?'In attesa di conferma per '+(missing===1?'un marcatore.':missing+' marcatori.'):'Dati sui marcatori incompleti.'}</Text>:
        !events.length&&<Text style={c.caption}>In attesa dei primi aggiornamenti dal campo.</Text>}
      {events.map((event,i)=>{
        const club=event.side?game[event.side]:undefined;
        return <View key={i} style={c.item}>
          <Minute event={event}/>
          <View style={c.rail}><Icon kind={event.kind}/></View>
          <View style={{flex:1,gap:3}}>
            <Text style={[c.tag,{color:tint[event.kind]}]}>{labels[event.kind]}{club?' · '+club:''}</Text>
            <Text style={c.name}>{event.out?'Entra '+event.player:event.player}</Text>
            {!!event.out&&<Text style={c.caption}>Esce {event.out}</Text>}
          </View>
          {club&&<TeamBadge name={club} size={24}/>}
        </View>;
      })}
      {!!events.length&&<Text style={c.caption}>{events.some(e=>e.source==='regia')?'Cronaca integrata dalla regia.':'Solo eventi pubblicati dalle fonti.'}{events.some(e=>!e.minute)?' Trattino per il minuto non indicato.':''}</Text>}
      {sources.map((url,i)=><Pressable key={url} accessibilityRole="link" style={c.link}
        onPress={()=>{setFailed(false);void Browser.openBrowserAsync(url).catch(()=>setFailed(true))}}>
        <Text style={c.more}>{url.includes('calciowebpuglia.it/')?'CalcioWebPuglia':url.includes('iamcalcio.it/')?'I AM CALCIO':url.includes('realforio.it/')?'Real Forio':'NocerinaLive'}{sources.length>1?' · '+(i+1):''}</Text>
        <ArrowUpRight size={15} color="#FFD083"/>
      </Pressable>)}
      {failed&&<Text style={c.caption}>Fonte non raggiungibile.</Text>}
    </>}
  </View>;
}

const c=StyleSheet.create({
  scorer:{fontWeight:'700',fontSize:13,lineHeight:18,color:'#FFDD99',textAlign:'center'},
  strip:{flexDirection:'row',alignItems:'center',gap:7,minHeight:41,borderTopWidth:1,borderColor:'#FFFFFF24',paddingTop:9},
  row:{flexDirection:'row',alignItems:'center',gap:8,minHeight:35},
  latest:{flex:1,fontSize:13,fontWeight:'700',color:'#FFF'},
  more:{fontSize:12,fontWeight:'800',color:'#FFD083'},
  panel:{borderRadius:18,paddingHorizontal:14,paddingVertical:10,backgroundColor:'#181419',borderWidth:1,borderColor:'#FFFFFF1C',gap:8},
  heading:{flex:1,fontSize:18,fontWeight:'900',color:'#FFF'},
  caption:{fontSize:12,color:'#CCC0C6',lineHeight:17},
  time:{fontSize:14,fontWeight:'800',color:'white',fontVariant:['tabular-nums']},
  item:{flexDirection:'row',gap:9,alignItems:'center',borderTopColor:'#FFFFFF18',borderTopWidth:1,paddingTop:10,paddingBottom:3},
  rail:{width:24,alignItems:'center'},
  card:{width:11,height:16,borderRadius:2,transform:[{rotate:'10deg'}]},
  tag:{fontWeight:'700',fontSize:12},
  name:{fontSize:15,color:'#FFF',fontWeight:'800'},
  link:{minHeight:40,flexDirection:'row',alignItems:'center',gap:5},
});
