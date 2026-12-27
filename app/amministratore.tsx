import {useEffect,useState} from 'react';
import {ActivityIndicator,Image,Pressable,RefreshControl,ScrollView,StyleSheet,Switch,Text,View,useWindowDimensions} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {router,useLocalSearchParams} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {BellRing,Check,CheckCheck,ChevronLeft,ChevronRight,Flag,Images,Mic2,RefreshCw,ShieldCheck,X} from 'lucide-react-native';
import {useFan} from '@/lib/fan';
import {client} from '@/lib/supabase';
import {useBarRole} from '@/components/BarAdmin';
import {Listen,Voice} from '@/components/bar/Voice';
import {terrace} from '@/services/terrace';
import {ownerRequest,total,useInbox,type RequestItem,type Section} from '@/services/ownerInbox';

const gold='#FFDB91';
const tabs=[
  {id:'songs',name:'Cori',icon:Mic2,empty:'Nessun coro in attesa'},
  {id:'photos',name:'Foto',icon:Images,empty:'Nessuna foto da controllare'},
  {id:'reports',name:'Bar',icon:Flag,empty:'Nessun messaggio segnalato'},
] as const;
const back=()=>router.canGoBack()?router.back():router.replace('/');
const voice=async(id:string)=>({audio:await ownerRequest<string>('voice','reports',id)});

export default function Administrator(){
  const {info,error}=useFan(),role=useBarRole(info?.player);
  const [late,timeout]=useState(false);
  useEffect(()=>{
    if(role)return;
    const t=setTimeout(()=>timeout(true),17000);
    return ()=>clearTimeout(t);
  },[role]);
  const {section}=useLocalSearchParams<{section?:string}>();
  if(!role?.can_manage||!info||role.owner!==info.player)return <View style={[c.page,c.center]}>
    {role||error||late?<Text style={c.sub}>{error||(role?'Accesso riservato':'Verifica non riuscita. Riapri dal menu.')}</Text>:<ActivityIndicator color={gold}/>}
    <Pressable onPress={back} accessibilityRole="button" style={c.button}><Text style={c.white}>Indietro</Text></Pressable>
  </View>;
  const initial=tabs.find(t=>t.id===section)?.id;
  return <Panel key={info.player+section} initial={initial}/>;
}

function Panel({initial}:{initial?:Section}){
  const {top,bottom}=useSafeAreaInsets(),{width}=useWindowDimensions();
  const [picked,pick]=useState(initial),section=picked??'songs';
  const [page,go]=useState(0),[preview,show]=useState('');
  const {box,notice,busy,load}=useInbox(section,page*12);
  const count=box?total(box):0;
  useEffect(()=>{
    if(!box||busy)return;
    if(!picked)pick(tabs.find(t=>box[t.id]>0)?.id??section);
    else if(page>0&&box[section]<=page*12)go(page-1);
  },[box,picked,section,page,busy]);
  const refresh=()=>void load();
  const enabled=!!(box?.device&&box.push);
  return <View style={c.page}>
    <ScrollView contentContainerStyle={{paddingTop:top+10,paddingBottom:bottom+28,paddingHorizontal:15,maxWidth:730,width:'100%',alignSelf:'center',gap:15}}
      refreshControl={<RefreshControl refreshing={busy&&!!box} onRefresh={refresh} tintColor={gold}/>}>
      <View style={c.row}>
        <Pressable style={c.icon} accessibilityRole="button" accessibilityLabel="Indietro" onPress={back}><ChevronLeft size={24} color="white"/></Pressable>
        <Text style={{flex:1,fontSize:width<360?15:19,fontWeight:'900',color:'white',textAlign:'center'}} adjustsFontSizeToFit numberOfLines={1}>Area amministratore</Text>
        <Pressable style={c.icon} accessibilityRole="button" accessibilityLabel="Aggiorna richieste" onPress={refresh} disabled={busy}>
          {busy?<ActivityIndicator color={gold}/>:<RefreshCw size={18} color={gold}/>}
        </Pressable>
      </View>
      <View style={c.hero}>
        <Image source={require('../assets/matchday/san-francesco-sera.jpg')} style={[StyleSheet.absoluteFill,{width:'100%',height:'100%'}]} resizeMode="cover"/>
        <LinearGradient colors={['#280916FF','#320919D6','#36091A12']} start={{x:0,y:.65}} end={{x:1,y:.3}} style={{padding:18,gap:12}}>
          <View style={c.row}><ShieldCheck size={18} color={gold}/><Text style={c.kicker}>PROPRIETARIO</Text></View>
          <Text style={c.head}>{box?(count===0?'Tutto in ordine':count===1?'1 richiesta':count+' richieste'):busy?'In verifica':'Richieste'}</Text>
          <Text style={{color:'#F4DADF',fontWeight:'600'}}>{box?(count?'Da esaminare':'Nessuna richiesta in sospeso'):busy?'Sincronizzazione in corso':'Aggiornamento non disponibile'}</Text>
        </LinearGradient>
      </View>
      <View style={[c.row,{gap:6}]}>
        {tabs.map(({id,name,icon:Icon})=>{
          const active=section===id;
          return <Pressable key={id} accessibilityRole="tab" accessibilityState={{selected:active}} disabled={busy}
            onPress={()=>{show('');go(0);pick(id)}} style={[c.tab,active&&c.active]}>
            <View style={[c.row,{gap:6}]}><Icon size={16} color={active?gold:'#BFAEB8'}/><Text style={[c.white,active&&{color:gold}]}>{box?.[id]??'–'}</Text></View>
            <Text style={{color:active?'white':'#D4C7CC',fontSize:14,fontWeight:'700'}}>{name}</Text>
          </Pressable>;
        })}
      </View>
      {!!notice&&<Text accessibilityLiveRegion="polite" style={[c.sub,{color:gold}]}>{notice}</Text>}
      {!box&&!busy&&<Pressable style={c.button} onPress={refresh}><Text style={c.white}>Riprova</Text></Pressable>}
      {box&&<>
        {!box[section]&&<View style={[c.card,c.center]}>
          <CheckCheck size={28} color="#6BE0AB"/>
          <Text style={c.white}>{tabs.find(t=>t.id===section)?.empty}</Text>
          {count>0&&<Pressable onPress={()=>{go(0);pick(tabs.find(t=>box[t.id]>0)?.id)}} style={c.button}>
            <Text style={{color:gold,fontWeight:'800'}}>Vai alle richieste</Text>
          </Pressable>}
        </View>}
        {box.items.filter(item=>item.section===section).map(item=>
          <Review key={item.section+item.id+item.flags} item={item} busy={busy} open={preview===item.id} show={()=>show(item.id)} decide={op=>void load(op,item.id)}/>
        )}
        {(page>0||box[section]>12)&&<View style={c.row}>
          <Pressable accessibilityLabel="Precedente" style={c.icon} disabled={!page||busy} onPress={()=>go(page-1)}><ChevronLeft color={page?gold:'#604B51'}/></Pressable>
          <Text style={[c.sub,{flex:1,textAlign:'center'}]}>{page+1} / {Math.ceil(box[section]/12)}</Text>
          <Pressable accessibilityLabel="Successiva" style={c.icon} disabled={box[section]<=(page+1)*12||busy} onPress={()=>go(page+1)}><ChevronRight color={box[section]>(page+1)*12?gold:'#604B51'}/></Pressable>
        </View>}
        <View style={[c.row,c.card]}>
          <BellRing color={enabled?gold:'#BAA9B0'} size={21}/>
          <View style={{flex:1,gap:4}}>
            <Text style={c.white}>Avvisi privati</Text>
            <Text style={c.sub}>{!box.device?'Attiva le notifiche nell’app sul telefono.':enabled?'Nuove richieste sul tuo telefono':'Notifiche delle richieste disattivate'}</Text>
          </View>
          {box.device?<Switch accessibilityLabel="Avvisi privati" thumbColor={box.push?gold:'#ACA1AA'} trackColor={{true:'#CB2043',false:'#493D45'}} disabled={busy}
            value={box.push} onValueChange={v=>void load(v?'enable':'disable')}/>:
            <Pressable accessibilityLabel="Impostazioni notifiche" style={c.icon} onPress={()=>router.push('/impostazioni')}><ChevronRight color={gold}/></Pressable>}
        </View>
      </>}
    </ScrollView>
  </View>;
}

function Review({item,busy,decide,open,show}:{item:RequestItem;busy:boolean;open:boolean;show:()=>void;decide:(op:'remove'|'keep')=>void}){
  const [confirm,ask]=useState<'remove'|'keep'>(),[attempt,retry]=useState(0);
  const [source,set]=useState(''),[failed,fail]=useState(false);
  const audio=item.section==='songs',photo=item.section==='photos';
  const keep=photo||audio?(item.flags&&!item.hidden?'Mantieni':'Pubblica'):item.hidden?'Ripristina':'Archivia';
  const remove=audio?'Rifiuta':'Elimina';
  const question=confirm==='remove'?(audio?'Rifiutare questo coro?':'Eliminare definitivamente '+(photo?'questa foto?':'questo messaggio?')):
    keep==='Pubblica'?'Rendere il contenuto visibile a tutti?':item.hidden?'Rendere il messaggio di nuovo visibile?':'Chiudere le segnalazioni e mantenere il contenuto?';
  useEffect(()=>{
    set('');fail(false);ask(undefined);
    if(!open||(!audio&&!photo))return;
    let active=true;
    async function preview(){
      try{
        const uri=audio?(await client().storage.from('cori').createSignedUrl(item.id,600)).data?.signedUrl:
          'data:image/jpeg;base64,'+await terrace<string>('photo',{id:item.id});
        if(!uri)throw Error();
        if(active)set(uri);
      }catch{if(active)fail(true)}
    }
    void preview();
    return ()=>{active=false};
  },[open,audio,photo,item.id,attempt]);
  const canKeep=(!audio&&!photo)||(open&&!!source&&!failed);
  return <View style={c.card}>
    <View style={[c.row,{justifyContent:'space-between',flexWrap:'wrap'}]}>
      <Text style={c.kicker}>{item.flags?item.flags+(item.flags===1?' SEGNALAZIONE':' SEGNALAZIONI'):audio?'NUOVO CORO':'FOTO MATCHDAY'}</Text>
      <Text style={c.sub}>{new Date(item.stamp).toLocaleString('it-IT',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</Text>
    </View>
    <Text selectable style={{color:'white',fontSize:19,fontWeight:'900'}}>{item.title}</Text>
    {!!item.detail&&<Text selectable style={{color:'#E4D9DD',fontSize:16,lineHeight:22}}>{item.detail}</Text>}
    {item.hidden&&!!item.flags&&<Text style={{color:'#FF869F'}}>Nascosto in attesa di verifica</Text>}
    {(audio||photo||item.voice)&&(!open||failed?
      <Pressable accessibilityRole="button" style={c.button} onPress={()=>{if(failed)retry(n=>n+1);else show()}}>
        <Text style={c.white}>{failed?'Anteprima non disponibile · Riprova':audio?'Ascolta il coro':photo?'Apri la foto':'Apri il vocale'}</Text>
      </Pressable>:
      item.voice?<Voice review={voice} id={item.id} send={async()=>{}} busy={busy}/>:
      !source?<ActivityIndicator color={gold}/>:audio?<Listen uri={source}/>:<Image source={{uri:source}} resizeMode="contain" style={{width:'100%',height:350,backgroundColor:'#100F13',borderRadius:14}} onError={()=>fail(true)}/>)}
    {confirm&&<Text style={c.white}>{question}</Text>}
    <View style={c.row}>
      <Pressable accessibilityRole="button" disabled={busy} style={[c.button,{flex:1}]} onPress={()=>ask(confirm?undefined:'remove')}>
        {!confirm&&<X color="#FFA0A8" size={16}/>}<Text style={[c.white,{color:confirm?'white':'#FFA0A8'}]}>{confirm?'Annulla':remove}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" disabled={busy||(!canKeep&&confirm!=='remove')}
        style={[c.button,{flex:1.25,backgroundColor:confirm==='remove'?'#AF1432':'#FFDB91',opacity:!canKeep&&confirm!=='remove' ? .45 : 1}]}
        onPress={()=>{if(confirm){decide(confirm);ask(undefined)}else ask('keep')}}>
        {!confirm&&<Check size={16} color="#2A1016"/>}<Text style={[c.white,{color:confirm==='remove'?'white':'#2A1016'}]}>{confirm?'Conferma':keep}</Text>
      </Pressable>
    </View>
  </View>;
}

const c=StyleSheet.create({
 page:{flex:1,backgroundColor:'#0E0C10'},
 center:{alignItems:'center',justifyContent:'center',padding:24,gap:12},
 row:{flexDirection:'row',alignItems:'center',gap:10},
 hero:{overflow:'hidden',borderRadius:23,borderWidth:1,borderColor:'#854252',backgroundColor:'#461327'},
 head:{color:'white',fontWeight:'900',fontSize:29,letterSpacing:-.8},
 kicker:{color:gold,fontSize:11,fontWeight:'900',letterSpacing:1.45},
 sub:{color:'#C5B9C1',fontSize:13,lineHeight:18},
 white:{color:'white',fontWeight:'800',fontSize:15},
 card:{padding:16,borderRadius:20,borderWidth:1,borderColor:'#3B3039',backgroundColor:'#1E1920',gap:12},
 icon:{alignItems:'center',justifyContent:'center',height:44,width:44,borderRadius:22,backgroundColor:'#231D24'},
 tab:{borderWidth:1,borderColor:'#342B32',borderRadius:16,backgroundColor:'#1A161C',alignItems:'center',paddingVertical:12,gap:5,flex:1},
 active:{borderColor:'#DC3A5E',backgroundColor:'#64172D'},
 button:{borderRadius:13,minHeight:46,backgroundColor:'#332932',padding:8,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5},
});
