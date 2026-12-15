import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { presenceCount } from '@/lib/chat';

const BarContext = createContext<{
  count:number|null; active:boolean; setMember:(id:string|null)=>void;
}>({count:null,active:false,setMember:()=>{}});
export const useBar = ()=>useContext(BarContext);

export function BarPresence({children}:PropsWithChildren) {
  const [active,setActive]=useState(AppState.currentState!=='background');
  const [member,setMember]=useState<string|null>(null);
  const [connection,connect]=useState<{channel:RealtimeChannel}>();
  const [count,setCount]=useState<number|null>(null);
  useEffect(()=>{
    const listener=AppState.addEventListener('change',s=>setActive(s==='active'));
    return ()=>listener.remove();
  },[]);

  // The home screen observes. Only a chat reader in the foreground is tracked.
  useEffect(()=>{
    const db=supabase;
    setCount(null);
    if(!db) return;
    let alive=true;
    const channel=db.channel('bar-del-molosso',{config:{presence:{enabled:true}}});
    const sync=()=>{
      if(alive) setCount(presenceCount(channel.presenceState<{member:string}>()));
    };
    channel.on('presence',{event:'sync'},sync).subscribe(status=>{
      if(!alive) return;
      if(status==='SUBSCRIBED') connect({channel});
      else {connect(undefined);setCount(null)}
    });
    return ()=>{
      alive=false;
      void db.removeChannel(channel);
    };
  },[]);

  useEffect(()=>{
    if(!connection || !active || !member) return;
    let alive=true;
    const {channel}=connection;
    const track=async()=>{
      try{
        const result=await channel.track({member});
        if(alive && result!=='ok') setCount(null);
      }catch{if(alive)setCount(null)}
    };
    void track();
    return ()=>{
      alive=false;
      void channel.untrack().catch(()=>{});
    };
  },[active,member,connection]);

  return <BarContext.Provider value={{active,count,setMember}}>{children}</BarContext.Provider>;
}

export function Online() {
  const {count}=useBar();
  return <View style={c.row}>
    <View style={[c.dot,{backgroundColor:count===null?'#A29CA0':'#48E096'}]}/>
    <Text style={c.text}>{count===null ? (supabase?'In attesa':'Offline') : count+' online'}</Text>
  </View>;
}

const c=StyleSheet.create({
  row:{flexDirection:'row',gap:6,alignItems:'center'},
  dot:{width:8,height:8,borderRadius:4},
  text:{fontSize:12,fontWeight:'700',color:'#F4EBEE'},
});
