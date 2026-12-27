import {useDesktop,Column,Columns} from '@/components/desktop/layout';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Camera, BookOpen, AudioLines, ChevronDown, ChevronUp } from 'lucide-react-native';
import { TabPage } from '@/components/TabPage';
import {GallerySwitch} from '@/components/curva/Gallery';
import { MatchdayPhoto } from '@/components/curva/MatchdayPhoto';
import { Songbook } from '@/components/curva/Songbook';
import { Soundboard } from '@/components/curva/Soundboard';
import { s } from '@/components/Stadium';
import CrestCard from '@/components/CrestCard';

const tabs = [
  {label:'Foto Matchday',Icon:Camera},
  {label:'Canzoniere',Icon:BookOpen},
  {label:'Soundboard Stadio',Icon:AudioLines},
];

export default function Curva() {
  const desktop=useDesktop();
  const [section,setSection] = useState(0);
  const [gallery,show]=useState(false);
  const [crest,setCrest] = useState(false);
  return <TabPage wide title="Curva" compact keyboardAware>
    <Columns><Column weight={.52}>
    <View style={[c.selector,desktop&&{flexDirection:'column',padding:10,borderRadius:22,gap:6}]}>
      {tabs.map(({label,Icon},i)=><Pressable accessibilityRole="tab" accessibilityState={{selected:section===i}}
        key={label} accessibilityLabel={label} onPress={()=>setSection(i)} style={[c.pill,desktop&&{flex:undefined,flexDirection:'row',paddingHorizontal:18,justifyContent:'flex-start',gap:12,borderRadius:15},section===i && c.active]}>
        <Icon size={18} color={section===i?'white':'#DBCED2'}/>
        <Text style={[c.label,desktop&&{fontSize:16,lineHeight:22},section===i && {color:'white'}]}>{i===2?'Soundboard':label}</Text>
      </Pressable>)}
    </View>
    </Column><Column>
    {section===0&&<GallerySwitch open={gallery} toggle={()=>show(!gallery)}/>}
    <MatchdayPhoto visible={section===0&&!gallery}/>
    {section===1 && <Songbook/>}
    {section===2 && <Soundboard/>}
    {section===0&&!gallery && <View>
      <Pressable style={[s.row,s.line]} onPress={()=>setCrest(!crest)} accessibilityRole="button"
        accessibilityState={{expanded:crest}}>
        <Text style={[s.flex,s.label]}>Condividi il logo MolossoLive</Text>
        {crest?<ChevronUp color="white"/>:<ChevronDown color="white"/>}
      </Pressable>
      {crest && <CrestCard/>}
    </View>}
    </Column></Columns>
  </TabPage>;
}

const c=StyleSheet.create({
  selector:{flexDirection:'row',borderRadius:36,padding:4,backgroundColor:'#100F11',borderColor:'#54333B',borderWidth:1},
  pill:{flex:1,borderRadius:32,alignItems:'center',justifyContent:'center',gap:4,minHeight:55,padding:4},
  active:{backgroundColor:'#C21632'},
  label:{textAlign:'center',fontSize:12,lineHeight:15,fontWeight:'800',color:'#D2C7CA'},
});
