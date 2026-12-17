import {usePublicationRules} from '@/components/Community';
import { useState,useCallback,useMemo } from 'react';
import { useFocusEffect } from 'expo-router';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { Music2, Plus, Search, X } from 'lucide-react-native';
import * as Picker from 'expo-document-picker';
import { recordings } from '@/lib/chantAudio';
import { chants,searchText } from '@/lib/chants';
import { ChantPlayer, useChantPlayer } from './ChantPlayer';
import { approvedSongs,proposeSong,audioFormat,audioLimit,type Song } from '@/services/chantSubmissions';
import { supabase } from '@/lib/supabase';
import { s } from '@/components/Stadium';
import { surfaces } from '@/constants/theme';

const originals=chants.flatMap(({title,context})=>{
  const item=recordings[title];
  return item?[{title,context,item}]:[];
});
export function Songbook(){
  const [query,search]=useState('');
  const [extras,set]=useState<Song[]>([]);
  const [adding,show]=useState(false);
  const [notice,notify]=useState('');
  const player=useChantPlayer();
  useFocusEffect(useCallback(()=>{
    let active=true;
    if(supabase)void approvedSongs().then(data=>{if(active)set(data)}).catch(()=>{if(active)notify('Cori dei tifosi non disponibili. Riprova tra poco.')});
    return ()=>{active=false};
  },[]));
  const results=useMemo(()=>[...originals,...extras].filter(e=>searchText(e.title+' '+e.context).includes(searchText(query))),[query,extras]);
  return <>
    <View style={s.row}>
      <View style={c.search}>
        <Search size={18} color="#DFD7DB"/>
        <TextInput value={query} onChangeText={v=>{player.stop();search(v)}} accessibilityLabel="Cerca un coro"
          placeholder="Cerca un coro" style={c.input} returnKeyType="search" placeholderTextColor="#CEC8C9"/>
        {!!query&&<Pressable onPress={()=>search('')} accessibilityRole="button" accessibilityLabel="Cancella ricerca"><X color="white" size={18}/></Pressable>}
      </View>
      <Pressable style={c.add} accessibilityRole="button" onPress={()=>{player.stop();notify('');show(true)}}>
        <Plus color="white" size={18}/><Text style={s.label}>Proponi</Text>
      </Pressable>
    </View>
    {!!notice&&<Text accessibilityLiveRegion="polite" style={s.gold}>{notice}</Text>}
    {!results.length&&<Text style={s.body}>Nessun coro trovato.</Text>}
    {results.map(song=><ChantPlayer key={song.item.file} {...song} player={player}/>)}
    {!!player.error&&<Text style={s.gold}>{player.error}</Text>}
    {adding&&<Proposal close={()=>show(false)} sent={()=>{show(false);notify('Coro inviato. Sarà visibile a tutti dopo l’approvazione di Marco.')}}/>}
  </>;
}

function Proposal({close,sent}:{close:()=>void;sent:()=>void}){
  const rules=usePublicationRules();
  const [title,name]=useState('');
  const [context,describe]=useState('');
  const [audio,select]=useState<Picker.DocumentPickerAsset>();
  const [busy,saving]=useState(false);
  const [error,warn]=useState('');
  async function pick(){
    warn('');
    try{
      const result=await Picker.getDocumentAsync({type:'audio/*',copyToCacheDirectory:true,multiple:false,base64:false});
      if(result.canceled)return;
      const file=result.assets[0];
      if(!file)return;
      audioFormat(file.name);
      if((file.size??0)>audioLimit)throw Error('Il file supera il limite di 12 MB.');
      select(file);
      if(!title)name(file.name.replace(/\.[^.]+$/,'').replace(/[_-]/g,' ').slice(0,70));
    }catch(e){warn(e instanceof Error?e.message:'Impossibile leggere il file.')}
  }
  async function upload(){
    if(!audio||busy)return;
    saving(true);warn('');
    try{await proposeSong(audio,title,context);sent()}
    catch(e){warn(e instanceof Error?e.message:'Invio non riuscito.');saving(false)}
  }
  return <Modal transparent animationType="fade" onRequestClose={()=>{if(!busy)close()}}>
    <KeyboardAvoidingView style={c.shade} behavior="padding">
      <ScrollView contentContainerStyle={c.center} keyboardShouldPersistTaps="handled">
        <View style={c.box}>
          <View style={s.row}>
            <Text style={[s.flex,s.title]}>Proponi un coro</Text>
            <Pressable onPress={close} disabled={busy} hitSlop={12} accessibilityLabel="Chiudi" accessibilityRole="button"><X color="white"/></Pressable>
          </View>
          <Text style={s.body}>Carica una registrazione che puoi condividere. Marco la ascolterà prima di pubblicarla per tutti.</Text>
          <Pressable style={c.file} onPress={pick} disabled={busy} accessibilityRole="button">
            <Music2 size={20} color="#FFD08A"/><Text numberOfLines={2} style={[s.flex,s.label]}>{audio?.name??'Scegli audio · max 12 MB'}</Text>
          </Pressable>
          <TextInput value={title} onChangeText={name} editable={!busy} maxLength={70} placeholder="Titolo" accessibilityLabel="Titolo" placeholderTextColor="#C9BDC4" style={c.field}/>
          <TextInput value={context} onChangeText={describe} editable={!busy} maxLength={80} placeholder="Contesto (facoltativo)" accessibilityLabel="Contesto" placeholderTextColor="#C9BDC4" style={c.field}/>
          {!!error&&<Text accessibilityRole="alert" style={s.gold}>{error}</Text>}
          {!supabase&&<Text style={s.meta}>L’invio richiede la connessione a Supabase.</Text>}
          <Pressable style={[surfaces.action,(!supabase||busy||!audio||title.trim().length<2)&&{opacity:0.5}]} disabled={!supabase||busy||!audio||title.trim().length<2}
            onPress={()=>void rules.check(upload)} accessibilityRole="button"><Text style={s.label}>{busy?'Invio…':'Invia per approvazione'}</Text></Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
    {rules.dialog}
  </Modal>;
}
const c=StyleSheet.create({
  search:{...s.row,flex:1,borderWidth:1,borderColor:'#704753',backgroundColor:'#100F10',borderRadius:16,paddingHorizontal:12},
  input:{...s.flex,color:'white',fontSize:16,minHeight:48},
  add:{...s.row,backgroundColor:'#C21632',minHeight:50,paddingHorizontal:12,borderRadius:16,gap:4},
  shade:{flex:1,backgroundColor:'#070507DE'},center:{flexGrow:1,justifyContent:'center',alignItems:'center',padding:16},
  box:{...s.card,width:'100%',maxWidth:420,padding:18,gap:14,backgroundColor:'#21171D'},
  file:{...s.row,borderColor:'#9F465D',borderWidth:1,borderRadius:14,padding:14},
  field:{fontSize:16,color:'white',padding:14,backgroundColor:'#141014',borderRadius:14},
});
