import {useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,Animated,Image,Modal,PanResponder,Platform,Pressable,ScrollView,StyleSheet,Text,View,useWindowDimensions} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {ArrowRight,ChevronLeft,Radio,Clapperboard,MessagesSquare,Megaphone,Gamepad2} from 'lucide-react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {router,usePathname} from 'expo-router';
import {guideKey} from '@/lib/experience';
import {NotificationInvite} from './NotificationInvite';

export const stops=[
 {name:'Live',Icon:Radio,image:require('../assets/matchday/san-francesco-sera.jpg'),title:'Il San Francesco,\novunque sei.',hint:'Risultato, cronaca e radiocronaca',body:'Tocca Matchday per seguire le azioni. Quando c’è la diretta, scegli chi ascoltare in “Segui la partita”.'},
 {name:'Media',Icon:Clapperboard,image:require('../assets/matchday/tramonto.png'),title:'Due voci,\nuna passione.',hint:'Notizie e video delle due testate',body:'Filtra le notizie di Nocerina Live e ForzaNocerina. Tocca un video per guardarlo qui o usa la freccia per condividerlo.'},
 {name:'Bar',Icon:MessagesSquare,image:require('../assets/matchday/san-francesco.jpg'),title:'C’è posto anche\nper te al Bar.',hint:'Chat live, vocali e reazioni',body:'Il nickname è solo tuo. Collega la tessera dal Profilo per ritrovarla anche su un nuovo telefono. Tieni premuto un messaggio per rispondere.'},
 {name:'Curva',Icon:Megaphone,image:require('../assets/matchday/san-francesco.jpg'),title:'Fai sentire\nla tua voce.',hint:'Foto Matchday, cori e suoni',body:'Ascolta i cori nel Canzoniere o scegli una cornice in Foto Matchday e condividi lo scatto con gli amici.'},
 {name:'Arena',Icon:Gamepad2,image:require('../assets/images/arena.png'),title:'Tocca a te\nentrare in campo.',hint:'Rigori, pronostici, figurine e quiz',body:'Apri la bustina gratis ogni giorno. Nei duelli ti alterni tra tiro e parata. Per votare i giocatori dopo la gara, apri il menu di Live e scegli Pagelle.'}
] as const;

export function FirstVisit(){
 const path=usePathname();
 const [seen,setSeen]=useState<boolean>();
 useEffect(()=>{
   let active=true;
   AsyncStorage.getItem(guideKey).then(v=>{if(active)setSeen(v==='1')}).catch(()=>{if(active)setSeen(true)});
   return ()=>{active=false};
 },[]);
 if(seen===undefined||path!=='/')return null;
 if(seen)return <NotificationInvite/>;
 return <Guide close={()=>{setSeen(true);void AsyncStorage.setItem(guideKey,'1').catch(()=>{})}}/>;
}

export function Guide({close}:{close:()=>void}){
 const [step,go]=useState(0);
 const {width,height}=useWindowDimensions();
 const insets=useSafeAreaInsets();
 const current=stops[step]!;
 const last=step===stops.length-1;
 const fade=useRef(new Animated.Value(1)).current;
 const [reduce,disable]=useState(true);
 useEffect(()=>{
   void AccessibilityInfo.isReduceMotionEnabled?.().then(disable).catch(()=>{});
   const sub=AccessibilityInfo.addEventListener('reduceMotionChanged',disable);
   return ()=>sub?.remove();
 },[]);
 useEffect(()=>{
   if(reduce){fade.setValue(1);return}
   fade.setValue(.4);
   const transition=Animated.timing(fade,{toValue:1,duration:230,useNativeDriver:Platform.OS!=='web'});
   transition.start();return ()=>transition.stop();
 },[step,fade,reduce]);
 const gesture=useRef(PanResponder.create({
   onMoveShouldSetPanResponder:(_,g)=>Math.abs(g.dx)>18&&Math.abs(g.dx)>Math.abs(g.dy)*1.6,
   onPanResponderRelease:(_,g)=>{if(Math.abs(g.dx)>45)go(i=>Math.max(0,Math.min(stops.length-1,i+(g.dx<0?1:-1))))}
 })).current;
 return <Modal transparent animationType={reduce?'none':'fade'} onRequestClose={()=>step?go(step-1):close()} statusBarTranslucent>
   <ScrollView bounces={false} contentContainerStyle={[c.dim,{paddingTop:insets.top+15,paddingBottom:insets.bottom+15}]}>
    <View style={c.panel} accessibilityViewIsModal>
     <Animated.View {...gesture.panHandlers} style={{opacity:fade}}>
      <View style={{height:Math.min(height*.32,width*.64,280),minHeight:134,backgroundColor:'#220D16'}}>
       <Image resizeMode="cover" source={current.image} style={c.image} accessible={false}/>
       <LinearGradient colors={['#080509AA','#23031211','#171319']} style={StyleSheet.absoluteFill}/>
       <View style={c.top}>
        <Image source={require('../assets/images/mascot.png')} style={{height:40,width:40}} resizeMode="contain"/>
        <Text style={c.brand}>MOLOSSO<Text style={{color:'#FF5970'}}>LIVE</Text></Text>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Salta la guida" style={c.skip}><Text style={c.label}>Salta</Text></Pressable>
       </View>
      </View>
      <View style={c.words} accessibilityLiveRegion="polite">
       <Text style={c.gold}>{current.name.toUpperCase()}   /   0{step+1} DI 05</Text>
       <Text style={[c.title,{fontSize:width<360?25:30}]} accessibilityRole="header">{current.title}</Text>
       <Text style={c.copy}>{current.body}</Text>
      </View>
     </Animated.View>
     {current.name==='Bar'&&<Pressable accessibilityRole="button" onPress={()=>{close();router.push('/profilo')}} style={{padding:12,alignItems:'center'}}><Text style={c.gold}>Apri la tessera del tifoso</Text></Pressable>}
     <View style={c.tabs}>
      {stops.map(({Icon,name},i)=><Pressable key={name} onPress={()=>go(i)} accessibilityRole="button" accessibilityState={{selected:step===i}} accessibilityLabel={'Guida '+name}
       style={[c.icon,step===i&&c.active]}><Icon size={21} color={step===i?'white':'#D2BEC9'}/></Pressable>)}
     </View>
     <View style={c.actions}>
      {step>0&&<Pressable style={c.back} accessibilityRole="button" accessibilityLabel="Passaggio precedente" onPress={()=>go(step-1)}><ChevronLeft color="white"/></Pressable>}
      <Pressable style={c.next} onPress={()=>last?close():go(step+1)} accessibilityRole="button">
       <Text style={c.label}>{last?'Fine':'Avanti'}</Text><ArrowRight size={19} color="white"/>
      </Pressable>
     </View>
    </View>
   </ScrollView>
 </Modal>;
}
const c=StyleSheet.create({
 dim:{backgroundColor:'#040307EB',flexGrow:1,justifyContent:'center',alignItems:'center',paddingHorizontal:14},
 panel:{maxWidth:422,width:'100%',backgroundColor:'#171319',borderRadius:26,borderWidth:1,borderColor:'#70404C',overflow:'hidden'},
 image:{width:'100%',height:'100%',position:'absolute'},
 top:{flexDirection:'row',alignItems:'center',gap:6,padding:14},
 brand:{flex:1,fontSize:15,fontWeight:'900',fontStyle:'italic',color:'white'},
 skip:{minHeight:44,borderRadius:24,justifyContent:'center',paddingHorizontal:14,backgroundColor:'#100A10CC'},
 words:{paddingHorizontal:22,gap:10,marginTop:-13},
 gold:{fontSize:12,letterSpacing:1.55,fontWeight:'800',color:'#FFD18D'},
 title:{fontWeight:'900',color:'#FFF9F7',letterSpacing:-.6},
 copy:{fontSize:16,lineHeight:23,color:'#E5DCE1',minHeight:94},
 tabs:{margin:16,flexDirection:'row',justifyContent:'space-between',gap:4},
 icon:{alignItems:'center',justifyContent:'center',height:46,flex:1,borderRadius:16,backgroundColor:'#282129'},
 active:{backgroundColor:'#B71636',borderColor:'#FF7489',borderWidth:1},
 actions:{flexDirection:'row',gap:10,paddingHorizontal:16,paddingBottom:18},
 back:{width:52,justifyContent:'center',alignItems:'center',borderRadius:17,backgroundColor:'#32262F'},
 next:{flex:1,minHeight:52,flexDirection:'row',gap:8,alignItems:'center',justifyContent:'center',backgroundColor:'#C41938',borderRadius:17},
 label:{fontSize:16,fontWeight:'800',color:'white'}
});
