import {Column,Columns,useDesktop} from '@/components/desktop/layout';
import {useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import {router,useLocalSearchParams} from 'expo-router';
import {TabPage} from '@/components/TabPage';
import {s,Score,useClub,cached} from '@/components/Stadium';
import {League} from '@/components/live/League';
import {finishedGames,leagueTable} from '@/lib/matchday';
import {a} from '@/components/arena/Common';

export default function Campionato(){
  const {vista}=useLocalSearchParams<{vista?:string}>();
  const {data,calendarLoading,calendarNote,fallbackKeys}=useClub();
  const [table,show]=useState(vista==='classifica');
  const [past,results]=useState(false);
  const played=finishedGames(data.matches);
  const next=data.matches.filter(m=>m.status!=='finished').sort((x,y)=>Date.parse(x.kickoff)-Date.parse(y.kickoff));
  const history=past||!next.length;
  const teams=leagueTable(data.teams);
  const desktop=useDesktop();
  const ranking=<><Pressable accessibilityRole="button" onPress={()=>router.push('/statistiche')} style={[s.row,a.panel]}>
      <Text style={[s.flex,s.label]}>Marcatori del girone H</Text><Text style={s.gold}>Statistiche ›</Text>
    </Pressable>{teams.length?<League teams={teams}/>:<Text style={s.meta}>Classifica in aggiornamento</Text>}
      <Text style={s.meta}>Fonte · NocerinaLive.it</Text></>;
  const schedule=calendarLoading?<Text style={s.meta}>Aggiorno il calendario…</Text>:<>
      <View style={s.row}>{['Prossime gare','Risultati'].map((name,i)=>
        <Pressable key={name} accessibilityRole="button" accessibilityState={{selected:history===!!i}} disabled={!i&&!next.length}
          style={{padding:10}} onPress={()=>results(!!i)}><Text style={[s.label,history===!!i&&s.gold]}>{name}</Text></Pressable>)}</View>
      {(history?played:next).map(game=><View key={game.id} style={a.panel}>
        <Pressable accessibilityRole="button" onPress={()=>router.push({pathname:'/partita',params:{id:game.id}})}>
          <Score game={game}/>
        </Pressable>
        {history?<View style={[s.row,{justifyContent:'space-between'}]}>
          <Pressable accessibilityRole="button" style={a.chip} onPress={()=>router.push({pathname:'/partita',params:{id:game.id}})}><Text style={a.gold}>Pagelle</Text></Pressable>
          <Pressable accessibilityRole="button" style={a.chip} onPress={()=>router.push({pathname:'/gazzetta',params:{id:game.id}})}><Text style={a.gold}>Prima pagina</Text></Pressable>
        </View>:<Text style={a.sub}>{game.competition}</Text>}
      </View>)}
      {history&&!played.length&&<Text style={s.meta}>Nessun risultato disponibile.</Text>}
    </>;
  return <TabPage title="Campionato" wide back compact>
    {!desktop&&<View style={s.row}>{['Calendario','Classifica'].map((label,i)=>
      <Pressable key={label} accessibilityRole="button" accessibilityState={{selected:table===!!i}} onPress={()=>show(!!i)}
        style={[s.flex,a.chip,{alignItems:'center',minHeight:44,justifyContent:'center'},table===!!i&&{backgroundColor:'#BC1837'}]}>
        <Text style={s.label}>{label}</Text>
      </Pressable>)}</View>}
    <Columns>
      {(desktop||table)&&<Column>{ranking}
        {!calendarLoading&&fallbackKeys.includes('teams')&&<Text style={s.meta}>{cached}</Text>}
      </Column>}
      {(desktop||!table)&&<Column>
        {desktop&&<Text style={s.title}>Calendario</Text>}
        {schedule}
        {!calendarLoading&&fallbackKeys.includes('matches')&&<Text style={s.meta}>{calendarNote}</Text>}
      </Column>}
    </Columns>
  </TabPage>
}
