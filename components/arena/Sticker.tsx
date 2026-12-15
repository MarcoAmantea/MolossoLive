import { Image,Text,View,StyleSheet,Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { LockKeyhole } from 'lucide-react-native';
import Svg,{Path,Rect,ClipPath,Defs,Text as Letter} from 'react-native-svg';
import { cards,rarity } from '@/lib/arena';

function Shirt({id}:{id:number}){
  const shape="M37 9 L15 17 2 40 19 50 26 39 23 90 Q50 96 77 90 L74 39 81 50 98 40 85 17 63 9 Q50 26 37 9Z";
  return <Svg width="100%" height="100%" viewBox="0 0 100 100">
    <Defs><ClipPath id={'kit'+id}><Path d={shape}/></ClipPath></Defs>
    <Path d={shape} fill={id===1?'#26B097':'#C30A27'}/>
    {[0,1,2,3,4].map(n=><Rect key={n} x={n*20+5} width="10" height="100" fill={id===1?'#0D897D':'#181319'} clipPath={'url(#kit'+id+')'}/>)}
    <Path d={shape} fill="none" stroke="#EEC89B" strokeWidth="1.4"/>
    <Path d="M37 10 Q50 27 63 10 M5 36 L21 45 M79 45 L95 36" strokeWidth="3" stroke="#FFE4BF" fill="none"/>
    <Letter x="50" y="36" fontSize="8" textAnchor="middle" fill="white" fontWeight="bold">NOCERA</Letter>
    <Letter x="50" y="74" fontSize="40" textAnchor="middle" fill="white" fontWeight="bold">{cards[id-1]?.[0].charAt(0)}</Letter>
  </Svg>;
}
export function Art({id}:{id:number}){
  const i=id-9;
  return <View style={c.art}>{i<0?<Shirt id={id}/>:<Image resizeMode="stretch" source={require('../../assets/images/album.png')}
    style={{position:'absolute',width:'400%',height:'400%',left:`${-100*(i%4)}%`,top:`${-100*Math.floor(i/4)}%`}}/>}</View>;
}
export function Sticker({id,count=1,open,large=false}:{id:number;count?:number;open?:()=>void;large?:boolean}){
  const name=cards[id-1]?.[0]??'';
  const rim=id>20?'#FFD058':id>12?'#A1D8FE':'#F36D75';
  return <Pressable disabled={!open} accessibilityRole={open?'button':undefined} accessibilityLabel={name+(count?' · '+rarity(id):' · mancante')}
    onPress={open} style={{width:large?'100%':'31.5%'}}>
    <LinearGradient colors={count?[rim,'#793841',rim]:['#40323D','#211D25','#392F39']} style={c.frame}>
      <View style={c.card}>
        {count?<Art id={id}/>:<View style={[c.art,{justifyContent:'center',alignItems:'center'}]}><LockKeyhole color="#8F7F89" size={22}/></View>}
        <Text numberOfLines={1} adjustsFontSizeToFit style={[c.name,{color:count?'white':'#B3A3AF',fontSize:large?19:12}]}>{name}</Text>
        <Text style={[c.kind,{color:count?rim:'#AB9DA9',fontSize:large?13:9}]}>{rarity(id)}</Text>
        <Text style={c.num}>{String(id).padStart(2,'0')}</Text>
        {count>1&&<Text style={c.n}>×{count}</Text>}
      </View>
    </LinearGradient>
  </Pressable>
}
const c=StyleSheet.create({
  frame:{padding:2,borderRadius:11},card:{padding:4,borderRadius:10,backgroundColor:'#171318',alignItems:'center'},
  art:{width:'100%',aspectRatio:1,overflow:'hidden',borderRadius:7,backgroundColor:'#2B222A'},
  name:{fontWeight:'900',marginTop:5,textAlign:'center',width:'100%'},
  kind:{marginVertical:3,fontWeight:'800',textTransform:'uppercase',letterSpacing:0.35},
  num:{position:'absolute',left:3,top:3,fontWeight:'900',color:'#FFF',backgroundColor:'#100E13D9',fontSize:10,borderRadius:5,padding:3},
  n:{position:'absolute',right:3,top:3,color:'#341B10',backgroundColor:'#FFDC82',fontSize:11,fontWeight:'900',padding:3,borderRadius:5},
})
