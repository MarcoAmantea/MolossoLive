import { useState, type ReactNode } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Browser from 'expo-web-browser';
import { ArrowUpRight, Globe, Info, MapPin, X } from 'lucide-react-native';
import { typography } from '@/constants/theme';

const website = 'marcoamantea.it';

export function CreatorSignature({live, width, trigger}: {live: boolean; width: number;trigger?:ReactNode}) {
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);
  const close = () => setVisible(false);
  async function visit() {
    setFailed(false);
    try {
      await Browser.openBrowserAsync('https://' + website, {toolbarColor: '#23151A'});
    } catch {
      setFailed(true);
    }
  }

  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={trigger?'Chi ha creato MolossoLive':'MolossoLive, creata da Marco Amantea'}
      accessibilityHint="Apri la presentazione dello sviluppatore"
      onPress={() => {setFailed(false); setVisible(true)}}
      style={({pressed}) => [!trigger&&s.brand, pressed && s.pressed]}>
      {trigger??<><Text style={[s.logo, {fontSize:Math.min(23,Math.max(14,(width-186)/7.3))}]}
        numberOfLines={1} adjustsFontSizeToFit>
        MOLOSSO <Text style={{color:'#FF465E'}}>LIVE</Text>
      </Text>
      <View style={s.credit}>
        <Text style={[s.byline, width < 355 && {fontSize:11}]}>
          {width < 360 ? 'di ' : 'Creata da '}<Text style={s.author}>Marco Amantea</Text>
        </Text>
        <Info size={13} color="#FFCC88"/>
      </View></>}
    </Pressable>
    {visible && <Modal transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={s.dim}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close}/>
        <View style={s.panel} accessibilityViewIsModal>
          <ScrollView bounces={false}>
            <View style={s.cover}>
              <Image source={require('../../assets/images/marco-amantea.jpg')} style={s.portrait}
                resizeMode="cover" accessible={false}/>
              <LinearGradient colors={['#18141800','#18141800','#181418']} locations={[0,0.6,1]} style={StyleSheet.absoluteFill}/>
              <Text style={s.project}>MOLOSSO <Text style={{color:'#FF5369'}}>LIVE</Text></Text>
            </View>
            <View style={s.content}>
              <Text accessibilityRole="header" style={s.name}>Marco Amantea</Text>
              <View style={s.details}>
                <Text style={s.role}>Web Developer</Text>
                <View style={s.location}>
                  <MapPin size={15} color="#FFA2AF"/>
                  <Text style={s.city}>Nocera Inferiore</Text>
                </View>
              </View>
              <Text style={s.story}>Ho ideato e sviluppato MolossoLive in ogni sua parte. L’ho creata per chi canta al San Francesco e per chi tifa da lontano.</Text>
              <Pressable accessibilityRole="link" accessibilityLabel={'Visita ' + website}
                style={({pressed}) => [s.link, pressed && s.pressed]} onPress={visit}>
                <Globe size={19} color="#FFD991"/>
                <Text style={s.url}>{website}</Text>
                <ArrowUpRight size={20} color="#FFD991"/>
              </Pressable>
              {failed && <Text accessibilityLiveRegion="polite" style={s.error}>Impossibile aprire il sito. Riprova tra poco.</Text>}
            </View>
          </ScrollView>
          <Pressable accessibilityRole="button" accessibilityLabel="Chiudi presentazione" onPress={close} style={s.close}>
            <X size={21} color="white"/>
          </Pressable>
        </View>
      </View>
    </Modal>}
  </>;
}

const s = StyleSheet.create({
  brand: {flex:1,minHeight:48,justifyContent:'center',gap:1},
  logo: {...typography.display,fontSize:23,letterSpacing:-1,color:'white',paddingRight:3},
  credit: {flexDirection:'row',alignItems:'center',gap:5},
  byline: {flexShrink:1,fontSize:12,color:'#E0C8CD'},
  author: {color:'#FFDA9A',fontWeight:'700'},
  pressed: {opacity:0.72},
  dim: {flex:1,justifyContent:'center',alignItems:'center',paddingHorizontal:20,paddingVertical:44,backgroundColor:'#050305CF'},
  panel: {width:'100%',maxWidth:380,maxHeight:'100%',overflow:'hidden',borderRadius:24,borderColor:'#85414D',borderWidth:1,backgroundColor:'#181418'},
  cover: {width:'100%',aspectRatio:1.55,overflow:'hidden',justifyContent:'flex-end'},
  portrait: {position:'absolute',top:0,left:0,width:'100%',height:'155%'},
  project: {paddingHorizontal:22,fontStyle:'italic',fontWeight:'900',color:'white',fontSize:14,letterSpacing:0.6},
  close: {position:'absolute',top:10,right:10,borderRadius:22,width:44,height:44,alignItems:'center',justifyContent:'center',backgroundColor:'#100E10CF'},
  content: {paddingHorizontal:22,paddingBottom:22,paddingTop:6},
  name: {...typography.title,fontSize:27,lineHeight:34,color:'white'},
  details: {flexDirection:'row',flexWrap:'wrap',alignItems:'center',columnGap:14,rowGap:4,marginTop:4},
  role: {fontWeight:'700',fontSize:14,color:'#FFD991'},
  location: {flexDirection:'row',alignItems:'center',gap:4},
  city: {color:'#F6DAE1',fontSize:14},
  story: {...typography.body,color:'#EBE5E8',marginVertical:18},
  link: {flexDirection:'row',alignItems:'center',gap:10,padding:14,borderRadius:15,borderWidth:1,borderColor:'#754049',backgroundColor:'#341A21'},
  url: {flex:1,color:'white',fontSize:16,fontWeight:'700'},
  error: {marginTop:10,color:'#FFB6BE',fontSize:14},
});
