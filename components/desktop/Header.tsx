import {useEffect} from 'react';
import {useUnreadCheck} from '../BarTab';
import {NavButton} from './NavButton';
import {Link, usePathname} from 'expo-router';
import {Image,StyleSheet,Text,View} from 'react-native';
import {Radio,Clapperboard,MessagesSquare,Megaphone,Gamepad2,Menu,UserRound} from 'lucide-react-native';
import {CreatorSignature} from '../live/CreatorSignature';
import {useClub} from '../Stadium';
import {desktopWidth} from './layout';

const sections=[
 ['/', 'Live',Radio],['/media','Media',Clapperboard],['/chat','Bar del Molosso',MessagesSquare],
 ['/curva','Curva',Megaphone],['/museo','Arena',Gamepad2],
] as const;

export function DesktopHeader(){
  const path=usePathname();
  const {shows}=useClub();
  const {check,unread,count}=useUnreadCheck();
  const inTabs=sections.some(([href])=>href===path&&href!=='/chat');
  useEffect(()=>{if(inTabs)return check()},[check,inTabs]);
  return <View style={h.header}>
    <View style={h.frame}>
      <View style={h.brand}>
        <Link href="/" asChild><NavButton accessibilityLabel="Torna alla diretta">
          <Image source={require('../../assets/images/mascot.png')} resizeMode="contain" style={{width:48,height:52}}/>
        </NavButton></Link>
        <CreatorSignature live={false} width={600}/>
      </View>
      <View style={h.nav} role="navigation">
        {sections.map(([href,title,Icon])=>{
          const selected=path===href;
          const onAir=href==='/media'&&shows.length>0;
          return <Link key={href} href={href} asChild>
            <NavButton accessibilityLabel={onAir?'Media, trasmissione in diretta':title}
              accessibilityState={{selected}}
              look={({hovered,pressed}:{pressed:boolean;hovered?:boolean})=>[h.tab,(hovered||pressed)&&h.hover,selected&&h.selected]}>
              <Icon color={selected?'#FF657F':'#DED1D7'} size={18}/>
              <Text style={[h.text,selected&&h.selectedText]}>{title}</Text>
              {onAir&&<View style={h.dot}/>}
              {href==='/chat'&&((unread&&inTabs)||!!count)&&<View accessibilityLabel={unread&&inTabs?'Messaggi non letti':count+' online'} style={[h.dot,{backgroundColor:unread&&inTabs?'#FFD779':'#48DCA6'}]}/>}
            </NavButton>
          </Link>;
        })}
      </View>
      <View style={h.actions}>
        <Link href="/profilo" asChild><NavButton accessibilityLabel="Il mio profilo"
          look={({hovered}:{pressed:boolean;hovered?:boolean})=>[h.control,hovered&&h.hover]}><UserRound color="#FFE0AA" size={19}/></NavButton></Link>
        <Link href="/menu" asChild><NavButton accessibilityLabel="Menu"
          look={({hovered}:{pressed:boolean;hovered?:boolean})=>[h.control,{paddingHorizontal:15},hovered&&h.hover]}>
          <Menu color="#FFD298" size={18}/><Text style={h.text}>Menu</Text>
        </NavButton></Link>
      </View>
    </View>
  </View>;
}
const h=StyleSheet.create({
 header:{backgroundColor:'#120E13',borderBottomColor:'#FFFFFF20',borderBottomWidth:1},
 frame:{width:'100%',maxWidth:desktopWidth,height:82,paddingHorizontal:24,alignSelf:'center',flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},
 brand:{flexDirection:'row',alignItems:'center',gap:10,width:242},
 nav:{flexDirection:'row',alignItems:'center',gap:3},
 tab:{paddingHorizontal:14,height:44,borderRadius:13,flexDirection:'row',alignItems:'center',gap:8},
 selected:{backgroundColor:'#481321',borderColor:'#962D49',borderWidth:1,paddingHorizontal:13},
 text:{fontSize:14,fontWeight:'700',color:'#E6DCE1'},selectedText:{color:'#FFF'},
 dot:{width:8,height:8,backgroundColor:'#FF354D',borderRadius:4},
 actions:{flexDirection:'row',gap:10,alignItems:'center'},
 control:{minWidth:42,height:42,borderRadius:21,backgroundColor:'#241C23',borderColor:'#FFFFFF21',borderWidth:1,flexDirection:'row',alignItems:'center',gap:8,justifyContent:'center'},
 hover:{backgroundColor:'#402130'},
});
