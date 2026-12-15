import {GoalToggle} from '@/components/live/GoalShow';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ChevronLeft, Flag, Goal, MessagesSquare, Timer, RectangleVertical } from 'lucide-react-native';
import { gradients, surfaces } from '@/constants/theme';
import { changeAlerts,openNotificationSettings,getAlertStatus,watchAlertStatus,saveTopics,type Topic } from '@/lib/notifications';
import { notificationTopics } from '@/services/club';
import { s } from '@/components/Stadium';

const options=[
  ['start','Calcio d’inizio',Timer,'#76E5BE'],
  ['goal','Gol di entrambe le squadre',Goal,'#FF7188'],
  ['yellow','Ammonizioni',RectangleVertical,'#FFCC41'],
  ['red','Espulsioni',RectangleVertical,'#FF3F55'],
  ['end','Fine partita',Flag,'#DDCED7'],
  ['chat','Bar del Molosso',MessagesSquare,'#FF7188'],
] as const;

export default function Notifications(){
  const state=useSyncExternalStore(watchAlertStatus,getAlertStatus,getAlertStatus);
  const ready=state==='on'||state==='off';
  const [values,set]=useState<Topic[]>();
  const [saving,save]=useState(false);
  const [error,warn]=useState('');
  const [version,reload]=useState(0);
  useEffect(()=>{
    let active=true;
    warn('');
    if(ready)void notificationTopics().then(v=>{if(active)set(v)}).catch(()=>{if(active)warn('Impossibile leggere le preferenze.')});
    else set(undefined);
    return ()=>{active=false};
  },[ready,version]);
  async function toggle(topic:Topic,enabled:boolean){
    if(!values||saving)return;
    const updated=enabled?[...values,topic]:values.filter(v=>v!==topic);
    save(true);warn('');set(updated);
    try{set(await saveTopics(updated))}
    catch{set(values);warn('Salvataggio non riuscito. Controlla la connessione.')}
    finally{save(false)}
  }
  const action=state==='denied'?'Apri impostazioni del telefono':state==='error'?'Riprova':'Attiva notifiche';
  return <LinearGradient style={s.flex} colors={gradients.stadium}>
    <SafeAreaView style={s.flex}>
      <ScrollView contentContainerStyle={c.page}>
        <View style={s.row}>
          <Pressable accessibilityRole="button" accessibilityLabel="Indietro" style={c.back}
            onPress={()=>router.canGoBack()?router.back():router.replace('/')}><ChevronLeft color="white"/></Pressable>
          <Text style={s.title} accessibilityRole="header">Notifiche</Text>
        </View>
        {!ready && state!=='busy'&&<View style={s.card}>
          <Text style={s.body}>{state==='unavailable'?'Le notifiche sono disponibili nell’app installata sul telefono.':
            state==='denied'?'Consenti le notifiche per MolossoLive nelle impostazioni del telefono.':
            state==='error'?'Connessione al servizio notifiche non riuscita.':'Attiva gli avvisi gol per iniziare. Puoi cambiare ogni scelta qui sotto.'}</Text>
          {state!=='unavailable'&&<Pressable style={surfaces.action} accessibilityRole="button"
            onPress={()=>state==='denied'?void openNotificationSettings().catch(()=>warn('Apri le impostazioni del telefono.')):void changeAlerts()}>
            <Text style={s.label}>{action}</Text>
          </Pressable>}
        </View>}
        {(state==='busy'||(ready&&!values&&!error))&&<ActivityIndicator color="#FFCE80"/>}
        {!!error&&<Pressable onPress={()=>reload(v=>v+1)} accessibilityRole="button">
          <Text style={s.gold} accessibilityLiveRegion="polite">{error} Ricarica</Text>
        </Pressable>}
        {['Partita','Chat live'].map((title,i)=><View key={title} style={c.group}>
          <Text style={[s.label,s.gold]}>{title}</Text>
          <View style={c.list}>{options.filter(([key])=>(key==='chat')===!!i).map(([key,label,Icon,tint])=>
            <View style={c.row} key={key}>
              <Icon size={20} color={tint} fill={key==='yellow'||key==='red'?tint:'transparent'}/>
              <Text style={[s.flex,s.label]}>{label}</Text>
              <Switch accessibilityLabel={label} value={!!values?.includes(key)} disabled={!values||saving}
                trackColor={{true:'#CB1939',false:'#52454D'}} thumbColor="white" onValueChange={v=>void toggle(key,v)}/>
            </View>)}</View>
          {i===1&&<Text style={s.meta}>Ricevi nickname e messaggio degli altri tifosi quando non sei nel Bar. L’anteprima può comparire sullo schermo bloccato.</Text>}
        </View>)}
        <GoalToggle/>
      </ScrollView>
    </SafeAreaView>
  </LinearGradient>
}
const c=StyleSheet.create({
  page:{width:'100%',maxWidth:570,alignSelf:'center',padding:18,gap:20},
  back:{width:44,height:44,borderRadius:22,justifyContent:'center',alignItems:'center',backgroundColor:'#FFFFFF16'},
  group:{gap:10},list:{backgroundColor:'#1D181D',borderRadius:20,overflow:'hidden'},
  row:{...s.row,paddingHorizontal:14,minHeight:61,paddingVertical:9,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:'#FFFFFF22'},
});
