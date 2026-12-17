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
import { FlatList, useWindowDimensions, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { setChatFocused } from '@/lib/notifications';
import { router, useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Bell, ChevronLeft, MessagesSquare, Pencil, Send, Trash2, X } from 'lucide-react-native';
import { Online } from '@/components/BarPresence';
import { s } from '@/components/Stadium';
import { colors, gradients, surfaces } from '@/constants/theme';
import { asProfile, profileKey, sectors, type Profile, type ChatMessage } from '@/lib/chat';
import { useChat } from '@/lib/useChat';
import { supabase } from '@/lib/supabase';

function back() {if(router.canGoBack()) router.back();else router.replace('/')}

function Nickname({profile,close,save}:{profile:Profile|null;close:()=>void;save:(p:Profile)=>void}) {
  const nicknameRules=usePublicationRules();
  const [name,setName]=useState(profile?.nickname??'');
  const [sector,setSector]=useState<Profile['badge']>(profile?.badge??sectors[0]);
  const [error,setError]=useState('');
  async function submit() {
    const next=asProfile({nickname:name,badge:sector});
    if(!next){setError('Scegli un nickname di 2–24 caratteri senza parole vietate. Inizia con una lettera o un numero.');return}
    try {
      await AsyncStorage.setItem(profileKey,JSON.stringify(next));
      save(next);
    } catch {setError('Non riesco a salvare il profilo su questo dispositivo.')}
  }
  return <Modal transparent visible animationType="fade" onRequestClose={close}>
    <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':'height'} style={c.shade}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={c.center}>
        <View style={[s.card,c.box]}>
          <View style={s.row}>
            <MessagesSquare color="#FF7187" size={23}/>
            <Text style={[s.title,s.flex,{fontSize:21}]}>Bar del Molosso</Text>
            <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Chiudi" hitSlop={12}><X color="white" size={21}/></Pressable>
          </View>
          <Text style={s.meta}>Nickname e settore saranno visibili agli altri tifosi.</Text>
          <TextInput value={name} onChangeText={value=>{setName(value);setError('')}} maxLength={24}
            accessibilityLabel="Nickname" placeholder="Il tuo nickname" placeholderTextColor="#C5B7BA"
            style={c.name} autoCorrect={false} returnKeyType="done" onSubmitEditing={()=>void nicknameRules.check(submit)}/>
          <Text style={s.label}>Settore preferito</Text>
          <View style={c.sectors}>
            {sectors.map(item=><Pressable accessibilityRole="radio" accessibilityState={{checked:sector===item}}
              onPress={()=>setSector(item)} key={item} style={[c.sector,sector===item && c.selected]}>
              <Text style={[s.label,sector===item && s.gold]}>{item}</Text>
            </Pressable>)}
          </View>
          {!!error && <Text accessibilityRole="alert" style={s.gold}>{error}</Text>}
          <Pressable style={surfaces.action} accessibilityRole="button" onPress={()=>void nicknameRules.check(submit)}>
            <Text style={s.label}>{profile?'Salva profilo':supabase?'Entra nel Bar':'Prova la chat offline'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
    {nicknameRules.dialog}
  </Modal>;
}

type Person={avatar?:string;xp:number};
const emojis=['🔴','⚫','🐶','🔥','😂','👏','😡'];
function Bubble({item,mine,owner,parent,person,reply,menu,react,mentioned,showCard,listen,champion}:{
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
   {!mine&&<Pressable accessibilityRole="button" accessibilityLabel={'Profilo di '+item.nickname} hitSlop={4} onPress={showCard} style={{padding:2,borderWidth:1.5,borderColor:owner||champion?'#FFD18C':'#9A384C',borderRadius:24}}>
    <Avatar size={34} value={person?.avatar||['🐶','⚽','🔥'][item.author_id.charCodeAt(item.author_id.length-1)%3]}/></Pressable>}
   <Pressable accessibilityRole="button" accessibilityLabel={'Messaggio di '+item.nickname+(owner?' · Proprietario · Super admin':'')+' · '+item.message} accessibilityHint="Tieni premuto per le azioni" style={{maxWidth:mine?"88%":"82%",flexShrink:1}}
    onLongPress={menu} onPress={()=>{const now=Date.now();if(now-last.current<320){react('🔥');last.current=0}else last.current=now}}>
    <LinearGradient colors={mine?['#D6193B','#92112C']:['#302932','#211D25']} start={{x:0,y:0}} end={{x:1,y:1}} style={[c.bubble,mine?c.own:c.other,mentioned&&{borderWidth:1,borderColor:'#FFD180'}]}>
      <View style={[s.row,{flexWrap:'wrap',gap:5}]}>
       <Text onPress={showCard} accessibilityRole="button" style={{fontWeight:'900',color:mine?'white':'#FFD495',flexShrink:1}}>{champion?'👑 ':''}{mine?'Tu':item.nickname}</Text>
       <Text style={c.badge}>{item.badge}</Text>
       {(owner||!!person)&&<Text style={c.small}>Lv {grade(person?.xp??0,owner).level}</Text>}
       {!!item.arena_badge&&<Text style={a.gold}>★ {item.arena_badge}</Text>}
      </View>
      {owner&&<OwnerBadge/>}
      {!!item.reply_id&&<View style={c.quote}><Text numberOfLines={2} style={a.sub}>{parent?parent.nickname+'  ·  '+parent.message:'Messaggio non disponibile'}</Text></View>}
      {stickers[sticker]?<Sticker i={sticker}/>:item.bar_kind==='voice'?
      <Pressable onPress={listen} style={[s.row,{paddingVertical:8}]} accessibilityRole="button" accessibilityLabel="Ascolta vocale"><Play color="#FFE2A3" size={18}/><Text style={s.label}>{item.message}</Text></Pressable>:
      <Text style={[c.message,item.bar_kind==='gift'&&{color:'#FFE09E',fontWeight:'900'}]}>{item.message}</Text>}
      <View style={[s.row,{justifyContent:'flex-end',gap:7,flexWrap:'wrap'}]}>
       {Object.entries(item.reactions??{}).map(([v,n])=><Pressable key={v} onPress={()=>react(v)} hitSlop={4}><Text style={c.badge}>{v} {n}</Text></Pressable>)}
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
  useEffect(()=>{
    if(!pin&&!survey&&!board?.ban)return;
    updateClock(Date.now());
    const timer=setInterval(()=>updateClock(Date.now()),showPoll&&survey?.game?1000:10000);
    return ()=>clearInterval(timer);
  },[pin,survey,board?.ban,showPoll]);
  function launch(page:Panel,message?:ChatMessage){
    Keyboard.dismiss();menu(undefined);
    const open=()=>setPanel({page,message});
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
  useEffect(()=>{
    if(!game&&!mute)return;
    const timer=setInterval(()=>tick(Date.now()),15000);return ()=>clearInterval(timer);
  },[game,mute]);
  useFocusEffect(useCallback(()=>{
   if(active&&chat.me&&recent)void AsyncStorage.setItem('bar.read.'+chat.me,recent).catch(()=>{});
  },[active,chat.me,recent]));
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
  const {height}=useReanimatedKeyboardAnimation();
  // Keyboard height is negative and already spans the bottom safe area.
  const keyboardSpace=useAnimatedStyle(()=>({
    paddingBottom:Math.max(bottom,-height.value),
  }),[bottom,height]);
  useEffect(()=>{
    let active=true;
    async function read() {
      let value:Profile|null=asProfile(info);
      try {value??=asProfile(JSON.parse(await AsyncStorage.getItem(profileKey)??'null'))} catch {}
      if(active){setProfile(value);edit(!value)}
    }
    void read();
    return ()=>{active=false};
  },[info?.nickname,info?.badge]);
  async function send() {
    if(await chat.send(draft,reply?.id)){quote(undefined);setDraft(current=>current===draft?'':current)}
  }
  const disabled=paused||!profile || !chat.me || !draft.trim() || !!chat.remaining || chat.busy;
  return <LinearGradient style={s.flex} colors={gradients.stadium}>
    <SafeAreaView style={s.flex} edges={['top','left','right']}>
      <Image source={require('../assets/matchday/san-francesco-sera.jpg')} style={{position:'absolute',top:0,left:0,width:'100%',height:'100%',opacity:.28}}/>
      <Animated.View style={[c.page,keyboardSpace]}>
        <View style={[c.header,small&&{paddingHorizontal:6,gap:4}]}>
          <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Torna a Live" style={c.icon}><ChevronLeft color="white"/></Pressable>
          <View style={s.flex}>
            <Text style={[c.title,small&&{fontSize:width<340?16:18}]} adjustsFontSizeToFit numberOfLines={1} accessibilityRole="header">Bar del Molosso</Text>
            <Online/>
          </View>
          <Pressable onPress={()=>{Keyboard.dismiss();options(true)}} accessibilityRole="button" accessibilityLabel="Avvisi del Bar" style={c.icon}>{mute?<BellOff color="#FFD68E" size={19}/>:<Bell color="#FFD68E" size={19}/>}</Pressable>
          <Pressable onPress={()=>{Keyboard.dismiss();edit(true)}} accessibilityRole="button" accessibilityLabel="Modifica profilo" style={c.icon}><Pencil color="white" size={18}/></Pressable>
        </View>
        {!supabase ? <Text style={c.demo}>Anteprima offline · I messaggi di prova restano qui.</Text> :
          chat.status==='retry' ? <Pressable accessibilityRole="button" onPress={chat.reconnect}><Text style={c.demo}>Connessione interrotta. Tocca per riconnetterti.</Text></Pressable> :
          chat.status==='loading' && <Text style={c.demo}>Connessione al Bar…</Text>}
        {game&&<Pressable onPress={()=>router.push({pathname:'/partita',params:{id:game.id}})} style={[s.row,{backgroundColor:'#7D1128',padding:small?7:12},small&&{flexDirection:'column',gap:2}]}>
          <MatchClock game={game} style={[a.gold,{fontSize:12}]}/>
          <Text numberOfLines={2} adjustsFontSizeToFit style={[!small&&s.flex,s.label,{textAlign:'center'}]}>{game.home}   {game.home_score} – {game.away_score}   {game.away}  ›</Text>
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
        <FlatList data={feed} keyExtractor={item=>item.id} inverted style={s.flex}
          contentContainerStyle={c.list} keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS==='ios'?'interactive':'on-drag'}
          renderItem={({item,index})=><View style={{gap:8}}>
            {(!feed[index+1]||barDate(item.created_at)!==barDate(feed[index+1]!.created_at))&&<Text style={c.day}>{barDate(item.created_at)}</Text>}
            {item.author_id==='stadium'?<><Text style={[c.day,a.gold]}>{item.message}</Text>
             {game&&item.message.includes('GOL Nocerina')&&item.id===feed.find(e=>e.author_id==='stadium'&&e.message.includes('GOL Nocerina'))?.id&&<CurvaHeat id={game.id} compact/>}</>:
              <Bubble item={item} owner={role?.owner===item.author_id} mine={item.author_id===chat.me} parent={rows.find(m=>m.id===item.reply_id)}
               champion={board?.winner?.id===item.author_id} showCard={()=>launch('card',item)} listen={()=>launch('listen',item)}
               person={roster[item.author_id]} reply={()=>respond(item)} menu={()=>{Keyboard.dismiss();setDeleting(undefined);menu(item)}}
               mentioned={!!profile&&item.message.includes('@'+profile.nickname)}
               react={emoji=>void chat.react(item,emoji)}/>}
          </View>}/>
        {!draft && !chat.notice && !rows.length && chat.status==='ready' && <Text style={c.demo}>Scrivi il primo messaggio ai tifosi.</Text>}
        {!!chat.notice && <Pressable accessibilityRole="button" onPress={()=>chat.setNotice('')}>
          <Text accessibilityLiveRegion="polite" style={c.demo}>{chat.notice}</Text>
        </Pressable>}
        {!!error&&<Text style={c.demo}>{error}</Text>}
        {writing&&<Text style={c.day}>{writer?.nickname??'Un tifoso'} sta scrivendo…</Text>}
        {reply&&<View style={[s.row,c.quote]}><Text numberOfLines={1} style={[s.flex,a.gold]}>{reply.nickname} · {reply.message}</Text>
          <Pressable hitSlop={10} accessibilityLabel="Annulla risposta" onPress={()=>quote(undefined)}><X color="white" size={19}/></Pressable></View>}
        <View style={c.composer}>
          <Pressable style={[c.icon,{height:46,backgroundColor:'#3F222D',marginBottom:1}]} accessibilityLabel="Apri il bancone del Bar" accessibilityRole="button" onPress={()=>launch('home')}><Plus color="#FFD49B" size={23}/></Pressable>
          <TextInput onFocus={()=>select(true)} onBlur={()=>select(false)} editable={!paused} ref={input} accessibilityLabel="Messaggio" value={draft} onChangeText={text=>{if(text.trim())signal();setDraft(text);chat.setNotice('')}}
            maxLength={500} multiline scrollEnabled submitBehavior="newline" style={c.input}
            numberOfLines={Platform.OS==='web'?Math.min(4,draft.split('\n').length):undefined}
            placeholder={paused?'Scrittura sospesa':board?.slow?'Modalità lenta · 15 s':'Scrivi un messaggio…'} placeholderTextColor="#C7BDC1"/>
          <Pressable accessibilityRole="button" accessibilityLabel="Invia messaggio" style={[c.send,disabled && {backgroundColor:'#65303A'}]}
            disabled={disabled} onPress={()=>void postRules.check(send)}>
            {chat.remaining ? <Text style={s.label}>{chat.remaining}s</Text> : <Send color="white" size={20}/>}
          </Pressable>
        </View>
      </Animated.View>
    </SafeAreaView>
    {panel&&<Extras initial={panel} board={board} offset={offset} admin={!!role?.can_manage} owner={role?.owner} online={online} me={chat.me}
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
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets style={c.shade} contentContainerStyle={c.center}>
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
    </Modal>}
    {editing && <Nickname profile={profile} close={()=>profile?edit(false):back()} save={next=>{setProfile(next);edit(false);void change("save",next)}}/>}
    {rival&&<Modal visible transparent animationType="fade" onRequestClose={()=>{if(!inviting)selectRival(undefined)}}>
      <View style={[c.shade,c.center]}>
        <View style={[s.card,c.box]}>
          <Text style={s.title}>Sfidi {rival.nickname} ai rigori?</Text>
          <Text style={s.body}>Contano i cinque tiri di oggi. Trovi il duello nell’Arena fino a mezzanotte.</Text>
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
  header:{...s.row,paddingHorizontal:14,paddingVertical:9,backgroundColor:'#260F16',borderBottomWidth:1,borderColor:'#5F2634'},
  icon:{width:42,height:42,borderRadius:21,backgroundColor:'#FFFFFF12',alignItems:'center',justifyContent:'center'},
  title:{fontSize:21,fontWeight:'900',color:'white',letterSpacing:-0.6,marginBottom:4},
  demo:{color:'#FFE4AF',paddingHorizontal:15,paddingVertical:10,textAlign:'center',fontSize:13,backgroundColor:'#37201C'},
  list:{padding:14,gap:12},
  day:{textAlign:'center',alignSelf:'center',paddingHorizontal:13,paddingVertical:6,backgroundColor:'#170F17EC',borderRadius:13,color:'#E4D6E0',fontSize:12,fontWeight:'700'},
  quote:{backgroundColor:'#120F17BF',padding:10,borderLeftColor:'#FFCF7A',borderLeftWidth:3,borderRadius:6},
  bubble:{paddingHorizontal:14,paddingVertical:10,borderRadius:19,gap:5},
  own:{alignSelf:'flex-end',backgroundColor:'#D32F2F',borderBottomRightRadius:4},
  other:{alignSelf:'flex-start',backgroundColor:'#1E1E1E',borderBottomLeftRadius:4,borderWidth:1,borderColor:'#383237'},
  badge:{fontWeight:'700',fontSize:11,color:'#F8EDEE',paddingHorizontal:8,paddingVertical:4,backgroundColor:'#00000038',borderRadius:9},
  message:{fontSize:16,lineHeight:22,color:'white'},
  footer:{...s.row,justifyContent:'space-between',gap:12,flexWrap:'wrap',alignSelf:'stretch',marginTop:2},
  small:{fontSize:11,color:'#DBD2D5',fontWeight:'500'},
  composer:{...s.row,alignItems:'flex-end',gap:6,paddingHorizontal:9,paddingVertical:8,backgroundColor:'#161217',borderTopWidth:1,borderColor:'#3F3136'},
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
