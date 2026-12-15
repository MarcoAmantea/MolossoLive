import { memo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight, Clock3, Newspaper, Play } from 'lucide-react-native';
import { colors, gradients, typography } from '@/constants/theme';
import { covers, published, type MediaItem } from '@/lib/media';
import { activeStream } from '@/lib/matchday';
import { StadiumLights } from '@/components/live/StadiumLights';

function Cover({ videoId, label }: { videoId: string; label: string }) {
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const uri = covers(videoId)[index];
  function downgrade() {
    setLoaded(false);
    setIndex(value => value === index ? value + 1 : value);
  }
  return <View style={c.cover}>
    {!loaded && <LinearGradient style={StyleSheet.absoluteFill} colors={['#9D152B', '#170D16']}>
      <StadiumLights />
      <Text style={c.backdrop}>MOLOSSO LIVE</Text>
    </LinearGradient>}
    {uri && <Image key={uri} source={{uri}} style={[StyleSheet.absoluteFill, {opacity:loaded ? 1 : 0}]}
      contentFit="cover" cachePolicy="memory-disk" recyclingKey={uri} onError={downgrade}
      onLoad={({source}) => source.width > 0 && source.width < 300 ? downgrade() : setLoaded(true)} />}
    <LinearGradient style={StyleSheet.absoluteFill} colors={['#00000066','#00000008','#08090B99']}/>
    <View style={c.tag}><Text numberOfLines={1} style={c.tagText}>{label}</Text></View>
    <LinearGradient colors={gradients.metallic} style={c.play} start={{x:0,y:0}} end={{x:0.9,y:1}}>
      <Play size={26} color="#231607" fill="#231607" style={{marginLeft:3}} />
    </LinearGradient>
  </View>;
}

const labels: Record<string,string> = {
  highlights: 'Highlights', intervista:'Intervista', conferenza:'Conferenza stampa',
  diretta:'Replay', live:'Replay',
};

export const MediaCard = memo(function MediaCard({item, onOpen}: {
  item: MediaItem; onOpen: (item: MediaItem) => void;
}) {
  const video = item.videoId;
  const time = published(item.published_at);
  const label = video && activeStream([item],Date.now()) ? 'In diretta' : labels[item.kind] ?? 'Video';
  return <Pressable onPress={() => onOpen(item)} accessibilityRole={video ? 'button' : 'link'}
    accessibilityLabel={(video ? 'Riproduci ' + label : 'Leggi articolo') + '. ' + item.title + '. ' + item.source + ', ' + time}
    style={({pressed})=>[c.card,pressed && c.pressed]}>
    {video && <Cover key={video} videoId={video} label={label}/>}
    <LinearGradient colors={gradients.card} style={c.body} start={{x:0,y:0}} end={{x:1,y:0.8}}>
      {!video && <View style={c.byline}>
        <View style={c.mark}><Newspaper color="#FF8797" size={16}/></View>
        <Text style={[c.publisher,c.grow]}>{item.source}</Text>
        <ChevronRight color="#CCC1C8" size={17} />
      </View>}
      <Text style={[c.title,video && c.videoTitle]}>{item.title}</Text>
      <View style={c.metadata}>
        {video && <Text style={c.channel}>{item.source}</Text>}
        <View style={c.time}>
          <Clock3 size={12} color="#B5ABB2"/>
          <Text style={c.timestamp}>{time}</Text>
        </View>
      </View>
    </LinearGradient>
  </Pressable>;
});

const c = StyleSheet.create({
  card:{borderRadius:21,borderColor:'#FFFFFF1C',borderWidth:1,overflow:'hidden',backgroundColor:colors.card},
  pressed:{opacity:0.78},
  cover:{width:'100%',aspectRatio:16/9,alignItems:'center',justifyContent:'center',backgroundColor:'#33101C'},
  backdrop:{position:'absolute',bottom:14,left:16,color:'#F7E5DF',fontWeight:'900',letterSpacing:2,fontStyle:'italic',fontSize:12},
  tag:{position:'absolute',top:12,left:12,backgroundColor:'#100E13DF',borderRadius:9,paddingHorizontal:9,paddingVertical:6,
    borderWidth:1,borderColor:'#FFFFFF33',maxWidth:'86%'},
  tagText:{color:'#FFE394',fontWeight:'800',fontSize:10,letterSpacing:1.2,textTransform:'uppercase'},
  play:{width:58,height:58,borderRadius:29,alignItems:'center',justifyContent:'center',borderWidth:1.5,borderColor:'#FFF2B0',
    shadowColor:'#000',shadowOpacity:0.45,shadowOffset:{width:0,height:4},shadowRadius:8,elevation:5},
  body:{padding:16,gap:11},
  byline:{flexDirection:'row',alignItems:'center',gap:9},
  mark:{height:28,width:28,borderRadius:9,backgroundColor:'#501622',alignItems:'center',justifyContent:'center'},
  publisher:{fontSize:13,fontWeight:'700',color:'#F4C8CE'},
  grow:{flex:1},
  title:{...typography.title,fontSize:17,lineHeight:23,color:'#FBFAFB',letterSpacing:-0.25},
  videoTitle:{fontSize:19,lineHeight:25},
  metadata:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:7},
  channel:{color:'#F4D693',fontWeight:'600',fontSize:12},
  time:{flexDirection:'row',alignItems:'center',gap:5},
  timestamp:{color:'#C1B8BF',fontSize:12,fontVariant:['tabular-nums']},
});
