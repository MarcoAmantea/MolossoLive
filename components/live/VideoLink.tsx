import {useCallback,useEffect,useState} from 'react';
import {Text,TextInput,View,Switch} from 'react-native';
import {useVisibleEffect} from '@/lib/useVisibleEffect';
import {terrace} from '@/services/terrace';
import {s} from '../Stadium';
import {a,Action} from '../arena/Common';

export type Tv={url?:string;paid?:boolean};

export function useBroadcast(fixture?:string){
 const [tv,set]=useState<Tv&{fixture?:string}>({});
 useVisibleEffect(useCallback(()=>{
   if(!fixture)return;
   let active=true;
   const refresh=()=>void terrace<Tv>('broadcast',{fixture}).then(result=>{
     if(active)set({...result,fixture})
   }).catch(()=>{if(active)set({})});
   refresh();
   const timer=setInterval(refresh,90000);
   return ()=>{active=false;clearInterval(timer)};
 },[fixture]));
 return fixture&&tv.fixture===fixture?tv:undefined;
}

export function VideoEdit({fixture}:{fixture:string}){
 const [url,set]=useState(''),[paid,toggle]=useState(false),[busy,wait]=useState(true),[note,tell]=useState('');
 useEffect(()=>{
  let active=true;
  void terrace<Tv>('editBroadcast',{fixture}).then(tv=>{
   if(active){set(tv.url??'');toggle(!!tv.paid)}
  }).catch(()=>{if(active)tell('Impossibile leggere il link attuale.')}).finally(()=>{if(active)wait(false)});
  return ()=>{active=false};
 },[fixture]);
 async function save(clear=false){
  wait(true);tell('');
  try{
    await terrace('setBroadcast',{fixture,url:clear?'':url.trim(),paid});
    if(clear)set('');
    tell(clear?'Link rimosso.':'Link salvato per questa gara.');
  }catch{tell('Controlla il dominio e la connessione.')}finally{wait(false)}
 }
 return <View style={a.panel}>
  <Text style={a.heading}>Video della partita</Text>
  <Text style={a.sub}>Solo link verificati di Nocerina, ForzaNocerina, NocerinaLive o YouTube. Visibile da 90 minuti prima al termine della gara.</Text>
  <TextInput value={url} onChangeText={set} autoCapitalize="none" autoCorrect={false} keyboardType="url" maxLength={400} editable={!busy} placeholder="https://…" placeholderTextColor="#C6AFAF" style={[s.label,a.entry]}/>
  <View style={s.row}><Text style={[s.label,s.flex]}>A pagamento</Text><Switch disabled={busy} value={paid} onValueChange={toggle}/></View>
  <Action disabled={busy||!url.trim()} onPress={()=>void save()}>Salva video</Action>
  <Action disabled={busy} secondary onPress={()=>void save(true)}>Rimuovi link</Action>
  {!!note&&<Text style={a.gold}>{note}</Text>}
 </View>
}
