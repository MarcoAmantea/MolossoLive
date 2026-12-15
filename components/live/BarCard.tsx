import { useState,useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router,useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight, MessagesSquare } from 'lucide-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Online } from '@/components/BarPresence';
import { asProfile,profileKey,type ChatMessage } from '@/lib/chat';
import { supabase } from '@/lib/supabase';

export function BarCard(){
  const [last,preview]=useState<ChatMessage>();
  useFocusEffect(useCallback(()=>{
    const db=supabase;
    if(!db)return;
    let active=true,revision=0;
    let channel:ReturnType<typeof db.channel>|undefined;
    async function recent(){
      const n=++revision;
      const {data}=await db!.from('chat_messages').select('id,nickname,message,created_at')
        .order('created_at',{ascending:false}).limit(1);
      if(active&&revision===n)preview(data?.[0] as ChatMessage|undefined);
    }
    async function connect(){
      // Only readers who have already joined see a message on the home screen.
      const user=asProfile(JSON.parse(await AsyncStorage.getItem(profileKey)??'null'));
      if(!user||!(await db!.auth.getSession()).data.session||!active)return;
      channel=db!.channel('bar-preview')
        .on('postgres_changes',{event:'INSERT',schema:'public',table:'chat_messages'},evt=>{
          if(active){revision++;preview(evt.new as ChatMessage)}
        })
        .on('postgres_changes',{event:'INSERT',schema:'public',table:'chat_hidden'},()=>{
          if(active){preview(undefined);void recent()}
        })
        .subscribe(state=>{if(active&&state==='SUBSCRIBED')void recent()});
      await recent();
    }
    void connect().catch(()=>{if(active)preview(undefined)});
    return ()=>{active=false;if(channel)void db.removeChannel(channel)};
  },[]));
  return <Pressable onPress={()=>router.push('/chat')} accessibilityLabel="Entra nel Bar del Molosso" accessibilityRole="button"
    style={({pressed})=>({opacity:pressed?0.8:1})}>
    <LinearGradient colors={['#9D0A2B','#5C0E20','#231018']} start={{x:0,y:0}} end={{x:1,y:1}} style={c.card}>
      <View style={c.icon}><MessagesSquare size={24} color="white"/></View>
      <View style={{flex:1,gap:5}}>
        <View style={c.line}><Text style={c.title} numberOfLines={1} adjustsFontSizeToFit>Bar del Molosso</Text><Online/></View>
        <Text style={c.preview} numberOfLines={1}>
          {last?<><Text style={c.name}>{last.nickname}  </Text>{last.message.replace(/\s+/g,' ')}</>:'Entra nella chat live dei tifosi'}
        </Text>
      </View>
      <ChevronRight color="#FFC1C9" size={18}/>
    </LinearGradient>
  </Pressable>
}
const c=StyleSheet.create({
  card:{paddingHorizontal:12,paddingVertical:13,flexDirection:'row',alignItems:'center',gap:10,borderRadius:19,borderWidth:1,borderColor:'#DB415E'},
  icon:{width:42,height:42,borderRadius:15,backgroundColor:'#F52746',alignItems:'center',justifyContent:'center'},
  line:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:5},
  title:{fontSize:17,fontWeight:'900',color:'#FFF',flexShrink:1,letterSpacing:-0.4},
  preview:{fontSize:13,color:'#FFDDE1'},name:{fontWeight:'800',color:'#FFDB91'},
});
