import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { ChevronRight, Crown, ShieldCheck } from 'lucide-react-native';
import { client } from '@/lib/supabase';
import { a, Action, gold } from './arena/Common';
import { s } from './Stadium';

type Role = { owner: string | null; can_manage: boolean };
type Preview = { count: number; ticket: string };

async function barRequest(action: 'status' | 'preview' | 'clear', ticket?: string, phrase?: string) {
  const request = new AbortController();
  const timer = setTimeout(() => request.abort(), 15000);
  try {
    const { data, error } = await client().rpc('bar_admin', {
      p_action: action, p_confirmation: ticket, p_phrase: phrase,
    }).abortSignal(request.signal);
    if (error || !data) throw Error(error?.message ?? 'bar_unavailable');
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export function useBarRole(player?: string) {
  const [role, setRole] = useState<Role>();
  useFocusEffect(useCallback(() => {
    setRole(undefined);
    if (!player || player === 'preview') return;
    let active = true;
    void barRequest('status').then(data => {
      if (active) setRole({ owner: data.owner, can_manage: data.can_manage === true && data.owner === player });
    }).catch(() => {});
    return () => { active = false };
  }, [player]));
  return role;
}

export function OwnerBadge() {
  return <View style={c.badge}>
    <Crown size={13} color={gold} fill="#874F14"/>
    <Text style={c.title}>Proprietario · Super admin</Text>
  </View>;
}

export function DeleteMessage({id,onDone,onCancel}:{id:string;onDone:(deleted:boolean)=>void;onCancel:()=>void}){
 const busy=useRef(false);
 const [pending,setPending]=useState(false);
 const [failed,setFailed]=useState(false);
 async function confirm(){
   if(busy.current)return;
   busy.current=true;setPending(true);setFailed(false);
   const request=new AbortController();
   const timer=setTimeout(()=>request.abort(),15000);
   try{
     const {data,error}=await client().rpc('delete_bar_message',{p_id:id}).abortSignal(request.signal);
     if(error||typeof data!=='boolean')throw Error('delete_failed');
     onDone(data);
   }catch{setFailed(true)}
   finally{clearTimeout(timer);busy.current=false;setPending(false)}
 }
 return <>
   <Text style={a.heading}>Eliminare questo messaggio per tutti?</Text>
   <Text style={a.sub}>Le risposte restano nel Bar. L’eliminazione è definitiva.</Text>
   {failed&&<Text accessibilityRole="alert" style={s.gold}>Eliminazione non confermata. Controlla la connessione e i permessi.</Text>}
   <Pressable disabled={pending} accessibilityRole="button" onPress={confirm}
     style={{backgroundColor:'#BC203B',padding:14,alignItems:'center',borderRadius:14}}>
     <Text style={s.label}>{pending?'Eliminazione…':'Elimina per tutti'}</Text>
   </Pressable>
   <Action secondary disabled={pending} onPress={onCancel}>Annulla</Action>
 </>;
}

export function BarAdmin({ onCleared }: { onCleared?: () => void }) {
  const [preview, setPreview] = useState<Preview>();
  const [phrase, setPhrase] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  function close() {
    setPhrase('');
    setPreview(undefined);
  }
  async function manage() {
    if (locked.current || (preview && phrase !== 'SVUOTA')) return;
    locked.current = true;
    setBusy(true);
    setNotice('');
    try {
      if (!preview) {
        const result: Preview = await barRequest('preview');
        if (result.count > 0) setPreview(result);
        else setNotice('Il Bar è già vuoto.');
      } else {
        const { deleted } = await barRequest('clear', preview.ticket, phrase);
        close();
        setNotice(deleted === 1 ? 'Un messaggio eliminato.' : deleted + ' messaggi eliminati.');
        onCleared?.();
      }
    } catch (error) {
      close();
      setNotice(error instanceof Error && error.message.includes('bar_confirmation_expired')
        ? 'Conferma scaduta. Riapri la gestione per aggiornare il conteggio.'
        : 'Operazione non confermata. Controlla la chat e riprova.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return <View style={c.panel}>
    {preview ? <>
      <Text style={a.heading}>Svuotare il Bar per tutti?</Text>
      <Text style={s.body}>Messaggi da eliminare · {preview.count} (inclusi quelli nascosti)</Text>
      <Text style={a.sub}>Eliminerai definitivamente anche reazioni, segnalazioni e avvisi in coda. Restano le tessere, i punti e i messaggi arrivati dopo questo conteggio.</Text>
      <Text style={a.gold}>Scrivi SVUOTA entro 5 minuti</Text>
      <TextInput value={phrase} onChangeText={setPhrase} style={c.input}
        autoCapitalize="characters" autoCorrect={false} editable={!busy} accessibilityLabel="Scrivi SVUOTA"/>
      <Action disabled={busy || phrase !== 'SVUOTA'} onPress={manage}>{busy ? 'Eliminazione…' : 'Svuota chat'}</Action>
      <Action secondary disabled={busy} onPress={close}>Annulla</Action>
    </> : <Pressable accessibilityRole="button" disabled={busy} onPress={manage} style={s.row}>
      <ShieldCheck color={gold} size={20}/>
      <Text style={[a.gold, s.flex]}>{busy ? 'Conteggio in corso…' : 'Gestisci il Bar'}</Text>
      <ChevronRight color={gold} size={18}/>
    </Pressable>}
    {!!notice && <Text accessibilityLiveRegion="polite" style={a.sub}>{notice}</Text>}
  </View>;
}

const c = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5, paddingHorizontal: 8,
    paddingVertical: 4, backgroundColor: '#301C10', borderColor: '#C89554', borderWidth: 1, borderRadius: 12 },
  title: { color: gold, fontWeight: '800', fontSize: 11, flexShrink: 1 },
  panel: { padding: 14, gap: 10, borderWidth: 1, borderRadius: 16, borderColor: '#926841', backgroundColor: '#291B19' },
  input: { backgroundColor: '#150E12', borderRadius: 12, borderWidth: 1, borderColor: '#AB815B',
    color: 'white', padding: 12, fontWeight: '800', fontSize: 16, letterSpacing: 2 },
});
