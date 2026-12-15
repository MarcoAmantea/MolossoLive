import { Asset } from 'expo-asset';
import { Platform } from 'react-native';
import * as Sharing from 'expo-sharing';

export type Recording={source:number|null;file:string;mime:string;seconds:number};
// Metro needs a static require for each recording bundled with the app.
export const recordings:Readonly<Record<string,Recording|undefined>>={
  'La Nocerina paura non ne ha':{
    source:require('../assets/cori/la-nocerina-paura-non-ne-ha.mp3'),
    file:'la-nocerina-paura-non-ne-ha.mp3',mime:'audio/mpeg',seconds:97,
  },
  'Amore mio':{
    source:require('../assets/cori/amore-mio.mp3'),file:'amore-mio.mp3',mime:'audio/mpeg',seconds:54,
  },
  'Ovunque ti seguirem':{
    source:require('../assets/cori/ovunque-ti-seguirem.mp3'),file:'ovunque-ti-seguirem.mp3',mime:'audio/mpeg',seconds:118,
  },
  'Giocatore che scendi in campo':{
    source:require('../assets/cori/molosso-che-scendi-in-campo.mp3'),file:'molosso-che-scendi-in-campo.mp3',mime:'audio/mpeg',seconds:30,
  },
};

export async function saveRecording(track:Recording) {
  const asset=track.source!==null?Asset.fromModule(track.source):null;
  const url=asset?asset.uri:await audioUrl(track.file);
  if(Platform.OS==='web'){
    const a=document.createElement('a');
    if(!asset){
      const response=await fetch(url);
      if(!response.ok)throw Error('Audio');
      a.href=URL.createObjectURL(await response.blob());
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    }else a.href=url;
    a.download=track.file;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return 'Download avviato.';
  }
  let localUri=asset?(await asset.downloadAsync()).localUri:null;
  if(!asset){
    const {File,Paths}=await import('expo-file-system');
    localUri=(await File.downloadFileAsync(url,new File(Paths.cache,track.file),{idempotent:true})).uri;
  }
  if(!localUri)throw Error('Audio locale non disponibile');
  if(Platform.OS==='android'){
    const {Directory,File}=await import('expo-file-system');
    const folder=await Directory.pickDirectoryAsync();
    const data=await new File(localUri).bytes();
    const destination=folder.createFile(track.file,track.mime);
    destination.write(data);
    return 'Audio salvato nella cartella scelta.';
  }
  if(!await Sharing.isAvailableAsync())throw Error('Condivisione non supportata');
  await Sharing.shareAsync(localUri,{mimeType:track.mime,dialogTitle:'Salva il coro'});
  return '';
}

async function audioUrl(file:string){
  const {client}=await import('@/lib/supabase');
  const {data,error}=await client().storage.from('cori').createSignedUrl(file,1800);
  if(error||!data?.signedUrl)throw Error('Audio non disponibile');
  return data.signedUrl;
}
export async function playSource(item:Recording){
  return item.source===null?{uri:await audioUrl(item.file)}:Platform.OS==='web'?{uri:Asset.fromModule(item.source).uri}:item.source;
}
