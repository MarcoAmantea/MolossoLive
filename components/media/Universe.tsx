import {useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import {Globe2,ArrowUpRight} from 'lucide-react-native';
import {a,gold} from '../arena/Common';
import {s} from '../Stadium';

const sites=[
 ['Nocerina 1910','www.nocerina.it/'],
 ['NocerinaLive','www.nocerinalive.it/'],
 ['ForzaNocerina','www.forzanocerina.it/'],
 ['YouTube · NocerinaLive','www.youtube.com/channel/UCnQGBCOWu-Zk9QLcgrElTlA'],
 ['YouTube · ForzaNocerina','www.youtube.com/channel/UCYCgoqZUMXUGLTb38tpvyUA'],
 ['Facebook · Nocerina','www.facebook.com/officialnocerina/'],
 ['Instagram · Nocerina','www.instagram.com/officialnocerina1910/'],
 ['Instagram · NocerinaLive','www.instagram.com/nocerinalive/'],
] as const;
export function Universe(){
 const [open,toggle]=useState(false),[error,tell]=useState(false);
 return <View style={{marginBottom:10,gap:5}}>
  <Pressable onPress={()=>toggle(!open)} accessibilityRole="button" accessibilityState={{expanded:open}} style={[s.row,a.chip,{minHeight:44}]}>
   <Globe2 color={gold} size={17}/><Text style={[a.gold,s.flex]}>Universo rossonero</Text><Text style={a.gold}>{open?'−':'＋'}</Text>
  </Pressable>
  {open&&<View style={a.panel}>
   {sites.map(([name,url])=><Pressable key={name} accessibilityRole="link" style={[s.row,{minHeight:38}]} onPress={()=>{
    tell(false);void WebBrowser.openBrowserAsync('https://'+url).catch(()=>tell(true))
   }}><Text style={[s.label,s.flex]}>{name}</Text><ArrowUpRight size={16} color={gold}/></Pressable>)}
   {error&&<Text style={a.gold}>Collegamento non disponibile.</Text>}
  </View>}
 </View>
}
