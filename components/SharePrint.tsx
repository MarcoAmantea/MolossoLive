import {useState,type RefObject} from 'react';
import {Platform,Text,View} from 'react-native';
import * as Library from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import {captureRef,releaseCapture} from 'react-native-view-shot';
import {a,Action} from './arena/Common';
import {s} from './Stadium';

export function SharePrint({target,name}:{target:RefObject<View|null>;name:string}){
 const [busy,work]=useState(false),[notice,tell]=useState('');
 async function output(share:boolean){
   if(busy||!target.current)return;
   work(true);tell('');
   let uri='';
   try{
    if(Platform.OS==='web'){
     const {toBlob}=await import('html-to-image');
     const blob=await toBlob(target.current as unknown as HTMLElement,{pixelRatio:3,skipFonts:true});
     if(!blob)throw Error();
     const files=[new File([blob],name+'.png',{type:'image/png'})];
     if(share&&navigator.canShare?.({files})){await navigator.share({files});return}
     const link=document.createElement('a');
     link.href=URL.createObjectURL(blob);link.download=name+'.png';link.click();
     setTimeout(()=>URL.revokeObjectURL(link.href),30000);
     tell('Immagine scaricata. Puoi condividerla dalle foto.');return;
    }
    uri=await captureRef(target,{format:'png',result:'tmpfile'});
    if(share){
      if(!await Sharing.isAvailableAsync()){tell('Salva la foto per condividerla dalla galleria.');return}
      await Sharing.shareAsync(uri,{mimeType:'image/png',UTI:'public.png'});
    }else{
      if((Platform.OS==='ios'||Number(Platform.Version)<33)&&!(await Library.requestPermissionsAsync(true,[])).granted){tell('Autorizza il salvataggio nelle foto.');return}
      await Library.saveToLibraryAsync(uri);tell('Salvata in galleria.');
    }
   }catch(e){if((e as Error).name!=='AbortError')tell('Immagine non disponibile. Riprova.')}
   finally{if(uri)releaseCapture(uri);work(false)}
 }
 return <><View style={s.row}>{[false,true].map(share=><View key={String(share)} style={s.flex}>
   <Action secondary={!share} disabled={busy} onPress={()=>void output(share)}>{share?'Condividi':'Salva'}</Action>
 </View>)}</View>{!!notice&&<Text style={a.sub}>{notice}</Text>}</>
}
