import {BarAdmin,OwnerBadge,useBarRole} from '@/components/BarAdmin';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Image,Linking,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {router,useFocusEffect} from 'expo-router';
import {LinearGradient} from 'expo-linear-gradient';
import * as Picker from 'expo-image-picker';
import {manipulateAsync,SaveFormat} from 'expo-image-manipulator';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg,{Path,Circle} from 'react-native-svg';
import {ChevronLeft,Camera,Pencil,Globe2} from 'lucide-react-native';
import {a,Action,gold} from '@/components/arena/Common';
import {s} from '@/components/Stadium';
import {SharePrint} from '@/components/SharePrint';
import {Avatar,grade,supporter,symbols,useFan} from '@/lib/fan';
import {asProfile,profileKey,sectors,type Profile} from '@/lib/chat';
import {googleIdentity} from '@/lib/google';
import {supabase} from '@/lib/supabase';
import world from '@/constants/mondo.json';

const translations:Record<string,string>={Rome:'Roma',Milan:'Milano',Naples:'Napoli',Turin:'Torino',Venice:'Venezia',Florence:'Firenze',Genoa:'Genova',London:'Londra',Paris:'Parigi',Berlin:'Berlino',Munich:'Monaco di Baviera',Zurich:'Zurigo',Brussels:'Bruxelles',Vienna:'Vienna',Barcelona:'Barcellona'};
const choices=world.cities.map(c=>{
 const [city='',country]=c.name.split(' · ');
 return {...c,name:translations[city]?translations[city]+' · '+country:c.name};
});
const cities=new Map(choices.map(c=>[c.id,c]));
function World({revision}:{revision:string}){
 const [counts,set]=useState<Record<string,number>>(),[error,tell]=useState(false);
 const [more,expand]=useState(false);
 useEffect(()=>{let active=true;if(supabase)void supporter<Record<string,number>>('map').then(c=>{if(active)set(c)}).catch(()=>tell(true));return ()=>{active=false}},[revision]);
 const pins=Object.entries(counts??{}).flatMap(([id,n])=>{const c=cities.get(id);return c?[{...c,n}]:[]}).sort((x,y)=>y.n-x.n);
 return <View style={a.panel}>
   <View style={s.row}><Globe2 size={20} color={gold}/><Text style={a.heading}>Molossi nel mondo</Text></View>
   <View style={{aspectRatio:2,backgroundColor:'#100F18',borderRadius:13,overflow:'hidden'}}>
    <Svg viewBox="0 0 360 180" width="100%" height="100%">
     <Path d={world.path} fill="#61424D" fillRule="evenodd"/>
     {pins.map(c=><Circle key={c.id} cx={c.x} cy={c.y} r={Math.min(7,2+Math.log2(c.n))} stroke="#FFE19B" fill="#F62042"/>)}
    </Svg>
   </View>
   <Text style={a.gold}>La distanza cambia le coordinate, mai i colori del cuore.</Text>
   {pins.slice(0,more?undefined:5).map(c=><View key={c.id} style={s.row}><Text style={[s.label,s.flex]}>{c.name}</Text><Text style={a.gold}>{c.n}</Text></View>)}
   {pins.length>5&&<Action secondary onPress={()=>expand(!more)}>{more?'Riduci':'Tutte le città'}</Action>}
   {!pins.length&&<Text style={a.sub}>{!supabase||error?'Mappa offline':counts?'Aggiungi la prima città dalla tua tessera.':'Carico le città…'}</Text>}
   <Pressable accessibilityRole="link" onPress={()=>void Linking.openURL('https://simplemaps.com/data/world-cities')}><Text style={a.sub}>Città da SimpleMaps · Carta Natural Earth</Text></Pressable>
 </View>
}
export default function Profilo(){
 const {info,change,error,linked}=useFan();
 const role=useBarRole(info?.player);
 const [name,nick]=useState(''),[badge,sector]=useState<Profile['badge']>('Curva Sud'),[avatar,picture]=useState<string|null>(null);
 const [city,choose]=useState<string|null>(null),[search,find]=useState(''),[editing,edit]=useState(false),[busy,work]=useState(false),[note,tell]=useState('');
 const [recover,confirm]=useState(false),[local,save]=useState<Profile|null>(null);
 const pass=useRef<View>(null);
 useFocusEffect(useCallback(()=>{void change();void AsyncStorage.getItem(profileKey).then(p=>save(asProfile(JSON.parse(p??'null')))).catch(()=>{})},[change]));
 const existing=asProfile(info)??(linked?null:local);
 const visible=editing||!existing;
 useEffect(()=>{if(!editing){nick(existing?.nickname??'');sector(existing?.badge??sectors[0]);picture(info?.avatar??null);choose(info?.city??null)}},[info,local,editing,linked]);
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
   if(!p){tell('Usa un nickname valido di 2–24 caratteri.');return}
   work(true);tell('');
   try{
    if(supabase&&!await change('save',{...p,avatar,city}))return;
    await AsyncStorage.setItem(profileKey,JSON.stringify(p));save(p);edit(false);find('');
   }catch{tell('Salvataggio non riuscito.')}finally{work(false)}
 }
 const xp=info?.xp??0,{level,title,progress,next}=grade(xp,role?.can_manage);
 const results=search.trim().length>1?choices.filter(c=>c.name.toLowerCase().startsWith(search.trim().toLowerCase())).slice(0,7):[];
 function chip(label:string,active:boolean,tap:()=>void,key=label){return <Pressable accessibilityRole="button" accessibilityState={{selected:active}} key={key} onPress={()=>{edit(true);tap()}} style={[a.chip,active&&{backgroundColor:'#A91332'}]}><Text style={s.label}>{label}</Text></Pressable>}
 function google(restore:boolean){edit(false);work(true);tell('');void googleIdentity(restore).catch(()=>tell('Accesso non riuscito. Verifica il collegamento Google.')).finally(()=>{work(false);confirm(false)})}
 return <LinearGradient style={s.flex} colors={['#430E1B','#100F13','#09090A']}><SafeAreaView style={s.flex}>
  <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={c.page}>
   <View style={s.row}><Pressable accessibilityLabel="Torna a Live" hitSlop={10} onPress={()=>router.canGoBack()?router.back():router.replace('/')}><ChevronLeft color="white"/></Pressable>
    <Text style={[a.heading,s.flex]}>Tessera del tifoso</Text>
    {!visible&&<Pressable accessibilityLabel="Modifica tessera" onPress={()=>edit(true)} style={a.chip}><Pencil color={gold} size={17}/></Pressable>}
   </View>
   <View ref={pass} collapsable={false} style={c.pass}>
    <Image source={require('../assets/matchday/san-francesco-sera.jpg')} style={c.photo}/>
    <LinearGradient colors={['#100A10D9','#36091A45','#270C18EC','#0B0B11']} locations={[0,.3,.68,1]} style={StyleSheet.absoluteFill}/>
    <View style={{padding:18}}><View style={s.row}><Text style={[c.brand,s.flex]}>MOLOSSO <Text style={{color:'#FF4762'}}>LIVE</Text></Text><Text style={a.kicker}>{info?'N° '+String(info.number).padStart(6,'0'):'Anteprima'}</Text></View>
    <View style={{height:44}}/>
    <View style={s.row}><Avatar value={avatar} size={66}/><View style={s.flex}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={c.name}>{name.trim()||'Il tuo nickname'}</Text>
      <Text style={a.gold}>{badge}{info?'  ·  Dal '+info.joined.slice(0,4):''}</Text></View></View>
    {role?.can_manage&&<View style={{marginTop:12}}><OwnerBadge/></View>}
    <View style={[s.row,{borderTopWidth:1,borderColor:'#FFE9BD44',paddingTop:14,marginTop:16}]}>
      <Text style={[a.kicker,s.flex]} numberOfLines={1} adjustsFontSizeToFit>★ {title}</Text><Text style={s.label}>Liv. {level}</Text>
    </View>
   </View></View>
   {role?.can_manage&&<BarAdmin/>}
   {!visible&&!!info?.nickname&&<SharePrint target={pass} name="MolossoLive-Tessera"/>}
   {!!(note||error)&&<Text style={a.gold}>{note||error}</Text>}
   {visible?<View style={a.panel}>
    <Text style={a.heading}>Il tuo profilo</Text><Text style={a.sub}>Nel Bar si vedono nickname, settore e avatar. Scegli una foto che vuoi rendere pubblica.</Text>
    <TextInput value={name} onChangeText={v=>{edit(true);nick(v)}} maxLength={24} placeholderTextColor="#C5B0BB" placeholder="Nickname" accessibilityLabel="Nickname" style={c.input}/>
    <View style={c.wrap}>{sectors.map(v=>chip(v,badge===v,()=>sector(v)))}</View>
    {!!supabase&&<><View style={c.wrap}>{symbols.map(v=>chip(v,avatar===v,()=>picture(v)))}{chip('Stemma',!avatar,()=>picture(null))}<Pressable accessibilityLabel="Scegli foto" style={a.chip} onPress={photo}><Camera color={gold} size={20}/></Pressable></View>
    <Text style={a.gold}>Città facoltativa · Solo conteggi sulla mappa</Text>
    {city?chip((cities.get(city)?.name??'Città')+'  ×',true,()=>{choose(null);find('')}):<>
     <TextInput placeholder="Cerca città o centro vicino" accessibilityLabel="Città" placeholderTextColor="#C5B0BB" style={c.input} value={search} onChangeText={v=>{edit(true);find(v)}}/>
     {results.map(r=>chip(r.name,false,()=>{choose(r.id);find('')},r.id))}
     {search.trim().length>1&&!results.length&&<Text style={a.sub}>Prova un centro vicino o il nome internazionale.</Text>}
    </>}</>}
    <Action disabled={busy} onPress={submit}>{supabase?'Salva tessera':'Salva nickname offline'}</Action>
    {existing&&<Action secondary onPress={()=>{edit(false);tell('');find('')}}>Annulla</Action>}
   </View>:!info?.nickname?<Action onPress={()=>edit(true)}>Personalizza la tessera</Action>:null}
   <View style={a.panel}><View style={s.row}><Text style={[a.heading,s.flex]}>{xp} XP</Text><Text style={a.gold}>{next}</Text></View>
    <View style={{backgroundColor:'#473441',borderRadius:6}}><View style={{width:progress+'%' as `${number}%`,height:6,borderRadius:6,backgroundColor:gold}}/></View>
    <Text style={a.sub}>Rigore +3 · Nuova figurina +10 · Pronostico +20 · Pagelle +25 · Sfida del giorno +15 · Quiz +40</Text>
   </View>
   {linked?<Text style={a.gold}>✓ Tessera collegata a Google</Text>:process.env.EXPO_PUBLIC_GOOGLE_LOGIN==='1'&&!!supabase?<View style={a.panel}>
    {recover?<><Text style={s.body}>Usa l’account già collegato. Sostituirai il profilo attuale su questo dispositivo e perderai l’accesso ai progressi anonimi. I punti non si sommano.</Text>
    <Action disabled={busy} onPress={()=>google(true)}>Continua con Google</Action><Action secondary onPress={()=>confirm(false)}>Annulla</Action></>:<>
    <Action disabled={busy} onPress={()=>google(false)}>Collega a Google</Action><Action secondary onPress={()=>confirm(true)}>Recupera una tessera</Action></>}
   </View>:<Text style={a.sub}>Profilo anonimo su questo dispositivo. Se cancelli i dati dell’app puoi perdere l’accesso.</Text>}
   <World revision={info?.city??''}/>
  </ScrollView>
 </SafeAreaView></LinearGradient>
}
const c=StyleSheet.create({
 page:{width:'100%',maxWidth:510,alignSelf:'center',padding:16,gap:16,paddingBottom:40},
 pass:{borderWidth:1,borderColor:'#E2B475',borderRadius:22,overflow:'hidden',backgroundColor:'#140E13'},
 photo:{position:'absolute',top:0,left:0,width:'100%',height:'100%'},
 brand:{fontWeight:'900',fontStyle:'italic',letterSpacing:-.6,fontSize:18,color:'white'},
 name:{fontWeight:'900',color:'white',fontSize:26,letterSpacing:-.7},
 input:{backgroundColor:'#0E0A0E',borderRadius:13,padding:13,minHeight:48,color:'white',fontSize:16},
 wrap:{flexDirection:'row',flexWrap:'wrap',gap:7},
});
