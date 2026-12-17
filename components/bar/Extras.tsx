import {useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Modal,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {KeyboardFrame} from '../KeyboardFrame';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {LinearGradient} from 'expo-linear-gradient';
import {ArrowLeft,ChartNoAxesColumn,ChevronRight,IdCard,MessageCircleQuestion,Mic,Newspaper,ShieldCheck,Sticker as Stamp,Trophy,X} from 'lucide-react-native';
import {s} from '../Stadium';
import {Action,a,gold} from '../arena/Common';
import {useFan} from '@/lib/fan';
import {bar,dilemma,stickers,type Board,type Card,type Panel,type Paper,type Review} from '@/lib/barSocial';
import {blocked,type ChatMessage} from '@/lib/chat';
import {client} from '@/lib/supabase';
import {EditCard,FanCard,field,FrontPage,Sticker} from './Identity';
import {Compose,Period,Results,type Run} from './Polls';
import {Desk} from './Desk';
import {Voice} from './Voice';
import {Mystery} from './Finder';
import {ReportLink,usePublicationRules} from '../Community';

const titles:Record<Panel,string>={mystery:'Indovina il Molosso',home:'Al bancone',card:'Tessera del tifoso',edit:'La mia scheda',sticker:'Adesivi della Sud',gift:'Offri al Bar',pin:'Fissa nel Bar',poll:'La voce del Bar',create:'Nuovo sondaggio',announce:'Annuncio del fondatore',moderate:'Moderazione',admin:'Regia del Bar',weekly:'Molosso della settimana',paper:'Prima pagina',pinned:'In evidenza',listen:'Vocale',voice:'Registra un vocale',songs:'Cori da approvare',reports:'Messaggi segnalati',bans:'Sospensioni'};
export type Window={page:Panel;message?:ChatMessage;target?:string};
type Props={initial:Window;board?:Board;offset:number;game?:string;me:string;admin:boolean;owner?:string|null;online:string[];
 refresh:()=>Promise<void>;close:()=>void;toast:(message:string)=>void;insert:(text:string)=>void;
 challenge:(m:ChatMessage)=>void;remove:(id:string)=>void;settings:()=>void;error:boolean};
const reviewPages=['admin','reports','songs','bans'];
export function Extras({initial,board,offset,game,me,admin,owner,online,refresh,close,toast,insert,challenge,remove,settings,error}:Props){
 const {info,change}=useFan(),insets=useSafeAreaInsets();
 const [pages,set]=useState([initial]),current=pages[pages.length-1]!,{page,message}=current;
 const id=current.target??message?.author_id??me;
 const [card,view]=useState<Card>(),[report,stats]=useState<Review>(),[paper,read]=useState<Paper>();
 const [note,tell]=useState(''),[busy,wait]=useState(false),[loading,start]=useState(false),lock=useRef(false);
 const [seconds,choose]=useState(86400),[text,type]=useState(''),[official,mark]=useState(false),[revision,reload]=useState(0);
 const [confirmed,confirm]=useState<number>();
 const open=(next:Panel,target?:string)=>{
   tell('');confirm(undefined);
   const person=target??current.target;
   const source=!person||current.message?.author_id===person?current.message:undefined;
   set(p=>[...p,{page:next,target:person,message:source}]);
 };
 const back=()=>{if(pages.length===1)close();else{tell('');set(p=>p.slice(0,-1))}};
 useEffect(()=>{
   let active=true;
   const op=page==='card'?'card':page==='paper'?'paper':reviewPages.includes(page)&&admin?'admin':'';
   if(!op){start(false);return}
   if(op==='card')view(undefined);
   start(true);tell('');
   void bar<Card|Paper|Review>(op,{target:id}).then(v=>{
     if(!active)return;
     if(op==='card'){
       if(!('id' in v)||v.id!==id)throw Error('wrong_card');
       view(v);
     }else if(op==='paper')read(v as Paper);else stats(v as Review);
   }).catch(()=>{if(active)tell('Contenuto non disponibile. Riprova tra poco.')}).finally(()=>{if(active)start(false)});
   return ()=>{active=false};
 },[page,id,admin,revision]);
 const rules=usePublicationRules();
 const send:Run=async(op,args,success)=>{
   if(lock.current)return;
   lock.current=true;wait(true);tell('');
   try{
    if(op==='delete'){
      const key=(args as {id:string}).id;
      const {error}=await client().rpc('delete_bar_message',{p_id:key});if(error)throw Error('Eliminazione non riuscita.');
      remove(key);
    }else await bar(op,args);
    if(!['voice','sticker','gift'].includes(op))await refresh();
    if(op==='cardSave'){back();return}
    if(op==='resolve'||op==='vote')void change();
    if(success){toast(success);close()}
    else if(reviewPages.includes(page))reload(n=>n+1);
   }catch(e){tell(e instanceof Error?e.message:'Riprova tra poco.')}
   finally{lock.current=false;wait(false)}
 };
 const run:Run=(op,args,success)=>['announce','cardSave','sticker','voice','poll','gift'].includes(op)
   ?rules.check(()=>send(op,args,success)):send(op,args,success);
 const winner=board?.winner,pin=board?.pin;
 const prompt=dilemma(board?.day??new Date().toISOString().slice(0,10));
 function post(value:string){close();insert(value)}
 const entry=(key:Panel,Icon:typeof Mic,title:string,sub?:string)=> <Pressable key={key} accessibilityRole="button" onPress={()=>open(key)}
  style={({pressed})=>[s.row,{minHeight:54,paddingVertical:5,opacity:pressed?.6:1}]}>
   <View style={c.icon}><Icon size={20} color={gold}/></View><View style={s.flex}><Text style={s.label}>{title}</Text>{!!sub&&<Text style={a.sub} numberOfLines={1}>{sub}</Text>}</View><ChevronRight size={17} color="#BDAFB5"/>
 </Pressable>;
 return <Modal transparent animationType="slide" visible onRequestClose={back}>
 <KeyboardFrame dialog style={{flex:1,paddingTop:insets.top+10,justifyContent:'flex-end',backgroundColor:'#09060BBB'}}>
 <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Chiudi pannello"/>
 <View style={[c.sheet,{paddingBottom:Math.max(insets.bottom,12)}]}>
  <View style={c.handle}/><View style={[s.row,{paddingHorizontal:16,paddingBottom:8}]}>
   {pages.length>1&&<Pressable accessibilityRole="button" accessibilityLabel="Indietro" onPress={back} style={c.icon}><ArrowLeft color="white" size={19}/></Pressable>}
   <Text style={[a.heading,s.flex]}>{titles[page]}</Text>
   <Pressable accessibilityRole="button" accessibilityLabel="Chiudi" onPress={close} style={c.icon}><X color="white" size={18}/></Pressable>
  </View>
  {!!note&&<Text accessibilityLiveRegion="polite" style={[a.gold,{padding:12}]}>{note}</Text>}
  <ScrollView key={page} keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingHorizontal:16,paddingBottom:12,gap:12}}>
  {loading?<ActivityIndicator color={gold} style={{margin:30}}/>:<>
  {page==='home'&&<>
    <Pressable onPress={()=>post(prompt+' ')} accessibilityRole="button">
    <LinearGradient colors={['#8E142B','#461528','#2C1920']} start={{x:0,y:0}} end={{x:1,y:1}} style={[a.panel,{gap:6}]}>
    <View style={s.row}><MessageCircleQuestion color={gold} size={16}/><Text style={a.kicker}>Dilemma del giorno</Text></View>
    <Text style={a.heading}>{prompt}</Text><Text style={a.gold}>Rispondi nella chat  →</Text>
    </LinearGradient></Pressable>
    {error&&<Action secondary onPress={()=>void refresh()}>Servizio non disponibile · Riprova</Action>}
    <View style={s.row}>{([['sticker',Stamp,'Sticker'],['voice',Mic,'Vocale'],['card',IdCard,'Tessera']] as const).map(([k,Icon,name])=>
     <Pressable accessibilityRole="button" key={k} style={[s.flex,c.tile]} onPress={()=>open(k)}><Icon color="#FFBAC6" size={23}/><Text style={s.label}>{name}</Text></Pressable>)}</View>
    <View>
    {board?.poll&&entry('poll',ChartNoAxesColumn,'Vota nel Bar',board.poll.question)}
    {entry('mystery',MessageCircleQuestion,'Indovina il Molosso','L’anagramma di oggi')}
    {entry('weekly',Trophy,'Molosso della settimana',winner?.name)}
    {entry('paper',Newspaper,'Gazzetta del Bar','La partita in numeri')}
    {admin&&entry('admin',ShieldCheck,'Regia del Bar')}
    </View>
  </>}
  {page==='mystery'&&<Mystery day={board?.day??new Date().toISOString().slice(0,10)} me={me} post={post}/>}
  {page==='card'&&card?.id!==id&&!!note&&<Action secondary onPress={()=>reload(n=>n+1)}>Ricarica profilo</Action>}
  {page==='card'&&card?.id===id&&<>
   {message&&message.nickname!==card.name&&<Text style={a.sub}>Ha scritto questo messaggio come {message.nickname}.</Text>}
   <FanCard key={id} card={card} online={online.includes(id)} owner={id===owner} champion={winner?.id===id}/>
   {id===me?<><Text style={a.sub}>{card.extra?.stats_visible?'Statistiche pubbliche':'Solo tu vedi le tue statistiche.'}</Text><Action onPress={()=>open('edit')}>Personalizza scheda</Action></>:<>
    {message&&<Action onPress={()=>{close();challenge(message)}}>Sfida ai rigori</Action>}
    <Action secondary onPress={()=>post('@'+card.name+' ')}>Menziona nel Bar</Action>
    {message&&<Action secondary onPress={()=>open('gift')}>Offri un regalo</Action>}
    {admin&&<Action secondary onPress={()=>open('moderate',id)}>Gestisci tifoso</Action>}
    <ReportLink kind="utente" subject={card.name+' · tessera '+card.number}/>
   </>}
  </>}
  {page==='edit'&&card?.id===me&&<EditCard card={card} busy={busy} save={values=>void run('cardSave',values)}/>}
  {page==='weekly'&&<>
   {winner?<><Action secondary onPress={()=>open('card',winner.id)}>{'👑  '+winner.name}</Action>
    {winner.id===me&&<FrontPage winner={winner.name}/>}</>:<Text style={a.heading}>Il podio aspetta il primo vincitore.</Text>}
   <Text style={a.sub}>Ogni lunedì premiamo la settimana precedente. Contano gol ai rigori, pronostici, pagelle, quiz e reazioni positive di tifosi diversi. Nessun punto per il numero di messaggi.</Text>
  </>}
  {page==='paper'&&paper&&<FrontPage paper={paper}/>}
  {page==='sticker'&&<View style={c.grid}>{stickers.map((name,i)=>{
    const locked=!admin&&(info?.xp??0)<(i-3)*100;
    return <Pressable key={i} accessibilityRole="button" accessibilityLabel={name} disabled={busy||locked} onPress={()=>void run('sticker',{choice:i},'Sticker inviato.')} style={[c.tile,{width:'48%',opacity:locked?.55:1}]}>
     <Sticker i={i}/>{locked&&<Text style={a.gold}>Livello {i-2}</Text>}</Pressable>
   })}</View>}
  {page==='gift'&&message&&<>
   <Text style={a.sub}>Per {message.nickname} · 5 regali simbolici gratuiti al giorno. Li vedrà tutto il Bar.</Text>
   {['🍻  Brindisi','☕  Caffè','🥪  Panino','🧣  Sciarpa','👏  Standing ovation'].map((gift,i)=><Action key={i} secondary disabled={busy} onPress={()=>void run('gift',{id:message.id,target:id,choice:i},'Regalo inviato!')}>{gift}</Action>)}
  </>}
  {(page==='listen'||page==='voice')&&<Voice busy={busy} id={page==='listen'?message?.id:undefined} send={(value,seconds)=>run('voice',{value,seconds},'Vocale inviato.')}/>}
  {page==='pinned'&&(pin?<><Text style={a.gold}>{pin.official?'📢 In evidenza · ':''}{pin.name}</Text><Text selectable style={s.body}>{pin.text}</Text>
   {!!pin.until&&<Text style={a.sub}>Fino al {new Date(pin.until).toLocaleString('it-IT')}</Text>}
   {admin&&<Action secondary disabled={busy} onPress={()=>void run('unpin',{id:pin.id},'Messaggio rimosso dalla barra.')}>Rimuovi dalla barra</Action>}</>:<Text style={a.sub}>Messaggio non più disponibile.</Text>)}
  {page==='poll'&&(board?.poll?<Results key={board.poll.id} poll={board.poll} run={run} admin={admin} offset={offset} busy={busy}/>:<Text style={a.sub}>Votazione archiviata.</Text>)}
  {admin&&<>
   {page==='create'&&<Compose busy={busy} run={run} game={game}/>}
   {reviewPages.includes(page)&&report&&<Desk page={page} open={open} busy={busy} report={report} slow={!!board?.slow} hasPoll={!!board?.poll} run={run}/>}
   {page==='admin'&&<Action secondary onPress={()=>{close();settings()}}>Avvisi e pulizia chat</Action>}
   {(page==='pin'||page==='announce')&&<>
     {page==='pin'?<>
       <Text style={s.body}>{message?.nickname} · {message?.message}</Text>
       <Pressable onPress={()=>mark(!official)} style={a.chip}><Text style={a.gold}>{official?'☑':'☐'} Evidenzia come annuncio</Text></Pressable>
     </>:<><TextInput style={field} placeholder="Messaggio per la community" placeholderTextColor="#AFA3AA" multiline maxLength={450} value={text} onChangeText={type}/>
      <Text style={a.sub}>Pubblica e fissa. Gli avvisi seguono le preferenze del Bar di ogni tifoso.</Text></>}
     <Period game={game} seconds={seconds} choose={choose}/>
     {pin&&<Text style={a.sub}>Sostituirà il messaggio in evidenza.</Text>}
     <Action disabled={busy||(!game&&seconds===-1)||(page==='announce'&&(!text.trim()||blocked(text)))} onPress={()=>void run(page,{game,seconds,official,id:message?.id,value:text.trim()},'Messaggio fissato.')}>{page==='pin'?'Fissa per tutti':'Pubblica e fissa'}</Action>
     {message&&pin?.id===message.id&&<Action secondary disabled={busy} onPress={()=>void run('unpin',{id:message.id},'Rimosso dalla barra.')}>Rimuovi dalla barra</Action>}
   </>}
   {page==='moderate'&&id!==me&&<>
    <Text style={a.gold}>{message?.nickname??report?.flags?.find(f=>f.author_id===id)?.nickname}</Text>
    <Text style={a.sub}>Limita l’invio di messaggi e contenuti nel Bar. Per annullare vai in Regia → Sospensioni.</Text>
    {[600,3600,86400,-1,0].map((n,i)=><Action key={n} secondary disabled={busy} onPress={()=>confirm(n)}>{['10 minuti','1 ora','24 ore','Sospendi fino a revoca','Rimuovi bio e dettagli pubblici'][i]!}</Action>)}
    {confirmed!=null&&<Action disabled={busy} onPress={()=>void run(confirmed===0?'removeBio':'ban',{target:id,seconds:confirmed},'Moderazione aggiornata.')}>{confirmed===0?'Conferma rimozione dettagli':'Conferma sospensione · '+(confirmed===-1?'fino a revoca':confirmed/60+' min')}</Action>}
   </>}
  </>}
  </>}
  </ScrollView>
 </View></KeyboardFrame>{rules.dialog}</Modal>
}
const c=StyleSheet.create({
 sheet:{width:'100%',maxWidth:540,maxHeight:'91%',alignSelf:'center',borderTopLeftRadius:26,borderTopRightRadius:26,borderColor:'#5B3944',borderWidth:1,backgroundColor:'#1B151C'},
 handle:{alignSelf:'center',width:38,height:4,marginVertical:10,backgroundColor:'#77646E',borderRadius:3},
 icon:{height:42,width:42,borderRadius:18,backgroundColor:'#392630',justifyContent:'center',alignItems:'center'},
 grid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:8},
 tile:{borderRadius:16,gap:6,backgroundColor:'#30232D',alignItems:'center',paddingHorizontal:6,paddingVertical:13}
});
