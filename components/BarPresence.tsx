import { createContext, useContext, useEffect, useState, useRef, type PropsWithChildren } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { presenceCount } from '@/lib/chat';

const BarContext = createContext<{
  online:string[];typing:string[];signal:()=>void;count:number|null; active:boolean; setMember:(id:string|null)=>void;
}>({online:[],typing:[],signal:()=>{},count:null,active:false,setMember:()=>{}});
export const useBar = ()=>useContext(BarContext);

export function BarPresence({children}:PropsWithChildren) {
  const [online,setOnline]=useState<string[]>([]);
  const [typing,show]=useState<string[]>([]),last=useRef(0);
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
    setCount(null);setOnline([]);show([]);connect(undefined);
    if(!db||!active) return;
    let alive=true;
    const channel=db.channel('bar-del-molosso',{config:{presence:{enabled:true}}});
    const sync=()=>{
      if(alive){
        const state=channel.presenceState<{member:string}>();
        setCount(presenceCount(state));
        setOnline(Object.values(state).flat().map(x=>x.member));
      }
    };
    const writers=new Map<string,number>();
    let timer:ReturnType<typeof setTimeout>|undefined;
    function expire(){
      clearTimeout(timer);
      if(!alive)return;
      const now=Date.now();
      for(const [id,until] of writers)if(until<=now)writers.delete(id);
      show([...writers.keys()]);
      if(writers.size)timer=setTimeout(expire,Math.max(1,Math.min(...writers.values())-now));
    }
    channel.on('broadcast',{event:'typing'},({payload})=>{
      if(typeof payload?.id==='string'&&payload.id.length<=36&&writers.size<100){writers.set(payload.id,Date.now()+3200);expire()}
    }).on('presence',{event:'sync'},sync).subscribe(status=>{
      if(!alive) return;
      if(status==='SUBSCRIBED') connect({channel});
      else {connect(undefined);setCount(null);setOnline([])}
    });
    return ()=>{
      alive=false;
      clearTimeout(timer);void db.removeChannel(channel);
    };
  },[active]);

  useEffect(()=>{
    if(!connection || !active || !member) return;
    let alive=true;
    const {channel}=connection;
    const track=async()=>{
      try{
        const result=await channel.track({member});
        if(alive && result!=='ok'){setCount(null);setOnline([])}
      }catch{if(alive){setCount(null);setOnline([])}}
    };
    void track();
    return ()=>{
      alive=false;
      void channel.untrack().catch(()=>{});
    };
  },[active,member,connection]);

  function signal(){
    if(!active||!member||!connection||last.current>Date.now()-1600)return;
    last.current=Date.now();
    void connection.channel.send({type:'broadcast',event:'typing',payload:{id:member}}).catch(()=>{});
  }
  return <BarContext.Provider value={{online,typing,signal,active,count,setMember}}>{children}</BarContext.Provider>;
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
