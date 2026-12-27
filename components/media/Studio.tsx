import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Play, Radio } from 'lucide-react-native';
import type { StudioShow } from '@/lib/matchday';

export function Studio({shows,open}:{shows:StudioShow[];open:(item:StudioShow)=>void}) {
  if(!shows.length)return null;
  return <LinearGradient colors={['#71132C','#36131F','#1E141B']} start={{x:0,y:0}} end={{x:1,y:0.65}} style={s.card}>
    <View style={s.heading}>
      <Radio size={16} color="#FFE2DB"/>
      <Text style={s.label} accessibilityRole="header">IN ONDA ORA</Text>
      <View style={s.line}/>
      <Text style={s.tv}>YouTube</Text>
    </View>
    {shows.map((show,i)=><Pressable key={show.videoId} accessibilityRole="button"
      accessibilityLabel={'Guarda in diretta su '+show.station+' · '+show.title}
      onPress={()=>open(show)} style={({pressed})=>[s.row,i>0&&s.second,pressed&&{opacity:.7}]}>
      <View style={s.poster}>
        <Image source={{uri:'https://i.ytimg.com/vi/'+show.videoId+'/mqdefault.jpg'}} resizeMode="cover" style={StyleSheet.absoluteFill}/>
        <View style={s.shade}/>
        <View style={s.play}><Play color="#34131E" fill="#34131E" size={15}/></View>
      </View>
      <View style={s.copy}>
        <Text style={s.station} numberOfLines={1} adjustsFontSizeToFit>{show.station}</Text>
        <Text style={s.title} numberOfLines={2}>{show.title}</Text>
      </View>
    </Pressable>)}
  </LinearGradient>;
}
const s=StyleSheet.create({
  card:{borderRadius:19,borderWidth:1,borderColor:'#BF405A',paddingHorizontal:13,paddingBottom:12,paddingTop:10,gap:9},
  heading:{flexDirection:'row',alignItems:'center',gap:7},
  label:{fontSize:11,fontWeight:'900',letterSpacing:1.3,color:'white'},
  line:{flex:1,height:1,backgroundColor:'#FFC5C842'},
  tv:{fontSize:12,fontWeight:'700',color:'#F4D6D9'},
  row:{flexDirection:'row',alignItems:'center',gap:12},
  second:{paddingTop:9,borderTopWidth:1,borderColor:'#FFFFFF24'},
  poster:{width:'31%',maxWidth:118,minHeight:52,aspectRatio:16/9,overflow:'hidden',borderRadius:11,backgroundColor:'#2C101B',alignItems:'center',justifyContent:'center'},
  shade:{...StyleSheet.absoluteFillObject,backgroundColor:'#19051045'},
  play:{backgroundColor:'#FFD78F',borderRadius:17,width:30,height:30,alignItems:'center',justifyContent:'center',paddingLeft:2},
  copy:{flex:1,gap:3},
  station:{fontWeight:'800',fontSize:12,color:'#FFD990'},
  title:{fontSize:15,lineHeight:19,fontWeight:'700',color:'white'},
});
