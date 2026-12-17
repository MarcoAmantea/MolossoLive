import {supporter} from './fan';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useBar } from '@/components/BarPresence';
import { supabase } from '@/lib/supabase';
import { chatIdentity, history, reportChat, sendChat } from '@/services/chat';
import { nicknameFailure,cleanText, cooldownMs, exampleMessages, messageError, visibleMessages, type ChatMessage, type Profile } from '@/lib/chat';

let subscription=0;
export function useChat(profile:Profile|null) {
  const {active,setMember}=useBar();
  const [rows,setRows]=useState<ChatMessage[]>(()=>supabase?[]:exampleMessages(Date.now()));
  const [me,setMe]=useState(supabase?'':'preview');
  const [status,setStatus]=useState<'loading'|'ready'|'retry'>(supabase?'loading':'ready');
  const [attempt,retry]=useState(0);
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [remaining,setRemaining]=useState(0);
  const until=useRef(0);
  const locked=useRef(false);
  const hidden=useRef(new Set<string>());
  const [reported,setReported]=useState(new Set<string>());
  const joined=!!profile;
  const merge=useCallback((messages:ChatMessage[])=>{
    setRows(prev=>visibleMessages([...prev,...messages],hidden.current));
  },[]);
  const hide=useCallback((id:string)=>{
    hidden.current.add(id);
    setRows(prev=>prev.filter(item=>item.id!==id));
  },[]);

  useFocusEffect(useCallback(()=>{
    const db=supabase;
    if(!joined || !active || !db) return;
    let alive=true, connected=false, revision=0, request=0;
    let dispose=()=>{};
    setStatus('loading');
    async function refresh() {
      const current=++request;
      const before=revision;
      try {
        const latest=await history();
        if(!alive || current!==request) return;
        // Never overwrite an incoming insert or moderation event with an older snapshot.
        if(before===revision) setRows(visibleMessages(latest,hidden.current));
        else merge(latest);
        setStatus(connected?'ready':'retry');
      } catch {if(alive && current===request) setStatus('retry')}
    }
    void chatIdentity().then(id=>{
      if(!alive) return;
      setMe(id);
      const channel=db.channel('bar-feed-'+ ++subscription)
        .on('postgres_changes',{event:'INSERT',schema:'public',table:'chat_messages'},event=>{
          if(!alive)return;
          revision++;
          merge([event.new as ChatMessage]);
        })
        .on('postgres_changes',{event:'DELETE',schema:'public',table:'chat_messages'},event=>{
          if(alive&&event.old.id){revision++;hide(event.old.id)}
        })
        .on('postgres_changes',{event:'UPDATE',schema:'public',table:'chat_messages'},event=>{
          if(alive){revision++;merge([event.new as ChatMessage])}
        })
        .on('postgres_changes',{event:'INSERT',schema:'public',table:'chat_hidden'},event=>{
          if(!alive)return;
          revision++;
          hide(event.new.message_id);
        })
        .subscribe(state=>{
          if(!alive)return;
          connected=state==='SUBSCRIBED';
          setMember(connected?id:null);
          if(connected) void refresh();
          else setStatus('retry');
        });
      void refresh();
      const poll=setInterval(()=>void refresh(),30000);
      dispose=()=>{clearInterval(poll);void db.removeChannel(channel)};
    }).catch(()=>{if(alive)setStatus('retry')});
    return ()=>{alive=false;setMember(null);dispose()};
  },[active,joined,attempt,setMember,merge,hide]));

  useEffect(()=>{
    if(!remaining)return;
    const timer=setTimeout(()=>setRemaining(Math.max(0,Math.ceil((until.current-Date.now())/1000))),1000);
    return ()=>clearTimeout(timer);
  },[remaining]);
  function cooldown() {
    until.current=Date.now()+cooldownMs;
    setRemaining(3);
  }

  async function react(row:ChatMessage,emoji:string){
    try{
      if(supabase)merge([await supporter<ChatMessage>('react',{id:row.id,emoji})]);
      else merge([{...row,reactions:row.reactions?.[emoji]?{}:{[emoji]:1}}]);
    }catch{setNotice('Reazione non registrata. Riprova.')}
  }

  async function send(text:string,reply_id?:string) {
    if(!profile || !me || locked.current || Date.now()<until.current)return false;
    const problem=messageError(text);
    if(problem){setNotice(problem);return false}
    locked.current=true;
    setBusy(true);
    setNotice('');
    try {
      const message:ChatMessage=supabase ? (reply_id?await supporter<ChatMessage>('reply',{...profile,id:reply_id,message:cleanText(text)}):await sendChat(profile,text)) : {
        reply_id,
        ...profile,author_id:me,id:'local-'+Date.now(),message:cleanText(text),created_at:new Date().toISOString(),
      };
      merge([message]);
      cooldown();
      return true;
    } catch (error) {
      if(error instanceof Error && error.message.includes('chat_rate_limit')) {
        cooldown();setNotice('Aspetta tre secondi fra due messaggi.');
      } else if(error instanceof Error&&error.message.includes('bar_slow'))setNotice('Modalità lenta. Attendi 15 secondi tra gli invii.');
      else if(error instanceof Error&&error.message.includes('bar_suspended'))setNotice('Scrittura sospesa dalla regia.');
      else setNotice(nicknameFailure(error instanceof Error?error.message:'')||'Invio non confermato. Controlla la rete e riprova.');
      return false;
    } finally {locked.current=false;setBusy(false)}
  }

  async function report(id:string) {
    if(reported.has(id) || !me)return;
    try {
      const result=supabase?await reportChat(id):'demo';
      setReported(prev=>new Set([...prev,id]));
      if(result==='hidden')hide(id);
      setNotice(result==='demo'?'Anteprima locale. Nessuna segnalazione inviata.':
        result==='hidden'?'Messaggio nascosto.':result==='duplicate'?'Hai già segnalato questo messaggio.':'Segnalazione registrata.');
    } catch {setNotice('Segnalazione non confermata. Riprova.')}
  }

  return {rows,me,status,hide,reconnect:()=>retry(n=>n+1),notice,setNotice,remaining,send,react,busy,report,reported};
}
