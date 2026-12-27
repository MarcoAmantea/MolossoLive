import {Levels} from './arena/Levels';
import {useEffect,useState} from 'react';
import {View,Text,Linking,Pressable} from 'react-native';
import Svg,{Path,Circle} from 'react-native-svg';
import {Globe2} from 'lucide-react-native';
import {a,Action,gold} from './arena/Common';
import {s} from './Stadium';
import {supporter,grade} from '@/lib/fan';
import {supabase} from '@/lib/supabase';
import world from '@/constants/mondo.json';

const translations:Record<string,string>={Rome:'Roma',Milan:'Milano',Naples:'Napoli',Turin:'Torino',Venice:'Venezia',Florence:'Firenze',Genoa:'Genova',London:'Londra',Paris:'Parigi',Berlin:'Berlino',Munich:'Monaco di Baviera',Zurich:'Zurigo',Brussels:'Bruxelles',Vienna:'Vienna',Barcelona:'Barcellona'};
export const choices=world.cities.map(c=>{
 const [city='',country]=c.name.split(' · ');
 return {...c,name:translations[city]?translations[city]+' · '+country:c.name};
});
export const cities=new Map(choices.map(c=>[c.id,c]));
export function World({revision}:{revision:string}){
 const [counts,set]=useState<Record<string,number>>(),[error,tell]=useState(false);
 const [more,expand]=useState(false);
 useEffect(()=>{let active=true;if(supabase)void supporter<Record<string,number>>('map').then(c=>{if(active)set(c)}).catch(()=>tell(true));return ()=>{active=false}},[revision]);
 const pins=Object.entries(counts??{}).flatMap(([id,n])=>{const c=cities.get(id);return c?[{...c,n}]:[]}).sort((x,y)=>y.n-x.n);
 return <View style={a.panel}>
   <View style={s.row}><Globe2 size={20} color={gold}/><Text style={a.heading}>Molossi nel mondo</Text></View>
   <View style={{aspectRatio:2,backgroundColor:'#100F18',borderRadius:13,overflow:'hidden'}}>
    <Svg viewBox="0 0 360 180" width="100%" height="100%">
     <Path d={world.path} fill="#61424D" fillRule="evenodd"/>
     {pins.map(c=><Circle key={c.id} cx={c.x} cy={c.y} r={Math.min(7,2+Math.log2(c.n))} stroke="#FFE19B" fill="#F62042"/>)}
    </Svg>
   </View>
   <Text style={a.gold}>La distanza cambia le coordinate, mai i colori del cuore.</Text>
   {pins.slice(0,more?undefined:5).map(c=><View key={c.id} style={s.row}><Text style={[s.label,s.flex]}>{c.name}</Text><Text style={a.gold}>{c.n}</Text></View>)}
   {pins.length>5&&<Action secondary onPress={()=>expand(!more)}>{more?'Riduci':'Tutte le città'}</Action>}
   {!pins.length&&<Text style={a.sub}>{!supabase||error?'Mappa offline':counts?'Aggiungi la prima città dalla tua tessera.':'Carico le città…'}</Text>}
   <Pressable accessibilityRole="link" onPress={()=>void Linking.openURL('https://simplemaps.com/data/world-cities')}><Text style={a.sub}>Città da SimpleMaps · Carta Natural Earth</Text></Pressable>
 </View>
}

export function Progress({xp,owner}:{xp:number;owner?:boolean}){
  const {next,progress}=grade(xp,owner);
  return <View style={a.panel}><View style={s.row}><Text style={[a.heading,s.flex]}>{xp} XP</Text><Text style={a.gold}>{next}</Text></View>
    <View style={{backgroundColor:'#473441',borderRadius:6}}><View style={{width:progress+'%' as `${number}%`,height:6,borderRadius:6,backgroundColor:gold}}/></View>
    <Text style={a.sub}>Rigore giornaliero +3 · Risposta esatta al Bar +10 · Nuova figurina +10 · Pronostico +20 · Pagelle +25 · Sfida del giorno +15 · Quiz +40</Text>
    <Levels xp={xp}/>
   </View>;
}
