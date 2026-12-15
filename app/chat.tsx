import { arena } from '@/services/arena';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { setChatFocused } from '@/lib/notifications';
import { router, useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Bell, ChevronLeft, Flag, MessagesSquare, Pencil, Send, X } from 'lucide-react-native';
import { Online } from '@/components/BarPresence';
import { s } from '@/components/Stadium';
import { colors, gradients, surfaces } from '@/constants/theme';
import { asProfile, profileKey, sectors, type Profile, type ChatMessage } from '@/lib/chat';
import { useChat } from '@/lib/useChat';
import { supabase } from '@/lib/supabase';

function back() {if(router.canGoBack()) router.back();else router.replace('/')}

function Nickname({profile,close,save}:{profile:Profile|null;close:()=>void;save:(p:Profile)=>void}) {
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
            style={c.name} autoCorrect={false} returnKeyType="done" onSubmitEditing={submit}/>
          <Text style={s.label}>Settore preferito</Text>
          <View style={c.sectors}>
            {sectors.map(item=><Pressable accessibilityRole="radio" accessibilityState={{checked:sector===item}}
              onPress={()=>setSector(item)} key={item} style={[c.sector,sector===item && c.selected]}>
              <Text style={[s.label,sector===item && s.gold]}>{item}</Text>
            </Pressable>)}
          </View>
          {!!error && <Text accessibilityRole="alert" style={s.gold}>{error}</Text>}
          <Pressable style={surfaces.action} accessibilityRole="button" onPress={submit}>
            <Text style={s.label}>{profile?'Salva profilo':supabase?'Entra nel Bar':'Prova la chat offline'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </Modal>;
}

function Bubble({item,mine,reported,flag,challenge}:{
  item:ChatMessage;mine:boolean;reported:boolean;flag:()=>void;challenge:()=>void;
}) {
  const time=new Date(item.created_at).toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'});
  return <View style={[c.bubble,mine?c.own:c.other]}>
    <View style={[s.row,{flexWrap:'wrap',gap:6}]}>
      <Text style={[s.label,{color:mine?'white':'#FFD46D',flexShrink:1}]}>{mine?'Tu':item.nickname}</Text>
      <Text style={c.badge}>{item.badge}</Text>
      {!!item.arena_badge&&<Text style={[c.badge,{color:'#FFE28C',backgroundColor:'#22131C'}]}>★ {item.arena_badge}</Text>}
    </View>
    <Text selectable style={c.message}>{item.message}</Text>
    <View style={c.footer}>
      {!mine&&!!supabase&&<Pressable accessibilityRole="button" accessibilityLabel={'Sfida ai rigori '+item.nickname} hitSlop={5} onPress={challenge}>
        <Text style={[c.small,s.gold]}>Sfida</Text>
      </Pressable>}
      {!mine && <Pressable disabled={reported} accessibilityRole="button" accessibilityLabel="Segnala messaggio"
        hitSlop={6} onPress={flag} style={s.row}>
        <Flag size={13} color={reported?colors.gold:'#DBD2D5'}/>
        <Text style={[c.small,reported && s.gold]}>{reported?'Segnalato':'Segnala'}</Text>
      </Pressable>}
      <Text style={[c.small,mine && {color:'white'}]}>{time}</Text>
    </View>
  </View>;
}

export default function Chat() {
  const [profile,setProfile]=useState<Profile|null>(null);
  const [editing,edit]=useState(false);
  const [draft,setDraft]=useState('');
  const [flag,setFlag]=useState<string>();
  const chat=useChat(profile);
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
      let value:Profile|null=null;
      try {value=asProfile(JSON.parse(await AsyncStorage.getItem(profileKey)??'null'))} catch {}
      if(active){setProfile(value);edit(!value)}
    }
    void read();
    return ()=>{active=false};
  },[]);
  async function send() {
    if(await chat.send(draft)) setDraft(current=>current===draft?'':current);
  }
  const disabled=!profile || !chat.me || !draft.trim() || !!chat.remaining || chat.busy;
  return <LinearGradient style={s.flex} colors={gradients.stadium}>
    <SafeAreaView style={s.flex} edges={['top','left','right']}>
      <Animated.View style={[c.page,keyboardSpace]}>
        <View style={c.header}>
          <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Torna a Live" style={c.icon}><ChevronLeft color="white"/></Pressable>
          <View style={s.flex}>
            <Text style={c.title} adjustsFontSizeToFit numberOfLines={1} accessibilityRole="header">Bar del Molosso</Text>
            <Online/>
          </View>
          <Pressable onPress={()=>{Keyboard.dismiss();router.push('/impostazioni')}} accessibilityRole="button" accessibilityLabel="Impostazioni notifiche" style={c.icon}><Bell color="#FFD68E" size={19}/></Pressable>
          <Pressable onPress={()=>{Keyboard.dismiss();edit(true)}} accessibilityRole="button" accessibilityLabel="Modifica profilo" style={c.icon}><Pencil color="white" size={18}/></Pressable>
        </View>
        {!supabase ? <Text style={c.demo}>Anteprima offline · I messaggi di prova restano qui.</Text> :
          chat.status==='retry' ? <Pressable accessibilityRole="button" onPress={chat.reconnect}><Text style={c.demo}>Connessione interrotta. Tocca per riconnetterti.</Text></Pressable> :
          chat.status==='loading' && <Text style={c.demo}>Connessione al Bar…</Text>}
        <FlatList data={chat.rows} keyExtractor={item=>item.id} inverted style={s.flex}
          contentContainerStyle={c.list} keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS==='ios'?'interactive':'on-drag'}
          renderItem={({item})=><Bubble item={item} mine={item.author_id===chat.me} reported={chat.reported.has(item.id)}
            challenge={()=>{Keyboard.dismiss();selectRival(item)}} flag={()=>{Keyboard.dismiss();setFlag(item.id)}}/>}/>
        {!draft && !chat.notice && !chat.rows.length && chat.status==='ready' && <Text style={c.demo}>Scrivi il primo messaggio ai tifosi.</Text>}
        {!!chat.notice && <Pressable accessibilityRole="button" onPress={()=>chat.setNotice('')}>
          <Text accessibilityLiveRegion="polite" style={c.demo}>{chat.notice}</Text>
        </Pressable>}
        <View style={c.composer}>
          <TextInput accessibilityLabel="Messaggio" value={draft} onChangeText={text=>{setDraft(text);chat.setNotice('')}}
            maxLength={500} multiline scrollEnabled submitBehavior="newline" style={c.input}
            numberOfLines={Platform.OS==='web'?Math.min(4,draft.split('\n').length):undefined}
            placeholder="Scrivi un messaggio…" placeholderTextColor="#C7BDC1"/>
          <Pressable accessibilityRole="button" accessibilityLabel="Invia messaggio" style={[c.send,disabled && {backgroundColor:'#65303A'}]}
            disabled={disabled} onPress={send}>
            {chat.remaining ? <Text style={s.label}>{chat.remaining}s</Text> : <Send color="white" size={20}/>}
          </Pressable>
        </View>
      </Animated.View>
    </SafeAreaView>
    {editing && <Nickname profile={profile} close={()=>profile?edit(false):back()} save={next=>{setProfile(next);edit(false)}}/>}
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
  header:{...s.row,paddingHorizontal:14,paddingVertical:14,backgroundColor:'#260F16',borderBottomWidth:1,borderColor:'#5F2634'},
  icon:{width:42,height:42,borderRadius:21,backgroundColor:'#FFFFFF12',alignItems:'center',justifyContent:'center'},
  title:{fontSize:21,fontWeight:'900',color:'white',letterSpacing:-0.6,marginBottom:4},
  demo:{color:'#FFE4AF',paddingHorizontal:15,paddingVertical:10,textAlign:'center',fontSize:13,backgroundColor:'#37201C'},
  list:{padding:14,gap:12},
  bubble:{maxWidth:'86%',paddingHorizontal:14,paddingVertical:10,borderRadius:19,gap:5},
  own:{alignSelf:'flex-end',backgroundColor:'#D32F2F',borderBottomRightRadius:4},
  other:{alignSelf:'flex-start',backgroundColor:'#1E1E1E',borderBottomLeftRadius:4,borderWidth:1,borderColor:'#383237'},
  badge:{fontWeight:'700',fontSize:11,color:'#F8EDEE',paddingHorizontal:8,paddingVertical:4,backgroundColor:'#00000038',borderRadius:9},
  message:{fontSize:16,lineHeight:22,color:'white'},
  footer:{...s.row,justifyContent:'space-between',gap:12,flexWrap:'wrap',alignSelf:'stretch',marginTop:2},
  small:{fontSize:11,color:'#DBD2D5',fontWeight:'500'},
  composer:{...s.row,alignItems:'flex-end',paddingHorizontal:12,paddingVertical:9,backgroundColor:'#161217',borderTopWidth:1,borderColor:'#3F3136'},
  input:{...s.flex,fontSize:16,lineHeight:22,textAlignVertical:'top',color:'white',paddingHorizontal:15,paddingVertical:12,minHeight:48,maxHeight:112,borderRadius:23,backgroundColor:'#2B252A'},
  send:{width:48,height:48,borderRadius:24,justifyContent:'center',alignItems:'center',backgroundColor:colors.primary},
  shade:{flex:1,backgroundColor:'#050206D9'},
  center:{flexGrow:1,justifyContent:'center',alignItems:'center',padding:18},
  box:{width:'100%',maxWidth:420,borderColor:'#70404D',backgroundColor:'#21171D',gap:15,padding:20},
  name:{fontSize:17,color:'white',borderRadius:14,backgroundColor:'#110C10',padding:14,borderWidth:1,borderColor:'#644550'},
  sectors:{flexDirection:'row',flexWrap:'wrap',gap:8},
  sector:{flexBasis:'46%',flexGrow:1,alignItems:'center',justifyContent:'center',backgroundColor:'#30262B',borderWidth:1,borderColor:'#4D3841',borderRadius:14,minHeight:46},
  selected:{backgroundColor:'#3B2E1C',borderColor:'#E0B352'},
  cancel:{alignItems:'center',padding:8},
});
