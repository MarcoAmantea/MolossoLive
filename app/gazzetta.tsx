import {useVisibleEffect} from '@/lib/useVisibleEffect';

import {useCallback,useRef,useState} from 'react';
import {Image,Platform,StyleSheet,Text,View,useWindowDimensions} from 'react-native';
import {router,useLocalSearchParams} from 'expo-router';
import {LinearGradient} from 'expo-linear-gradient';
import {Crown} from 'lucide-react-native';
import {TabPage} from '@/components/TabPage';
import {SharePrint} from '@/components/SharePrint';
import {TeamBadge} from '@/components/TeamBadge';
import {s,useClub} from '@/components/Stadium';
import {Action} from '@/components/arena/Common';
import {frontPage,isClub} from '@/lib/matchday';
import {displayRating,summarize,type Summary} from '@/lib/ratings';
import {supabase} from '@/lib/supabase';
import {ratingTotals,type Match} from '@/services/club';

function Edition({game,offline}:{game:Match;offline:boolean}){
  const print=useRef<View>(null);
  const {width}=useWindowDimensions();
  const scale=Math.min(1.3,(width-32)/360);
  const [results,set]=useState<Summary>();
  const [failed,fail]=useState(false);
  const {headline,goals,missing}=frontPage(game);
  const leader=results?.ranked[0];
  const home=isClub(game.home);
  const own=home?game.home_score:game.away_score;
  const against=home?game.away_score:game.home_score;
  const place=home?'al San Francesco':'in trasferta';
  const summary=own===against?'Pari '+place+(own===0?' a reti inviolate.':' contro '+(home?game.away:game.home)+'.')
    :Number(own)>Number(against)?'I molossi vincono '+place+(against===0?' senza subire gol.':'.')
    :'Sconfitta '+place+' per i rossoneri.';
  const day=new Date(game.kickoff).toLocaleDateString('it-IT',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Rome'});
  useVisibleEffect(useCallback(()=>{
    const db=supabase;
    if(!db||offline)return;
    let active=true,revision=0;
    const load=async()=>{
      const n=++revision;
      try{
        const totals=await ratingTotals(game.id);
        if(active&&n===revision){set(summarize([],totals));fail(false)}
      }catch{if(active&&n===revision)fail(true)}
    };
    void load();
    const channel=db.channel('gazzetta-'+game.id)
      .on('postgres_changes',{event:'*',schema:'public',table:'rating_totals',filter:'match_id=eq.'+game.id},()=>void load())
      .subscribe(status=>{if(status==='SUBSCRIBED')void load()});
    const timer=setInterval(()=>void load(),60000);
    return ()=>{active=false;clearInterval(timer);void db.removeChannel(channel)};
  },[game.id,offline]));
  return <>
    <View ref={print} collapsable={false} style={c.paper}>
      <View style={c.strap}><Text style={c.issue}>EDIZIONE TIFOSI</Text><Text style={c.issue}>{day}</Text></View>
      <View style={{padding:13,gap:6}}>
        <Text style={[c.mast,{fontSize:35*scale}]} numberOfLines={1} adjustsFontSizeToFit>La Gazzetta</Text>
        <Text style={[c.mast,{fontSize:30*scale,color:'#9D0A25',marginTop:-10}]} numberOfLines={1} adjustsFontSizeToFit>del Molosso</Text>
        <View style={c.rules}><Text style={c.competition}>{game.competition.toUpperCase()}   /   RISULTATO FINALE</Text></View>
        <Text style={[c.headline,{fontSize:33*scale,lineHeight:36*scale}]} adjustsFontSizeToFit numberOfLines={3}>{headline}</Text>
        <View style={{overflow:'hidden',backgroundColor:'#220D12'}}>
          <Image source={require('../assets/matchday/san-francesco-sera.jpg')} resizeMode="cover" style={{width:'100%',height:Math.round(155*scale)}}/>
          <LinearGradient style={[StyleSheet.absoluteFill,{justifyContent:'flex-end',padding:9}]} colors={['#08071700','#1009120A','#100912E5']}>
            <Text style={[c.issue,{fontSize:9}]}>NOCERA INFERIORE   /   SAN FRANCESCO</Text>
          </LinearGradient>
        </View>
        <View style={[s.row,{paddingVertical:6}]}>
          <View style={[s.flex,{alignItems:'center',gap:4}]}>
            <TeamBadge name={game.home} size={44}/><Text style={c.team}>{game.home}</Text>
          </View>
          <Text style={[c.score,{fontSize:39*scale}]} adjustsFontSizeToFit numberOfLines={1}>{game.home_score} – {game.away_score}</Text>
          <View style={[s.flex,{alignItems:'center',gap:4}]}>
            <TeamBadge name={game.away} size={44}/><Text style={c.team}>{game.away}</Text>
          </View>
        </View>
        <View style={c.scorers}>
          <Text style={[c.body,{fontSize:15,textAlign:'center'}]}>{summary}</Text>
          {!!goals.length&&<View style={{marginTop:6,flexDirection:'row',gap:10,alignItems:'flex-start'}}>
            <Text style={[c.red,{lineHeight:19}]}>{missing?'RETI NOTE':'RETI'}</Text>
            <View style={{flex:1}}>{goals.map((goal,i)=><Text key={i} style={c.body}>{goal}</Text>)}</View>
          </View>}
        </View>
        <View style={[s.row,{paddingVertical:5}]}>
          <Crown color="#A31028" size={24}/>
          <View style={s.flex}>
            <Text style={c.red}>MOLOSSO DEL MATCH</Text>
            <Text style={c.body}>{leader?leader.name:'Sceglilo nelle pagelle di MolossoLive'}</Text>
          </View>
          {leader&&<Text style={[c.score,{fontSize:25}]}>{displayRating(leader.average)}</Text>}
        </View>
      </View>
      <View style={[c.strap,{backgroundColor:'#210F13'}]}><Text style={c.issue}>MOLOSSO LIVE</Text><Text style={c.issue}>DAL 1910</Text></View>
    </View>
    {(offline||failed||missing)&&<Text style={s.meta}>{[offline?'Edizione offline':failed?'Voti non aggiornati':'',missing?'Marcatori incompleti':''].filter(Boolean).join(' · ')}</Text>}
    {(offline||results||failed)&&<SharePrint target={print} name={'Gazzetta-del-Molosso-'+game.id}/>}
    <Action secondary onPress={()=>router.push({pathname:'/partita',params:{id:game.id}})}>Vota i giocatori</Action>
  </>;
}

export default function Gazzetta(){
  const {id}=useLocalSearchParams<{id:string}>();
  const {data,fallbackKeys}=useClub();
  const game=data.matches.find(g=>g.id===id&&g.status==='finished');
  return <TabPage title="Prima pagina" compact back>
    {game?<Edition key={game.id} game={game} offline={fallbackKeys.includes('matches')}/>:<Text style={s.meta}>Edizione disponibile dopo il risultato finale.</Text>}
  </TabPage>;
}
const c=StyleSheet.create({
 paper:{backgroundColor:'#F7E5D2',borderRadius:5,overflow:'hidden'},
 strap:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:12,paddingVertical:9,backgroundColor:'#961329',flexWrap:'wrap',gap:5},
 issue:{fontWeight:'900',color:'#FFF2DD',fontSize:10,letterSpacing:1,textTransform:'uppercase'},
 mast:{fontFamily:Platform.OS==='ios'?'Georgia':'serif',fontWeight:'900',color:'#201114',textAlign:'center',letterSpacing:-1.3,fontStyle:'italic'},
 rules:{borderTopWidth:2,borderBottomWidth:1,paddingVertical:5,borderColor:'#301115'},
 competition:{fontSize:10,textAlign:'center',fontWeight:'800',color:'#3A1D23',letterSpacing:.45},
 headline:{fontWeight:'900',letterSpacing:-1.3,color:'#241015',textAlign:'center',paddingVertical:4,textTransform:'uppercase'},
 team:{fontWeight:'900',color:'#251722',fontSize:13,textAlign:'center'},
 score:{fontWeight:'900',color:'#9A1025',letterSpacing:-1.5},
 body:{color:'#221415',fontWeight:'700',fontSize:13,lineHeight:19},
 scorers:{borderTopWidth:1,borderBottomWidth:1,borderColor:'#7A534D',paddingVertical:8},
 red:{fontSize:11,color:'#9B1028',fontWeight:'900',letterSpacing:.5}
});
