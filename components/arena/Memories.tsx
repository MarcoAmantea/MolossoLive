import {useEffect,useState} from 'react';
import {Linking,Pressable,Text,TextInput,View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {Quote} from 'lucide-react-native';
import {terrace} from '@/services/terrace';
import {Action,a,gold} from './Common';
import {s} from '../Stadium';

type Archive={admin:boolean;stories:{id:string;author:string;story:string}[]};
export function Memories(){
 const [open,toggle]=useState(false);
 return <LinearGradient style={a.panel} colors={['#491322','#24161C']}>
  <Pressable style={s.row} accessibilityRole="button" accessibilityState={{expanded:open}} onPress={()=>toggle(!open)}>
   <Quote color={gold} size={22}/><Text style={[a.heading,s.flex]}>La voce dei protagonisti</Text><Text style={a.gold}>{open?'−':'＋'}</Text>
  </Pressable>
  {open&&<Stories/>}
 </LinearGradient>
}
function Stories(){
 const [archive,set]=useState<Archive>(),[busy,wait]=useState(false),[error,tell]=useState('');
 const [story,write]=useState(''),[author,credit]=useState(''),[editing,edit]=useState(false),[remove,ask]=useState('');
 async function run(op='memories',args:object={}){
  wait(true);tell('');
  try{
   set(await terrace<Archive>(op,args));ask('');
   if(op==='publish'){edit(false);write('');credit('')}
  }catch{tell('Operazione non confermata. Riprova.')}finally{wait(false)}
 }
 useEffect(()=>{void run()},[]);
 return <>
  {!!error&&<Action secondary onPress={()=>void run()}>{error}</Action>}
  {busy&&<Text style={a.sub}>Attendi…</Text>}
  {archive?.admin&&<>
   <Action secondary onPress={()=>edit(!editing)}>{editing?'Chiudi editor':'Aggiungi testimonianza'}</Action>
   {editing&&<>
    <TextInput value={author} onChangeText={credit} placeholder="Nome e ruolo" placeholderTextColor="#C2B5BB" style={[s.label,a.entry]} maxLength={60}/>
    <TextInput value={story} onChangeText={write} placeholder="Il ricordo…" placeholderTextColor="#C2B5BB" style={[s.body,a.entry,{minHeight:96}]} maxLength={900} multiline/>
    <Text style={a.sub}>Pubblica soltanto con il consenso dell’autore al testo e al credito indicati.</Text>
    <Action disabled={busy||author.trim().length<2||story.trim().length<10} onPress={()=>void run('publish',{author,story})}>Confermo il consenso e pubblico</Action>
   </>}
  </>}
  {archive?.stories.map(item=><View key={item.id} style={[a.entry,{gap:8}]}>
    <Text style={s.body}>“{item.story}”</Text><Text style={a.gold}>{item.author}</Text>
    {archive.admin&&<Action secondary disabled={busy} onPress={()=>remove===item.id?void run('removeStory',{id:item.id}):ask(item.id)}>
      {remove===item.id?'Conferma rimozione':'Rimuovi'}</Action>}
    {remove===item.id&&<Action secondary onPress={()=>ask('')}>Annulla</Action>}
  </View>)}
  <Text style={a.sub}>Hai vissuto una giornata che ha fatto la storia dei Molossi? Raccontala alla redazione. Ogni testimonianza viene verificata prima della pubblicazione.</Text>
  <Action secondary onPress={()=>void Linking.openURL('mailto:marcoamantea18@gmail.com?subject=Memorie%20rossonere').catch(()=>tell('Scrivi a marcoamantea18@gmail.com'))}>Proponi un ricordo via email</Action>
 </>
}
