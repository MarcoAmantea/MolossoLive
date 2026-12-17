import {useEffect,useRef,useState} from 'react';
import {FlatList,Keyboard,Modal,Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import {Bookmark,ChevronRight,Flame,Search,X} from 'lucide-react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {LinearGradient} from 'expo-linear-gradient';
import type {ChatMessage} from '@/lib/chat';
import {barPulse,dailyPlayer,findMessages} from '@/lib/barTools';
import {KeyboardFrame} from '../KeyboardFrame';
import {s} from '../Stadium';
import {a,Action,gold} from '../arena/Common';
import offline from '@/constants/offline.json';

export function useBookmarks(me:string,notice:(text:string)=>void){
  const key='molosso.bar.stars.'+me;
  const [book,set]=useState<{key:string;ids:string[]}>();
  const saving=useRef(false);
  useEffect(()=>{
    if(!me)return;
    let active=true;
    void AsyncStorage.getItem(key).then(raw=>{
      const ids=JSON.parse(raw||'[]');
      if(active)set({key,ids:Array.isArray(ids)?ids.filter(i=>typeof i==='string').slice(0,100):[]});
    }).catch(()=>{if(active)notice('Preferiti non disponibili sul dispositivo.')});
    return ()=>{active=false};
  },[key,me,notice]);
  const stars=book?.key===key?book.ids:[];
  async function toggle(id:string){
    if(book?.key!==key||saving.current)return;
    saving.current=true;
    const remove=stars.includes(id);
    const ids=remove?stars.filter(x=>x!==id):[id,...stars].slice(0,100);
    try{
      await AsyncStorage.setItem(key,JSON.stringify(ids));
      set(current=>current?.key===key?{key,ids}:current);
      notice(remove?'Rimosso dai preferiti.':'Salvato nei preferiti su questo dispositivo.');
    }catch{notice('Salvataggio non riuscito. Riprova.')}
    finally{saving.current=false}
  }
  return {stars,toggle};
}

export function Finder({rows,stars,close,jump,pulse}:{rows:ChatMessage[];stars:string[];close:()=>void;jump:(id:string)=>void;pulse:ReturnType<typeof barPulse>}){
  const [query,search]=useState(''),[only,filter]=useState(false);
  const insets=useSafeAreaInsets();
  const results=findMessages(rows,query,stars,only);
  return <Modal transparent animationType="fade" onRequestClose={close}>
   <KeyboardFrame dialog safe={insets.bottom} style={{flex:1,paddingTop:insets.top+8,backgroundColor:'#100D12'}}>
    <View style={{width:'100%',maxWidth:620,alignSelf:'center',flex:1,paddingHorizontal:16}}>
     <View style={[s.row,{paddingBottom:12}]}><Text style={[a.heading,s.flex]}>Cerca nel Bar</Text>
      <Pressable onPress={close} accessibilityLabel="Chiudi ricerca" accessibilityRole="button" style={c.icon}><X size={20} color="white"/></Pressable></View>
     <View style={[s.row,{gap:8}]}>
      <View style={[s.row,s.flex,c.field]}><Search color="#EBA9B7" size={18}/><TextInput style={[s.flex,{color:'white',fontSize:16,minHeight:44}]} placeholderTextColor="#C5B6BF" placeholder="Nome o parola" accessibilityLabel="Cerca nei messaggi" value={query} onChangeText={search}/></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Solo preferiti" accessibilityState={{selected:only}} onPress={()=>filter(!only)} style={[c.icon,only&&{backgroundColor:'#6B4121'}]}><Bookmark size={20} fill={only?gold:'transparent'} color={gold}/></Pressable>
     </View>
     {!query&&!only&&<View style={[s.row,{marginTop:14}]}><Flame size={18} color="#FF6371"/><Text style={a.gold}>{pulse.label}</Text><Text style={[a.sub,s.flex]}>{pulse.count} msg in 5 min</Text></View>}
     <Text style={[a.sub,{fontSize:12,marginVertical:12}]}>{only?'Preferiti sul dispositivo · Solo messaggi ancora visibili':'Tra gli ultimi '+rows.length+' messaggi visibili'}</Text>
     <FlatList keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" data={results} keyExtractor={item=>item.id}
      ListEmptyComponent={<Text style={a.sub}>{only?'Nessun preferito trovato. Tieni premuto un messaggio per salvarlo.':'Nessun messaggio trovato.'}</Text>}
      renderItem={({item})=><Pressable onPress={()=>{Keyboard.dismiss();close();jump(item.id)}} accessibilityRole="button" accessibilityLabel={'Apri messaggio di '+item.nickname} style={[s.row,c.result]}>
       <View style={[s.flex,{gap:5}]}><View style={s.row}><Text style={[a.gold,s.flex]} numberOfLines={1}>{item.nickname}</Text>
       <Text style={[a.sub,{fontSize:12}]}>{new Date(item.created_at).toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'})}</Text></View>
       <Text numberOfLines={2} style={s.body}>{item.message}</Text></View>
       {stars.includes(item.id)?<Bookmark color={gold} fill={gold} size={16}/>:<ChevronRight color="#877680" size={17}/>}
      </Pressable>}/>
    </View>
   </KeyboardFrame>
  </Modal>;
}

export function Mystery({day,me,post}:{day:string;me:string;post:(s:string)=>void}){
  const quiz=dailyPlayer(offline.players,day);
  const [picked,pick]=useState<string|null>(null);
  const key='bar.anagramma.'+me;
  useEffect(()=>{
    let live=true;
    void AsyncStorage.getItem(key).then(v=>{if(live)pick(v?.startsWith(day+'|')?v.slice(day.length+1):'')}).catch(()=>{if(live)pick('')});
    return ()=>{live=false};
  },[day,key]);
  if(!quiz)return null;
  const {answer,choices,letters}=quiz;
  const won=picked===answer.name;
  return <>
    <LinearGradient colors={['#8D1632','#301521']} style={[a.panel,{gap:10}]}>
      <Text style={a.kicker}>ANAGRAMMA · ROSA {offline.players[0]?.season}</Text>
      <Text style={a.heading}>{letters}</Text>
      <Text style={a.gold}>Indizio · {answer.role}</Text>
    </LinearGradient>
    {choices.map(({name})=><Action key={name} disabled={picked!==''} secondary={!picked||answer.name!==name} onPress={()=>{
      pick(name);void AsyncStorage.setItem(key,day+'|'+name).catch(()=>{});
    }}>{(picked&&name===answer.name?'✓ ':picked===name?'✕ ':'')+name}</Action>)}
    {picked?<><Text style={a.gold}>{won?'Preso al primo colpo!':'Era '+answer.name+'. Riprova domani!'}</Text>
      <Action onPress={()=>post((won?'🎯 Ho indovinato il Molosso di oggi!':'🐶 Oggi il Molosso mi ha fregato!')+' E voi?')}>Prepara la sfida in chat</Action></>:<Text style={a.sub}>Un tentativo al giorno. Domani cambiano le lettere.</Text>}
  </>;
}

const c=StyleSheet.create({
 icon:{width:46,height:46,borderRadius:18,backgroundColor:'#32262F',alignItems:'center',justifyContent:'center'},
 field:{backgroundColor:'#271D25',borderRadius:18,paddingHorizontal:12,borderColor:'#553542',borderWidth:1},
 result:{paddingVertical:13,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:'#56454C'}
});
