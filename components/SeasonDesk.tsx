import {useState,useRef} from 'react';
import {View,Text,Pressable,TextInput,StyleSheet} from 'react-native';
import {ChartNoAxesCombined,ChevronDown,ChevronUp} from 'lucide-react-native';
import {s,useClub} from './Stadium';
import {a,Action,gold} from './arena/Common';
import {client} from '@/lib/supabase';
import {normalized,type Move} from '@/lib/seasonStats';
import {useSeason} from '@/lib/useSeason';

export function SeasonDesk(){
 const [open,toggle]=useState(false);
 const Icon=open?ChevronUp:ChevronDown;
 return <View style={a.panel}>
  <Pressable style={s.row} onPress={()=>toggle(!open)} accessibilityRole="button" accessibilityState={{expanded:open}}>
    <ChartNoAxesCombined color={gold} size={19}/><Text style={[s.flex,s.label]}>Statistiche e mercato</Text><Icon size={18} color="white"/>
  </Pressable>
  {open&&<Editor/>}
 </View>;
}

function Editor(){
 const [tab,choose]=useState(0);
 const season=useSeason();
 const [version,renew]=useState(0);
 const [notice,tell]=useState('');
 return <>
  <View style={s.row}>{['Gol','Trasferimenti','Assist'].map((t,i)=>
   <Pressable key={t} accessibilityRole="button" onPress={()=>{choose(i);tell('')}} style={[styles.chip,tab===i&&styles.on]}>
    <Text style={styles.text}>{t}</Text>
   </Pressable>)}</View>
  {!!notice&&<Text accessibilityLiveRegion="polite" style={a.gold}>{notice}</Text>}
  <Form key={tab+'-'+version} tab={tab} source={season} done={()=>{
     tell('Modifica salvata.');season.reload();renew(n=>n+1);
  }}/>
 </>;
}
function Form({tab,source,done}:{tab:number;source:ReturnType<typeof useSeason>;done:()=>void}){
 const {data,update}=useClub();
 const {league,season,games,moves,edits,assists,roster}=source;
 const [name,setName]=useState(''),[team,setTeam]=useState(''),[next,setNext]=useState('');
 const [day,setDay]=useState(''),[count,setCount]=useState(''),[member,setMember]=useState('');
 const [match,pick]=useState(''),[goal,number]=useState(''),[url,link]=useState('');
 const [notice,tell]=useState(''),[busy,lock]=useState(false),[confirm,ask]=useState('');
 const guard=useRef(false);
 const transfer=tab===1,assist=tab===2;
 const clubs=data.teams.filter(t=>t.season===season).map(t=>t.team);
 const history=moves.filter(m=>m.name===name);
 const edited=edits.find(e=>e.name===name);
 const game=games.find(g=>g.id===match);
 const scored=game?(game.home==='Nocerina'?game.home_score:game.away_score)??0:0;
 const slot=assists.find(x=>x.match_id===match&&x.credit_no===Number(goal));
 const previous=history.find(m=>m.moved_on===day);
 const options=league.filter(p=>normalized(p.name).includes(normalized(name))).slice(0,6);
 const needsMember=transfer&&(team==='Nocerina'||next==='Nocerina');
 const items=assist?roster.filter(p=>!p.departed_on||!!game&&game.kickoff.slice(0,10)<p.departed_on):roster;
 function editMove(m:Move){
   setName(m.name);setTeam(m.from_team);setNext(m.to_team);setCount(String(m.goals));setDay(m.moved_on);setMember(m.roster_name??'');
 }
 function selectPlayer(player:string,club:string,total:number){
   setName(player);setTeam(club);setCount(String(total));setNext('');setDay('');
   setMember(roster.find(p=>normalized(p.name.split(' ').sort().join(''))===normalized(player.split(' ').sort().join('')))?.name??'');
 }
 function selectGoal(n:string){
   number(n);
   const item=assists.find(x=>x.match_id===match&&x.credit_no===Number(n));
   setMember(items.find(p=>p.name===item?.player||p.name.replace(/^\S+\s+/,'')===item?.player)?.name??'');
   link(item?.source??'');
 }
 const input=(label:string,value:string,set:(v:string)=>void,max=90,numeric=false)=>
   <View style={{gap:5}}><Text style={a.sub}>{label}</Text>
   <TextInput value={value} onChangeText={set} autoCorrect={false} autoCapitalize="none" maxLength={max} accessibilityLabel={label}
    keyboardType={numeric?'number-pad':'default'} style={styles.input}/></View>;
 function choices(label:string,list:string[],value:string,change:(v:string)=>void,labels?:string[]){
   return <Picker title={label} list={list} labels={labels} value={value} change={change}/>;
 }
 async function publish(remove:boolean){
   if(guard.current)return;
   const player=name.trim();
   const n=Number(count);
   if(assist){
    if(!game||!goal||Number(goal)>scored)return tell('Seleziona partita e gol.');
    if(!remove&&(!items.some(p=>p.name===member)||!/^https:\/\/[^/\s]+\/.+/i.test(url.trim())))return tell('Scegli il giocatore e inserisci la fonte HTTPS.');
   }else{
    if(player.length<2||!team||!/^\d{1,2}$/.test(count))return tell('Scegli un giocatore, la squadra e il numero di gol.');
    if(transfer){
     if(!next||next===team||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||
       new Date(day).toISOString().slice(0,10)!==day||day<season+'-07-01'||day>=(season+1)+'-07-01'||day>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'}))
       return tell('Verifica destinazione e data effettiva nella stagione.');
     if(needsMember&&!member&&!remove)return tell('Seleziona il nome esatto nella rosa.');
    }else if(!remove&&n<history.reduce((sum,m)=>sum+m.goals,0))return tell('Correggi prima le reti dello storico.');
   }
   const description=(remove?'Rimuovere':'Pubblicare')+' · '+(assist?game!.home+' – '+game!.away+' · gol '+goal+' · '+member:
      player+' · '+team+(transfer?' → '+next+' · '+day:'')+' · '+n+' gol');
   if(confirm!==description){ask(description);tell('');return}
   guard.current=true;lock(true);
   try{
    const db=client();
    const table=assist?'season_assists':transfer?'season_moves':'season_overrides';
    const key=assist?{match_id:match,credit_no:Number(goal)}:transfer?{season,name:player,moved_on:day}:{season,name:player};
    const values=assist?{player:member,source:url.trim()}:transfer?{from_team:team,to_team:next,goals:n,roster_name:needsMember?member:null}:{team,goals:n};
    const query=remove?db.from(table).delete().match(key):db.from(table).upsert({...key,...values});
    const result=await query.select().single();
    if(result.error||!result.data)throw Error();
    void update();done();
   }catch{tell('Modifica non confermata. Verifica rete, dati e autorizzazione.')}
   finally{guard.current=false;lock(false);ask('')}
 }
 const removable=assist?slot:transfer?previous:edited;
 return <>
  {confirm?<><Text style={a.gold}>{confirm}</Text>
   <Action disabled={busy} onPress={()=>void publish(confirm.startsWith('Rimuovere'))}>Conferma</Action>
   <Action disabled={busy} secondary onPress={()=>ask('')}>Annulla</Action></>:<>
   {assist?<>{choices('Partita',games.map(g=>g.id),match,v=>{pick(v);number('');link('');setMember('')},
     games.map(g=>g.id.split('-').at(-1)+'ª · '+g.home+' – '+g.away))}
    {game&&(scored?choices('Gol della Nocerina',Array.from({length:scored},(_,i)=>String(i+1)),goal,selectGoal):<Text style={a.sub}>Nessun gol rossonero.</Text>)}
    {!!goal&&<>{choices('Autore assist',items.map(p=>p.name),member,setMember)}
     {input('Link HTTPS alla cronaca',url,link,500)}</>}
   </>:<>
    {transfer?moves.map(m=><Pressable key={m.name+m.moved_on} style={a.chip} onPress={()=>editMove(m)}>
     <Text style={a.gold}>{m.name} · {m.goals} gol</Text><Text style={a.sub}>{m.from_team} → {m.to_team} · {m.moved_on}</Text>
    </Pressable>):edits.map(e=><Pressable key={e.name} style={a.chip} onPress={()=>selectPlayer(e.name,e.team,e.goals)}>
      <Text style={a.gold}>{e.name} · {e.goals} gol manuali</Text></Pressable>)}
    {input('Cognome e nome come in classifica',name,v=>{setName(v);setTeam('');setNext('');setDay('');setCount('');setMember('')})}
    {!!name&&!team&&options.map(p=><Pressable key={p.name+p.team} style={a.chip} onPress={()=>selectPlayer(p.name,p.team,p.value)}>
       <Text style={s.label}>{p.name} · {p.team}</Text></Pressable>)}
    {choices(transfer?'Provenienza':'Squadra',clubs,team,setTeam)}
    {transfer&&<>{choices('Destinazione',clubs.filter(t=>t!==team),next,setNext)}
      {input('Data effettiva · AAAA-MM-GG',day,setDay,10)}
      {needsMember&&choices('Nome nella rosa Nocerina',roster.map(p=>p.name),member,setMember)}</>}
    {input(transfer?'Gol con la squadra di provenienza':'Gol totali in campionato',count,setCount,2,true)}
    <Text style={a.sub}>{transfer?'Le reti restano alla squadra di provenienza.':'Il totale manuale resta fisso finché non ripristini la fonte.'}</Text>
   </>}
   {!!notice&&<Text style={a.gold}>{notice}</Text>}
   <Action disabled={busy||source.refreshing} onPress={()=>void publish(false)}>Rivedi modifica</Action>
   {!!removable&&<Action disabled={busy||source.refreshing} secondary onPress={()=>void publish(true)}>{assist?'Rimuovi assist':transfer?'Annulla trasferimento':'Ripristina fonte'}</Action>}
  </>}
 </>;
}

function Picker({title,list,value,change,labels}:{title:string;list:string[];value:string;change:(v:string)=>void;labels?:string[]}){
 const [open,toggle]=useState(false);
 return <View style={{gap:6}}>
   <Pressable accessibilityRole="button" style={a.chip} onPress={()=>toggle(!open)}>
    <Text style={a.sub}>{title} ⌄</Text><Text style={s.label}>{labels?.[list.indexOf(value)]||value||'Scegli'}</Text>
   </Pressable>
   {open&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
    {list.map((v,i)=><Pressable accessibilityRole="button" key={v} onPress={()=>{change(v);toggle(false)}} style={[styles.chip,v===value&&styles.on]}>
      <Text style={styles.text}>{labels?.[i]??v}</Text></Pressable>)}
   </View>}
 </View>;
}
const styles=StyleSheet.create({
 input:{backgroundColor:'#100E12',color:'white',padding:12,borderRadius:12,fontSize:16},
 chip:{borderRadius:13,minHeight:42,paddingHorizontal:9,justifyContent:'center',backgroundColor:'#352630',flexShrink:1},
 text:{fontSize:13,fontWeight:'800',color:'white'},on:{backgroundColor:'#B90D32'}
});
