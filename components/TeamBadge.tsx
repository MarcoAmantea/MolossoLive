import { Image, Text, View } from 'react-native';
import { Shield } from 'lucide-react-native';
import { isClub } from '@/lib/matchday';
import { ClubBadge } from './ClubBadge';

// Keep distinct teams separate, in particular Francavilla and Virtus Francavilla.
const badges:Readonly<Record<string,number>>={
  'martina':require('../assets/opponents/martina.png'),
  'virtus francavilla':require('../assets/opponents/virtus-francavilla.png'),
  'gladiator':require('../assets/opponents/gladiator.png'),
  'palmese':require('../assets/opponents/palmese.png'),
  'turris':require('../assets/opponents/turris.png'),
  'manfredonia':require('../assets/opponents/manfredonia.png'),
  'brindisi':require('../assets/opponents/brindisi.png'),
  'real normanna':require('../assets/opponents/puteoli-real-normanna.png'),
  'gravina':require('../assets/opponents/gravina.png'),
  'fidelis andria':require('../assets/opponents/fidelis-andria.png'),
  'bisceglie':require('../assets/opponents/bisceglie.png'),
  'real forio':require('../assets/opponents/real-forio.png'),
  'melfi':require('../assets/opponents/melfi.png'),
  'ischia isola verde':require('../assets/opponents/ischia-isola-verde.png'),
  'francavilla':require('../assets/opponents/francavilla.png'),
  'ebolitana':require('../assets/opponents/ebolitana.png'),
  'nardo':require('../assets/opponents/nardo.png'),
};

export function TeamBadge({name,size=70}:{name:string;size?:number}){
  if(isClub(name))return <ClubBadge size={size}/>;
  const key=name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/[^a-z0-9]+/g,' ').trim().replace(/^(asd|fc|us|ssd) /,'');
  const source=badges[key]??(key==='puteoli real normanna'?badges['real normanna']:undefined);
  if(source!=null){
    return <Image source={source} resizeMode="contain" accessible={false} style={{width:size,height:size}}/>;
  }
  return <View style={{width:size,height:size,alignItems:'center',justifyContent:'center'}}>
    <Shield size={size*.88} strokeWidth={1.3} color="#E0DDE1" fill="#252532"/>
    {size>=44&&<Text style={{position:'absolute',color:'white',fontSize:size*.19,fontWeight:'900'}}>
      {key.slice(0,3).toUpperCase()}
    </Text>}
  </View>;
}
