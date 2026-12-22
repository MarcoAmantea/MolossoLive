import {createContext,useCallback,useContext,useEffect,useRef,useState,type PropsWithChildren} from 'react';
import {Image,Text,View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {client,identify,supabase} from './supabase';
import {asProfile,nicknameFailure,profileKey,type Profile} from './chat';

export type Fan={player:string;nickname_required?:boolean;number:number;joined:string;nickname:string|null;badge:Profile['badge']|null;city:string|null;avatar:string|null;
 xp:number;day:string;tasks:string[];bonus:number[]|null;ignored:Record<string,string>;muted_until:string|null};
export const symbols=['🐶','⚽','🔥','🏆','🔴','⚫'];
export {grade} from './fanGrade';
export function todayRome(){
 return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
}
export function Avatar({value,size=42}:{value?:string|null;size?:number}){
 return <View style={{width:size,height:size,backgroundColor:'#311620',borderColor:'#E2AF6C',borderWidth:1,borderRadius:size,alignItems:'center',justifyContent:'center',overflow:'hidden'}}>
 {value&&symbols.includes(value)?<Text style={{fontSize:size*.53}}>{value}</Text>:
 <Image source={value?{uri:'data:image/jpeg;base64,'+value}:require('../assets/images/mascot.png')} resizeMode={value?'cover':'contain'} style={{width:value?size:size*.75,height:value?size:size*.84}}/>}
 </View>
}
export async function supporter<T=Fan>(action:string,args:object={}):Promise<T>{
 await identify();
 const request=new AbortController(),timer=setTimeout(()=>request.abort(),14000);
 try{
   const {data,error}=await client().rpc('supporter',{p_action:action,p_args:args}).abortSignal(request.signal);
   if(error)throw Error(error.code==='23505'&&action==='save'?'nickname_taken':error.message);
   return data;
 }finally{clearTimeout(timer)}
}
type Change=(action?:string,args?:object,onFailure?:(msg:string)=>void)=>Promise<Fan|undefined>;
const FanContext=createContext<{info?:Fan;change:Change;error:string;linked:boolean;provider?:string}>({change:async()=>undefined,error:'',linked:false});
export const useFan=()=>useContext(FanContext);
export function FanProvider({children}:PropsWithChildren){
 const [info,set]=useState<Fan>(),[error,tell]=useState(''),[provider,link]=useState<string>();
 const revision=useRef(0),account=useRef('');
 // Serialize local actions so a delayed refresh cannot replace a saved profile or a bonus.
 const queue=useRef<Promise<unknown>>(Promise.resolve());
 const perform=useCallback<Change>(async(action='state',args={},onFailure)=>{
   if(!supabase)return;
   const seq=++revision.current;
   try{
     const next=await supporter(action,args);
     if(seq!==revision.current)return;
     set(next);tell('');
     const p=asProfile(next);
     if(p)await AsyncStorage.setItem(profileKey,JSON.stringify(p)).catch(()=>{});
     else if(next.nickname_required||next.nickname)await AsyncStorage.removeItem(profileKey).catch(()=>{});
     return next;
   }catch(e){
     if(seq!==revision.current)return;
     const message=nicknameFailure(e instanceof Error?e.message:'')||'Sincronizzazione non riuscita. Riprova con la rete attiva.';
     if(onFailure)onFailure(message);else tell(message);
   }
 },[]);
 const change=useCallback<Change>((action,args,onFailure)=>{
   const owner=account.current;
   const pending=queue.current.then(()=>owner&&account.current!==owner?undefined:perform(action,args,onFailure));
   queue.current=pending;
   return pending;
 },[perform]);
 useEffect(()=>{
   const sub=supabase?.auth.onAuthStateChange((event,session)=>{
     const user=session?.user;
     link(user?.identities?.find(i=>i.provider==='google'||i.provider==='apple')?.provider);
     if(account.current===(user?.id??''))return;
     if(account.current){revision.current++;set(undefined);void AsyncStorage.removeItem(profileKey).catch(()=>{})}
     account.current=user?.id??'';
     if(user){const seq=revision.current;setTimeout(()=>{if(seq===revision.current&&account.current===user.id)void change()},0)}
   });
   return ()=>sub?.data.subscription.unsubscribe();
 },[change]);
 return <FanContext.Provider value={{info,change,error,linked:!!provider,provider}}>{children}</FanContext.Provider>
}
