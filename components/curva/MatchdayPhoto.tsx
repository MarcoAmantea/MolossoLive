import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, Linking, PixelRatio, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { CameraView, useCameraPermissions, type CameraType } from 'expo-camera';
import * as Picker from 'expo-image-picker';
import * as Library from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { LinearGradient } from 'expo-linear-gradient';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import { Camera, Images, Share2, SwitchCamera, X } from 'lucide-react-native';
import { s, useClub } from '@/components/Stadium';

import { colors, surfaces } from '@/constants/theme';
import { frameNames, matchStamp, photoMatch, type FrameName } from '@/lib/curva';
import { PhotoFrame, panorama } from './PhotoFrame';

const native = Platform.OS==='ios' || Platform.OS==='android';
const shortLabels = ['Tramonto','Gazzetta','Oro 1910','Curva Sud'];

async function savePhoto(uri:string) {
  try {
    if (Platform.OS==='ios' || (Platform.OS==='android' && Number(Platform.Version)<33)) {
      if (!(await Library.requestPermissionsAsync(true,[])).granted) return false;
    }
    await Library.saveToLibraryAsync(uri);
    return true;
  } catch { return false }
}

export function MatchdayPhoto({visible}:{visible:boolean}) {
  const {data,local} = useClub();
  const camera = useRef<CameraView>(null);
  const frame = useRef<View>(null);
  const [permission,requestPermission] = useCameraPermissions();
  const [focused,setFocused] = useState(false);
  const [foreground,setForeground] = useState(AppState.currentState!=='background');
  const [open,setOpen] = useState(false);
  const [facing,setFacing] = useState<CameraType>('back');
  const [cameraReady,setCameraReady] = useState(false);
  const [photo,setPhoto] = useState('');
  const [frameName,setFrameName] = useState<FrameName>(frameNames[0]);
  const [loaded,setLoaded] = useState(false);
  const [crestReady,setCrestReady] = useState(false);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [saved,setSaved] = useState('');
  const {width,height} = useWindowDimensions();
  const w = Math.floor(Math.min(width-40,365,Math.max(220,(height-384)*9/16)));
  const now = Date.now();
  const stamp = matchStamp(photoMatch(data.matches,now),now);
  const artLoaded = useCallback(()=>setCrestReady(true),[]);
  const artFailed = useCallback(()=>{setCrestReady(false);setNotice('Cornice non disponibile. Prova un altro stile.')},[]);
  const liveCamera = open && visible && foreground && focused && !photo;
  const version = JSON.stringify([frameName,frameName===frameNames[2]?null:stamp]);
  useFocusEffect(useCallback(()=>{
    setFocused(true);
    return ()=>{setFocused(false);setOpen(false)};
  },[]));
  useEffect(()=>{
    const sub = AppState.addEventListener('change',state=>{
      setForeground(state==='active');
      if (state!=='active') setCameraReady(false);
    });
    return ()=>sub.remove();
  },[]);
  useEffect(()=>{
    if (!visible) {
      setOpen(false);
      setLoaded(false);
      setCrestReady(false);
    }
  },[visible]);

  function preview(uri:string) {
    setOpen(false);
    setSaved('');
    setLoaded(false);
    setPhoto(uri);
    setNotice('');
  }
  async function begin() {
    setBusy(true);
    setNotice('');
    try {
      if (!(permission?.granted || (await requestPermission()).granted)) {
        setNotice('Consenti la fotocamera o scegli un’immagine dalla galleria.');
        return;
      }
      setCameraReady(false);
      setOpen(true);
    } catch { setNotice('Fotocamera non disponibile. Prova la galleria.') }
    finally { setBusy(false) }
  }
  async function take() {
    if (!cameraReady || !camera.current || busy) return;
    setBusy(true);
    try {
      const result = await camera.current.takePictureAsync({quality:0.95});
      if(!result?.uri) throw Error();
      preview(result.uri);
    } catch {setNotice('Scatto non riuscito. Riprova.')}
    finally {setBusy(false)}
  }
  async function pick() {
    setBusy(true);
    setNotice('');
    try {
      const result = await Picker.launchImageLibraryAsync({mediaTypes:['images'],quality:0.95});
      const uri = result.assets?.[0]?.uri;
      if(uri && uri!==photo) preview(uri);
    } catch { setNotice('Impossibile aprire la galleria.') }
    finally {setBusy(false)}
  }
  async function share() {
    if (!photo || !loaded || !crestReady || busy) return;
    setBusy(true);
    setNotice('');
    let file = '';
    try {
      const scale = Platform.OS==='ios' ? PixelRatio.get() : 1;
      file = await captureRef(frame,{format:'jpg',quality:0.96,width:1080/scale,height:1920/scale,result:'tmpfile'});
      // iOS can return an absolute path. Expo takes a URL, releaseCapture needs the original path.
      const uri = file.startsWith('/') ? 'file://'+file : file;
      const stored = saved===version || await savePhoto(uri);
      if(stored) setSaved(version);
      const message = stored ? 'Foto salvata in galleria.' : 'Salvataggio non riuscito. Verifica i permessi delle foto.';
      try {
        if (!await Sharing.isAvailableAsync()) throw Error();
        await Sharing.shareAsync(uri,{mimeType:'image/jpeg',UTI:'public.jpeg',dialogTitle:'Condividi la Foto Matchday'});
        setNotice(message);
      } catch {setNotice(message+' Condivisione non disponibile.')}
    } catch {setNotice('Impossibile preparare la foto. Riprova.')}
    finally {
      if(file) releaseCapture(file);
      setBusy(false);
    }
  }

  if(!visible) return null;
  return <View style={p.panel}>
    <View style={s.row}>
      {frameNames.map((name,i)=><Pressable accessibilityRole="button" accessibilityLabel={name} key={name}
        accessibilityState={{selected:name===frameName}} disabled={busy}
        onPress={()=>{if(name!==frameName){setCrestReady(false);setFrameName(name);setNotice('')}}}
        style={[p.option,frameName===name && p.selected]}>
        <Text style={[p.optionText,frameName===name && s.gold]}>{shortLabels[i]}</Text>
      </Pressable>)}
    </View>
    <View style={[p.preview,{width:w,height:w*16/9}]} ref={frame} collapsable={false}>
      {photo ? <Image key={photo} source={{uri:photo}} style={StyleSheet.absoluteFill} resizeMode="cover"
        onLoad={()=>setLoaded(true)} onError={()=>setNotice('Immagine non leggibile. Scegli un’altra foto.')}/> :
        liveCamera ? <CameraView key={facing} ref={camera} facing={facing} mirror={facing==='front'} mode="picture"
          style={StyleSheet.absoluteFill} onCameraReady={()=>setCameraReady(true)}
          onMountError={()=>{setOpen(false);setNotice('Fotocamera non disponibile. Prova la galleria.')}}/> :
        <LinearGradient style={[StyleSheet.absoluteFill,p.empty]} colors={['#9E152E','#300C16','#0C090A']}>
          <Image source={panorama} style={[StyleSheet.absoluteFill,{width:'100%',height:'100%',opacity:.94}]} resizeMode="cover"/>
          <LinearGradient colors={['#08050966','#2D071419','#08040780']} style={StyleSheet.absoluteFill}/>
          <Pressable onPress={begin} accessibilityLabel="Apri la fotocamera" accessibilityRole="button"
            style={p.photoSlot} disabled={busy}>
            <Camera size={19} color="#FFF"/>
            <Text style={p.caption}>Il tuo scatto</Text>
          </Pressable>
        </LinearGradient>}
      <PhotoFrame empty={!photo && !liveCamera} key={frameName} width={w} name={frameName} stamp={stamp} onReady={artLoaded} onError={artFailed}/>
    </View>
    {liveCamera ? <View style={[s.row,p.controls]}>
      <Pressable accessibilityLabel="Chiudi fotocamera" accessibilityRole="button" disabled={busy} onPress={()=>setOpen(false)}
        style={p.round}><X color="white"/></Pressable>
      <Pressable accessibilityLabel="Scatta foto" accessibilityRole="button" disabled={!cameraReady || busy}
        onPress={take} style={[p.shutter,(!cameraReady || busy)&&p.muted]}><View style={p.circle}/></Pressable>
      <Pressable accessibilityLabel={facing==='back'?'Usa fotocamera anteriore':'Usa fotocamera posteriore'}
        accessibilityRole="button" disabled={busy} style={p.round}
        onPress={()=>{setCameraReady(false);setFacing(facing==='back'?'front':'back')}}><SwitchCamera color="white"/></Pressable>
    </View> : <>
      {native && !!photo && <Pressable accessibilityRole="button" disabled={busy || !loaded || !crestReady}
        onPress={share} style={[surfaces.action,(busy || !loaded || !crestReady)&&p.muted]}>
        <Share2 color="white" size={19}/><Text style={[s.label,{flexShrink:1}]}>{busy?'Attendi…':saved===version?'Condividi di nuovo':'Salva e Condividi nelle Storie'}</Text>
      </Pressable>}
      <View style={s.row}>
        {photo ? <Pressable accessibilityRole="button" style={[surfaces.action,s.flex,p.dark]} disabled={busy} onPress={()=>preview('')}>
          <X color="white" size={18}/><Text style={s.label}>Rimuovi</Text>
        </Pressable> : <Pressable accessibilityRole="button" disabled={busy} onPress={begin} style={[surfaces.action,s.flex]}>
          <Camera color="white" size={18}/><Text style={[s.label,{flexShrink:1}]}>Fotocamera</Text>
        </Pressable>}
        <Pressable accessibilityRole="button" disabled={busy} onPress={pick} style={[surfaces.action,s.flex,p.dark]}>
          <Images color="white" size={18}/><Text style={s.label}>Galleria</Text>
        </Pressable>
      </View>
    </>}
    {!!notice && <Text accessibilityLiveRegion="polite" style={s.gold}>{notice}</Text>}
    {permission?.canAskAgain===false && !permission.granted && native && <Pressable accessibilityRole="button"
      onPress={()=>Linking.openSettings().catch(()=>setNotice('Apri le impostazioni del telefono.'))}><Text style={s.label}>Impostazioni fotocamera ›</Text></Pressable>}
    <Text style={p.note}>{frameName}{local && frameName!==frameNames[2] ? ' · Dati offline':''}</Text>
    {!native&&<Text style={p.note}>Salva e condividi dall’app mobile.</Text>}
  </View>;
}

const p = StyleSheet.create({
  panel:{gap:12},
  option:{flex:1,minHeight:44,borderRadius:12,alignItems:'center',justifyContent:'center',backgroundColor:'#221D20',borderWidth:1,borderColor:'#392E32',paddingHorizontal:3},
  selected:{backgroundColor:'#39291D',borderColor:'#A47533'},
  optionText:{color:'#F4E6E9',fontSize:11.5,fontWeight:'700',textAlign:'center'},
  preview:{backgroundColor:'#120D0E',overflow:'hidden',alignSelf:'center'},
  empty:{justifyContent:'center',alignItems:'center',gap:12},
  photoSlot:{alignItems:'center',flexDirection:'row',gap:7,paddingHorizontal:14,paddingVertical:10,borderRadius:18,borderWidth:1,borderStyle:'dashed',borderColor:'#FFE7E8A6',backgroundColor:'#100A0EA8',marginBottom:46},
  caption:{...s.label,fontSize:13,textAlign:'center'},
  controls:{justifyContent:'center',gap:32},
  dark:{backgroundColor:colors.border},
  round:{width:50,height:50,borderRadius:25,alignItems:'center',justifyContent:'center',backgroundColor:colors.border},
  shutter:{padding:4,borderRadius:36,borderColor:'white',borderWidth:3},
  circle:{width:54,height:54,borderRadius:27,backgroundColor:'white'},
  muted:{opacity:0.45},
  note:{...s.meta,textAlign:'center'},
});
