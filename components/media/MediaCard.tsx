import {useDesktop} from '../desktop/layout';
import { memo, useState } from 'react';
import {Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import {ReadingText} from '@/components/Reading';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Bookmark, ChevronRight, ExternalLink, Play, Share2 } from 'lucide-react-native';
import { gradients } from '@/constants/theme';
import { covers, published, publisherName, type MediaItem } from '@/lib/media';
import { activeStream } from '@/lib/matchday';
import { StadiumLights } from '@/components/live/StadiumLights';

function Cover({ videoId }: { videoId: string }) {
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
    </LinearGradient>}
    {uri && <Image key={uri} source={{uri}} style={[StyleSheet.absoluteFill, {opacity:loaded ? 1 : 0}]}
      contentFit="cover" cachePolicy="memory-disk" recyclingKey={uri} onError={downgrade}
      onLoad={({source}) => source.width > 0 && source.width < 300 ? downgrade() : setLoaded(true)} />}
    <LinearGradient style={StyleSheet.absoluteFill} colors={['#00000066','#00000008','#08090B99']}/>
    <LinearGradient colors={gradients.metallic} style={c.play} start={{x:0,y:0}} end={{x:0.9,y:1}}>
      <Play size={17} color="#231607" fill="#231607" style={{marginLeft:3}} />
    </LinearGradient>
  </View>;
}

const labels: Record<string,string> = {
  highlights: 'Highlights', intervista:'Intervista', conferenza:'Conferenza stampa',
  diretta:'Replay', live:'Replay',
};

const shortDate=new Intl.DateTimeFormat('it-IT',{
  timeZone:'Europe/Rome',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23',
});

export const MediaCard = memo(function MediaCard({item, onOpen, featured, marked, toggle}: {
  marked:boolean;toggle:(item:MediaItem)=>void;
  item: MediaItem; onOpen: (item: MediaItem) => void; featured:boolean;
}) {
  const desktop=useDesktop();
  const video = item.videoId;
  const publisher=publisherName(item.source);
  const forza=publisher==='ForzaNocerina';
  const live=!!video && !!activeStream([item],Date.now());
  const label=live?'In diretta':labels[item.kind]??(
    /integrale/i.test(item.title)?'Partita integrale':
    /puntata/i.test(item.title)?'Trasmissione':
    /post[ -]partita/i.test(item.title)?'Dopo gara':'Video');
  const [notice,tell]=useState('');
  async function share(){
    const url=video?'https://www.youtube.com/watch?v='+video:item.url;
    tell('');
    try{
      if(Platform.OS!=='web')await Share.share({title:item.title,message:item.title+'\n'+url});
      else if(navigator.share)await navigator.share({title:item.title,url});
      else {await navigator.clipboard.writeText(url);tell('Link copiato')}
    }catch(error){if(!(error instanceof Error&&error.name==='AbortError'))tell(url)}
  }
  return <View style={[c.card,featured&&c.featured,desktop&&{flex:1,minHeight:116,paddingHorizontal:18,paddingVertical:18}]}>
    <Pressable onPress={()=>onOpen(item)} accessibilityRole={video||Platform.OS!=='web'?'button':'link'}
    accessibilityLabel={(video?'Riproduci '+label:'Leggi articolo')+'. '+item.title+'. '+publisher+', '+published(item.published_at)}
    style={({pressed})=>[{gap:8},pressed&&c.pressed]}>
    <View style={[c.top,!video&&{paddingRight:80}]}>
      <View style={[c.dot,forza&&c.goldDot]}/>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[c.publisher,forza&&c.gold]}>{publisher}</Text>
      <Text style={c.time}>{shortDate.format(new Date(item.published_at))}</Text>
    </View>
    <View style={c.row}>
      <View style={c.text}>
        <ReadingText numberOfLines={video?3:4} style={[c.title,desktop&&{fontSize:18,lineHeight:24}]}>{item.title}</ReadingText>
        {!!video&&label!=='Video'&&<Text style={[c.category,live&&c.live]}>{label}</Text>}
      </View>
      {video?<Cover key={video} videoId={video}/>:Platform.OS==='web'?<ExternalLink color="#A99CA5" size={16}/>:<ChevronRight color="#A99CA5" size={17}/>}
    </View>
    </Pressable>
    {!video&&<Pressable accessibilityRole="button" accessibilityState={{selected:marked}}
      accessibilityLabel={(marked?'Rimuovi dai salvati ':'Salva articolo ')+item.title} onPress={()=>toggle(item)}
      style={[c.share,{right:featured?49:44}]}>
      <Bookmark size={18} color={marked?'#FFD78B':'#D7C6CA'} fill={marked?'#FFD78B':'transparent'}/>
    </Pressable>}
    <Pressable accessibilityRole="button" accessibilityLabel={'Condividi '+item.title} onPress={share}
     style={[c.share,{right:featured?5:0}]}><Share2 color="#F6CF98" size={17}/></Pressable>
    {!!notice&&<Text selectable accessibilityLiveRegion="polite" style={c.gold}>{notice}</Text>}
  </View>;
});

const c=StyleSheet.create({
  card:{paddingHorizontal:6,paddingVertical:14,gap:8,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:'#FFFFFF29'},
  featured:{borderRadius:18,borderWidth:1,borderBottomWidth:1,backgroundColor:'#22191F',paddingHorizontal:14,marginBottom:8},
  pressed:{opacity:.75,backgroundColor:'#381C25'},
  top:{flexDirection:'row',alignItems:'center',gap:6,flexWrap:'wrap',paddingRight:36,minHeight:22},
  share:{position:'absolute',top:3,width:44,height:44,alignItems:'center',justifyContent:'center'},
  row:{flexDirection:'row',alignItems:'center',gap:10},
  text:{flex:1,minWidth:0,gap:4},
  dot:{width:7,height:7,borderRadius:4,backgroundColor:'#FF536A'},
  goldDot:{backgroundColor:'#FFC26D'},
  publisher:{fontSize:13,fontWeight:'800',color:'#FF99AA',flexShrink:1},
  gold:{color:'#FFCE88'},
  time:{fontSize:12,color:'#C2B8BF',marginLeft:'auto',fontVariant:['tabular-nums']},
  title:{fontSize:16,lineHeight:21,letterSpacing:-.25,fontWeight:'700',color:'#FCF7FA'},
  category:{fontSize:12,color:'#C6BBC3',fontWeight:'600'},
  live:{color:'#FF7385'},
  cover:{width:'32%',maxWidth:141,aspectRatio:1.55,borderRadius:11,overflow:'hidden',alignItems:'center',justifyContent:'center',backgroundColor:'#33101C'},
  play:{width:31,height:31,borderRadius:16,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'#FFF2B0',elevation:3},
});
