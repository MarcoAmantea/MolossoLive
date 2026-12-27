import {useEffect,useState} from 'react';
import {ActivityIndicator,Image,Pressable,ScrollView,Text,TextInput,View} from 'react-native';
import {Camera,Heart,Images,RefreshCw} from 'lucide-react-native';
import {LinearGradient} from 'expo-linear-gradient';
import * as Picker from 'expo-image-picker';
import {manipulateAsync,SaveFormat} from 'expo-image-manipulator';
import {router} from 'expo-router';
import {useFan} from '@/lib/fan';
import {terrace} from '@/services/terrace';
import {usePublicationRules} from '../Community';
import {a,Action,gold} from '../arena/Common';
import {s,useClub} from '../Stadium';

type Photo={id:string;player:string;fixture:string;published:string|null;home:string;away:string;kickoff:string;
 credit:string;mine:boolean;liked:boolean;hearts:number;flags:number|null};
type Feed={admin:boolean;week:string;photos:Photo[]};
const label=(m:Pick<Photo,'home'|'away'|'kickoff'>)=>m.home+' – '+m.away+' · '+new Date(m.kickoff).toLocaleDateString('it-IT',{timeZone:'Europe/Rome'});
const uri=(jpg:string)=>'data:image/jpeg;base64,'+jpg;

function Shot({photo:p,top,busy,admin,act}:{photo:Photo;top:boolean;busy:boolean;admin:boolean;act:(op:string,args:object)=>void}){
 const [img,set]=useState(''),[failed,tell]=useState(false),[retry,refresh]=useState(0);
 const [confirm,ask]=useState('');
 useEffect(()=>{
  let active=true;
  void terrace<string>('photo',{id:p.id}).then(result=>{if(active)set(uri(result))}).catch(()=>{if(active)tell(true)});
  return ()=>{active=false};
 },[p.id,retry]);
 return <View style={[a.panel,top&&{borderColor:gold}]}>
  {top&&<Text style={a.kicker}>★ Foto della settimana</Text>}
  <Text style={a.gold}>{label(p)}</Text>
  {failed?<Action secondary onPress={()=>{tell(false);refresh(retry+1)}}>Ricarica foto</Action>:img?
   <Image source={{uri:img}} resizeMode="contain" accessibilityLabel={'Foto di '+p.credit} onError={()=>tell(true)}
    style={{width:'100%',aspectRatio:1,borderRadius:12,backgroundColor:'#100D10'}}/>:<ActivityIndicator color={gold}/>}
  <View style={s.row}>
   <Text style={[s.label,s.flex]}>{p.credit}</Text>
   {p.published?<Pressable style={[s.row,a.chip]} accessibilityLabel={p.liked?'Togli cuore':'Lascia un cuore'} accessibilityRole="button"
     disabled={busy||p.mine} onPress={()=>act('heart',{id:p.id,like:!p.liked})}>
     <Heart size={18} color="#FF576C" fill={p.liked?'#FF576C':'transparent'}/><Text style={a.gold}>{p.hearts}</Text>
   </Pressable>:<Text style={a.gold}>In revisione</Text>}
  </View>
  {!!p.flags&&<Text style={a.gold}>Segnalazioni · {p.flags}</Text>}
  {admin&&!p.published&&<Action disabled={busy||!img||failed} onPress={()=>act('approve',{id:p.id})}>Approva e pubblica</Action>}
  {confirm==='block'?<Action secondary onPress={()=>ask('')}>Annulla</Action>:confirm?<><Action disabled={busy} onPress={()=>{act(confirm,{id:p.id});ask('')}}>{confirm==='report'?'Conferma segnalazione':'Elimina definitivamente'}</Action>
   <Action secondary onPress={()=>ask('')}>Annulla</Action></>:<Action secondary disabled={busy} onPress={()=>ask(admin?'reject':p.mine?'withdraw':'report')}>
   {admin?'Rimuovi foto':p.mine?'Ritira foto':'Segnala e nascondi'}</Action>}
  {!p.mine&&!admin&&<Pressable style={a.chip} accessibilityRole="button" disabled={busy} onPress={()=>confirm==='block'?act('block',{other:p.player}):ask('block')}>
    <Text style={a.sub}>{confirm==='block'?'Conferma blocco anche nel Bar':'Blocca autore'}</Text></Pressable>}
 </View>
}

function Submit({admin,cancel,send,busy}:{admin:boolean;cancel:()=>void;send:(op:string,args:object)=>void;busy:boolean}){
 const {data,fallbackKeys}=useClub();
 const {linked,info}=useFan();
 const rules=usePublicationRules();
 const [jpg,set]=useState(''),[error,tell]=useState(''),[credit,by]=useState(''),[selected,pick]=useState('');
 const [working,wait]=useState(false),[agreed,check]=useState(false);
 const fixtures=data.matches.filter(m=>Date.parse(m.kickoff)<Date.now()+86400000).sort((a,b)=>Date.parse(b.kickoff)-Date.parse(a.kickoff));
 const fixture=selected||fixtures[0]?.id;
 async function choose(){
  wait(true);tell('');
  try{
   const result=await Picker.launchImageLibraryAsync({mediaTypes:['images'],quality:1,allowsMultipleSelection:false});
   if(result.canceled)return;
   const file=result.assets[0];
   if(!file)throw Error();
   for(const max of [1000,720,480]){
    const side=Math.min(Math.max(file.width,file.height)||max,max);
    const resized=await manipulateAsync(file.uri,[{resize:file.width>=file.height?{width:side}:{height:side}}],
       {base64:true,compress:.68,format:SaveFormat.JPEG});
    if(resized.base64&&resized.base64.length<=193328){set(resized.base64);check(false);return}
   }
   throw Error();
  }catch{tell('Impossibile preparare la foto. Scegli un altro scatto.')}finally{wait(false)}
 }
 return <View style={a.panel}>
  <Text style={a.heading}>Proponi uno scatto</Text>
  {!linked||!info?.nickname?<><Text style={a.sub}>Per inviare una foto scegli un nickname e collega la tua tessera.</Text>
   <Action onPress={()=>router.push('/profilo')}>Apri profilo</Action></>:fallbackKeys.includes('matches')||!fixture?
   <Text style={a.sub}>Per scegliere la partita serve il calendario aggiornato.</Text>:<>
   <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>
    {fixtures.map(m=><Pressable key={m.id} accessibilityRole="button" onPress={()=>pick(m.id)} style={[a.chip,fixture===m.id&&{backgroundColor:'#A81230'}]}>
      <Text style={s.label}>{label(m)}</Text></Pressable>)}
   </ScrollView>
   {!!jpg&&<Image source={{uri:uri(jpg)}} style={{width:'100%',height:210}} resizeMode="contain"/>}
   <Action secondary disabled={working||busy} onPress={()=>void choose()}>{working?'Preparo…':jpg?'Cambia foto':'Scegli dalla galleria'}</Action>
   {admin&&<TextInput placeholder="Credito autorizzato (facoltativo)" placeholderTextColor="#BAAAB0" maxLength={48} style={[a.entry,s.label]} value={credit} onChangeText={by}/>}
   {!!error&&<Text style={a.gold}>{error}</Text>}
   <Text style={a.sub}>Invii una copia compressa su Supabase. Dopo la revisione sarà visibile ai tifosi con il tuo nickname o il credito indicato. Puoi ritirarla dalla galleria. Massimo due invii in 24 ore.</Text>
   <Pressable accessibilityRole="checkbox" accessibilityState={{checked:agreed}} onPress={()=>check(!agreed)} style={s.row}>
    <Text style={a.heading}>{agreed?'☑':'☐'}</Text><Text style={[a.gold,s.flex]}>Ho i diritti e i consensi delle persone ritratte. Autorizzo la pubblicazione. Niente minori riconoscibili.</Text>
   </Pressable>
   <Action disabled={!agreed||busy||working||!jpg||credit.trim().length===1} onPress={()=>void rules.check(async()=>send('submit',{jpg,fixture,credit,consent:true}))}>Invia per approvazione</Action>
  </>}
  <Action secondary disabled={busy} onPress={cancel}>Annulla</Action>
  {rules.dialog}
 </View>
}

function Wall(){
 const {change}=useFan();
 const [feed,set]=useState<Feed>(),[busy,wait]=useState(false),[note,tell]=useState('');
 const [mode,filter]=useState('all'),[form,compose]=useState(false),[limit,more]=useState(3);
 async function act(op='gallery',args:object={}){
  if(busy)return;
  wait(true);tell('');
  try{
   if(op==='block'&&!await change('block',args))throw Error('Blocco non confermato.');
   const next=op==='block'?await terrace<Feed>('gallery'):await terrace<Feed>(op,args);
   set(next);
   if(op==='submit'){compose(false);tell('Foto inviata. La trovi tra i tuoi scatti.');filter('mine')}
   if(op==='report')tell('Segnalazione inviata.');
  }catch(e){tell(e instanceof Error?e.message:'Riprova tra poco.')}finally{wait(false)}
 }
 useEffect(()=>{void act()},[]);
 const photos=feed?.photos??[],visible=photos.filter(p=>p.published);
 const fixtures=Array.from(new Map(visible.map(p=>[p.fixture,label(p)])).entries());
 const top=visible.filter(p=>p.hearts>0&&Date.parse(p.published!)>=Date.parse(feed!.week)).sort((a,b)=>b.hearts-a.hearts)[0];
 const list=mode==='mine'?photos.filter(p=>p.mine):mode==='review'?photos.filter(p=>!p.published||p.flags):
  mode==='all'?top?[top,...visible.filter(p=>p.id!==top.id)]:visible:visible.filter(p=>p.fixture===mode);
 return <View style={{gap:12}}>
  <View style={s.row}>
   <View style={s.flex}><Action disabled={busy||!feed} onPress={()=>compose(!form)}>{form?'Torna alle foto':'＋ Proponi una foto'}</Action></View>
   <Pressable accessibilityLabel="Ricarica foto" disabled={busy} onPress={()=>void act()} style={a.chip}>{busy?<ActivityIndicator color={gold}/>:<RefreshCw color={gold}/>}</Pressable>
  </View>
  {!!note&&<Text style={a.gold} accessibilityLiveRegion="polite">{note}</Text>}
  {form?<Submit admin={!!feed?.admin} busy={busy} cancel={()=>compose(false)} send={act}/>:<>
   <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>
    {[['all','Tutte'],['mine','Le mie'],...feed?.admin?[['review','Da rivedere']]:[],...fixtures].map(([key,title])=>
     <Pressable accessibilityRole="button" key={key} onPress={()=>{filter(key!);more(3)}} style={[a.chip,key===mode&&{backgroundColor:'#AC1230'}]}><Text style={s.label}>{title}</Text></Pressable>)}
   </ScrollView>
   {list.slice(0,limit).map(p=><Shot key={p.id} top={top?.id===p.id} photo={p} busy={busy} admin={!!feed?.admin} act={act}/>)}
   {list.length>limit&&<Action secondary onPress={()=>more(limit+3)}>Altre foto</Action>}
   {!list.length&&feed&&<Text style={a.sub}>{mode==='all'?'Qui appariranno le prime foto approvate.':'Nessuna foto in questa raccolta.'}</Text>}
  </>}
 </View>
}

export function GallerySwitch({open,toggle}:{open:boolean;toggle:()=>void}){
 const {info}=useFan();
 const Icon=open?Camera:Images;
 return <>
  <Pressable onPress={toggle} accessibilityRole="button" accessibilityState={{expanded:open}}>
   <LinearGradient colors={['#63172A','#251821']} start={{x:0,y:0}} end={{x:1,y:1}} style={[s.row,a.chip,{minHeight:50}]}>
    <Icon color={gold} size={20}/><Text style={[s.label,s.flex]}>{open?'Torna a Foto Matchday':'Gli occhi della Curva'}</Text>
    <Text style={a.gold}>{open?'Chiudi':'Galleria ›'}</Text>
   </LinearGradient>
  </Pressable>
  {open&&<Wall key={info?.player}/>}
 </>
}
