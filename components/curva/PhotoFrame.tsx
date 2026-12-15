import { useEffect, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View, type TextStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ClubBadge } from '../ClubBadge';
import { frameNames, type FrameName, type matchStamp } from '@/lib/curva';

export const panorama = require('../../assets/matchday/tramonto.png');
export const terrace = require('../../assets/matchday/san-francesco.jpg');
const logo = require('../../assets/images/crest.png');
const serif = Platform.select({ios:'Georgia',android:'serif',default:'Georgia, serif'});
const pink='#FFDECC', ink='#211519', cream='#FFF0CC', gold='#F9D885', red='#C30929';
const foil=['#FFF1C3','#CE8931','#FFEDB6','#AE6B20','#FFE39B'] as const;

export function PhotoFrame({name,stamp,width,onReady,onError,empty}:{
  empty:boolean;
  name: FrameName; stamp: ReturnType<typeof matchStamp>; width: number; onReady:()=>void;onError:()=>void;
}) {
  const scale=width/300;
  const u=(n:number)=>n*scale;
  const [badgeReady,setBadgeReady]=useState(false);
  const [artReady,setArtReady]=useState(name===frameNames[1]||name===frameNames[2]);
  useEffect(()=>{if(badgeReady&&artReady)onReady()},[badgeReady,artReady,onReady]);
  function line(text:string,size:number,color:string,extra?:TextStyle){
    return <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit
      style={{fontWeight:'900',textAlign:'center',color,fontSize:u(size),includeFontPadding:false,...extra}}>{text}</Text>;
  }
  const compact={letterSpacing:u(1.75)};
  const bold={fontStyle:'italic' as const,letterSpacing:u(-.85)};
  const score=stamp.score||'NOCERINA 1910';
  const date=stamp.date.replace(/\//g,' · ');
  function badge(size:number){
    return <ClubBadge size={u(size)} onReady={()=>setBadgeReady(true)}/>;
  }
  function brand(size:number){
    return <Image source={logo} style={{width:u(size),height:u(size)}} resizeMode="contain" onLoad={()=>setBadgeReady(true)} onError={onError}/>;
  }
  function stadium(real:boolean,height:number) {
    return <Image source={real?terrace:panorama} style={{width:'100%',height:u(height)}} resizeMode="cover"
      onLoad={()=>setArtReady(true)} onError={onError}/>;
  }
  const strip=<View style={{flexDirection:'row',height:u(5)}}>{Array.from({length:16},(_,i)=>
    <View key={i} style={{flex:1,backgroundColor:i%2?'#111016':'#EA1030'}}/>)}</View>;
  if(name===frameNames[1])return <View pointerEvents="none" style={[f.frame,{borderWidth:u(7),borderColor:pink}]}>
    <View style={{backgroundColor:pink,paddingHorizontal:u(2)}}>
      <View style={[f.row,{borderBottomWidth:u(1.5),borderColor:ink,paddingBottom:u(3)}]}>
        {line('SPORT  •  AGRO NOCERINO',7.4,ink,compact)}
        {line(stamp.date,8,ink)}
      </View>
      {line('Gazzetta del Molosso',23,ink,{fontFamily:serif,letterSpacing:u(-1.1),fontStyle:'italic',lineHeight:u(33)})}
      <View style={{borderTopWidth:u(2.5),borderColor:ink,paddingVertical:u(4)}}>
        {line('LA VOCE DELLA CURVA SUD',7.4,ink,{letterSpacing:u(2.6)})}
      </View>
    </View>
    <View>
      <View style={{alignSelf:'flex-start',backgroundColor:red,paddingHorizontal:u(10),paddingVertical:u(4),transform:[{rotate:'-5deg'}],marginLeft:u(8),marginBottom:u(-3),zIndex:2}}>
        {line('EDIZIONE STRAORDINARIA',8,'white',compact)}
      </View>
      <View style={{backgroundColor:pink,paddingTop:u(11),gap:u(6)}}>
        <View style={[f.row,{paddingHorizontal:u(4),gap:u(6)}]}>
          {brand(41)}
          <View style={{flex:1}}>
            {line('PAZZI DI TE!',34,ink,{...bold,letterSpacing:u(-1.6)})}
            {line('NOCERA SI VESTE DI ROSSONERO',8,red,{letterSpacing:u(1.1)})}
          </View>
        </View>
        <View style={{borderColor:ink,borderTopWidth:u(2),borderBottomWidth:u(1),paddingVertical:u(5)}}>
          {line(score,12,ink)}
        </View>
      </View>
    </View>
  </View>;
  if(name===frameNames[2])return <View pointerEvents="none" style={f.frame}>
    <View style={[StyleSheet.absoluteFill,{borderWidth:u(9),borderColor:'#F3CB70'}]}/>
    <View style={[StyleSheet.absoluteFill,{margin:u(5),borderWidth:u(5),borderColor:'#230F15'}]}/>
    {(['left','right'] as const).map(side=><LinearGradient key={side} colors={foil}
      style={{position:'absolute',[side]:0,width:u(7),height:'100%'}}/>)}
    <LinearGradient colors={foil} start={{x:0,y:0}} end={{x:1,y:.3}} style={{padding:u(7),paddingBottom:u(2)}}>
      <View style={[f.row,{backgroundColor:'#22191A',paddingHorizontal:u(10),height:u(41)}]}>
        {line('★  1910  ★',14,gold,{fontFamily:serif,letterSpacing:u(1.2)})}
        {line('COLLEZIONE ORO',8,cream,compact)}
      </View>{strip}
    </LinearGradient>
    <LinearGradient colors={['#21141600','#201316E8','#170C0F']} style={{marginHorizontal:u(7),paddingTop:u(45)}}>
      <View style={[f.row,{padding:u(10),paddingBottom:u(12)}]}>
        <View style={{backgroundColor:'#231719',borderRadius:u(32),borderColor:gold,borderWidth:u(2),width:u(58),height:u(58),justifyContent:'center',alignItems:'center'}}>{badge(42)}</View>
        <View style={{flex:1}}>
          {line('CUORE MOLOSSO',21,gold,{fontFamily:serif,letterSpacing:u(-.8)})}
          {line('NOCERA INFERIORE',8,cream,{letterSpacing:u(2.6)})}
        </View>
      </View>
      {strip}
      <LinearGradient colors={foil} start={{x:0,y:0}} end={{x:1,y:0}} style={{paddingVertical:u(6)}}>
        {line('NOCERINA',17,ink,{letterSpacing:u(5),fontFamily:serif})}
      </LinearGradient>
    </LinearGradient>
  </View>;
  if(name===frameNames[3])return <View pointerEvents="none" style={[f.frame,{borderColor:'#F5ECDD',borderWidth:u(5)}]}>
    <View style={{backgroundColor:'#F5ECDD',padding:u(6),paddingTop:u(2)}}>
      <View style={[f.row,{gap:u(8)}]}>
        <View style={{backgroundColor:'#141417',padding:u(3)}}>{badge(35)}</View>
        <View style={{flex:1,alignItems:'flex-start'}}>
          {line('SAN FRANCESCO',19,ink,bold)}
          {line('NOCERA INFERIORE',8,red,compact)}
        </View>
        <View style={{borderLeftWidth:1,borderStyle:'dashed',borderColor:'#664B4E',paddingLeft:u(7)}}>
          {line('SETTORE',6,ink)}
          {line('SUD',16,red)}
        </View>
      </View>
    </View>
    <View style={{backgroundColor:'#F5ECDD'}}>
      <View style={{backgroundColor:'#AE1028',paddingVertical:u(4)}}>{line('QUI È CASA  •  DAL 1910',8,'white',{letterSpacing:u(2.6)})}</View>
      {stadium(true,102)}
      <View style={[f.row,{paddingVertical:u(7),gap:u(8)}]}>
        <View style={{flex:1,alignItems:'flex-start',paddingHorizontal:u(4),gap:u(2)}}>
          {line(stamp.date,8,red,compact)}
          {line(score,score.length>24?9.5:12,ink)}
        </View>
        <View style={{flexDirection:'row',paddingRight:u(5),height:u(22),gap:u(1)}}>
          {Array.from({length:25},(_,i)=><View key={i} style={{width:u(1+(i*i%7)*.4),backgroundColor:ink}}/>)}
        </View>
      </View>
    </View>
  </View>;
  return <View pointerEvents="none" style={f.frame}>
    <LinearGradient colors={['#08070BEC','#0B061100']} style={{padding:u(14),paddingBottom:u(42)}}>
      <View style={f.row}>
        <View style={{alignItems:'flex-start',gap:u(3)}}>
          {line('MATCHDAY',26,'white',bold)}
          {line(date,9,'#FFDFB1',compact)}
        </View>
        {badge(46)}
      </View>
    </LinearGradient>
    <View>
      <View style={{alignSelf:'flex-start',paddingHorizontal:u(12),paddingVertical:u(5),backgroundColor:'#D10B2A',marginLeft:u(11),marginBottom:u(-2),zIndex:2,transform:[{skewX:'-9deg'}]}}>
        {line('SAN FRANCESCO',10,'white',compact)}
      </View>
      <View style={{opacity:empty?0:1}}>{stadium(false,120)}</View>
      <LinearGradient colors={['#09080B00','#09080BEE','#09080B']} style={{position:'absolute',bottom:0,width:'100%',paddingHorizontal:u(10),paddingTop:u(25),paddingBottom:u(9),gap:u(3)}}>
        {line(stamp.label,7.8,'#FDD3A6',{letterSpacing:u(2.8)})}
        {line(score,score.length>26?12.5:16.5,'white',{fontStyle:'italic',letterSpacing:u(-.4)})}
      </LinearGradient>
    </View>
  </View>;
}
const f=StyleSheet.create({
  frame:{...StyleSheet.absoluteFillObject,justifyContent:'space-between'},
  row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
});
