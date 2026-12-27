import {useMemo,useState} from 'react';
import {Image,Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {ChevronDown,ChevronUp,ExternalLink,Search,SlidersHorizontal,Trophy,X} from 'lucide-react-native';
import * as Browser from 'expo-web-browser';
import {TabPage} from '@/components/TabPage';
import {s,date} from '@/components/Stadium';
import {TeamBadge} from '@/components/TeamBadge';
import {useSeason} from '@/lib/useSeason';
import {normalized} from '@/lib/seasonStats';
import {ReadingText} from '@/components/Reading';

const tabs=['Marcatori','Assist','Presenze','Voti'];
const titles=['Marcatori del girone H','Assist documentati','Presenze in campionato','Media voto dei tifosi'];
const units=['GOL','ASS','GARE','VOTO'];
const gold='#FFDA8F';
export default function Statistics(){
 const {season,games,stats,sheet,league,club,form,voteState,reload,stale,refreshing}=useSeason();
 const coverage=sheet.season===season?sheet.coverage:null;
 const covered=coverage?coverage.base*9+Object.keys(coverage.done).length:0;
 const [tab,select]=useState(0),[search,find]=useState(''),[team,filter]=useState(''),[open,show]=useState(false),[limit,more]=useState(20);
 const teams=useMemo(()=>[...new Set(league.flatMap(p=>p.clubs??[p.team]))].sort((a,b)=>a.localeCompare(b,'it')),[league]);
 const rows=[league,stats.assists,stats.games,stats.ratings][tab]??[];
 const visible=rows.filter(r=>(tab!==0||!team||(r.clubs??[r.team]).includes(team))&&normalized(r.name+' '+r.detail).includes(normalized(search)));
 function choose(i:number){select(i);find('');filter('');more(20);show(false)}
 return <TabPage title="Statistiche" compact back keyboardAware>
   <View style={c.hero}>
    <Image source={require('../assets/matchday/san-francesco-sera.jpg')} style={{width:'100%',height:'100%',position:'absolute'}}/>
    <LinearGradient colors={['#250517A0','#480A1EDE','#160F16']} style={{padding:16,gap:15}}>
      <View style={s.row}>
        <TeamBadge name="Nocerina" size={53}/>
        <View style={s.flex}>
          <Text style={c.eyebrow}>SERIE D  /  GIRONE H</Text>
          <Text style={c.heroTitle}>{season} / {String(season+1).slice(-2)}</Text>
        </View>
        <View style={{alignItems:'flex-end'}}><Text style={c.pos}>{club?.position??'–'}ª</Text>
          <Text style={c.eyebrow}>{club?.points??'–'} PUNTI</Text></View>
      </View>
      <View style={[s.row,{gap:0}]}>
        {[['Vinte',form.wins],['Pari',form.draws],['Perse',form.losses],['Gol fatti',form.scored],['Subiti',form.conceded]].map(([k,v],i)=>
         <View key={k} style={[c.box,i>0&&c.divider]}><Text style={c.value}>{v}</Text><Text style={c.mini} numberOfLines={1} adjustsFontSizeToFit>{k}</Text></View>)}
      </View>
      <View style={[s.row,{gap:5}]}>
        <Text style={[c.mini,s.flex]}>Ultime {form.results.length} gare</Text>
        {form.results.map((r,i)=><View key={i} style={[c.form,{backgroundColor:r==='V'?'#146148':r==='P'?'#49424D':'#A31836'}]}><Text style={c.letter}>{r}</Text></View>)}
      </View>
    </LinearGradient>
   </View>
   <View accessibilityRole="tablist" style={c.tabs}>
    {tabs.map((t,i)=><Pressable key={t} accessibilityRole="tab" accessibilityState={{selected:tab===i}} onPress={()=>choose(i)}
      style={[c.tab,{flex:i===0||i===2?1.32:1},tab===i&&c.active]}>
       <Text style={[c.tabLabel,tab===i&&{color:'white'}]} numberOfLines={1} adjustsFontSizeToFit>{t}</Text>
    </Pressable>)}
   </View>
   <View style={{gap:4}}>
    <View style={s.row}><Trophy color={gold} size={19}/><Text style={[s.title,s.flex,{fontSize:19}]}>{titles[tab]}</Text></View>
    <Text style={s.meta}>{tab===0?teams.length+' squadre · '+league.length+' marcatori':tab===1?'Nocerina · Solo passaggi decisivi verificati. Dati parziali.':tab===2?'Nocerina · '+stats.covered+' tabellini su '+games.length+' gare':'Nocerina · Ogni singolo voto ha lo stesso peso.'}</Text>
   </View>
   {tab===0&&<>
    {stale&&league.length>0&&<Text style={s.meta}>Ultima classifica salvata · {date(sheet.checked_at)}</Text>}
    {coverage&&<Text style={s.meta}>{covered} partite conteggiate{coverage.pending?' · Da verificare: '+coverage.pending:''}</Text>}
    <View style={s.row}>
     <View style={[s.row,c.search,s.flex]}>
      <Search size={16} color="#CEBEC8"/>
      <TextInput autoCorrect={false} value={search} accessibilityLabel="Cerca marcatore" placeholder="Giocatore o squadra" placeholderTextColor="#BBAEB3" onChangeText={v=>{find(v);more(20)}} style={[s.flex,{color:'white',minWidth:0,fontSize:15,padding:0}]}/>
      {!!search&&<Pressable onPress={()=>find('')} accessibilityLabel="Cancella ricerca" hitSlop={8}><X size={16} color="white"/></Pressable>}
     </View>
     <Pressable onPress={()=>show(!open)} accessibilityRole="button" accessibilityLabel="Filtra per squadra" accessibilityState={{expanded:open}} style={[c.filter,(!!team||open)&&c.active]}><SlidersHorizontal color="white" size={19}/></Pressable>
    </View>
    {open?<View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
     {['',...teams].map(t=><Pressable key={t} style={[c.option,t===team&&c.active]} onPress={()=>{filter(t);more(20);show(false)}}><Text style={c.letter}>{t||'Tutte'}</Text></Pressable>)}
    </View>:team?<Pressable style={[s.row,c.option,{alignSelf:'flex-start'}]} onPress={()=>filter('')}><Text style={c.letter}>{team}</Text><X color={gold} size={14}/></Pressable>:null}
   </>}
   {!!visible.length&&<View style={c.panel}>
    <View style={[s.row,c.header]}><Text style={[c.mini,{width:27,textAlign:'center'}]}>#</Text><Text style={[s.flex,c.mini]}>GIOCATORE</Text><Text style={c.mini}>{units[tab]}</Text></View>
    {visible.slice(0,limit).map(r=>{
      const key=r.name+'-'+r.team,top=r.position===1,own=!tab&&(r.clubs??[r.team]).includes('Nocerina');
      return <LinearGradient key={key} start={{x:0,y:0}} end={{x:1,y:0}} colors={own?['#6D1126','#27131B']:top?['#533822','#251B1B']:['#1A171D','#18161A']} style={c.row}>
       <Text style={[c.rank,top&&{color:gold}]}>{r.position}</Text>
       {tab===0&&<View style={{width:28,alignItems:'center'}}><TeamBadge name={r.team} size={28}/></View>}
       <View style={[s.flex,{gap:3}]}>
        <ReadingText style={[c.name,top&&{color:gold}]}>{r.name}</ReadingText>
        <ReadingText style={c.mini}>{r.detail}</ReadingText>
        {r.links?.map((link,i)=><Pressable key={i} accessibilityRole="link" style={s.row} onPress={()=>void Browser.openBrowserAsync(link.url).catch(()=>{})}>
         <Text style={[s.flex,c.mini,{color:gold,lineHeight:24}]}>{link.label} ↗</Text>
        </Pressable>)}
       </View>
       <ReadingText style={[c.value,top&&{color:gold},tab===3&&{fontSize:17}]}>{tab===3?r.value.toFixed(2).replace('.',','):r.value}</ReadingText>
      </LinearGradient>
    })}
   </View>}
   {!visible.length&&<Text style={s.body}>{search||team?'Nessun giocatore trovato.':tab===3&&voteState==='loading'?'Caricamento voti…':tab===3&&voteState==='offline'?'Collegati per vedere le medie dei tifosi.':'Dati ancora non disponibili.'}</Text>}
   {visible.length>20&&<Pressable style={[s.row,c.search,{justifyContent:'center'}]} onPress={()=>more(limit>=visible.length?20:limit+30)}>
     <Text style={s.label}>{limit>=visible.length?'Riduci elenco':'Mostra altri · '+(visible.length-limit)}</Text>
     {limit>=visible.length?<ChevronUp color="white" size={18}/>:<ChevronDown color="white" size={18}/>}
   </Pressable>}
   {tab===0&&league.length>0&&<Pressable style={s.row} accessibilityRole="link" onPress={()=>void Browser.openBrowserAsync(sheet.source).catch(()=>{})}>
     <Text style={[s.meta,s.flex]}>{coverage?'Base Calciotel + tabellini · Controllo':'Fonte Calciotel ·'} {date(sheet.checked_at)}</Text><ExternalLink color={gold} size={16}/>
   </Pressable>}
   <Pressable disabled={refreshing} onPress={reload} accessibilityRole="button" style={{alignItems:'center',padding:10}}><Text style={s.gold}>{refreshing?'Aggiornamento…':'Aggiorna statistiche'}</Text></Pressable>
 </TabPage>;
}
const c=StyleSheet.create({
 hero:{borderRadius:24,borderColor:'#853044',borderWidth:1,overflow:'hidden'},
 eyebrow:{fontSize:11,fontWeight:'900',color:gold,letterSpacing:1},
 heroTitle:{fontSize:25,color:'white',fontWeight:'900',fontStyle:'italic'},
 pos:{color:gold,fontSize:29,fontWeight:'900'},box:{flex:1,alignItems:'center',gap:1},
 divider:{borderLeftWidth:1,borderColor:'#FFFFFF24'},
 form:{alignItems:'center',justifyContent:'center',borderRadius:7,width:25,height:25},
 letter:{fontSize:13,fontWeight:'800',color:'white'},
 value:{fontWeight:'900',fontSize:21,color:'white',fontVariant:['tabular-nums']},
 mini:{fontSize:12,color:'#D6C9D0'},
 tabs:{flexDirection:'row',padding:4,borderRadius:18,backgroundColor:'#221C23'},
 tab:{justifyContent:'center',alignItems:'center',minHeight:39,borderRadius:14,paddingHorizontal:3},
 tabLabel:{fontSize:13,fontWeight:'800',color:'#D2C6CD'},
 active:{backgroundColor:'#BF1738'},
 search:{minHeight:46,backgroundColor:'#201B21',borderRadius:15,paddingHorizontal:12},
 filter:{width:46,height:46,alignItems:'center',justifyContent:'center',borderRadius:15,backgroundColor:'#39232C'},
 option:{paddingHorizontal:12,paddingVertical:11,borderRadius:18,backgroundColor:'#38232C'},
 panel:{overflow:'hidden',borderRadius:18,borderWidth:1,borderColor:'#392E36'},
 row:{...s.row,paddingHorizontal:12,minHeight:63,paddingVertical:10,borderTopWidth:1,borderColor:'#FFFFFF0D'},
 name:{fontSize:15,fontWeight:'800',color:'white'},
 rank:{fontSize:14,fontWeight:'800',color:'#C5B9BF',width:27,textAlign:'center'},
 header:{backgroundColor:'#282129',paddingVertical:9,paddingHorizontal:12}
});
