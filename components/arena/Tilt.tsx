import {useEffect,useRef,type PropsWithChildren} from 'react';
import {Animated,PanResponder,Platform,StyleSheet} from 'react-native';
import {Accelerometer} from 'expo-sensors';
import {LinearGradient} from 'expo-linear-gradient';

export function Tilt({enabled,children}:PropsWithChildren<{enabled:boolean}>){
 const x=useRef(new Animated.Value(0)).current,y=useRef(new Animated.Value(0)).current;
 function move(dx:number,dy:number){
   x.setValue(Math.min(1,Math.max(-1,dx)));
   y.setValue(Math.min(1,Math.max(-1,dy)));
 }
 useEffect(()=>{
   if(!enabled||Platform.OS==='web')return;
   let live=true,sub:{remove:()=>void}|undefined;
   void Accelerometer.isAvailableAsync().then(ok=>{
    if(ok&&live)sub=Accelerometer.addListener(v=>move(v.x*2,v.z-.4));
   }).catch(()=>{});
   return ()=>{live=false;sub?.remove()};
 },[enabled]);
 if(!enabled)return <>{children}</>;
 const pan=PanResponder.create({onMoveShouldSetPanResponder:(_,g)=>Math.abs(g.dx)>6,onPanResponderMove:(_,g)=>move(g.dx/90,g.dy/100),onPanResponderRelease:()=>move(0,0)});
 const tilt=(v:Animated.Value)=>v.interpolate({inputRange:[-1,1],outputRange:['-14deg','14deg']});
 return <Animated.View {...pan.panHandlers} style={{transform:[{perspective:700},{rotateX:tilt(y)},{rotateY:tilt(x)}],overflow:'hidden',borderRadius:14}}>
  {children}
  <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill,{transform:[{translateX:Animated.multiply(x,115)}]}]}>
   <LinearGradient style={StyleSheet.absoluteFill} start={{x:0,y:.3}} end={{x:1,y:.7}} colors={['#00000000','#60F2FF18','#FF98D944','#FFFFDF77','#92FFFF44','#00000000']}/>
  </Animated.View>
 </Animated.View>
}
