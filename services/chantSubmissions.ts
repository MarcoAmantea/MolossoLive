import { Platform } from 'react-native';
import type { DocumentPickerAsset } from 'expo-document-picker';
import { client,identify } from '@/lib/supabase';
import type { Recording } from '@/lib/chantAudio';

const formats:Record<string,string>={mp3:'audio/mpeg',m4a:'audio/mp4',aac:'audio/aac',wav:'audio/wav',ogg:'audio/ogg'};
export type Song={title:string;context:string;item:Recording};
export const audioLimit=12*1024*1024;
export function audioFormat(name:string){
  const ext=name.split('.').pop()?.toLowerCase()??'';
  if(!Object.hasOwn(formats,ext))throw Error('Scegli un file MP3, M4A, AAC, WAV o OGG.');
  return {ext,mime:formats[ext]!};
}
export async function approvedSongs():Promise<Song[]>{
  await identify();
  const {data,error}=await client().from('cori').select('titolo,contesto,file').eq('stato','approvato').order('creato',{ascending:false});
  if(error)throw error;
  return (data??[]).map(row=>({
    title:row.titolo,context:row.contesto,
    item:{file:row.file,source:null,mime:audioFormat(row.file).mime,seconds:0},
  }));
}

export async function proposeSong(asset:DocumentPickerAsset,title:string,context:string){
  const {ext,mime}=audioFormat(asset.name);
  if((asset.size??0)>audioLimit)throw Error('Scegli un file di massimo 12 MB.');
  if(title.trim().length<2)throw Error('Inserisci il titolo del coro.');
  const bytes=Platform.OS==='web'?await asset.file?.arrayBuffer():await new (await import('expo-file-system')).File(asset.uri).arrayBuffer();
  if(!bytes?.byteLength||bytes.byteLength>audioLimit)throw Error('Controlla il file audio. Il limite è 12 MB.');
  await identify();
  const db=client();
  const {data:file,error}=await db.rpc('reserve_chant',{p_title:title.trim(),p_context:context.trim(),p_extension:ext});
  if(error||!file)throw Error(error?.message.includes('chant_limit')?'Limite giornaliero raggiunto. Riprova domani.':'Proposta non registrata. Riprova.');
  const result=await db.storage.from('cori').upload(file,bytes,{contentType:mime,upsert:false});
  if(result.error)throw Error('Caricamento non riuscito. Controlla la rete e riprova.');
}
