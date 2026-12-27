import {useFan} from '@/lib/fan';
import { useState,useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { MessagesSquare } from 'lucide-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useBar } from '@/components/BarPresence';
import { supabase } from '@/lib/supabase';

export function useUnreadCheck(){

  const {info}=useFan();
  const [unread,mark]=useState(false);
  const {active,count}=useBar();
  const check=useCallback(()=>{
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
  },[active,info]);
  return {count,unread,check};
}

export function BarTab(){
  const {count,unread,check}=useUnreadCheck();
  useFocusEffect(check);
  return <View style={c.halo} pointerEvents="none">
    <LinearGradient colors={['#FF5362','#EF1638','#A00625']} style={c.core}>
      <MessagesSquare color="white" size={25} strokeWidth={2.2}/>
    </LinearGradient>
    {count!=null&&count>0&&<View accessibilityLabel={count+' online'} style={c.live}/>}
    {unread&&<View accessibilityLabel="Messaggi non letti" style={c.unread}/>}
  </View>;
}
const c=StyleSheet.create({
  halo:{position:'absolute',bottom:-1,width:58,height:58,borderRadius:29,padding:4,backgroundColor:'#22131C',
    shadowColor:'#FF2246',shadowOpacity:.45,shadowRadius:10,shadowOffset:{width:0,height:3},elevation:6},
  core:{flex:1,borderRadius:26,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'#FF8B92'},
  live:{position:'absolute',right:1,bottom:3,width:14,height:14,borderRadius:8,borderWidth:2,borderColor:'#22131C',backgroundColor:'#45E599'},
  unread:{position:'absolute',right:1,top:4,width:13,height:13,borderRadius:7,borderWidth:2,borderColor:'#22131C',backgroundColor:'#FFDC7D'},
});
