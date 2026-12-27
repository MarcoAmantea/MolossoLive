import {NavButton} from './NavButton';
import {Link} from 'expo-router';
import {StyleSheet,Text,View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {CalendarDays,ChevronRight,MessagesSquare,Trophy,ArrowUpRight,ChartNoAxesColumn} from 'lucide-react-native';
import {finishedGames,isClub,leagueTable} from '@/lib/matchday';
import {useClub,s} from '../Stadium';
import {TeamBadge} from '../TeamBadge';
import {useBar} from '../BarPresence';

const date=new Intl.DateTimeFormat('it-IT',{day:'2-digit',month:'short',timeZone:'Europe/Rome'});
const time=new Intl.DateTimeFormat('it-IT',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Rome'});
export function Fixtures({focus}:{focus?:string}){
 const {data,calendarLoading}=useClub();
 const last=finishedGames(data.matches).filter(g=>g.id!==focus).slice(0,2);
 const next=data.matches.filter(g=>g.status==='scheduled'&&g.id!==focus&&Date.parse(g.kickoff)>Date.now())
   .sort((a,b)=>Date.parse(a.kickoff)-Date.parse(b.kickoff)).slice(0,2);
 return <View style={d.card}>
   <Link href="/campionato?vista=calendario" asChild><NavButton look={d.heading}>
     <CalendarDays color="#FF788B" size={20}/><Text style={d.title}>Calendario e risultati</Text>
     <Text style={d.link}>Tutte le gare</Text><ChevronRight color="#FFD493" size={16}/>
   </NavButton></Link>
   {!calendarLoading&&[...next,...last].map(m=>{
     const done=m.status==='finished',kickoff=new Date(m.kickoff);
     return <Link key={m.id} href={{pathname:'/partita',params:{id:m.id}}} asChild>
       <NavButton look={({pressed,hovered}:{pressed:boolean;hovered?:boolean})=>[d.fixture,(pressed||hovered)&&d.hover]}>
         <Text style={[d.meta,{width:55}]}>{date.format(kickoff)}</Text>
         <Text style={[d.team,{textAlign:'right'}]} numberOfLines={1}>{m.home}</Text>
         <TeamBadge name={m.home} size={24}/>
         <View style={d.score}><Text style={[s.label,{fontSize:14},!done&&s.gold]}>{done?m.home_score+' – '+m.away_score:time.format(kickoff)}</Text></View>
         <TeamBadge name={m.away} size={24}/>
         <Text style={d.team} numberOfLines={1}>{m.away}</Text>
         <Text style={[d.meta,{width:54,textAlign:'right'}]}>{done?'Finale':''}</Text>
         <ChevronRight color="#AB959D" size={16}/>
       </NavButton>
     </Link>;
   })}
 </View>;
}

export function Rankings(){
 const {data,fallbackKeys}=useClub();
 const table=leagueTable(data.teams);
 const index=table.findIndex(t=>isClub(t.team));
 const start=Math.max(0,Math.min(index-3,table.length-7));
 const rows=table.slice(start,start+7);
 return <View style={d.card}>
   <Link href="/campionato?vista=classifica" asChild>
     <NavButton look={d.heading}>
       <Trophy color="#FFD38E" size={21}/><Text style={d.title}>Classifica</Text>
       <Text style={d.meta}>{fallbackKeys.includes('teams')?'Dati offline':'Serie D · Girone H'}</Text>
       <ChevronRight color="#FFD493" size={18}/>
     </NavButton>
   </Link>
   <View style={[d.row,{minHeight:32}]}>
     <Text style={[d.meta,d.pos]}>#</Text><Text style={[s.flex,d.meta]}>SQUADRA</Text>
     {['G','DR','PT'].map(key=><Text key={key} style={[d.stat,d.meta]}>{key}</Text>)}
   </View>
   {rows.map(t=>{
     const mine=isClub(t.team);
     return <LinearGradient key={t.team} start={{x:0,y:0}} end={{x:1,y:.3}}
       colors={mine?['#AD1535','#5B1022','#38131F']:['transparent','transparent']} style={[d.row,mine&&{borderRadius:11}]}>
       <Text style={[d.pos,d.meta,mine&&d.bold]}>{t.position}</Text>
       <TeamBadge name={t.team} size={24}/>
       <Text style={[d.team,mine&&d.bold]} numberOfLines={1}>{t.team}</Text>
       <Text style={d.stat}>{t.played}</Text><Text style={d.stat}>{t.difference>0?'+':''}{t.difference}</Text>
       <Text style={[d.stat,d.bold]}>{t.points}</Text>
     </LinearGradient>;
   })}
   <Link href="/campionato?vista=classifica" asChild><NavButton look={[d.foot,{justifyContent:'center'}]}>
     <Text style={d.link}>Classifica completa</Text><ArrowUpRight color="#FFD493" size={16}/>
   </NavButton></Link>
 </View>;
}

export function StatsLink(){
 return <Link href="/statistiche" asChild><NavButton look={[d.card,d.heading]}>
   <ChartNoAxesColumn color="#FFD493" size={21}/><Text style={[d.title,{fontSize:16}]}>Marcatori e statistiche</Text>
   <ChevronRight color="#FFD493" size={18}/>
 </NavButton></Link>;
}
export function CommunityLink(){
 const {count}=useBar();
 return <Link href="/chat" asChild><NavButton>
   <LinearGradient colors={['#9D102C','#5A0F21','#27121D']} start={{x:0,y:0}} end={{x:1,y:.7}} style={d.bar}>
     <View style={d.icon}><MessagesSquare color="white" size={24}/></View>
     <View style={[s.flex,{gap:5}]}>
       <Text style={d.bold}>Bar del Molosso</Text>
       <View style={[s.row,{gap:6}]}>
         {!!count&&<View style={{width:7,height:7,borderRadius:4,backgroundColor:'#51EFAC'}}/>}
         <Text style={{fontSize:13,color:'#FFE0E4'}}>{count?count+' online':'La chat dei tifosi'}</Text>
       </View>
     </View>
     <ChevronRight color="#FFC8CF" size={21}/>
   </LinearGradient>
 </NavButton></Link>;
}
const d=StyleSheet.create({
 card:{backgroundColor:'#19151B',borderWidth:1,borderColor:'#FFFFFF20',borderRadius:21,overflow:'hidden'},
 heading:{flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:20,minHeight:61},
 title:{flex:1,fontSize:19,letterSpacing:-.35,fontWeight:'800',color:'white'},
 link:{color:'#FFD493',fontWeight:'700',fontSize:14},
 meta:{fontSize:12,color:'#C2B2BC',fontWeight:'600'},
 row:{flexDirection:'row',alignItems:'center',gap:8,marginHorizontal:10,paddingHorizontal:7,minHeight:46,borderTopWidth:1,borderColor:'#FFFFFF0F'},
 stat:{width:31,textAlign:'center',fontSize:14,color:'#D6CAD0',fontVariant:['tabular-nums']},
 team:{flex:1,fontSize:14,color:'#FFF',fontWeight:'600'},
 pos:{width:25,textAlign:'center'},
 bold:{color:'white',fontSize:16,fontWeight:'800'},
 foot:{minHeight:49,borderTopWidth:1,borderColor:'#FFFFFF12',flexDirection:'row',alignItems:'center',gap:8},
 bar:{flexDirection:'row',gap:14,alignItems:'center',padding:18,borderWidth:1,borderColor:'#BA3853',borderRadius:19},
 icon:{alignItems:'center',justifyContent:'center',height:46,width:46,borderRadius:14,backgroundColor:'#EC2348'},
 fixture:{minHeight:54,paddingHorizontal:19,flexDirection:'row',alignItems:'center',gap:10,borderTopWidth:1,borderColor:'#FFFFFF12'},
 hover:{backgroundColor:'#33202A'},
 score:{width:68,borderRadius:8,backgroundColor:'#FFFFFF0B',alignItems:'center',paddingVertical:6},
});
