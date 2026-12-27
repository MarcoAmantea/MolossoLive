import {useDesktop} from './desktop/layout';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { ArrowUpRight } from 'lucide-react-native';
import { displayRating, type Ballot } from '@/lib/ratings';
import { surname, type Lineup } from '@/lib/lineups';
import type { Player } from '@/services/club';

export function Kit({keeper=false,size=44}:{keeper?:boolean;size?:number}) {
  const fabric=keeper?'#FFCF46':'#F21D3B';
  return <Svg width={size} height={size} viewBox="0 0 56 56">
    <Ellipse cx="28" cy="51" rx="18" ry="3" fill="#041610" opacity=".45"/>
    <Path d="M19 6L23 4Q28 9 33 4L37 6L49 12L54 24L44 29L41 23V48Q28 51 15 48V23L12 29L2 24L7 12Z" fill="#0C1017" stroke="#03150F" strokeWidth="3" strokeLinejoin="round"/>
    <Path d="M19 6L23 5Q28 10 33 5L37 6L48 12L52 22L43 26L40 19V47Q28 50 16 47V19L13 26L4 22L8 12Z" fill={fabric}/>
    {!keeper&&<Path d="M16 8L21 6V48L16 47ZM25 9H31V48H25ZM35 6L40 8V47L35 48ZM8 12L13 10L16 19L13 26L4 22ZM48 12L43 10L40 19L43 26L52 22Z" fill="#101117"/>}
    <Path d="M21 5Q28 10 35 5L33 10L28 14L23 10Z" fill="#101117"/>
    <Path d="M21 5Q28 14 35 5M6 20L13 23M50 20L43 23" stroke="#FFF" strokeWidth="1.5" fill="none"/>
    <Path d="M34 16H39V20L36.5 22L34 20Z" fill="white"/>
    <Path d="M17 38L39 35V46Q28 49 17 46Z" fill="#000" opacity=".14"/>
    <Path d="M7 14L18 8M49 14L38 8" stroke="#fff" opacity=".55" strokeWidth="1.2"/>
  </Svg>;
}

// Stylised rear view, same silhouette for everyone. Only the keeper changes kit.
function Footballer({keeper,small}:{keeper:boolean;small:boolean}) {
  const stripe=keeper?'#FFDA4D':'#F21D3B';
  return <Svg width={small?43:51} height={small?49:57} viewBox="0 0 52 60">
    <Ellipse cx="26" cy="56.8" rx="18" ry="2.6" fill="#041610" opacity=".45"/>
    <Path d="M22 14V10H30V14L41 18L45 28L42 30L45 38L41 40L36 30V36L37 44L35 45L36 53L40 55V58H29L27 45H25L23 58H12V55L16 53L17 45L15 44L16 36V30L11 40L7 38L10 30L7 28L11 18Z" fill="#10131C" stroke="#041C18" strokeWidth="1.8" strokeLinejoin="round"/>
    <Path d="M10 28L14 30L10 39L7 38ZM42 28L38 30L42 39L45 38Z" fill="#B5C1C3"/>
    <Path d="M17 44H24L22 54H16ZM28 44H35L36 54H30Z" fill="#202731"/>
    <Path d="M17 45H24M28 45H35" stroke={stripe} strokeWidth="2"/>
    <Path d="M16 36H36L37 44L28 45L26 40L24 45L15 44Z" fill="#121622"/>
    <Path d="M17 38L16 43H21M35 38L36 43H31" stroke="#D8DFE2" strokeWidth="1" fill="none"/>
    <Path d="M22 13Q26 17 30 13L41 18L45 27L38 30L36 26V36H16V26L14 30L7 27L11 18Z" fill={stripe}/>
    {!keeper&&<Path d="M16 16L20 14V36H16ZM24 15H28V36H24ZM32 14L36 16V36H32ZM11 18L16 16V26L14 30L7 27ZM41 18L36 16V26L38 30L45 27Z" fill="#11151B"/>}
    <Path d="M8 26L14 28M44 26L38 28M12 18L20 15M40 18L32 15" stroke="#F2F4FE" strokeWidth="1.25" fill="none"/>
    <Path d="M20 14Q26 20 32 14" stroke="#FFF" strokeWidth="1.4" fill="none"/>
    <Circle cx="26" cy="8" r="6.9" fill="#10141C" stroke="#081613" strokeWidth="1.6"/>
    <Path d="M20 8C20 1 29 0 32 6C27 3 23 5 20 8" fill="#505967"/>
    <Path d="M16 34L36 30V36H16Z" fill="#000" opacity=".2"/>
  </Svg>;
}

function Grass(){
  const [size,measure]=useState({width:0,height:0});
  return <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={({nativeEvent:{layout}})=>measure({width:layout.width,height:layout.height})}>
    <LinearGradient style={StyleSheet.absoluteFill} colors={['#125B44','#13704D','#0D503B']}/>
    <Svg width={size.width} height={size.height} style={{position:'absolute',top:0,left:0}} viewBox="0 0 340 422" preserveAspectRatio="none">
      {Array.from({length:6},(_,i)=><Rect key={i} x="0" y={i*70.34} width="340" height="35.17" fill="#ACFFD3" opacity=".055"/>)}
      <Path d="M11 12H329V410H11ZM11 211H329M78 12V74H262V12M125 12V35H215V12M78 410V348H262V410M125 410V387H215V410M142 12V5H198V12M142 410V417H198V410M139 74Q170 107 201 74M139 348Q170 315 201 348M11 23Q22 23 22 12M318 12Q318 23 329 23M11 399Q22 399 22 410M318 410Q318 399 329 399" fill="none" stroke="#DBFFE9" opacity=".54" strokeWidth="1.3"/>
      <Circle cx="170" cy="211" r="44" stroke="#DBFFE9" opacity=".54" fill="none" strokeWidth="1.3"/>
      {[55,211,367].map(y=><Circle key={y} cx="170" cy={y} r={2.2} fill="#E0FFED" opacity=".77"/>)}
    </Svg>
  </View>;
}

type Props={lineup:Lineup;values:Ballot;open:(player:Player)=>void;disabled:boolean};
export function RatingPitch({lineup,values,open,disabled}:Props) {
  const desktop=useDesktop();
  const {width}=useWindowDimensions();
  const compact=width<370;
  const split=width<385 && lineup.subs.length>4;
  const rows=[...lineup.rows].reverse();
  function playerButton(player:Player,columns:number,sub?:Lineup['subs'][number]){
    const vote=values[player.id];
    const small=columns>=5 || compact;
    return <Pressable key={player.id} disabled={disabled} onPress={()=>open(player)} accessibilityRole="button"
      accessibilityLabel={(disabled?'':'Vota ')+player.name+(sub?', entrato per '+sub.out.name:'')+(vote?', voto '+displayRating(vote):'')}
      style={({pressed})=>[p.player,desktop&&{maxWidth:210},pressed&&{opacity:.72,transform:[{scale:.95}]}]}>
      <View>
        {sub?<Kit size={small?38:46} keeper={player.role==='Portiere'}/>:<Footballer small={small} keeper={player.role==='Portiere'}/>} 
        {vote!=null && <View style={p.vote}><Text style={p.rating}>{displayRating(vote)}</Text></View>}
      </View>
      <View style={[p.nameBox,vote!=null&&{backgroundColor:'#FBE2A1'}]}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.18}
          style={[p.name,small&&{fontSize:11},vote!=null&&{color:'#211700'}]}>{surname(player.name)}</Text>
      </View>
      {sub&&<Text style={p.out} numberOfLines={1} adjustsFontSizeToFit>{sub.minute?sub.minute+'′ · ':''}{surname(sub.out.name)}</Text>}
    </Pressable>;
  }
  return <View style={{gap:12}}>
    <View style={[p.pitch,{minHeight:Math.max(desktop?464:compact?348:390,rows.length*82)}]}>
      <Grass/>
      {rows.map((row,i)=><View key={i} style={p.row}>{row.slice().reverse().map(player=>playerButton(player,row.length))}</View>)}
    </View>
    {!!lineup.subs.length&&<View style={p.bench}>
      <View style={{flexDirection:'row',gap:4,alignItems:'center',paddingLeft:6}}>
        <ArrowUpRight color="#61D7A6" size={16}/><Text style={p.label}>Subentrati</Text>
      </View>
      {split ? [lineup.subs.slice(0,3),lineup.subs.slice(3)].map((group,i)=>
        <View key={i} style={p.row}>{group.map(sub=>playerButton(sub.player,group.length,sub))}</View>):
        <View style={p.row}>{lineup.subs.map(sub=>playerButton(sub.player,lineup.subs.length,sub))}</View>}
    </View>}
  </View>;
}
const p=StyleSheet.create({
  pitch:{borderRadius:20,borderWidth:1,borderColor:'#417A60',overflow:'hidden',justifyContent:'space-around',paddingVertical:12,paddingHorizontal:5},
  row:{flexDirection:'row',alignItems:'center',justifyContent:'center'},
  player:{flex:1,minWidth:0,maxWidth:126,alignItems:'center',justifyContent:'center',minHeight:65,paddingHorizontal:1},
  nameBox:{backgroundColor:'#041C18F2',borderRadius:6,paddingHorizontal:4,paddingVertical:3,maxWidth:'100%'},
  name:{textAlign:'center',fontSize:12.5,fontWeight:'800',color:'#FFF'},
  vote:{minWidth:27,borderRadius:12,paddingHorizontal:4,paddingVertical:3,alignItems:'center',backgroundColor:'#FFCF55',position:'absolute',right:-5,top:0,borderColor:'#1C1812',borderWidth:1},
  rating:{fontWeight:'900',color:'#221400',fontSize:11},
  bench:{backgroundColor:'#19191D',paddingVertical:10,paddingHorizontal:4,borderRadius:16,gap:6,borderWidth:1,borderColor:'#302E33'},
  label:{color:'#F4F4F4',fontSize:14,fontWeight:'800'},
  out:{color:'#CECACF',fontSize:10,marginTop:4,maxWidth:'100%'},
});
