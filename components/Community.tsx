import { useRef, useState } from 'react';
import { Alert, Keyboard, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {supabase} from '@/lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFan } from '@/lib/fan';
import { Action, a } from './arena/Common';
import { s } from './Stadium';

const host = 'https://molossolive.netlify.app/assistenza';
const contact = 'marcoamantea18@gmail.com';
const rules = host + '/regolamento/';

function PublicLink({ label, url }: { label: string; url: string }) {
  const [failed, setFailed] = useState(false);
  return <View>
    <Pressable accessibilityRole="link" style={c.link} onPress={() => {
      setFailed(false);
      void Linking.openURL(url).catch(() => setFailed(true));
    }}>
      <Text style={a.gold}>{label}</Text>
    </Pressable>
    {failed && <Text selectable style={a.sub}>{url.startsWith('mailto:') ? 'Scrivi a ' + contact : url}</Text>}
  </View>;
}

function AccountDeletion(){
  const [busy,setBusy]=useState(false);
  const unavailable=()=>Alert.alert('Richiesta non confermata','Verifica la connessione e riprova con la tessera che vuoi eliminare.');
  const received=()=>Alert.alert('Richiesta ricevuta','La cancellazione è in attesa di verifica. Di norma riceverai risposta entro un mese.');
  async function send(owner:string){
    setBusy(true);
    try{
      if(!supabase||(await supabase.auth.getSession()).data.session?.user.id!==owner)return unavailable();
      const {error}=await supabase.from('account_deletion_requests').insert({owner_id:owner});
      if(error&&error.code!=='23505')return unavailable();
      received();
    }catch{unavailable()}finally{setBusy(false)}
  }
  async function confirm(){
    if(busy)return;
    setBusy(true);
    try{
      const owner=(await supabase?.auth.getSession())?.data.session?.user.id;
      if(!supabase||!owner)return unavailable();
      const {data,error}=await supabase.from('account_deletion_requests').select('requested_at').eq('owner_id',owner).maybeSingle();
      if(error)return unavailable();
      if(data)return received();
      Alert.alert('Eliminare la tua tessera?',
        'La richiesta riguarda la tessera attuale e i dati associati, inclusi messaggi, vocali, foto della Curva, voti e progressi. Dopo la verifica, l’eliminazione sarà definitiva. Il tuo account Apple o Google resterà attivo.',
        [{text:'Annulla',style:'cancel'},{text:'Richiedi eliminazione',style:'destructive',onPress:()=>void send(owner)}]);
    }catch{unavailable()}finally{setBusy(false)}
  }
  return <Pressable accessibilityRole="button" disabled={busy} style={c.link} onPress={()=>void confirm()}>
    <Text style={[a.gold,{color:'#FFADB9'}]}>{busy?'Attendi…':'Elimina account e dati'}</Text>
  </Pressable>;
}

export function PrivacyLinks() {
  return <View style={c.links}>
    <Text style={a.sub}>Le foto restano sul dispositivo finché non scegli di inviarle. Gli scatti proposti sono salvati su Supabase con tessera, credito e partita. Dopo l’approvazione sono visibili agli altri tifosi. Puoi ritirarli dalla galleria. Per richieste sui contenuti scrivi a {contact}.</Text>
    <PublicLink label="Informativa sulla privacy" url={host + '/'} />
    <PublicLink label="Regolamento della community" url={rules} />
    <PublicLink label={Platform.OS==='ios'?'Tempi e informazioni sulla cancellazione':'Elimina account e dati'} url={host + '/elimina-account/'} />
    {Platform.OS==='ios'&&<AccountDeletion/>}
  </View>;
}

export function ReportLink({ kind, subject }: {kind: 'utente'|'coro'; subject:string}) {
  const title = 'Segnalazione ' + kind + ' MolossoLive';
  const body = subject + '\nMotivo della segnalazione: ';
  return <PublicLink label={'Segnala ' + kind} url={'mailto:' + contact + '?subject=' +
    encodeURIComponent(title) + '&body=' + encodeURIComponent(body)} />;
}

// Acceptance is tied to one local profile and one revision of the community rules.
export function usePublicationRules() {
  const {info} = useFan();
  const key = 'molossolive.regole.v2.' + (info?.player ?? 'locale');
  const current = useRef(key);
  current.current = key;
  const [pending, review] = useState<{key:string; run:()=>Promise<void>}>();
  const waiting = useRef(false);
  const [failure, warn] = useState(false);

  async function check(run:()=>Promise<void>) {
    if(waiting.current || pending) return;
    waiting.current=true;
    try {
      const accepted = await AsyncStorage.getItem(key).catch(()=>null);
      if (current.current !== key) return;
      if (accepted==='1') return await run();
      Keyboard.dismiss();
      warn(false);
      review({key,run});
    } finally { waiting.current=false; }
  }
  async function accept(){
    if(!pending || waiting.current) return;
    waiting.current=true;
    try {
      if(pending.key!==current.current){review(undefined);return}
      try { await AsyncStorage.setItem(pending.key,'1'); }
      catch {warn(true);return}
      review(undefined);
      if(current.current===pending.key) await pending.run();
    } finally { waiting.current=false; }
  }
  const cancel=()=>{if(!waiting.current)review(undefined)};
  const dialog=pending && <Modal visible transparent animationType="fade" onRequestClose={cancel}>
    <View style={c.shade}>
      <ScrollView style={c.card} contentContainerStyle={{padding:20,gap:12}}>
        <Text style={a.heading}>Prima di pubblicare</Text>
        <Text style={s.body}>Rispetta gli altri tifosi. Sono vietati molestie, odio, minacce, spam e contenuti illegali o sessualmente espliciti. Condividi solo ciò che puoi pubblicare, senza dati privati altrui.</Text>
        <Text style={a.sub}>Il Bar è pubblico per i tifosi. Vocali ascoltabili per 48 ore. La regia può fissare i messaggi o sospendere la scrittura. Giorni di accesso, voti e attività servono anche a sbloccare i distintivi.</Text>
        <PublicLink label="Leggi il regolamento completo" url={rules} />
        <PublicLink label="Informativa sulla privacy" url={host+'/'} />
        {failure&&<Text style={a.gold}>Impossibile salvare la scelta. Riprova.</Text>}
        <Action onPress={accept}>Accetto il regolamento e continuo</Action>
        <Action secondary onPress={cancel}>Annulla</Action>
      </ScrollView>
    </View>
  </Modal>;
  return { check, dialog };
}
const c=StyleSheet.create({
  links:{gap:2},
  link:{minHeight:44,justifyContent:'center',paddingVertical:6},
  shade:{backgroundColor:'#08060BDB',flex:1,padding:18,justifyContent:'center',alignItems:'center'},
  card:{width:'100%',maxWidth:460,maxHeight:'90%',flexGrow:0,borderRadius:22,backgroundColor:'#23191F'}
});
