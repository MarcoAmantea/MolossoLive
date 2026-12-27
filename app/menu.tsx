import {ChartNoAxesCombined} from 'lucide-react-native';
import {total,useInbox} from '@/services/ownerInbox';
import {PrivacyLinks} from '@/components/Community';
import {useEffect,useRef,useState} from 'react';
import {Animated,Image,Platform,Pressable,Share,StyleSheet,Text,View,useWindowDimensions} from 'react-native';
import {FormScroll} from '@/components/KeyboardFrame';
import {LinearGradient} from 'expo-linear-gradient';
import {router} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Activity,Bell,Radio,ChevronRight,ClipboardList,Globe2,Heart,Newspaper,Pencil,Share2,ShieldCheck,X,type LucideIcon} from 'lucide-react-native';
import {Avatar,grade,useFan} from '@/lib/fan';
import {BarAdmin,OwnerBadge,useBarRole} from '@/components/BarAdmin';
import {CreatorSignature} from '@/components/live/CreatorSignature';
import {Progress,World} from '@/components/FanPanels';
import {s,useClub} from '@/components/Stadium';
import {a,gold} from '@/components/arena/Common';
import {finishedGames} from '@/lib/matchday';

const site='https://molossolive.netlify.app';
function Row({icon:Icon,label,open=false}:{icon:LucideIcon;label:string;open?:boolean}){
  return <View style={c.row}>
    <Icon color={gold} size={19}/><Text style={[s.flex,s.label]}>{label}</Text>
    <ChevronRight color="#C4ACB5" size={16} style={open?{transform:[{rotate:'90deg'}]}:undefined}/>
  </View>;
}
function InboxEntry(){
  const {box}=useInbox('');
  const count=box?total(box):undefined;
  return <Pressable accessibilityRole="button" onPress={()=>router.push('/amministratore')}>
    <LinearGradient colors={['#562537','#271921']} start={{x:0,y:0}} end={{x:1,y:1}}
      style={{flexDirection:'row',alignItems:'center',padding:14,gap:10,borderRadius:18,borderWidth:1,borderColor:'#9B6944'}}>
      <ShieldCheck color={gold} size={25}/>
      <View style={{flex:1,gap:4}}>
        <Text style={{color:'#FFE1A8',fontWeight:'900',fontSize:16}}>Area amministratore</Text>
        <Text style={{color:'#EDCED3',fontSize:12}}>Cori · Foto · Segnalazioni</Text>
      </View>
      {count!==undefined&&<Text accessibilityLabel={count+' da gestire'} style={{minWidth:27,padding:5,textAlign:'center',backgroundColor:count?'#C61C3F':'#45313B',borderRadius:15,color:'white',fontWeight:'900'}}>{count}</Text>}
      <ChevronRight color={gold} size={16}/>
    </LinearGradient>
  </Pressable>;
}

export default function Menu(){
  const {width}=useWindowDimensions(), {top,bottom}=useSafeAreaInsets();
  const {info}=useFan(),role=useBarRole(info?.player);
  const {data}=useClub();
  const last=finishedGames(data.matches)[0];
  const xp=info?.xp??0,rank=grade(xp,role?.can_manage);
  const [section,show]=useState(''),[notice,tell]=useState('');
  const slide=useRef(new Animated.Value(1)).current;
  useEffect(()=>{
    const animation=Animated.timing(slide,{toValue:0,duration:220,useNativeDriver:Platform.OS!=='web'});
    animation.start();return ()=>animation.stop();
  },[slide]);
  const close=()=>router.canGoBack()?router.back():router.replace('/');
  async function share(){
    tell('');
    try {
      if(Platform.OS==='web'){
        if(navigator.share)await navigator.share({title:'MolossoLive',url:site});
        else {await navigator.clipboard.writeText(site);tell('Link copiato');}
      } else await Share.share({title:'MolossoLive',message:'Segui la Nocerina su MolossoLive 🔴⚫ '+site});
    } catch (e){if(!(e instanceof Error&&e.name==='AbortError'))tell(site)}
  }
  function entry(icon:LucideIcon,label:string,action?:()=>void){
    const open=section===label;
    return <Pressable accessibilityRole="button" accessibilityState={action?undefined:{expanded:open}}
      onPress={action??(()=>show(open?'':label))} style={({pressed})=>pressed&&{opacity:.65}}>
      <Row icon={icon} label={label} open={open}/>
    </Pressable>;
  }
  const size=Math.min(width*.92,390);
  return <View style={{flex:1,alignItems:'flex-end',overflow:'hidden',backgroundColor:'#07050BC2'}}>
    <Pressable accessibilityLabel="Chiudi menu" accessibilityRole="button" style={StyleSheet.absoluteFill} onPress={close}/>
    <Animated.View style={{width:size,flex:1,backgroundColor:'#120F14',transform:[{translateX:Animated.multiply(slide,size)}]}}>
      <FormScroll contentContainerStyle={{paddingBottom:bottom+28}}>
        <View style={{overflow:'hidden'}}>
          <Image source={require('../assets/matchday/san-francesco-sera.jpg')} style={{position:'absolute',width:'100%',height:'100%'}}/>
          <LinearGradient colors={['#17050BDF','#67122B80','#120F14']} style={{padding:18,paddingTop:top+10,gap:12}}>
            <View style={s.row}><Text style={[a.kicker,s.flex]}>MOLOSSO LIVE</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Chiudi" onPress={close} style={c.close}><X color="white" size={20}/></Pressable>
            </View>
            <Pressable style={s.row} onPress={()=>router.push('/profilo')} accessibilityRole="button" accessibilityLabel="Tessera del tifoso">
              <Avatar value={info?.avatar} size={54}/>
              <View style={[s.flex,{gap:3}]}><Text numberOfLines={1} adjustsFontSizeToFit style={s.title}>{info?.nickname||'Il mio profilo'}</Text>
                <Text style={a.gold}>{rank.title} · Liv. {rank.level}</Text>
              </View><ChevronRight color="white" size={19}/>
            </Pressable>
            {role?.can_manage&&<OwnerBadge/>}
          </LinearGradient>
        </View>
        <View style={{paddingHorizontal:16,gap:12}}>
          {role?.can_manage&&role.owner===info?.player&&<InboxEntry/>}
          <View style={[c.group,{backgroundColor:'#391522',borderColor:'#87344B'}]}>
            {role?.can_manage&&entry(Radio,'Regia Live',()=>router.push('/regia'))}
            {entry(Pencil,'Modifica profilo',()=>router.push({pathname:'/profilo',params:{modify:'1'}}))}
            {entry(Bell,'Impostazioni e notifiche',()=>router.push('/impostazioni'))}
          </View>
          <View style={c.group}>
            {entry(ChartNoAxesCombined,'Statistiche stagionali',()=>router.push('/statistiche'))}
            {entry(ClipboardList,'Pagelle',()=>router.push('/pagelle'))}
            {last&&entry(Newspaper,'Gazzetta del Molosso',()=>router.push({pathname:'/gazzetta',params:{id:last.id}}))}
            {entry(Globe2,'Molossi nel mondo')}
            {section==='Molossi nel mondo'&&<World revision={info?.city??''}/>}
            {entry(Activity,'I miei progressi')}
            {section==='I miei progressi'&&<Progress xp={xp} owner={role?.can_manage}/>}
          </View>
          {role?.can_manage&&<BarAdmin/>}
          <View style={c.group}>
            {entry(Share2,'Condividi MolossoLive',share)}
            {!!notice&&<Text selectable style={[a.gold,{padding:12}]}>{notice}</Text>}
            <CreatorSignature width={width} live={false} trigger={<Row icon={Heart} label="Chi ha creato MolossoLive"/>}/>
            {entry(ShieldCheck,'Privacy e regolamento')}
            {section==='Privacy e regolamento'&&<View style={{gap:10,padding:14}}>
              <PrivacyLinks/>
              <Text style={a.sub}>Nel Bar gli altri tifosi vedono nickname, settore, foto e messaggi. La mappa mostra conteggi per città. Dal pulsante + del Bar puoi scegliere se mostrare città e statistiche nella tua tessera.</Text>
              <Text style={a.sub}>Rispetta gli altri, evita spam e non pubblicare dati personali. Tieni premuto un messaggio per segnalarlo o bloccare chi lo ha scritto.</Text>
              <Text style={a.sub}>Le notifiche della chat possono mostrare il testo sullo schermo bloccato. Puoi disattivarle dalle impostazioni.</Text>
            </View>}
          </View>
        </View>
      </FormScroll>
    </Animated.View>
  </View>
}
const c=StyleSheet.create({
  row:{...s.row,gap:12,minHeight:50,paddingHorizontal:14,paddingVertical:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:'#FFFFFF12'},
  group:{backgroundColor:'#201B22',borderRadius:18,overflow:'hidden',borderColor:'#FFFFFF18',borderWidth:1},
  close:{width:42,height:42,alignItems:'center',justifyContent:'center',borderRadius:24,backgroundColor:'#140F16D9'},
});
