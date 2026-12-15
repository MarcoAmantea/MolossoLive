import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

// An original night stand silhouette, painted behind the match information.
export const StadiumLights = memo(function StadiumLights() {
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Svg width="100%" height="100%"
    viewBox="0 0 360 332" preserveAspectRatio="none" accessible={false}>
    <Defs>
      <RadialGradient id="light" rx="50%" ry="50%">
        <Stop offset="0" stopColor="#FFF5C9" stopOpacity={0.84}/>
        <Stop offset="21%" stopColor="#FFB8AA" stopOpacity={0.44}/>
        <Stop offset="1" stopColor="#FF685A" stopOpacity="0"/>
      </RadialGradient>
      <LinearGradient id="beam" x1="0%" y1="0%" x2="95%" y2="100%">
        <Stop offset="0" stopColor="#FFF4E4" stopOpacity={0.22}/>
        <Stop offset="1" stopColor="#FFC6C4" stopOpacity="0"/>
      </LinearGradient>
    </Defs>
    {[false,true].map(right=><G key={String(right)} transform={right?'translate(360 0) scale(-1 1)':undefined}>
      <Path d="M0 74 L32 80 192 221 28 186Z" fill="url(#beam)"/>
      <Path d="M16 82L7 165M21 82L16 165M10 124L18 124M12 108L19 108" stroke="#1B1018" strokeWidth="2"/>
      <Circle cx="18" cy="76" r="67" fill="url(#light)"/>
      <G transform="translate(2 66) rotate(12)">
        {Array.from({length:18},(_,i)=><Rect key={i} x={(i%6)*5.5} y={Math.floor(i/6)*5}
          width="4.25" height="3.3" rx=".8" fill="#FFF2DF" opacity=".92"/>)}
      </G>
    </G>)}
    <Path d="M0 142 Q180 207 360 142V332H0Z" fill="#100D13" opacity=".82"/>
    <Path d="M0 142 Q180 207 360 142 M0 180Q180 232 360 180" stroke="#F64E55" strokeWidth="2" opacity=".48"/>
    {Array.from({length:100},(_,i)=>{
      const x=(i*41)%360;
      return <Circle key={i} cx={x} cy={151+Math.sin(x*Math.PI/360)*32+(i*19)%28} r={i%3===0?1:.6}
        fill={i%5===0?'#FFDC94':'#FE5C67'} opacity={.22+(i%4)*.1}/>;
    })}
    <Path d="M0 188Q180 225 360 188 V332H0Z" fill="#100F13"/>
  </Svg>
  </View>;
});
