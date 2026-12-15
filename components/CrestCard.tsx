import { useRef, useState } from 'react';
import { Image, PixelRatio, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Asset } from 'expo-asset';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import * as Library from 'expo-media-library';
import { Download, Share2 } from 'lucide-react-native';
import { surfaces } from '@/constants/theme';
import { s } from './Stadium';

const crest=require('../assets/images/crest.png');
export default function CrestCard(){
  const {width}=useWindowDimensions();
  const size=Math.min(300,width*0.68);
  const mark=useRef<View>(null);
  const [busy,setBusy]=useState(false);
  const [ready,setReady]=useState(false);
  const [notice,setNotice]=useState('');

  async function exportLogo(share:boolean){
    if(busy||!ready)return;
    setBusy(true);setNotice('');
    let temp:string|undefined;
    try{
      const asset=Asset.fromModule(crest);
      if(Platform.OS==='web'){
        const url=asset.uri;
        if(share&&navigator.share&&navigator.canShare){
          const file=new File([await (await fetch(url)).blob()],'MolossoLive.png',{type:'image/png'});
          if(navigator.canShare({files:[file]})){await navigator.share({files:[file],title:'MolossoLive'});return}
        }
        const link=document.createElement('a');
        link.href=url;link.download='MolossoLive.png';
        document.body.appendChild(link);link.click();link.remove();
        setNotice('Download avviato.');return;
      }
      const {File:LocalFile,Paths}=await import('expo-file-system');
      const output=new LocalFile(Paths.cache,'MolossoLive.png');
      if(output.exists)output.delete();
      // In an Android release a drawable resource name cannot be shared as a file URI.
      const src=await asset.downloadAsync().then(a=>a.localUri).catch(()=>null);
      if(src?.startsWith('file://')){
        try{new LocalFile(src).copy(output)}catch{/* Capture the displayed crest below. */}
      }
      if(!output.exists||!output.size){
        if(output.exists)output.delete();
        const width=1024/PixelRatio.get();
        temp=await captureRef(mark,{format:'png',width,height:width,result:'tmpfile'});
        new LocalFile(temp.startsWith('file://')?temp:'file://'+temp).copy(output);
      }
      if(!output.size)throw Error('PNG');
      if(share){
        if(!await Sharing.isAvailableAsync()){setNotice('Condivisione non disponibile. Salva il logo in galleria.');return}
        await Sharing.shareAsync(output.uri,{mimeType:'image/png',UTI:'public.png',dialogTitle:'Condividi MolossoLive'});
      }else{
        if((Platform.OS==='ios'||Number(Platform.Version)<33)&&!(await Library.requestPermissionsAsync(true,[])).granted){
          setNotice('Consenti il salvataggio nelle foto dalle impostazioni.');return;
        }
        await Library.saveToLibraryAsync(output.uri);
        setNotice('Logo salvato in galleria.');
      }
    }catch(error){
      if((error as Error).name!=='AbortError')setNotice(share?'Condivisione non riuscita. Prova a salvare il logo.':'Salvataggio non riuscito. Riprova.');
    }finally{
      if(temp)releaseCapture(temp);
      setBusy(false);
    }
  }
  return <View style={c.card}>
    <View collapsable={false} ref={mark} style={{width:size,height:size,alignSelf:'center'}}>
      <Image source={crest} style={{width:size,height:size}} resizeMode="contain" fadeDuration={0}
        onLoad={()=>setReady(true)} accessibilityLabel="Logo MolossoLive"/>
    </View>
    <Pressable style={surfaces.action} accessibilityRole="button" disabled={!ready||busy} onPress={()=>void exportLogo(true)}>
      <Share2 color="white" size={20}/><Text style={s.label}>Condividi il logo</Text>
    </Pressable>
    <Pressable style={c.save} accessibilityRole="button" disabled={!ready||busy} onPress={()=>void exportLogo(false)}>
      <Download color="#FFD991" size={19}/><Text style={[s.label,s.gold]}>{Platform.OS==='web'?'Scarica PNG':'Salva in galleria'}</Text>
    </Pressable>
    {!!notice&&<Text accessibilityLiveRegion="polite" style={s.body}>{notice}</Text>}
  </View>
}
const c=StyleSheet.create({card:{...s.card,gap:12},save:{...s.row,minHeight:44,justifyContent:'center'}});
