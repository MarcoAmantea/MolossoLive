import { useId } from 'react';
import { Image as NativeImage, View } from 'react-native';
import Svg, { ClipPath, Defs, Image, Path } from 'react-native-svg';

// Preserve the supplied artwork, including its black stripes. Clip only the outer canvas.
export function ClubBadge({size = 70,onReady}:{size?:number;onReady?:()=>void}) {
  const clip = 'shield'+useId().replace(/[^a-zA-Z0-9]/g,'');
  const badge=<Svg width={size*0.79} height={size} viewBox="110 80 227 290" accessibilityLabel="Nocerina 1910">
    <Defs><ClipPath id={clip}>
      <Path d="M223.5 81 Q260 119 333 116 C345 231 302 330 223.5 368 C145 330 102 231 114 116 Q187 119 223.5 81Z"/>
    </ClipPath></Defs>
    <Image x={0} y={0} width={447} height={447} href={require('../assets/brand/nocerina.png')} clipPath={'url(#'+clip+')'}/>
  </Svg>;
  if(!onReady)return badge;
  // Android SVG skips onLoad on a memory-cache hit. The ordinary Image also
  // signals readiness when revisiting a frame with a previously loaded badge.
  return <View style={{alignSelf:'center'}}>
    {badge}
    <NativeImage source={require('../assets/brand/nocerina.png')} onLoad={onReady}
      style={{width:1,height:1,position:'absolute',opacity:0}}/>
  </View>;
}
