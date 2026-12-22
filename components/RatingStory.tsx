import { useEffect, useRef, useState } from 'react';
import { Image, Modal, PixelRatio, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Sharing from 'expo-sharing';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import { Crown, Share2, X } from 'lucide-react-native';
import type { Match } from '@/services/club';
import type { Recap } from '@/lib/useRatings';
import { displayRating } from '@/lib/ratings';
import { gradients, surfaces } from '@/constants/theme';
import { s } from './Stadium';

const native = Platform.OS === 'ios' || Platform.OS === 'android';
const ink = '#221306';
const gold = '#FFDC81';

export function RatingStory({game,recap,close}:{game:Match;recap:Recap;close:()=>void}) {
  const view = useRef<View>(null);
  const {width,height} = useWindowDimensions();
  const w = Math.min(382,width-40,Math.max(228,(height-218)*9/16));
  const unit = w/320;
  const [laidOut,setLaidOut] = useState(false);
  const [loaded,setLoaded] = useState(false);
  const [attempt,retry] = useState(0);
  const [uri,setUri] = useState('');
  const [sharing,setSharing] = useState(false);
  const [error,setError] = useState('');
  const {summary,personal} = recap;
  const [winner,...others] = summary.ranked;

  useEffect(()=>{
    if (!native || !laidOut || !loaded) return;
    let active = true;
    let file = '';
    setUri('');
    setError('');
    // iOS uses points and the display scale. Android resizes the bitmap in pixels.
    const scale = Platform.OS==='ios' ? PixelRatio.get() : 1;
    const frame = requestAnimationFrame(async()=>{
      try {
        file = await captureRef(view,{format:'png',result:'tmpfile',width:1080/scale,height:1920/scale});
        if (active) setUri(file);
        else releaseCapture(file);
      } catch {
        if (active) setError('Impossibile creare la grafica.');
      }
    });
    return ()=>{
      active = false;
      cancelAnimationFrame(frame);
      if (file) releaseCapture(file);
    };
  },[w,attempt,laidOut,loaded]);

  async function share() {
    if (!uri || sharing) return;
    setSharing(true);
    setError('');
    try {
      if (!(await Sharing.isAvailableAsync())) {
        setError('Il dispositivo non offre la condivisione di file.');
        return;
      }
      await Sharing.shareAsync(uri,{mimeType:'image/png',UTI:'public.png',dialogTitle:'Condividi le pagelle'});
    } catch {
      setError('Condivisione non riuscita. Riprova.');
    } finally { setSharing(false) }
  }
  if (!winner || summary.average===null) return null;
  const date = new Date(game.kickoff).toLocaleDateString('it-IT',{timeZone:'Europe/Rome',day:'2-digit',month:'long',year:'numeric'});
  const type = (size:number,color=gold) => ({color,fontSize:size*unit,fontWeight:'900' as const,textAlign:'center' as const});
  const tagline = { ...type(10),letterSpacing:1.9*unit };
  return <Modal visible animationType="slide" onRequestClose={()=>{if(!sharing)close()}}>
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.center}>
        <View style={[s.row,{width:w}]}>
          <Text style={[s.label,s.flex]}>{personal ? 'Le mie pagelle' : 'Pagelle dei tifosi'}</Text>
          <Pressable onPress={close} disabled={sharing} hitSlop={12} accessibilityLabel="Chiudi anteprima" accessibilityRole="button">
            <X color="white" size={24}/>
          </Pressable>
        </View>
        <View ref={view} collapsable={false} onLayout={()=>setLaidOut(true)} style={{width:w,height:w*16/9,overflow:'hidden'}}>
          <LinearGradient colors={['#FFEDB0','#AD6C14','#FFDA74','#8F5311']} start={{x:0,y:0}} end={{x:1,y:1}} style={{flex:1,padding:4*unit}}>
            <LinearGradient colors={['#400914','#160F11','#160F0B','#593311']} style={[styles.canvas,{paddingHorizontal:18*unit,paddingVertical:33*unit}]}>
              <View style={styles.stripe}/>
              <View style={{alignItems:'center',gap:6*unit}}>
                <Image source={require('../assets/images/mascot.png')} resizeMode="contain" onLoadEnd={()=>setLoaded(true)}
                  style={{width:56*unit,height:62*unit}}/>
                <Text allowFontScaling={false} style={[type(21,'white'),{fontStyle:'italic'}]}>MOLOSSO <Text style={{color:gold}}>LIVE</Text></Text>
                <Text allowFontScaling={false} style={tagline}>{personal ? 'LE MIE PAGELLE' : 'PAGELLE DEI TIFOSI'}</Text>
              </View>
              <View style={{gap:6*unit}}>
                <Text allowFontScaling={false} adjustsFontSizeToFit numberOfLines={1} style={type(18,'white')}>
                  {game.home}  {game.home_score} – {game.away_score}  {game.away}
                </Text>
                <Text allowFontScaling={false} style={type(11,'#DDC4A8')}>{date}  ·  {game.competition}</Text>
              </View>
              <LinearGradient colors={['#FFE7A0','#E4A842','#FFEAAC']} start={{x:0,y:0}} end={{x:1,y:1}}
                style={[styles.champion,{padding:13*unit,gap:3*unit,borderRadius:14*unit}]}>
                <Crown size={28*unit} color={ink} fill="#BD7419"/>
                <Text allowFontScaling={false} style={[tagline,{color:ink}]}>MOLOSSO DEL MATCH</Text>
                <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={type(24,ink)}>{winner.name}</Text>
                <Text allowFontScaling={false} style={type(43,ink)}>{displayRating(winner.average)}</Text>
              </LinearGradient>
              {!!others.length && <View style={{gap:7*unit}}>
                {others.slice(0,2).map((player,index)=><View key={player.id} style={s.row}>
                  <Text allowFontScaling={false} style={type(13)}>0{index+2}</Text>
                  <Text allowFontScaling={false} style={[type(14,'white'),s.flex,{textAlign:'left'}]} numberOfLines={1} adjustsFontSizeToFit>{player.name}</Text>
                  <Text allowFontScaling={false} style={type(17)}>{displayRating(player.average)}</Text>
                </View>)}
              </View>}
              <View style={[styles.footer,{paddingTop:10*unit}]}>
                <Text allowFontScaling={false} style={tagline}>MEDIA {displayRating(summary.average)}   /   {summary.count} {summary.count===1?'VOTO':'VOTI'}</Text>
              </View>
            </LinearGradient>
          </LinearGradient>
        </View>
        {!!error && <Text style={s.gold}>{error}</Text>}
        {native ? <>
          <Pressable style={[surfaces.action,{width:w}]} disabled={sharing || (!uri && !error)}
            onPress={uri ? share : ()=>retry(n=>n+1)} accessibilityRole="button">
            <Share2 size={18} color="white"/><Text style={s.label}>{uri ? 'Condividi' : error ? 'Riprova' : 'Creo la grafica…'}</Text>
          </Pressable>
          <Text style={[s.meta,{width:w,textAlign:'center'}]}>Scegli Instagram Stories o WhatsApp tra le app disponibili sul telefono.</Text>
        </> : <Text style={s.meta}>Apri l’app su iOS o Android per condividere la grafica.</Text>}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  screen:{flex:1,backgroundColor:'#100E10'},
  center:{flexGrow:1,alignItems:'center',justifyContent:'center',gap:14,paddingVertical:12},
  canvas:{flex:1,justifyContent:'space-evenly',overflow:'hidden'},
  stripe:{position:'absolute',top:'-20%',left:'-25%',width:'58%',height:'140%',backgroundColor:'#DE17351C',transform:[{rotate:'24deg'}]},
  champion:{alignItems:'center'},
  footer:{borderTopColor:'#A77C3C',borderTopWidth:1},
});
