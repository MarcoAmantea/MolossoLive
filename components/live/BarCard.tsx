import {useFan} from '@/lib/fan';
import { useState,useCallback } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router,useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight, MessagesSquare } from 'lucide-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Online, useBar } from '@/components/BarPresence';
import { supabase } from '@/lib/supabase';

export function BarCard(){
  const small=useWindowDimensions().width<370;
  const {info}=useFan();
  const [unread,mark]=useState(false);
  const {active}=useBar();
  useFocusEffect(useCallback(()=>{
    const db=supabase;
    mark(false);
    if(!active||!db||!info)return;
    const {player,ignored}=info;
    let stopped=false;
    let timer:ReturnType<typeof setTimeout>|undefined;
    // Keep chat contents out of Live, including Realtime payloads.
    async function recent(){
      const seen=await AsyncStorage.getItem('bar.read.'+player);
      if(stopped||!seen)return;
      try{
        const {data,error}=await db!.from('chat_messages').select('author_id')
          .gt('created_at',seen).neq('author_id',player).order('created_at',{ascending:false}).limit(100);
        if(!stopped&&!error)mark(data.some(m=>!ignored[m.author_id]));
      }finally{
        if(!stopped)timer=setTimeout(()=>void recent().catch(()=>{}),30000);
      }
    }
    void recent().catch(()=>{});
    return ()=>{stopped=true;clearTimeout(timer)};
  },[active,info]));
  return <Pressable onPress={()=>router.push('/chat')} accessibilityLabel="Entra nel Bar del Molosso" accessibilityRole="button" accessibilityHint={unread?'Chat live con i tifosi, nuovi messaggi':'Chat live con i tifosi'}
    style={({pressed})=>({opacity:pressed?0.8:1})}>
    <LinearGradient colors={['#9D0A2B','#5C0E20','#231018']} start={{x:0,y:0}} end={{x:1,y:1}} style={[c.card,small&&{paddingHorizontal:10,gap:8}]}>
      <View style={[c.icon,small&&{width:34,height:36,borderRadius:12}]}><MessagesSquare size={small?20:24} color="white"/>
        {unread&&<View accessibilityLabel="Messaggi non letti" style={c.dot}/>}
      </View>
      <View style={{flex:1,gap:5}}>
        <View style={c.line}><Text style={[c.title,small&&{fontSize:15}]} numberOfLines={1} adjustsFontSizeToFit>Bar del Molosso</Text><Online/></View>
        <Text style={c.invite} numberOfLines={1} adjustsFontSizeToFit><Text style={c.live}>Chat live</Text> · Parla con i tifosi</Text>
      </View>
      {!small&&<ChevronRight color="#FFC1C9" size={18}/>}
    </LinearGradient>
  </Pressable>
}
const c=StyleSheet.create({
  card:{paddingHorizontal:12,paddingVertical:13,flexDirection:'row',alignItems:'center',gap:10,borderRadius:19,borderWidth:1,borderColor:'#DB415E'},
  icon:{width:42,height:42,borderRadius:15,backgroundColor:'#F52746',alignItems:'center',justifyContent:'center'},
  line:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:5},
  title:{fontSize:17,fontWeight:'900',color:'#FFF',flexShrink:1,letterSpacing:-0.4},
  dot:{position:'absolute',right:-2,top:-2,width:12,height:12,borderRadius:6,backgroundColor:'#FFD684',borderColor:'#930B29',borderWidth:2},
  invite:{fontSize:13,color:'#FFDDE1'},live:{fontWeight:'800',color:'#FFDB91'},
});
