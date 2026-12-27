import {useCallback,useRef,useState} from 'react';
import {AppState} from 'react-native';
import {useFocusEffect} from 'expo-router';
import {client} from '@/lib/supabase';
import {watchModeration} from '@/lib/notifications';

export type Section='songs'|'photos'|'reports';
export type RequestItem={id:string;section:Section;title:string;detail:string|null;stamp:string;flags:number;hidden:boolean;voice:boolean};
export type Inbox=Record<Section,number>&{items:RequestItem[];device:boolean;push:boolean};
export const total=(box:Inbox)=>box.songs+box.photos+box.reports;
type Op='list'|'keep'|'remove'|'disable'|'enable';
export async function ownerRequest<T=Inbox>(op:Op|'voice',section:Section|'',id='',offset=0){
  const task=new AbortController(),timer=setTimeout(()=>task.abort(),16000);
  try{
    const {data,error}=await client().rpc('owner_inbox',{op,section_key:section,item_key:id,offset_rows:offset}).abortSignal(task.signal);
    if(error||!data)throw Error(error?.code==='42501'?'denied':error?.message||'missing');
    return data as T;
  }finally{clearTimeout(timer)}
}

// Summary and the open tab only. Never cache moderation data on disk.
export function useInbox(section:Section|'',offset=0){
  const [box,set]=useState<Inbox>(),[busy,wait]=useState(false),[notice,tell]=useState('');
  const revision=useRef(0),working=useRef(false);
  const load=useCallback(async(op:Op='list',id='')=>{
    if(working.current)return;
    const seq=++revision.current;
    working.current=true;wait(true);tell('');
    try{
      const data=await ownerRequest(op,section,id,offset);
      if(seq!==revision.current)return;
      set(data);
      if(op==='keep'||op==='remove')tell(op==='remove'?'Richiesta chiusa.':section==='reports'?'Segnalazione archiviata.':'Contenuto pubblicato.');
    }catch(error){
      if(seq!==revision.current)return;
      const reason=error instanceof Error?error.message:'';
      set(undefined);
      tell(reason==='denied'?'Accesso riservato.':reason==='already_reviewed'?'Richiesta già gestita. Aggiorna la lista.':
        op==='list'?'Connessione non riuscita. Riprova.':'Operazione non confermata. Aggiorna la lista.');
    }finally{if(seq===revision.current){wait(false);working.current=false}}
  },[section,offset]);
  useFocusEffect(useCallback(()=>{
    set(undefined);void load();
    const sub=AppState.addEventListener('change',state=>{if(state==='active')void load()});
    const unwatch=watchModeration(()=>void load());
    return ()=>{++revision.current;working.current=false;unwatch();sub.remove()};
  },[load]));
  return {box,busy,notice,load};
}
