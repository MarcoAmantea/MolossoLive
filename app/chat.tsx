import {useVisibleEffect} from '@/lib/useVisibleEffect';

import {nextBoundary} from '@/lib/refreshPolicy';
import {Finder,useBookmarks} from '@/components/bar/Finder';
import {barPulse,suggestions} from '@/lib/barTools';
import {Voice} from '@/components/bar/Voice';
import {TeamBadge} from '@/components/TeamBadge';
import {ArrowDown,Bookmark,Mic,Search} from 'lucide-react-native';
import {Extras,type Window as BarWindow} from '@/components/bar/Extras';
import {Sticker} from '@/components/bar/Identity';
import {useBoard,stickers,type Panel} from '@/lib/barSocial';
import {Plus,Pin,ChartNoAxesColumn,ChevronDown,ChevronUp,Play} from 'lucide-react-native';
import {CurvaHeat} from '@/components/live/CurvaHeat';
import {usePublicationRules,ReportLink} from '@/components/Community';
import {BarAdmin,DeleteMessage,OwnerBadge,useBarRole} from '@/components/BarAdmin';
import {Image,Animated as Motion,PanResponder} from 'react-native';
import {useRef} from 'react';
import {Ellipsis,BellOff} from 'lucide-react-native';
import {useFan,grade,supporter,Avatar} from '@/lib/fan';
import {useBar} from '@/components/BarPresence';
import {useClub} from '@/components/Stadium';
import {MatchClock} from '@/components/live/MatchClock';
import {matchIncidents} from '@/lib/matchday';
import type {Match} from '@/services/club';
import {a,Action} from '@/components/arena/Common';
import { arena } from '@/services/arena';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, useWindowDimensions, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {ReadingText} from '@/components/Reading';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {useDesktop,desktopWidth} from '@/components/desktop/layout';
import {Rankings,StatsLink} from '@/components/desktop/Overview';
import { KeyboardFrame } from '@/components/KeyboardFrame';
import { LinearGradient } from 'expo-linear-gradient';
import { setChatFocused } from '@/lib/notifications';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Bell, ChevronLeft, MessagesSquare, Pencil, Send, Trash2, X } from 'lucide-react-native';
import { Online } from '@/components/BarPresence';
import { s } from '@/components/Stadium';
import { colors, gradients, surfaces } from '@/constants/theme';
import {NicknameField} from '@/components/NicknameField';
import { asProfile, nicknameError, profileKey, sectors, type Profile, type ChatMessage } from '@/lib/chat';
import { useChat } from '@/lib/useChat';
import { supabase } from '@/lib/supabase';

function back() {if(router.canGoBack()) router.back();else router.replace('/')}

function Nickname({profile,close,save}:{profile:Profile|null;close:()=>void;save:(p:Profile)=>void}) {
  const nicknameRules=usePublicationRules();
  const {info,change}=useFan();
  const [saving,work]=useState(false);
  const [name,setName]=useState(profile?.nickname??'');
  const [sector,setSector]=useState<Profile['badge']>(profile?.badge??info?.badge??sectors[0]);
  const [error,setError]=useState('');
  async function submit() {
    const next=asProfile({nickname:name,badge:sector});
    if(!next){setError(nicknameError(name)||'Scegli un nickname valido.');return}
    if(saving)return;
    work(true);setError('');
    try {
      if(supabase){
        const result=await change('save',next,setError);
        if(!result)return;
      }else await AsyncStorage.setItem(profileKey,JSON.stringify(next));
      save(next);
    } catch {setError('Non riesco a salvare il profilo su questo dispositivo.')}
    finally{work(false)}
  }
  return <Modal transparent visible animationType="fade" onRequestClose={close}>
    <KeyboardFrame dialog style={c.shade}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={c.center}>
        <View style={[s.card,c.box]}>
          <View style={s.row}>
            <MessagesSquare color="#FF7187" size={23}/>
            <Text style={[s.title,s.flex,{fontSize:21}]}>Bar del Molosso</Text>
            <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Chiudi" hitSlop={12}><X color="white" size={21}/></Pressable>
          </View>
          <Text style={s.meta}>Nickname e settore saranno visibili agli altri tifosi.</Text>
          {info?.nickname_required&&<Text style={s.gold}>Il nickname precedente appartiene già a un altro tifoso. Scegline uno nuovo.</Text>}
          {!!info?.nickname&&!profile&&<Text style={s.gold}>Scegli un soprannome più leggibile per entrare nel Bar.</Text>}
          <NicknameField value={name} busy={saving} problem={error} onChange={value=>{setName(value);setError('')}} onSubmit={()=>void nicknameRules.check(submit)}/>
          <Text style={s.label}>Settore preferito</Text>
          <View style={c.sectors}>
            {sectors.map(item=><Pressable accessibilityRole="radio" accessibilityState={{checked:sector===item}}
              onPress={()=>setSector(item)} key={item} style={[c.sector,sector===item && c.selected]}>
              <Text style={[s.label,sector===item && s.gold]}>{item}</Text>
            </Pressable>)}
          </View>
          <Pressable disabled={saving} style={surfaces.action} accessibilityRole="button" onPress={()=>void nicknameRules.check(submit)}>
            <Text style={s.label}>{saving?'Salvataggio…':profile?'Salva profilo':supabase?'Entra nel Bar':'Prova la chat offline'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardFrame>
    {nicknameRules.dialog}
  </Modal>;
}

type Person={avatar?:string;xp:number};
const emojis=['🔴','⚫','🐶','🔥','😂','👏','😡'];
function Bubble({item,mine,owner,parent,person,reply,menu,react,mentioned,showCard,listen,champion,saved,selected,grouped,onJump,playing}:{
 saved:boolean;selected:boolean;grouped:boolean;onJump:(id:string)=>void;playing:boolean;
 item:ChatMessage;mine:boolean;owner:boolean;parent?:ChatMessage;showCard:()=>void;listen:()=>void;champion:boolean;person?:Person;reply:()=>void;menu:()=>void;react:(emoji:string)=>void;mentioned:boolean;
}){
 const last=useRef(0),x=useRef(new Motion.Value(0)).current;
 const reset=()=>Motion.spring(x,{toValue:0,useNativeDriver:false}).start();
 const swipe=PanResponder.create({
  onMoveShouldSetPanResponder:(_,g)=>g.dx>10&&Math.abs(g.dy)<g.dx/2,
  onPanResponderMove:(_,g)=>x.setValue(Math.max(0,Math.min(g.dx,62))),
  onPanResponderRelease:(_,g)=>{reset();if(g.dx>40)reply()},
  onPanResponderTerminate:reset,
 });
 const sticker=item.bar_kind?.startsWith("sticker-")?Number(item.bar_kind.slice(8)):-1;
 const time=new Date(item.created_at).toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'});
 return <Motion.View {...swipe.panHandlers} style={{transform:[{translateX:x}],flexDirection:mine?'row-reverse':'row',alignItems:'flex-end',gap:7}}>
   {!mine&&grouped?<View style={{width:41}}/>:!mine&&<Pressable accessibilityRole="button" accessibilityLabel={'Profilo di '+item.nickname} hitSlop={4} onPress={showCard} style={{padding:2,borderWidth:1.5,borderColor:owner||champion?'#FFD18C':'#9A384C',borderRadius:24}}>
    <Avatar size={34} value={person?.avatar||['🐶','⚽','🔥'][item.author_id.charCodeAt(item.author_id.length-1)%3]}/></Pressable>}
   <Pressable accessibilityRole="button" accessibilityLabel={'Messaggio di '+item.nickname+(owner?' · Proprietario · Super admin':'')+' · '+item.message} accessibilityHint="Tieni premuto per le azioni" style={{...(playing?{width:254}:{}),maxWidth:mine?"88%":"82%",flexShrink:1}}
    onLongPress={menu} onPress={()=>{const now=Date.now();if(now-last.current<320){react('🔥');last.current=0}else last.current=now}}>
    <LinearGradient colors={mine?['#D61C43','#941330']:['#2B242E','#201D25']} start={{x:0,y:0}} end={{x:1,y:1}} style={[c.bubble,mine?c.own:c.other,(mentioned||item.bar_kind==='gift')&&{borderColor:'#FFD180'},selected&&{borderColor:'#FFE7AB',borderWidth:2,shadowColor:'#FFB446',shadowOpacity:.5,shadowRadius:8}]}>
      {!grouped&&<View style={[s.row,{flexWrap:'wrap',gap:5}]}>
       <Text onPress={showCard} accessibilityRole="button" style={{fontWeight:'900',color:mine?'white':'#FFD495',flexShrink:1}}>{champion?'👑 ':''}{mine?'Tu':item.nickname}</Text>
       <Text style={c.badge}>{item.badge}</Text>
       {(owner||!!person)&&<Text style={c.small}>Lv {grade(person?.xp??0,owner).level}</Text>}
       {!!item.arena_badge&&<Text style={a.gold}>★ {item.arena_badge}</Text>}
      </View>}
      {!grouped&&owner&&<OwnerBadge/>}
      {!!item.reply_id&&<Pressable disabled={!parent} accessibilityLabel="Vai al messaggio originale" accessibilityRole="button" onPress={()=>parent&&onJump(parent.id)} style={c.quote}><Text numberOfLines={2} style={a.sub}>{parent?parent.nickname+'  ·  '+parent.message:'Messaggio non disponibile'}</Text></Pressable>}
      {stickers[sticker]?<Sticker i={sticker}/>:item.bar_kind==='voice'&&playing?<Voice key={item.id} id={item.id} busy={false} send={async()=>{}}/>:item.bar_kind==='voice'?
      <Pressable onPress={listen} style={[s.row,{paddingVertical:8}]} accessibilityRole="button" accessibilityLabel="Ascolta vocale"><Play color="#FFE2A3" size={18}/><Text style={s.label}>{item.message}</Text></Pressable>:
      <ReadingText style={[c.message,item.bar_kind==='gift'&&{color:'#FFE09E',fontWeight:'900'}]}>{item.message}</ReadingText>}
      <View style={[s.row,{justifyContent:'flex-end',gap:7,flexWrap:'wrap'}]}>
       {Object.entries(item.reactions??{}).map(([v,n])=><Pressable key={v} onPress={()=>react(v)} hitSlop={4}><Text style={c.badge}>{v} {n}</Text></Pressable>)}
       {saved&&<Bookmark color="#FFE0A1" fill="#FFE0A1" size={13}/>}
       <Text style={c.small}>{time}</Text>
       <Pressable accessibilityLabel={'Azioni messaggio di '+item.nickname} accessibilityRole="button" onPress={menu} hitSlop={7}><Ellipsis color="#F6DCE5" size={17}/></Pressable>
      </View>
    </LinearGradient>
   </Pressable>
 </Motion.View>
}
function barDate(iso:string){
 const date=new Date(iso);
 return date.toDateString()===new Date().toDateString()?'Oggi':date.toLocaleDateString('it-IT',{weekday:'short',day:'numeric',month:'long'});
}
function eventRows(game:Match):ChatMessage[]{
 return matchIncidents(game).map((e,i)=>{
   const minute=(e.minute??0)+(e.added??0);
   const at=Date.parse(game.kickoff)+(minute+(e.minute&&e.minute>45?15:0))*60000;
   return {id:'event-'+game.id+i,author_id:'stadium',nickname:'San Francesco',badge:'Curva Sud',created_at:new Date(Math.min(Date.now(),at)).toISOString(),
    message:(e.minute?e.minute+(e.added?'+'+e.added:'')+'′  ':'')+({goal:'⚽ GOL',sub:'↔ Cambio',yellow:'🟨 Ammonizione',red:'🟥 Espulsione'}[e.kind])+(e.side?' '+game[e.side]:'')+' · '+e.player+(e.out?' per '+e.out:'')};
 })
}

export default function Chat() {
  const desktop=useDesktop();
  const {width}=useWindowDimensions(),small=width<370;
  const [profile,setProfile]=useState<Profile|null>(null);
  const [editing,edit]=useState(false);
  const [draft,setDraft]=useState('');
  const [deleting,setDeleting]=useState<string>();
  const [flag,setFlag]=useState<string>();
  const chat=useChat(profile);
  const postRules=usePublicationRules();
  const role=useBarRole(chat.me);
  const {info,change,error}=useFan(),{typing,signal,active,online}=useBar(),{data}=useClub();
  const [roster,people]=useState<Record<string,Person>>({}),[action,menu]=useState<ChatMessage>(),[reply,quote]=useState<ChatMessage>();
  const [settings,options]=useState(false),[hidden,ignore]=useState<Record<string,string>>({});
  const input=useRef<TextInput>(null),[now,tick]=useState(Date.now);
  const mute=Date.parse(info?.muted_until??'')>now;
  const game=data.matches.find(g=>g.status==='live');
  const ignored=info?.ignored??hidden;
  const {board,offset,refresh,failed}=useBoard(chat.me);
  const [panel,setPanel]=useState<BarWindow>(),[collapsed,fold]=useState(''),[picking,select]=useState(false);
  const [clock,updateClock]=useState(Date.now);
  const stamp=clock+offset;
  const survey=board?.poll;
  const pin=board?.pin;
  const fixed=pin&&(!pin.game||pin.game===game?.id)&&!ignored[pin.author]&&(!pin.until||Date.parse(pin.until)>stamp)?pin:null;
  const showPoll=!!survey&&Date.parse(survey.ends)>stamp;
  const paused=!!board?.ban&&Date.parse(board.ban)>stamp;
  const foldId=(fixed?.id??'')+(showPoll?survey?.id:'');
  useVisibleEffect(useCallback(()=>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    const ends=Date.parse(survey?.ends??'');
    const deadlines=[Date.parse(pin?.until??''),ends,Date.parse(board?.ban??'')];
    function check(){
      const time=Date.now();
      updateClock(time);
      const remaining=ends-time-offset;
      const delay=nextBoundary(time+offset,deadlines);
      if(delay!==null)timer=setTimeout(check,survey?.game&&remaining>0?Math.min(delay,remaining%1000||1000):delay);
    }
    check();
    return ()=>clearTimeout(timer);
  },[pin?.until,survey?.ends,survey?.game,board?.ban,offset]));
  function launch(page:Panel,message?:ChatMessage){
    Keyboard.dismiss();menu(undefined);
    const open=()=>setPanel({page,message,target:message?.author_id});
    if(page==='gift'){
      void postRules.check(async()=>open());
    }else open();
  }
  useEffect(()=>{
    if(!chat.notice)return;
    const timeout=setTimeout(()=>chat.setNotice(''),5500);
    return ()=>clearTimeout(timeout);
  },[chat.notice,chat.setNotice]);
  useEffect(()=>{setPanel(undefined);menu(undefined);setDraft('');quote(undefined)},[chat.me]);
  const rows=chat.rows.filter(m=>!ignored[m.author_id]);
  useEffect(()=>{
    if(panel?.message&&!rows.some(m=>m.id===panel.message?.id))setPanel(undefined);
  },[panel,rows]);
  const feed=game?[...rows,...eventRows(game)].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)):rows;
  const writer=rows.find(m=>m.author_id!==chat.me&&typing.includes(m.author_id));
  const writing=typing.some(id=>id!==chat.me&&!ignored[id]);
  const recent=rows[0]?.created_at,authors=[...new Set(rows.map(m=>m.author_id))].sort().join();
  const list=useRef<FlatList<ChatMessage>>(null);
  const [finder,find]=useState(false),[playing,listenTo]=useState(''),[highlight,mark]=useState('');
  const [above,scrolled]=useState(false),[seen,readTo]=useState('');
  const [lastRead,setLastRead]=useState<{me:string;at:string}>();
  const {stars,toggle}=useBookmarks(chat.me,chat.setNotice);
  const {message}=useLocalSearchParams<{message?:string}>();
  const currentFeed=useRef(feed);
  currentFeed.current=feed;
  const jumpRequest=useRef(''),attempts=useRef(0),toJump=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const pulse=barPulse(rows,now);
  const suggest=suggestions(rows,draft,chat.me);
  const unread=lastRead?.me===chat.me&&lastRead.at?rows.filter(m=>m.author_id!==chat.me&&m.created_at>lastRead.at):[];
  const firstUnread=unread[unread.length-1]?.id;
  const incoming=above&&seen?rows.filter(m=>m.author_id!==chat.me&&m.created_at>seen).length:0;
  function showFinder(){
    Keyboard.dismiss();listenTo('');find(true);
  }
  function centerMessage(id:string,animated:boolean){
    const index=currentFeed.current.findIndex(m=>m.id===id);
    if(index>=0)list.current?.scrollToIndex({index,animated,viewPosition:.5});
  }
  function jump(id:string){
    const index=feed.findIndex(m=>m.id===id);
    if(index<0){chat.setNotice('Messaggio non più visibile nel Bar.');return}
    Keyboard.dismiss();
    mark(id);attempts.current=0;
    clearTimeout(toJump.current);
    toJump.current=setTimeout(()=>centerMessage(id,true),200);
  }
  function latest(){
    clearTimeout(toJump.current);
    list.current?.scrollToOffset({offset:0,animated:true});
    scrolled(false);
  }
  useEffect(()=>{
    if(!highlight)return;
    const t=setTimeout(()=>mark(''),3000);
    return ()=>clearTimeout(t);
  },[highlight]);
  useEffect(()=>()=>clearTimeout(toJump.current),[]);
  useEffect(()=>{
    if(!message){jumpRequest.current='';return}
    if(message===jumpRequest.current||!chat.me||editing)return;
    if(!rows.some(m=>m.id===message)){
      if(chat.status!=='ready')return;
      const timer=setTimeout(()=>{
        jumpRequest.current=message;chat.setNotice('Messaggio non più visibile nel Bar.');
        router.setParams({message:undefined});
      },1800);
      return ()=>clearTimeout(timer);
    }
    jumpRequest.current=message;
    jump(message);router.setParams({message:undefined});
  },[message,chat.me,chat.status,chat.rows,editing,ignored]);
  useEffect(()=>{if(!active||panel||action||settings||editing)listenTo('')},[active,panel,action,settings,editing]);
  useFocusEffect(useCallback(()=>()=>listenTo(''),[]));
  useEffect(()=>{
    let live=true;
    if(chat.me)void AsyncStorage.getItem('bar.read.'+chat.me).then(at=>{
      if(live)setLastRead({me:chat.me,at:at??''});
    }).catch(()=>{if(live)setLastRead({me:chat.me,at:''})});
    return ()=>{live=false};
  },[chat.me]);
  useEffect(()=>{if(!above&&recent)readTo(recent)},[recent,above]);
  useVisibleEffect(useCallback(()=>{
    tick(Date.now());
    const timer=setInterval(()=>tick(Date.now()),15000);return ()=>clearInterval(timer);
  },[]));
  useFocusEffect(useCallback(()=>{
   if(active&&!above&&chat.me&&lastRead?.me===chat.me&&recent)void AsyncStorage.setItem('bar.read.'+chat.me,recent).catch(()=>{});
  },[active,chat.me,recent,lastRead,above]));
  useEffect(()=>{
    if(!supabase||!authors)return;
    let alive=true;
    const ids=authors.split(',').filter(id=>!roster[id]||id===chat.me);
    if(ids.length)void supporter<Record<string,Person>>('roster',{ids}).then(v=>{if(alive)people(old=>({...old,...v}))}).catch(()=>{});
    return ()=>{alive=false};
  },[authors,info?.avatar,chat.me]);

  useEffect(()=>{if(reply&&!rows.some(m=>m.id===reply.id))quote(undefined)},[reply,rows]);
  useEffect(()=>{if(action&&!rows.some(m=>m.id===action.id))menu(undefined)},[action,rows]);
  function respond(m:ChatMessage){quote(m);menu(undefined);setTimeout(()=>input.current?.focus(),140)}
  function doBlock(m:ChatMessage){
    if(supabase)void change('block',{other:m.author_id});
    else ignore(old=>({...old,[m.author_id]:m.nickname}));
  }
  function doMute(hours:number){
    void change('mute',{hours}).then(v=>{if(v)chat.setNotice(hours?'Avvisi del Bar silenziati.':'Silenziamento rimosso. Controlla le preferenze delle notifiche.')});
    options(false)
  }
  const own=action?.author_id===chat.me;
  const [rival,selectRival]=useState<ChatMessage>();
  const [inviting,setInviting]=useState(false);
  async function invite(){
    if(!rival||inviting)return;
    setInviting(true);
    try{
      const current=await arena('state');
      await arena('challenge',{day:current.day,target:rival.author_id});
      chat.setNotice('Sfida inviata a '+rival.nickname+'. Apri Arena → Rigori → Sfide.');
    }catch(error){chat.setNotice(error instanceof Error?error.message:'Sfida non inviata. Riprova.')}
    finally{setInviting(false);selectRival(undefined)}
  }
  useFocusEffect(useCallback(()=>{setChatFocused(true);return ()=>setChatFocused(false)},[]));
  const {bottom}=useSafeAreaInsets();
  useEffect(()=>{
    let active=true;
    async function read() {
      let value:Profile|null=asProfile(info);
      if(supabase&&!info&&!error){setProfile(null);return}
      if(!supabase)try {value=asProfile(JSON.parse(await AsyncStorage.getItem(profileKey)??'null'))} catch {}
      if(active){setProfile(value);edit(!value)}
    }
    void read();
    return ()=>{active=false};
  },[info?.player,info?.nickname,info?.badge,info?.nickname_required,!!error]);
  async function send() {
    if(await chat.send(draft,reply?.id)){latest();quote(undefined);setDraft(current=>current===draft?'':current)}
  }
  const disabled=paused||!profile || !chat.me || !draft.trim() || !!chat.remaining || chat.busy;
  return <LinearGradient style={s.flex} colors={gradients.stadium}>
    <SafeAreaView style={s.flex} edges={['top','left','right']}>
      <Image source={require('../assets/matchday/san-francesco-sera.jpg')} style={{position:'absolute',top:0,left:0,width:'100%',height:'100%',opacity:.36}}/>
      <LinearGradient pointerEvents="none" style={StyleSheet.absoluteFill} colors={game?['#25040FC9','#14091244','#110D13C2']:['#1A0A14DA','#100C1566','#0B0B11CF']}/>
      <View style={[s.flex,desktop&&{width:'100%',maxWidth:desktopWidth,alignSelf:'center',padding:24,flexDirection:'row',gap:24}]}>
      <KeyboardFrame style={[c.page,desktop&&{maxWidth:undefined,flex:1.78,alignSelf:'stretch',borderWidth:1,borderColor:'#FFFFFF24',borderRadius:22,overflow:'hidden',backgroundColor:'#100A10A8'}]} safe={bottom}>
       <View style={{flex:1,minHeight:0,overflow:'hidden'}}>
        <LinearGradient colors={['#391021','#1A111C','#160F17']} start={{x:0,y:0}} end={{x:1,y:1}} style={[c.header,small&&{paddingHorizontal:5,gap:2}]}>
          <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Torna a Live" style={c.icon}><ChevronLeft color="white"/></Pressable>
          <View style={s.flex}>
            <Text style={[c.title,small&&{fontSize:width<340?16:18}]} adjustsFontSizeToFit numberOfLines={1} accessibilityRole="header">Bar del Molosso</Text>
            <View style={[s.row,{gap:6}]}>
              <Online/>
              {!small&&pulse.percent>0&&<Text numberOfLines={1} style={{color:'#FFBD88',fontWeight:'800',fontSize:10,flexShrink:1}}>· {pulse.label}</Text>}
            </View>
          </View>
          <Pressable onPress={showFinder} accessibilityRole="button" accessibilityLabel="Cerca nel Bar" style={c.icon}><Search color="#FFF4F6" size={19}/></Pressable>
          <Pressable onPress={()=>{Keyboard.dismiss();options(true)}} accessibilityRole="button" accessibilityLabel="Avvisi del Bar" style={c.icon}>{mute?<BellOff color="#FFD68E" size={19}/>:<Bell color="#FFD68E" size={19}/>}</Pressable>
          <Pressable onPress={()=>{Keyboard.dismiss();edit(true)}} accessibilityRole="button" accessibilityLabel="Modifica profilo" style={c.icon}><Pencil color="white" size={18}/></Pressable>
        </LinearGradient>
        <View accessibilityLabel={'Atmosfera del Bar, '+pulse.label} style={{height:3,backgroundColor:'#43202C'}}>
          <LinearGradient colors={['#BF1036','#FF3A4F','#FFC773']} start={{x:0,y:0}} end={{x:1,y:0}} style={{width:pulse.percent+'%' as `${number}%`,height:3}}/>
        </View>
        {!supabase ? <Text style={c.demo}>Anteprima offline · I messaggi di prova restano qui.</Text> :
          chat.status==='retry' ? <Pressable accessibilityRole="button" onPress={chat.reconnect}><Text style={c.demo}>Connessione interrotta. Tocca per riconnetterti.</Text></Pressable> :
          chat.status==='loading' && <Text style={c.demo}>Connessione al Bar…</Text>}
        {!picking&&game&&<Pressable onPress={()=>router.push({pathname:'/partita',params:{id:game.id}})} accessibilityLabel={'Partita '+game.home+' '+game.home_score+' a '+game.away_score+' '+game.away} accessibilityRole="button">
          <LinearGradient colors={['#461327','#9F1233','#481123']} start={{x:0,y:0}} end={{x:1,y:0}} style={[s.row,{paddingHorizontal:small?6:14,paddingVertical:7,gap:7}]}>
           <Text numberOfLines={1} adjustsFontSizeToFit style={[s.flex,c.team,{textAlign:'right'}]}>{game.home}</Text>
           <TeamBadge name={game.home} size={small?24:29}/>
           <View style={{alignItems:'center',minWidth:62,maxWidth:'31%'}}>
             <Text style={c.score}>{game.home_score} – {game.away_score}</Text>
             <MatchClock game={game} style={[a.gold,{fontSize:11}]}/>
           </View>
           <TeamBadge name={game.away} size={small?24:29}/>
           <Text numberOfLines={1} adjustsFontSizeToFit style={[s.flex,c.team]}>{game.away}</Text>
          </LinearGradient>
        </Pressable>}
        {!picking&&(fixed||showPoll)&&<View style={[s.row,{paddingHorizontal:10,gap:5,backgroundColor:'#2C1D22',minHeight:40}]}>
          {fixed&&<Pressable accessibilityRole="button" accessibilityLabel="Messaggio fissato" onPress={()=>launch('pinned')} style={[s.row,s.flex,{gap:6,minHeight:42}]}>
            <Pin size={16} color="#FFCE80"/><Text numberOfLines={1} style={[a.gold,s.flex]}>{foldId===collapsed?'Fissato':(fixed.official?'Annuncio · ':fixed.name+' · ')+fixed.text}</Text>
          </Pressable>}
          {showPoll&&survey&&<Pressable accessibilityRole="button" accessibilityLabel="Apri sondaggio" onPress={()=>launch('poll')} style={[s.row,!fixed&&s.flex,{gap:5,minHeight:42,maxWidth:fixed?'45%':'90%'}]}>
            <ChartNoAxesColumn size={17} color="#FF98AA"/><Text numberOfLines={1} style={[a.gold,{flexShrink:1,color:'#FFB6C7'}]}>{survey.game?'Lampo '+Math.max(0,Math.ceil((Date.parse(survey.ends)-stamp)/1000))+'s':fixed?'Sondaggio':survey.question}</Text>
          </Pressable>}
          {!!fixed&&<Pressable accessibilityLabel="Riduci o espandi il messaggio fissato" onPress={()=>fold(foldId===collapsed?'':foldId)} style={{padding:10}}>{foldId===collapsed?<ChevronDown size={16} color="white"/>:<ChevronUp size={16} color="white"/>}</Pressable>}
        </View>}
        <View style={{flex:1,minHeight:0}}>
        <FlatList ref={list} data={feed} onScroll={e=>scrolled(e.nativeEvent.contentOffset.y>140)} scrollEventThrottle={100}
          onScrollToIndexFailed={({index,averageItemLength})=>{
            const target=feed[index]?.id;
            if(!target||attempts.current++>=4)return;
            list.current?.scrollToOffset({offset:averageItemLength*index,animated:false});
            toJump.current=setTimeout(()=>centerMessage(target,false),135);
          }} keyExtractor={item=>item.id} inverted style={s.flex}
          contentContainerStyle={c.list} keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS==='ios'?'interactive':'on-drag'}
          renderItem={({item,index})=><View style={{gap:8}}>
            {(!feed[index+1]||barDate(item.created_at)!==barDate(feed[index+1]!.created_at))&&<Text style={c.day}>{barDate(item.created_at)}</Text>}
            {item.id===firstUnread&&<Text style={[c.day,{color:'#FFCE88'}]}>Nuovi messaggi</Text>}
            {item.author_id==='stadium'?<><Text style={[c.day,a.gold]}>{item.message}</Text>
             {game&&item.message.includes('GOL Nocerina')&&item.id===feed.find(e=>e.author_id==='stadium'&&e.message.includes('GOL Nocerina'))?.id&&<CurvaHeat id={game.id} compact/>}</>:
              <Bubble item={item} playing={playing===item.id} saved={stars.includes(item.id)} selected={highlight===item.id} onJump={jump}
               grouped={item.id!==firstUnread&&feed[index+1]?.author_id===item.author_id&&feed[index+1]?.nickname===item.nickname&&feed[index+1]?.badge===item.badge&&barDate(item.created_at)===barDate(feed[index+1]!.created_at)&&Date.parse(item.created_at)-Date.parse(feed[index+1]!.created_at)<90000} owner={role?.owner===item.author_id} mine={item.author_id===chat.me} parent={rows.find(m=>m.id===item.reply_id)}
               champion={board?.winner?.id===item.author_id} showCard={()=>launch('card',item)} listen={()=>listenTo(item.id)}
               person={roster[item.author_id]} reply={()=>respond(item)} menu={()=>{Keyboard.dismiss();setDeleting(undefined);menu(item)}}
               mentioned={!!profile&&item.message.includes('@'+profile.nickname)}
               react={emoji=>void chat.react(item,emoji)}/>}
          </View>}/>
        {above&&<Pressable onPress={latest} accessibilityRole="button" accessibilityLabel="Ultimi messaggi" style={c.latest}>
          {!!incoming&&<Text style={a.gold}>{incoming}</Text>}<ArrowDown size={20} color="white"/>
        </Pressable>}
        </View>
        {!draft && !chat.notice && !rows.length && chat.status==='ready' && <Text style={c.demo}>Scrivi il primo messaggio ai tifosi.</Text>}
        {!!chat.notice && <Pressable accessibilityRole="button" onPress={()=>chat.setNotice('')}>
          <Text accessibilityLiveRegion="polite" style={c.demo}>{chat.notice}</Text>
        </Pressable>}
        {!!error&&<Text style={c.demo}>{error}</Text>}
        {writing&&<Text style={c.day}>{writer?.nickname??'Un tifoso'} sta scrivendo…</Text>}
       </View>
        {!!suggest.length&&<ScrollView horizontal keyboardShouldPersistTaps="always" style={{maxHeight:46,flexGrow:0,backgroundColor:'#1E1620'}} contentContainerStyle={{paddingHorizontal:8,gap:6}}>
          {suggest.map(m=><Pressable key={m.author_id} accessibilityRole="button" onPress={()=>{setDraft(v=>(v.slice(0,v.lastIndexOf('@'))+'@'+m.nickname+' ').slice(0,500));input.current?.focus()}} style={{justifyContent:'center',paddingHorizontal:12,height:44}}><Text style={a.gold}>@{m.nickname}</Text></Pressable>)}
        </ScrollView>}
        {reply&&<View style={[s.row,c.quote]}><Text numberOfLines={1} style={[s.flex,a.gold]}>{reply.nickname} · {reply.message}</Text>
          <Pressable hitSlop={10} accessibilityLabel="Annulla risposta" onPress={()=>quote(undefined)}><X color="white" size={19}/></Pressable></View>}
        <View style={c.composer}>
          <Pressable style={[c.icon,{height:46,backgroundColor:'#3F222D',marginBottom:1}]} accessibilityLabel="Apri il bancone del Bar" accessibilityRole="button" onPress={()=>launch('home')}><Plus color="#FFD49B" size={23}/></Pressable>
          <TextInput onFocus={()=>select(true)} onBlur={()=>select(false)} editable={!paused} ref={input} accessibilityLabel="Messaggio" value={draft} onChangeText={text=>{if(text.trim())signal();setDraft(text);chat.setNotice('')}}
            maxLength={500} multiline scrollEnabled submitBehavior="newline" style={[c.input,small&&{maxHeight:88}]}
            numberOfLines={Platform.OS==='web'?Math.min(4,draft.split('\n').length):undefined}
            placeholder={paused?'Scrittura sospesa':board?.slow?'Modalità lenta · 15 s':'Scrivi un messaggio…'} placeholderTextColor="#C7BDC1"/>
          {!draft.trim()&&Platform.OS!=='web'?<Pressable accessibilityRole="button" accessibilityLabel="Registra vocale" disabled={paused} style={c.send} onPress={()=>launch('voice')}><Mic color="white" size={22}/></Pressable>:<Pressable accessibilityRole="button" accessibilityLabel="Invia messaggio" style={[c.send,disabled && {backgroundColor:'#65303A'}]}
            disabled={disabled} onPress={()=>void postRules.check(send)}>
            {chat.remaining ? <Text style={s.label}>{chat.remaining}s</Text> : <Send color="white" size={20}/>}
          </Pressable>}
        </View>
      </KeyboardFrame>
      {desktop&&<View style={{flex:1,minWidth:0}}><ScrollView style={{flex:1}} contentContainerStyle={{gap:16}}>
        <Rankings/><StatsLink/>
      </ScrollView></View>}
      </View>
    </SafeAreaView>
    {finder&&<Finder rows={rows} pulse={pulse} stars={stars} jump={jump} close={()=>find(false)}/>}
    {panel&&<Extras key={[chat.me,panel.page,panel.target,panel.message?.id].join(':')} initial={panel} board={board} offset={offset} admin={!!role?.can_manage} owner={role?.owner} online={online} me={chat.me}
      error={failed} refresh={refresh} game={game?.id} close={()=>setPanel(undefined)} toast={chat.setNotice} remove={chat.hide}
      challenge={m=>selectRival(m)} settings={()=>options(true)}
      insert={v=>{setDraft(t=>(t+' '+v).trimStart().slice(0,500));setTimeout(()=>input.current?.focus(),180)}}/>}
    {postRules.dialog}
    {action&&<Modal transparent visible animationType="fade" onRequestClose={()=>menu(undefined)}>
      <ScrollView style={c.shade} contentContainerStyle={c.center}>
        <View style={c.box}>
        <Text style={a.gold} numberOfLines={2}>{action.nickname} · {action.message}</Text>
        {role?.can_manage&&deleting===action.id?<DeleteMessage key={action.id} id={action.id}
          onCancel={()=>setDeleting(undefined)}
          onDone={removed=>{
            chat.hide(action.id);
            chat.setNotice(removed?'Messaggio eliminato per tutti.':'Il messaggio era già stato eliminato.');
            menu(current=>current?.id===action.id?undefined:current);
          }}/> : <>
        <View style={{flexDirection:'row',justifyContent:'space-between',flexWrap:'wrap'}}>{emojis.map(v=><Pressable key={v} accessibilityLabel={'Reagisci '+v} onPress={()=>{void chat.react(action,v);menu(undefined)}} style={{paddingVertical:8,paddingHorizontal:3}}><Text style={{fontSize:24}}>{v}</Text></Pressable>)}</View>
        <View style={s.row}>
        <View style={s.flex}><Action onPress={()=>respond(action)}>Rispondi</Action></View>
        <View style={s.flex}><Action secondary onPress={()=>launch('card',action)}>Profilo</Action></View></View>
        <Action secondary onPress={()=>{menu(undefined);void toggle(action.id)}}>{stars.includes(action.id)?'Rimuovi dai preferiti':'Salva nei preferiti'}</Action>
        {role?.can_manage&&<Action secondary onPress={()=>launch('pin',action)}>{fixed?.id===action.id?'Gestisci messaggio fissato':'Fissa messaggio'}</Action>}
        {!own&&<>
        <Action secondary onPress={()=>{setDraft(v=>(v+' @'+action.nickname+' ').trimStart().slice(0,500));menu(undefined);setTimeout(()=>input.current?.focus(),150)}}>{'Menziona @'+action.nickname}</Action>
        {!!supabase&&<View style={s.row}><View style={s.flex}><Action secondary onPress={()=>launch('gift',action)}>Offri al Bar</Action></View><View style={s.flex}><Action secondary onPress={()=>{menu(undefined);selectRival(action)}}>Sfida ai rigori</Action></View></View>}
        <Action secondary disabled={chat.reported.has(action.id)} onPress={()=>{menu(undefined);setFlag(action.id)}}>{chat.reported.has(action.id)?'Segnalato':'Segnala messaggio'}</Action>
        <ReportLink kind="utente" subject={action.nickname+' · messaggio '+action.id}/>
        <Action secondary onPress={()=>{doBlock(action);menu(undefined)}}>{'Blocca '+action.nickname}</Action></>}
        {role?.can_manage&&<Pressable accessibilityRole="button" onPress={()=>setDeleting(action.id)}
          style={[s.row,{minHeight:46,justifyContent:'center',borderRadius:14,backgroundColor:'#39151E'}]}>
          <Trash2 color="#FF8396" size={18}/><Text style={[s.label,{color:'#FF9BAA'}]}>Elimina messaggio</Text>
        </Pressable>}
        <Pressable style={c.cancel} onPress={()=>menu(undefined)}><Text style={a.sub}>Chiudi</Text></Pressable>
        </>}
        </View>
      </ScrollView>
    </Modal>}
    {settings&&<Modal transparent visible animationType="fade" onRequestClose={()=>options(false)}>
      <KeyboardFrame dialog style={c.shade}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={c.center}>
       <View style={c.box}>
        {role?.can_manage&&<BarAdmin onCleared={chat.reconnect}/>}
        <Text style={a.heading}>Avvisi del Bar</Text>
        {supabase?<>{mute&&<Text style={a.gold}>{info?.muted_until?.startsWith('9999')?'Silenziati':'Silenziati fino alle '+new Date(info?.muted_until??'').toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'})}</Text>}
        {[1,8,-1,...(mute?[0]:[])].map(h=><Action key={h} onPress={()=>doMute(h)} secondary={!!h}>{h===0?'Rimuovi silenzioso':h===-1?'Silenzia sempre':h===8?'Silenzia per 8 ore':'Silenzia per 1 ora'}</Action>)}</>:<Text style={a.sub}>Avvisi disponibili online</Text>}
        <Action secondary onPress={()=>{options(false);router.push('/impostazioni')}}>Impostazioni e notifiche</Action>
        {Object.entries(ignored).map(([id,n])=><Action key={id} secondary onPress={()=>{if(supabase)void change('unblock',{other:id});else ignore(v=>Object.fromEntries(Object.entries(v).filter(([k])=>k!==id)))}}>{'Sblocca '+n}</Action>)}
        <Action onPress={()=>options(false)}>Chiudi</Action>
       </View>
      </ScrollView>
      </KeyboardFrame>
    </Modal>}
    {editing && <Nickname key={info?.player??'local'} profile={profile} close={()=>profile?edit(false):back()} save={next=>{setProfile(next);edit(false)}}/>}
    {rival&&<Modal visible transparent animationType="fade" onRequestClose={()=>{if(!inviting)selectRival(undefined)}}>
      <View style={[c.shade,c.center]}>
        <View style={[s.card,c.box]}>
          <Text style={s.title}>Sfidi {rival.nickname} ai rigori?</Text>
          <Text style={s.body}>Un turno in porta, uno al tiro. Apri Arena → Rigori → Sfide e gioca entro mezzanotte.</Text>
          <Pressable disabled={inviting} onPress={invite} accessibilityRole="button" style={surfaces.action}><Text style={s.label}>{inviting?'Invio…':'Invia sfida'}</Text></Pressable>
          <Pressable disabled={inviting} onPress={()=>selectRival(undefined)} accessibilityRole="button" style={{padding:12}}><Text style={s.label}>Annulla</Text></Pressable>
        </View>
      </View>
    </Modal>}
    {!!flag && <Modal visible transparent animationType="fade" onRequestClose={()=>setFlag(undefined)}>
      <View style={[c.shade,c.center]}>
        <View style={[s.card,c.box]}>
          <Text style={s.title}>Segnala messaggio</Text>
          <Text style={s.body}>{supabase?'Dopo tre segnalazioni di tifosi diversi, il messaggio viene nascosto a tutti.':'Sei in anteprima. La prova non invierà segnalazioni.'}</Text>
          <Pressable accessibilityRole="button" onPress={()=>{void chat.report(flag);setFlag(undefined)}} style={surfaces.action}>
            <Text style={s.label}>Conferma segnalazione</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={c.cancel} onPress={()=>setFlag(undefined)}><Text style={s.label}>Annulla</Text></Pressable>
        </View>
      </View>
    </Modal>}
  </LinearGradient>;
}

const c=StyleSheet.create({
  page:{flex:1,width:'100%',maxWidth:620,alignSelf:'center'},
  team:{color:'#FFF6F4',fontWeight:'800',fontSize:14},
  score:{color:'white',fontWeight:'900',fontSize:20,fontVariant:['tabular-nums']},
  latest:{position:'absolute',right:14,bottom:9,flexDirection:'row',borderRadius:24,minWidth:44,height:44,backgroundColor:'#4D1829',borderWidth:1,borderColor:'#EA5268',alignItems:'center',justifyContent:'center',gap:5,paddingHorizontal:10},
  header:{...s.row,paddingHorizontal:10,paddingVertical:9,gap:5},
  icon:{width:42,height:42,borderRadius:21,backgroundColor:'#FFFFFF12',alignItems:'center',justifyContent:'center'},
  title:{fontSize:20,fontWeight:'900',color:'white',letterSpacing:-0.6,marginBottom:4},
  demo:{color:'#FFE4AF',paddingHorizontal:15,paddingVertical:10,textAlign:'center',fontSize:13,backgroundColor:'#37201C'},
  list:{padding:12,gap:9},
  day:{textAlign:'center',alignSelf:'center',paddingHorizontal:13,paddingVertical:6,backgroundColor:'#170F17EC',borderRadius:13,color:'#E4D6E0',fontSize:12,fontWeight:'700'},
  quote:{backgroundColor:'#120F17BF',padding:10,borderLeftColor:'#FFCF7A',borderLeftWidth:3,borderRadius:6},
  bubble:{paddingHorizontal:13,paddingVertical:9,borderRadius:19,gap:5,borderWidth:1,borderColor:'#FFFFFF16'},
  own:{alignSelf:'flex-end',backgroundColor:'#D32F2F',borderBottomRightRadius:4},
  other:{alignSelf:'flex-start',backgroundColor:'#1E1E1E',borderBottomLeftRadius:4,borderWidth:1,borderColor:'#383237'},
  badge:{fontWeight:'700',fontSize:11,color:'#F8EDEE',paddingHorizontal:8,paddingVertical:4,backgroundColor:'#00000038',borderRadius:9},
  message:{fontSize:16,lineHeight:22,color:'white'},
  footer:{...s.row,justifyContent:'space-between',gap:12,flexWrap:'wrap',alignSelf:'stretch',marginTop:2},
  small:{fontSize:11,color:'#DBD2D5',fontWeight:'500'},
  composer:{...s.row,flexShrink:0,alignItems:'flex-end',gap:6,paddingHorizontal:9,paddingVertical:8,backgroundColor:'#161217',borderTopWidth:1,borderColor:'#3F3136'},
  input:{...s.flex,minWidth:0,fontSize:16,lineHeight:22,textAlignVertical:'top',color:'white',paddingHorizontal:15,paddingVertical:12,minHeight:48,maxHeight:112,borderRadius:23,backgroundColor:'#2B252A'},
  send:{width:48,height:48,borderRadius:24,justifyContent:'center',alignItems:'center',backgroundColor:colors.primary},
  shade:{flex:1,backgroundColor:'#050206D9'},
  center:{flexGrow:1,justifyContent:'center',alignItems:'center',padding:18},
  box:{width:'100%',maxWidth:420,borderRadius:20,borderWidth:1,borderColor:'#70404D',backgroundColor:'#21171D',gap:15,padding:20},
  name:{fontSize:17,color:'white',borderRadius:14,backgroundColor:'#110C10',padding:14,borderWidth:1,borderColor:'#644550'},
  sectors:{flexDirection:'row',flexWrap:'wrap',gap:8},
  sector:{flexBasis:'46%',flexGrow:1,alignItems:'center',justifyContent:'center',backgroundColor:'#30262B',borderWidth:1,borderColor:'#4D3841',borderRadius:14,minHeight:46},
  selected:{backgroundColor:'#3B2E1C',borderColor:'#E0B352'},
  cancel:{alignItems:'center',padding:8},
});
