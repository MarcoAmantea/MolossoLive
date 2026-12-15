import { Animated, Image, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg,{ Circle,Ellipse,G,Line,Path,Rect,Defs,RadialGradient,Stop } from 'react-native-svg';
import { field,type Aim,type Shot } from '@/lib/arena';

export function Ball({size}:{size:number}){
  return <Svg width={size} height={size} viewBox="0 0 100 100">
    <Defs><RadialGradient id="ballLight" cx=".35" cy=".29" r=".72"><Stop offset="0" stopColor="white"/><Stop offset=".65" stopColor="#F4F4ED"/><Stop offset="1" stopColor="#778196"/></RadialGradient></Defs>
    <Circle cx="50" cy="50" r="48" stroke="#181923" strokeWidth="2" fill="url(#ballLight)"/>
    <Path d="M37 5L39 15 22 27 9 25Q17 11 37 5M72 9L62 21 75 37 94 32Q87 16 72 9M96 60L81 62 70 81 78 89Q92 79 96 60M20 85L32 75 52 85 48 98Q32 98 20 85M4 63L17 58 16 38 4 36Q-1 48 4 63M47 29L66 44 58 64 35 61 31 40Z" fill="#121522"/>
    <Path d="M22 27L16 38 31 40M39 15L47 29 62 21M75 37L66 44 81 62M70 81L58 64 52 85M32 75L35 61 17 58" stroke="#2B2C35" fill="none" strokeWidth="1.7"/>
    <Path d="M37 43L46 36 58 44 48 41Z" fill="#E62336"/>
  </Svg>
}
function Keeper({dive}:{dive:boolean}){
  return <Svg width="100%" height="100%" viewBox="0 0 120 132">
    {[-1,1].map(side=><G key={side} transform={side<0?'translate(120,0) scale(-1,1)':''}>
      <Path d="M60 75L64 90 76 90 82 109 83 126 100 126 94 119 91 89 76 68Z" fill="#042133"/>
      <Path d="M78 97L92 95 94 119 83 119Z" fill="#12ADAC"/>
      <Path d="M84 120L94 118 101 125 82 126Z" fill="#FCD554"/>
      <Path d={dive?'M74 47L91 36 97 12':'M75 47L91 68 108 55'} stroke="#042637" strokeWidth="16" strokeLinecap="round" fill="none"/>
      <Path d={dive?'M74 47L91 36 97 12':'M75 47L91 68 108 55'} stroke="#1FD8C8" strokeWidth="11" strokeLinecap="round" fill="none"/>
      <G transform={dive?'translate(-10,-47)':'translate(0,0)'}>
        <Path d="M101 52L100 44 104 48 111 40 119 48 112 58Z" fill="#FFF2D3" stroke="#2D2218" strokeWidth="1.5"/>
        <Path d="M102 53L110 59" stroke="#FFB322" strokeWidth="5"/>
      </G>
    </G>)}
    <Path d="M38 43L52 36H68L83 43 75 78 46 78Z" fill="#16CBBE" stroke="#013B43" strokeWidth="2"/>
    <Path d="M40 43L60 57 81 43 77 57 60 65 44 57Z" fill="#045466"/>
    <Path d="M53 39V29H67V39L60 45Z" fill="#C77D4B"/>
    <Path d="M49 18Q60 8 71 18L70 30Q60 45 50 30Z" fill="#EBA36C" stroke="#3B1A16" strokeWidth="1.4"/>
    <Path d="M48 26L45 14Q52 4 67 10L73 15 71 26 66 18 53 19Z M53 25H57V27H53Z M63 25H67V27H63Z" fill="#271413"/>
  </Svg>;
}
function Stadium(){
  return <>
    <Image source={require('../../assets/images/arena.png')} style={{width:'100%',height:'46%'}} resizeMode="stretch"/>
    <LinearGradient colors={['#577F41','#1B6341','#072E28']} style={{height:'54%'}}/>
    <View style={StyleSheet.absoluteFill}><Svg viewBox="0 0 1000 1250" width="100%" height="100%">
      {Array.from({length:9},(_,i)=><Path key={i} d={'M'+(i*128-40)+' 575h64L'+(i*320-650)+' 1250h-160Z'} fill="#D6F493" opacity={.087}/>)}
      <Path d="M0 675H1000M0 845H1000" stroke="#FDFFF4" opacity=".8" strokeWidth="6"/>
      <Path d="M82 675L116 598H884L918 675Z" fill="#09261D" opacity=".57"/>
      <Rect x="82" y="396" width="836" height="279" fill="#101321" opacity=".58"/>
      {Array.from({length:39},(_,i)=><Line key={i} x1={82+i*22} x2={116+i*768/38} y1="396" y2="620" stroke="#F0F6FF" strokeOpacity=".56" strokeWidth="2"/>)}
      {Array.from({length:13},(_,i)=><Path key={i} d={'M82 '+(396+i*23)+'L116 '+(396+i*18.7)+'H884L918 '+(396+i*23)} fill="none" stroke="#E3ECFF" opacity=".51" strokeWidth="2"/>)}
      <Path d="M82 680V396H918V680" stroke="#1B1924" strokeWidth="22" fill="none"/>
      <Path d="M82 680V396H918V680" stroke="#FFFAE5" strokeWidth="15" fill="none"/>

      <Ellipse cx="500" cy="1138" rx="34" ry="11" fill="white"/>
    </Svg></View>
  </>;
}

export function Pitch({width:w,t,aim,shot,marker}:{width:number;t:Animated.Value;aim:Aim;shot?:Shot;marker?:Aim}){
  const u=(point:Aim)=>point.x*field.width/200;
  const v=(point:Aim)=>field.line-(field.line-field.bar)*point.y/100;
  const tx=u(aim)*w,ty=(v(aim)-field.ball)*w;
  const side=(shot?.keeper??0)/100;
  const interp=(outputRange:number[],inputRange=[0,1])=>t.interpolate({inputRange,outputRange});
  const end=shot?.outcome==='save'?1.035:1;
  return <View style={{width:w,height:w*field.height,overflow:'hidden',borderRadius:22,backgroundColor:'#221C21'}}>
    <Stadium/>
    <Animated.View style={{position:'absolute',width:w*.186,height:w*.024,left:w*.407,top:w*.661,borderRadius:99,
      backgroundColor:'#0006',transform:[{translateX:interp([0,0,side*w*.36],[0,.16,1])}]}}/>
    <Animated.View style={{position:'absolute',width:w*.245,height:w*.27,top:w*.41,left:w*.3775,transform:[
      {translateX:interp([0,0,side*w*.36],[0,.16,1])},
      {translateY:interp([0,w*.016,aim.y>60?-w*.08:0,side&&aim.y<50?w*.058:aim.y>60?-w*.04:0],[0,.19,.68,1])},
      {rotate:t.interpolate({inputRange:[0,.18,1],outputRange:['0deg','0deg',Math.sign(side)*65+'deg']})}
    ]}}><Keeper dive={!!shot}/></Animated.View>
    {marker&&<View style={StyleSheet.absoluteFill}><Svg width="100%" height="100%" viewBox="0 0 1000 1250">
      <Path d={'M500 1074 Q'+(500+u(marker)*500)+' 735 '+(500+u(marker)*1000)+' '+(v(marker)*1000)}
        stroke="#FFFADB" strokeWidth="7" strokeDasharray="9,16" fill="none"/>
      <Circle cx={500+u(marker)*1000} cy={v(marker)*1000} r="36" fill="#F51D4570" stroke="#FFF" strokeWidth="6"/>
    </Svg></View>}
    <Animated.View style={{position:'absolute',width:w*.16,height:w*.037,left:w*.42,top:w*1.12,borderRadius:55,backgroundColor:'#0007',transform:[
      {translateX:interp([0,tx])},{translateY:interp([0,-w*.46])},{scale:interp([1,.37])}]}}/>
    <Animated.View style={{position:'absolute',left:w*.425,top:w*(field.ball-.075),transform:[
      {translateX:interp([0,tx])},{translateY:interp([0,ty*.53-w*.079,ty*end],[0,.5,1])},
      {scale:interp([1,.38])},{rotate:t.interpolate({inputRange:[0,1],outputRange:['0deg',tx>0?'425deg':'-425deg']})}
    ]}}><Ball size={w*.15}/></Animated.View>
  </View>;
}
