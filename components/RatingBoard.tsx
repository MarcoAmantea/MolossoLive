import { useState } from 'react';
import { Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Slider from '@react-native-community/slider';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Crown, Minus, Plus, Send, Share2, X } from 'lucide-react-native';
import { colors, surfaces } from '@/constants/theme';
import { displayRating } from '@/lib/ratings';
import { useRatings } from '@/lib/useRatings';
import { useLineup } from '@/lib/useLineup';
import type { Match, Player } from '@/services/club';
import { s } from './Stadium';
import { ClubBadge } from './ClubBadge';
import { Kit, RatingPitch } from './RatingPitch';
import { RatingStory } from './RatingStory';

function Vote({player,value,average,edited,close,choose}:{
  player:Player; value?:number; average?:number; edited:boolean;
  close:()=>void; choose:(value?:number)=>void;
}){
  const [n,setN]=useState(value??6);
  const tone=n<6?'#FF5669':n>7.5?colors.gold:'#FFF';
  function move(v:number){
    const next=Math.max(4,Math.min(10,Math.round(v*2)/2));
    if(n===next)return;
    if(Platform.OS!=='web')void Haptics.selectionAsync().catch(()=>{});
    setN(next);
  }
  return <Modal animationType="fade" transparent onRequestClose={close} statusBarTranslucent>
    <ScrollView bounces={false} contentContainerStyle={b.dim}>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false}/>
      <LinearGradient colors={['#34181F','#1B1519','#131316']} style={b.box}>
        <Pressable accessibilityRole="button" accessibilityLabel="Chiudi" onPress={close} style={b.close}><X color="white" size={22}/></Pressable>
        <Kit keeper={player.role==='Portiere'} size={54}/>
        <Text style={[s.title,{textAlign:'center'}]}>{player.name}</Text>
        {average!=null&&<Text style={s.meta}>Media tifosi · {displayRating(average)}</Text>}
        <View style={[s.row,{gap:28}]}>
          <Pressable disabled={n<=4} accessibilityRole="button" accessibilityLabel="Riduci voto" style={b.round} onPress={()=>move(n-0.5)}><Minus color="#fff"/></Pressable>
          <Text style={[b.vote,{color:tone}]}>{displayRating(n)}</Text>
          <Pressable disabled={n>=10} accessibilityRole="button" accessibilityLabel="Aumenta voto" style={b.round} onPress={()=>move(n+0.5)}><Plus color="#fff"/></Pressable>
        </View>
        <View style={[s.row,{alignSelf:'stretch'}]}>
          <Text style={s.meta}>4</Text>
          <Slider minimumValue={4} maximumValue={10} step={0.5} value={n} tapToSeek
            onValueChange={move} onSlidingComplete={move} accessibilityLabel={'Voto per '+player.name}
            minimumTrackTintColor={tone} maximumTrackTintColor="#564850" thumbTintColor={tone}
            style={{flex:1,height:42}}/>
          <Text style={s.meta}>10</Text>
        </View>
        <Pressable accessibilityRole="button" style={[surfaces.action,{alignSelf:'stretch'}]} onPress={()=>choose(n)}>
          <Text style={s.label}>Conferma voto</Text>
        </Pressable>
        {edited&&<Pressable accessibilityRole="button" style={{padding:12}} onPress={()=>choose()}>
          <Text style={{color:'#E2DBDF'}}>Annulla modifica</Text>
        </Pressable>}
      </LinearGradient>
    </ScrollView>
  </Modal>;
}

export function RatingBoard({game,roster,local}:{game:Match;roster:Player[];local:boolean}) {
  const {lineup,loading,reload}=useLineup(game,roster,local);
  const [picked,pick]=useState<string>();
  const [expanded,expand]=useState(false);
  const participants=lineup?.participants??roster;
  const board=useRatings(game.id,participants,local);
  const player=participants.find(p=>p.id===picked);
  const {ranked,average}=board.summary;
  const leader=ranked[0];
  const day=new Date(game.kickoff).toLocaleDateString('it-IT',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Rome'});
  const press=(p:Player)=>pick(p.id);
  return <View style={{gap:12}}>
    <View style={b.score}>
      <ClubBadge size={39}/>
      <View style={[s.flex,{gap:2}]}>
        <Text style={s.label} numberOfLines={1} adjustsFontSizeToFit>{game.home}  –  {game.away}</Text>
        <Text style={s.meta}>{day}{local?' · Anteprima offline':''}</Text>
      </View>
      <Text style={b.goals}>{game.home_score} – {game.away_score}</Text>
    </View>
    {lineup?<RatingPitch lineup={lineup} values={board.values} disabled={board.saving} open={press}/>:
      loading?<Text style={s.meta}>Cerco la formazione…</Text>:
      <View style={s.card}>
        <Text style={s.body}>Tabellino non ancora disponibile.</Text>
        {!local&&<Pressable onPress={reload} accessibilityRole="button"><Text style={s.gold}>Aggiorna</Text></Pressable>}
        {!!roster.length&&<Pressable onPress={()=>expand(!expanded)} accessibilityRole="button" accessibilityState={{expanded}}>
          <Text style={s.label}>{expanded?'Chiudi rosa':'Vota dalla rosa'}</Text>
        </Pressable>}
        {expanded&&roster.map(p=><Pressable disabled={board.saving} key={p.id} style={[s.line,s.row]} onPress={()=>press(p)} accessibilityRole="button">
          <Kit keeper={p.role==='Portiere'} size={30}/><Text style={[s.label,s.flex]}>{p.name}</Text>
          <Text style={s.gold}>{board.values[p.id]===undefined?'＋':displayRating(board.values[p.id]!)}</Text>
        </Pressable>)}
      </View>}
    {(lineup||expanded||board.dirty>0)&&<Pressable accessibilityRole="button" disabled={board.saving||!board.dirty} onPress={board.send}
      style={({pressed})=>[surfaces.action,!board.dirty&&b.disabled,pressed&&{opacity:.75}]}>
      {board.dirty>0&&(local?<Share2 color="white" size={18}/>:<Send color="white" size={18}/>)}
      <Text style={s.label}>{board.saving?'Invio…':board.dirty?
        (local?'Anteprima personale':'Invia pagelle')+'  ·  '+board.selected:
        board.selected?'Voti salvati':'Tocca un giocatore per votare'}</Text>
    </Pressable>}
    {!!board.notice&&<Text accessibilityLiveRegion="polite" style={s.gold}>{board.notice}</Text>}
    {leader&&<Pressable accessibilityRole="button" accessibilityLabel="Condividi le pagelle"
      onPress={()=>board.setRecap({summary:board.summary,personal:local})}>
      <LinearGradient colors={['#382711','#211A16']} style={b.honors}>
        <Crown size={24} color={colors.gold} fill="#775522"/>
        <View style={s.flex}>
          <Text style={[s.meta,s.gold]}>Molosso del Match</Text>
          <Text style={s.label}>{leader.name} · {displayRating(leader.average)}</Text>
          {average!==null&&<Text style={s.meta}>{local?'La tua media':'Media tifosi'} · {displayRating(average)}</Text>}
        </View>
        <Share2 color={colors.gold} size={19}/>
      </LinearGradient>
    </Pressable>}
    {board.stale&&<Text style={s.meta}>Medie non aggiornate</Text>}
    {lineup&&<Pressable accessibilityRole="link" style={{alignSelf:'center',padding:6}}
      onPress={()=>void Linking.openURL(lineup.source).catch(()=>{})}>
      <Text style={s.meta}>Tabellino · {lineup.source.split('/')[2]?.replace(/^www\./,'')} ↗</Text>
    </Pressable>}
    {player&&<Vote key={player.id} player={player} value={board.values[player.id]}
      edited={board.changes[player.id]!==undefined} average={local?undefined:ranked.find(r=>r.id===player.id)?.average}
      close={()=>pick(undefined)} choose={v=>{board.choose(player.id,v);pick(undefined)}}/>}
    {board.recap&&<RatingStory game={game} recap={board.recap} close={()=>board.setRecap(undefined)}/>}
  </View>;
}

const b=StyleSheet.create({
  score:{flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:5},
  goals:{color:'white',fontSize:24,fontWeight:'900',fontVariant:['tabular-nums']},
  honors:{padding:14,borderRadius:16,borderWidth:1,borderColor:'#755631',flexDirection:'row',alignItems:'center',gap:12},
  disabled:{backgroundColor:'#201B1F',borderWidth:1,borderColor:'#3F353B'},
  dim:{flexGrow:1,alignItems:'center',justifyContent:'center',padding:20,backgroundColor:'#000B'},
  box:{width:'100%',maxWidth:400,padding:22,borderWidth:1,borderColor:'#683540',borderRadius:24,alignItems:'center',gap:12},
  close:{position:'absolute',right:6,top:6,padding:14},
  vote:{minWidth:105,textAlign:'center',fontSize:48,fontWeight:'900',fontVariant:['tabular-nums']},
  round:{width:46,height:46,alignItems:'center',justifyContent:'center',backgroundColor:'#393137',borderRadius:24},
});
