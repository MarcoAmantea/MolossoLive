import {usePublicationRules} from '@/components/Community';
import {BarAdmin,OwnerBadge,useBarRole} from '@/components/BarAdmin';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Image,Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import {FormScroll} from '@/components/KeyboardFrame';
import {SafeAreaView} from 'react-native-safe-area-context';
import {router,useFocusEffect,useLocalSearchParams} from 'expo-router';
import {LinearGradient} from 'expo-linear-gradient';
import * as Picker from 'expo-image-picker';
import {manipulateAsync,SaveFormat} from 'expo-image-manipulator';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {ChevronLeft,Camera,Pencil} from 'lucide-react-native';
import {a,Action,gold} from '@/components/arena/Common';
import {s} from '@/components/Stadium';
import {SharePrint} from '@/components/SharePrint';
import {Avatar,grade,symbols,useFan} from '@/lib/fan';
import {NicknameField} from '@/components/NicknameField';
import {asProfile,nicknameError,profileKey,sectors,type Profile} from '@/lib/chat';
import {googleIdentity} from '@/lib/google';
import {AppleAccess} from '@/components/AppleAccess';
import {supabase} from '@/lib/supabase';
import {World,Progress,cities,choices} from '@/components/FanPanels';
import {useDesktop} from '@/components/desktop/layout';
export default function Profilo(){
  const desktop=useDesktop();
 const {info,change,error,linked,provider}=useFan();
 const rules=usePublicationRules();
 const role=useBarRole(info?.player);
 const [name,nick]=useState(''),[badge,sector]=useState<Profile['badge']>('Curva Sud'),[avatar,picture]=useState<string|null>(null);
 const [city,choose]=useState<string|null>(null),[search,find]=useState(''),[editing,edit]=useState(false),[busy,work]=useState(false),[note,tell]=useState('');
 const [recover,confirm]=useState(false),[local,save]=useState<Profile|null>(null);
 const pass=useRef<View>(null);
 useFocusEffect(useCallback(()=>{void change();void AsyncStorage.getItem(profileKey).then(p=>save(asProfile(JSON.parse(p??'null')))).catch(()=>{})},[change]));
 const {modify}=useLocalSearchParams<{modify?:string}>();
 const opened=useRef(false);
 const existing=supabase?asProfile(info):local;
 const [nameProblem,showProblem]=useState('');
 const visible=editing||!existing;
 useEffect(()=>{if(!editing){nick(existing?.nickname??'');sector(existing?.badge??info?.badge??sectors[0]);picture(info?.avatar??null);choose(info?.city??null)}},[info,local,editing,linked]);
 useEffect(()=>{
   if(modify==='1'&&!opened.current&&(info||(!supabase&&local))){
     opened.current=true;edit(true);
   }
 },[modify,info,local]);
 async function photo(){
  try{
   const r=await Picker.launchImageLibraryAsync({mediaTypes:['images'],allowsEditing:true,aspect:[1,1],quality:.9});
   if(r.canceled)return;
   const {uri,width,height}=r.assets[0]!,side=Math.min(width,height);
   const img=await manipulateAsync(uri,[{crop:{originX:Math.floor((width-side)/2),originY:Math.floor((height-side)/2),width:side,height:side}},{resize:{width:112,height:112}}],{compress:.6,format:SaveFormat.JPEG,base64:true});
   if(!img.base64||img.base64.length>30000)throw Error();
   picture(img.base64);edit(true);tell('');
  }catch{tell('Scegli una foto più piccola.')}
 }
 async function submit(){
   const p=asProfile({nickname:name,badge});
   if(busy)return;
   if(!p){showProblem(nicknameError(name)||'Scegli un nickname valido.');return}
   work(true);tell('');showProblem('');
   try{
    if(supabase){if(!await change('save',{...p,avatar,city},showProblem))return}
    else{await AsyncStorage.setItem(profileKey,JSON.stringify(p));save(p)}
    edit(false);find('');
   }catch{tell('Salvataggio non riuscito.')}finally{work(false)}
 }
 const xp=info?.xp??0,{level,title}=grade(xp,role?.can_manage);
 const results=search.trim().length>1?choices.filter(c=>c.name.toLowerCase().startsWith(search.trim().toLowerCase())).slice(0,7):[];
 function chip(label:string,active:boolean,tap:()=>void,key=label){return <Pressable accessibilityRole="button" accessibilityState={{selected:active}} key={key} onPress={()=>{edit(true);tap()}} style={[a.chip,active&&{backgroundColor:'#A91332'}]}><Text style={s.label}>{label}</Text></Pressable>}
 function google(restore:boolean){edit(false);work(true);tell('');void googleIdentity(restore).catch(()=>tell('Accesso non riuscito. Verifica il collegamento Google.')).finally(()=>{work(false);confirm(false)})}
 return <LinearGradient style={s.flex} colors={['#430E1B','#100F13','#09090A']}><SafeAreaView style={s.flex}>
  <FormScroll contentContainerStyle={[c.page,desktop&&{maxWidth:820,paddingVertical:26}]}>
   <View style={s.row}><Pressable accessibilityRole="button" accessibilityLabel="Indietro" hitSlop={10} onPress={()=>router.canGoBack()?router.back():router.replace('/')}><ChevronLeft color="white"/></Pressable>
    <Text style={[a.heading,s.flex]}>Tessera del tifoso</Text>
   </View>
   <View ref={pass} collapsable={false} style={c.pass}>
    <Image source={require('../assets/matchday/san-francesco-sera.jpg')} style={c.photo}/>
    <LinearGradient colors={['#100A10D9','#36091A45','#270C18EC','#0B0B11']} locations={[0,.3,.68,1]} style={StyleSheet.absoluteFill}/>
    <View style={{padding:18}}><View style={s.row}><Text style={[c.brand,s.flex]}>MOLOSSO <Text style={{color:'#FF4762'}}>LIVE</Text></Text><Text style={a.kicker}>{info?'N° '+String(info.number).padStart(6,'0'):'Anteprima'}</Text></View>
    <View style={{height:44}}/>
    <View style={s.row}><Avatar value={avatar} size={66}/><View style={s.flex}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={c.name}>{name.trim()||'Il tuo nickname'}</Text>
      <Text style={a.gold}>{badge}{info?'  ·  Dal '+info.joined.slice(0,10).split('-').reverse().join('/'):''}</Text></View></View>
    {role?.can_manage&&<View style={{marginTop:12}}><OwnerBadge/></View>}
    <View style={[s.row,{borderTopWidth:1,borderColor:'#FFE9BD44',paddingTop:14,marginTop:16}]}>
      <Text style={[a.kicker,s.flex]} numberOfLines={1} adjustsFontSizeToFit>★ {title}</Text><Text style={s.label}>Liv. {level}</Text>
    </View>
   </View></View>
   {!visible&&<Pressable accessibilityRole="button" onPress={()=>edit(true)} style={c.edit}>
    <Pencil color={gold} size={17}/><Text style={s.label}>Modifica profilo</Text>
   </Pressable>}
   {linked?<Text style={a.gold}>✓ Tessera protetta con {provider==='apple'?'Apple':'Google'}</Text>:process.env.EXPO_PUBLIC_GOOGLE_LOGIN==='1'&&!!supabase?<View style={a.panel}>
    <Text style={a.heading}>{recover?'Recupera il tuo profilo':'Proteggi il tuo nickname'}</Text>
    {!recover&&<Text style={a.sub}>Collega la tessera per ritrovare nickname, figurine e progressi su un altro telefono.</Text>}
    {recover&&<Text style={s.body}>Usa l’account già collegato. Sostituirai il profilo attuale su questo dispositivo e perderai l’accesso ai progressi anonimi. I punti non si sommano.</Text>}
    <AppleAccess recover={recover} busy={busy} onBusy={work} onError={tell} onSuccess={()=>{edit(false);confirm(false)}}/>
    {recover?<>
    <Action disabled={busy} onPress={()=>google(true)}>Continua con Google</Action><Action secondary onPress={()=>confirm(false)}>Annulla</Action></>:<>
    <Action disabled={busy} onPress={()=>google(false)}>Collega a Google</Action><Action secondary onPress={()=>confirm(true)}>Ho già una tessera · Recupera</Action></>}
   </View>:<Text style={a.sub}>Profilo anonimo su questo dispositivo. Se cancelli i dati dell’app puoi perdere l’accesso.</Text>}
   {role?.can_manage&&<Action onPress={()=>router.push('/regia')}>Regia Live</Action>}
   {!visible&&role?.can_manage&&<BarAdmin/>}
   {!visible&&!!info?.nickname&&<SharePrint target={pass} name="MolossoLive-Tessera"/>}
   {!!(note||error)&&<Text style={a.gold}>{note||error}</Text>}
   {visible?<View style={a.panel}>
    <Text style={a.heading}>Il tuo profilo</Text><Text style={a.sub}>Nel Bar si vedono nickname, settore e avatar. Scegli una foto che vuoi rendere pubblica.</Text>
    {info?.nickname_required&&<Text style={a.gold}>Il nome precedente è già in uso. Scegline uno nuovo per la tua tessera.</Text>}
    <NicknameField value={name} busy={busy} onChange={v=>{edit(true);nick(v);tell('');showProblem('')}} problem={nameProblem}/>
    <View style={c.wrap}>{sectors.map(v=>chip(v,badge===v,()=>sector(v)))}</View>
    {!!supabase&&<><View style={c.wrap}>{symbols.map(v=>chip(v,avatar===v,()=>picture(v)))}{chip('Stemma',!avatar,()=>picture(null))}<Pressable accessibilityLabel="Scegli foto" style={a.chip} onPress={photo}><Camera color={gold} size={20}/></Pressable></View>
    <Text style={a.gold}>Città facoltativa · Nascosta nella tessera del Bar finché non scegli di mostrarla</Text>
    {city?chip((cities.get(city)?.name??'Città')+'  ×',true,()=>{choose(null);find('')}):<>
     <TextInput placeholder="Cerca città o centro vicino" accessibilityLabel="Città" placeholderTextColor="#C5B0BB" style={c.input} value={search} onChangeText={v=>{edit(true);find(v)}}/>
     {results.map(r=>chip(r.name,false,()=>{choose(r.id);find('')},r.id))}
     {search.trim().length>1&&!results.length&&<Text style={a.sub}>Prova un centro vicino o il nome internazionale.</Text>}
    </>}</>}
    <Action disabled={busy} onPress={()=>void rules.check(submit)}>{supabase?'Salva profilo':'Salva nickname offline'}</Action>
    {existing&&<Action secondary disabled={busy} onPress={()=>{edit(false);tell('');showProblem('');find('')}}>Annulla</Action>}
   </View>:!info?.nickname?<Action onPress={()=>edit(true)}>Personalizza la tessera</Action>:null}
   <Progress xp={xp} owner={role?.can_manage}/>
   <World revision={info?.city??''}/>
  </FormScroll>
  {rules.dialog}
 </SafeAreaView></LinearGradient>
}
const c=StyleSheet.create({
 edit:{...s.row,justifyContent:'center',backgroundColor:'#48202C',minHeight:48,paddingHorizontal:12,borderWidth:1,borderColor:'#A55062',borderRadius:15},
 page:{width:'100%',maxWidth:510,alignSelf:'center',padding:16,gap:16,paddingBottom:40},
 pass:{borderWidth:1,borderColor:'#E2B475',borderRadius:22,overflow:'hidden',backgroundColor:'#140E13'},
 photo:{position:'absolute',top:0,left:0,width:'100%',height:'100%'},
 brand:{fontWeight:'900',fontStyle:'italic',letterSpacing:-.6,fontSize:18,color:'white'},
 name:{fontWeight:'900',color:'white',fontSize:26,letterSpacing:-.7},
 input:{backgroundColor:'#0E0A0E',borderRadius:13,padding:13,minHeight:48,color:'white',fontSize:16},
 wrap:{flexDirection:'row',flexWrap:'wrap',gap:7},
});
