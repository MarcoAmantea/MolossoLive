import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as SplashScreen from 'expo-splash-screen';

const stadium = require('../assets/matchday/san-francesco-sera.jpg');
const motto = 'Ovunque mi porti la vita, il cuore resta a Nocera.';

export function Welcome({finish}:{finish:()=>void}) {
  const {width,height}=useWindowDimensions();
  // Frame the panorama independently of screen height so both curves stay in view.
  const panorama=Math.min(width*.72,height*.40);
  const photoTop=height*.49-panorama*.5;
  const size=Math.min(200,width*.45,height*.207);
  const crestTop=height*.186;
  const type=Math.min(width*.092,height*.049,44);
  const [ready,setReady]=useState(false);
  const opacity=useRef(new Animated.Value(1)).current;
  const reveal=useRef(new Animated.Value(0)).current;
  const words=useRef(new Animated.Value(0)).current;

  useEffect(()=>{
    // Local artwork should never keep the launch screen open indefinitely.
    const timeout=setTimeout(()=>setReady(true),650);
    return ()=>clearTimeout(timeout);
  },[]);
  useEffect(()=>{
    if(!ready)return;
    void SplashScreen.hideAsync().catch(()=>{});
    let active=true;
    const animation=Animated.sequence([
      Animated.parallel([
        Animated.timing(reveal,{toValue:1,duration:390,useNativeDriver:true}),
        Animated.timing(words,{toValue:1,duration:520,delay:125,
          easing:Easing.out(Easing.cubic),useNativeDriver:true}),
      ]),
      Animated.delay(1850),
      Animated.timing(opacity,{toValue:0,duration:280,useNativeDriver:true}),
    ]);
    const timeout=setTimeout(finish,3100);
    void AccessibilityInfo.isReduceMotionEnabled().catch(()=>false).then(reduced=>{
      if(!active)return;
      if(reduced){reveal.setValue(1);words.setValue(1)}
      animation.start(({finished})=>{if(active&&finished)finish()});
    });
    return ()=>{active=false;clearTimeout(timeout);animation.stop()};
  },[ready,words,reveal,opacity,finish]);

  return <Animated.View style={[StyleSheet.absoluteFill,c.splash,{opacity}]} accessibilityViewIsModal>
    <Pressable onPress={finish} style={c.screen} accessibilityLabel={motto+' Tocca per entrare.'} accessibilityRole="button">
      <Animated.View style={[StyleSheet.absoluteFill,{opacity:reveal}]}>
        <Image source={stadium} style={c.image} resizeMode="cover" blurRadius={22}/>
        <LinearGradient style={StyleSheet.absoluteFill} colors={['#0C080BEF','#470A19BE','#08080A','#08080A','#2B0811E8','#09070B']}
          locations={[0,.18,photoTop/height,(photoTop+panorama)/height,.81,1]}/>
        <View style={{position:'absolute',top:photoTop,width:'100%',height:panorama}}>
          <Image source={stadium} style={c.image} resizeMode="cover" onLoadEnd={()=>setReady(true)}/>
          <LinearGradient style={StyleSheet.absoluteFill} colors={['#08080A','#08080A00','#08080A00','#08080A']}
            locations={[0,.24,.68,1]}/>
        </View>
      </Animated.View>
      <View style={[c.brand,{top:height*.075}]}>
        <Text maxFontSizeMultiplier={1.08} style={[c.wordmark,{fontSize:Math.min(height*.043,34)}]}>Molosso<Text style={{color:'#FF344E'}}>Live</Text></Text>
        <Text maxFontSizeMultiplier={1.1} style={c.city}>NOCERA INFERIORE</Text>
      </View>
      <Image source={require('../assets/images/crest.png')} resizeMode="contain" style={{width:size,height:size,position:'absolute',top:crestTop}}/>
      <Animated.View style={[c.statement,{top:height*.683,
        opacity:words,transform:[{translateY:words.interpolate({inputRange:[0,1],outputRange:[18,0]})}]}]}>
        <Text maxFontSizeMultiplier={1.1} style={[c.intro,{fontSize:type*.55}]}>Ovunque mi porti la vita,</Text>
        <Text maxFontSizeMultiplier={1.1} style={[c.title,{fontSize:type,lineHeight:type*1.12}]}>il cuore resta</Text>
        <Text maxFontSizeMultiplier={1.1} style={[c.title,{fontSize:type*1.23,lineHeight:type*1.44,color:'#FFD18B'}]}>a Nocera.</Text>
        <View style={c.footer}>
          <View style={c.line}/><Text style={c.year}>1910</Text><View style={c.line}/>
        </View>
      </Animated.View>
    </Pressable>
  </Animated.View>;
}
const c=StyleSheet.create({
  splash:{zIndex:100,elevation:40,backgroundColor:'#0A0A0A'},
  screen:{flex:1,alignItems:'center',justifyContent:'center',overflow:'hidden'},
  image:{width:'100%',height:'100%'},
  brand:{position:'absolute',alignItems:'center',gap:4},
  wordmark:{color:'#FFF',letterSpacing:-1.3,fontWeight:'900',fontStyle:'italic'},
  city:{fontWeight:'800',fontSize:10,letterSpacing:3,color:'#FFE0BA'},
  statement:{position:'absolute',width:'100%',alignItems:'center'},
  intro:{color:'#FFEFDE',fontWeight:'600',marginBottom:6},
  title:{fontWeight:'900',fontStyle:'italic',letterSpacing:-1,color:'white'},
  footer:{flexDirection:'row',gap:13,alignItems:'center',marginTop:16},
  line:{width:40,height:2,backgroundColor:'#DC1335'},
  year:{color:'#FFE3C0',letterSpacing:3,fontSize:13,fontWeight:'900'},
});
