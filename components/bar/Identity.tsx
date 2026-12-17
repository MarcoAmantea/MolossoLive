import {useEffect,useRef,useState} from 'react';
import {Animated,AccessibilityInfo,ImageBackground,Platform,Pressable,StyleSheet,Switch,Text,TextInput,View} from 'react-native';
import Svg,{Path,Circle,Ellipse,G} from 'react-native-svg';
import {LinearGradient} from 'expo-linear-gradient';
import {BadgeCheck,Crown} from 'lucide-react-native';
import {Avatar,grade} from '@/lib/fan';
import {blocked} from '@/lib/chat';
import {cities} from '../FanPanels';
import {s} from '../Stadium';
import {a,Action,gold} from '../arena/Common';
import {SharePrint} from '../SharePrint';
import {stickers,type Card,type Details,type Paper} from '@/lib/barSocial';

export function Sticker({i}:{i:number}){
 const dark='#21141B',tan='#D48A4D',cream='#FFE4BB',happy=[0,1,4,6,8,9].includes(i),size=happy?32:17;
 return <View style={{alignItems:'center',maxWidth:154,alignSelf:'center'}}>
 <Svg width={102} height={92} viewBox="0 0 120 108">
 <G rotation={[-8,4,0,9,-7,8,0,-6,9,0][i]} origin="60,54" stroke={dark} strokeWidth={3} strokeLinejoin="round">
 <Path d="M25 29Q60 -4 95 29L107 74Q92 96 60 95Q28 96 13 74Z" fill={tan}/>
 <Path d="M31 19L10 22L5 55L20 50L37 25M89 19L110 22L115 55L100 50L83 25" fill="#57302A"/>
 <Path d="M51 12Q60 7 69 12L65 40L80 57H40L55 40Z" fill={cream} stroke="none"/>
 {[40,80].map(x=><G key={x}>
 <Ellipse cx={x} cy={43} rx={11} ry={12} fill="white"/>
 {i===4?<Path d={`M${x} 51l-9 -10q0 -9 9 -3q9 -6 9 3Z`} fill="#EC123C" stroke="none"/>:
 i===8||i===7&&x===40?<Path d={`M${x-8} 44q8 -11 16 0`} fill="none"/>:<><Circle cx={x+(x<60?3:-3)} cy={44} r={5} fill={dark}/><Circle cx={x+1} cy={41} r={2} fill="white" stroke="none"/></>}
 <Path d={`M${x-13} ${x===40?size:32}l26 ${x===40?7:-7}`} strokeWidth={5} strokeLinecap="round"/>
 </G>)}
 <Ellipse cx={60} cy={69} rx={27} ry={happy?19:12} fill={dark}/>
 {happy&&<Ellipse cx={60} cy={79} rx={11} ry={9} fill="#F26176"/>}
 <Path d="M60 51C21 32 14 84 48 72L60 66L72 72C106 84 99 32 60 51" fill={cream}/>
 <Path d="M48 51Q60 45 72 51Q67 66 60 64Q53 66 48 51" fill={dark}/>
 <Path d="M17 77Q60 98 103 77L105 94Q60 114 15 94Z" fill="#D81335"/>
 <Path d="M27 83L25 96M48 89L47 100M72 89L73 100M93 83L95 96" strokeWidth={9}/>
 {i===3&&<Path d="M91 46Q75 69 92 65Q104 64 91 46" fill="#61C9FF"/>}
 {i===2&&<Path d="M77 66h28v8h-18q-10 15-10-8" fill="#FFE389"/>}
 </G></Svg>
 <Text style={{color:'#FFF3CF',textAlign:'center',fontStyle:'italic',fontWeight:'900',fontSize:13}}>{stickers[i]}</Text></View>
}
const covers=[require('../../assets/matchday/san-francesco-sera.jpg'),require('../../assets/matchday/tramonto.png'),require('../../assets/matchday/san-francesco.jpg')];
function Halo(){
 const value=useRef(new Animated.Value(0)).current;
 useEffect(()=>{const anim=Animated.loop(Animated.sequence([0.9,0].map(toValue=>Animated.timing(value,{toValue,duration:1500,useNativeDriver:Platform.OS!=='web'}))));
 let alive=true;void AccessibilityInfo.isReduceMotionEnabled().then(v=>{if(!v&&alive)anim.start()}).catch(()=>{});
 return ()=>{alive=false;anim.stop()}},[value]);
 return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill,{borderWidth:3,borderColor:gold,borderRadius:18,opacity:value}]}/>
}
export function FanCard({card,owner,champion,online}:{card:Card;owner:boolean;champion:boolean;online:boolean}){
 const g=grade(card.xp,owner),e=card.extra,t=card.stats;
 const medals=[owner&&'👑 Fondatore',champion&&'🏆 Molosso della settimana',!!card.number&&card.number<=100&&'🏅 Pioniere',card.badge==='Fuori Sede'&&'🌍 Fuori sede',
 t?.streak&&'❤️ Cuore rossonero',t?.quiz&&'🧠 Quiz completato',t&&t.picks>=3&&'🔮 Il Profeta',t&&t.games>=10&&'🏟 Sempre presente',t&&t.wins>=10&&'⚽ Fuoriclasse',t&&t.cards>=24&&'📚 Storico molosso',t&&t.likes>=100&&'🔥 Anima della Curva',t&&t.cups>0&&'🏆 Trofei · '+t.cups].filter(Boolean);
 return <>
  <ImageBackground source={covers[e?.cover??0]} style={{overflow:'hidden',borderRadius:18,backgroundColor:'#260A15'}}>
   <LinearGradient colors={['#08071050','#180D16FA']} style={{padding:14,alignItems:'center',gap:6}}>
    <View style={[s.row,{alignSelf:'stretch',justifyContent:'space-between'}]}><Text style={a.kicker}>1910 {card.number?'· #'+String(card.number).padStart(4,'0'):''}</Text>{online&&<Text style={{color:'#72FFAB',fontSize:12,fontWeight:'800'}}>● Online</Text>}</View>
    {owner&&<Crown color={gold} fill="#B67324"/>}
    <View style={{borderRadius:44,borderColor:owner||champion?gold:'#F9274B',padding:3,borderWidth:2}}><Avatar value={card.avatar} size={66}/></View>
    <View style={s.row}><Text style={a.heading}>{card.name}</Text>{owner&&<BadgeCheck size={20} color={gold}/>}</View>
    {owner&&<Text style={a.gold}>Marco Amantea · Fondatore</Text>}
    <Text style={a.gold}>{g.title} · Lv {g.level}</Text>
    <Text style={a.sub}>{[card.badge,card.city&&cities.get(card.city)?.name].filter(Boolean).join(' · ')}</Text>
   </LinearGradient>
   {owner&&<Halo/>}
  </ImageBackground>
  {!!e?.bio&&<Text style={s.body}>{e.bio}</Text>}
  {!!e?.since_year&&<Text style={a.sub}>Rossonero dal {e.since_year}</Text>}
  {!!e?.favourite&&<Text style={a.sub}>Il mio idolo · {e.favourite}</Text>}
  {!!e?.memory&&<Text style={a.sub}>Partita del cuore · {e.memory}</Text>}
  {t&&<View style={s.row}>{[['Messaggi',t.messages],['Duelli vinti',t.wins],['Figurine',t.cards]].map(([k,n])=><View key={k} style={[s.flex,{alignItems:'center'}]}><Text style={a.heading}>{n}</Text><Text style={a.sub}>{k}</Text></View>)}</View>}
  {!!medals.length&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:5}}>{medals.map(x=><Text key={String(x)} style={[a.gold,a.chip]}>{x}</Text>)}</View>}
 </>
}
export const field={color:'white',fontSize:16,borderRadius:12,padding:12,backgroundColor:'#110C11',minHeight:46};
export function EditCard({card,save,busy}:{card:Card;save:(v:Details)=>void;busy:boolean}){
 const [form,set]=useState<Details>(card.extra??{bio:'',favourite:'',memory:'',city_visible:false,stats_visible:false,cover:0});
 const [year,type]=useState(String(form.since_year??''));
 const ok=(!year||(+year>=1910&&+year<=new Date().getFullYear()))&&![form.bio,form.memory,form.favourite].some(t=>t&&blocked(t));
 return <>
  <Text style={a.sub}>I testi che scrivi saranno visibili nel Bar. Lascia vuoti i campi che preferisci tenere privati.</Text>
  <View style={s.row}>{covers.map((source,i)=><Pressable key={i} style={s.flex} accessibilityLabel={'Copertina '+(i+1)} accessibilityRole="button" onPress={()=>set({...form,cover:i})}>
  <ImageBackground source={source} style={{height:62,borderRadius:10,overflow:'hidden',borderWidth:2,borderColor:form.cover===i?gold:'transparent'}}/></Pressable>)}</View>
  {(['bio','favourite','memory'] as const).map((k,i)=><TextInput key={k} value={form[k]??''} maxLength={[100,40,60][i]} placeholder={['La tua storia in una frase','Giocatore preferito','Partita del cuore'][i]} placeholderTextColor="#B6AAB2" style={field} onChangeText={v=>set({...form,[k]:v})}/>)}
  <TextInput style={field} value={year} placeholder="Tifoso dal… (anno)" placeholderTextColor="#B6AAB2" maxLength={4} keyboardType="number-pad" onChangeText={type}/>
  {(['city_visible','stats_visible'] as const).map((k,i)=><View key={k} style={s.row}><Text style={[s.flex,s.label]}>{i?'Mostra statistiche e trofei':'Mostra la città della tessera'}</Text><Switch value={form[k]} onValueChange={v=>set({...form,[k]:v})}/></View>)}
  {!ok&&<Text style={a.gold}>Verifica l’anno e il linguaggio.</Text>}
  <Action disabled={busy||!ok} onPress={()=>save({...form,since_year:year?Number(year):undefined})}>Salva scheda</Action>
 </>
}
export function FrontPage({paper,winner}:{paper?:Paper;winner?:string}){
 const ref=useRef<View>(null);
 if(!paper?.date&&!winner)return <Text style={a.sub}>Disponibile dopo la prossima gara.</Text>;
 const dark='#2C1818';
 return <>
 <View ref={ref} collapsable={false} style={{padding:18,alignItems:'center',backgroundColor:'#FFEFCD',gap:14}}>
  <Text style={[a.kicker,{color:'#AB1126'}]}>MOLOSSOLIVE   /   1910</Text>
  <Text style={{color:dark,fontSize:26,fontWeight:'900',fontStyle:'italic',textAlign:'center'}}>{winner?'Molosso della settimana':'La Gazzetta del Bar'}</Text>
  <ImageBackground source={covers[0]} style={{width:'100%'}}><View style={{alignItems:'center',paddingVertical:36,backgroundColor:'#20020C90',gap:6}}>
    <Text style={[a.gold,{fontSize:28}]}>{winner?'🏆':paper?.score}</Text><Text style={a.heading}>{winner??(paper?.home+' · '+paper?.away)}</Text>
  </View></ImageBackground>
  {paper&&<><Text style={[a.kicker,{color:dark}]}>{new Date(paper.date).toLocaleDateString('it-IT')}</Text>
  <Text style={{color:dark,textAlign:'center',fontSize:17,fontWeight:'700',lineHeight:27}}>{paper.fans} autori · {paper.messages} messaggi{'\n'}{paper.applause} reazioni · {paper.cheers} incitamenti{'\n'}{paper.picks} pronostici esatti</Text></>}
  <Text style={[a.kicker,{color:'#AB1126'}]}>Nocera nel cuore</Text>
 </View>
 <SharePrint target={ref} name="Gazzetta-del-Bar"/>
 {paper&&<Text style={a.sub}>Chat da 30 minuti prima a 150 minuti dopo il calcio d’inizio. Solo dati aggregati, senza nomi o citazioni.</Text>}
 </>
}
