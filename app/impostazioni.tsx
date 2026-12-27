import {useDesktop} from '@/components/desktop/layout';
import {PrivacyLinks} from '@/components/Community';
import {CommunitySettings} from '@/components/CommunitySettings';
import {ReadingText} from '@/components/Reading';
import {FormScroll} from '@/components/KeyboardFrame';
import { useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Tv, Bell, ChevronLeft, ChevronRight, Flag, Goal, MessagesSquare, Timer, RectangleVertical } from 'lucide-react-native';
import { gradients, surfaces } from '@/constants/theme';
import { changeAlerts, openNotificationSettings, getAlertStatus, watchAlertStatus,
  getAlertProblem, getTopics, saveTopics, type Topic } from '@/lib/notifications';
import { Avatar, useFan } from '@/lib/fan';
import { GoalToggle } from '@/components/live/GoalShow';
import {LayoutGrid} from 'lucide-react-native';
import { s } from '@/components/Stadium';

const match = [
  ['start','Calcio d’inizio e cambi di orario',Timer,'#76E5BE'],
  ['goal','Gol di entrambe le squadre',Goal,'#FF7188'],
  ['yellow','Ammonizioni',RectangleVertical,'#FFCC41'],
  ['red','Espulsioni',RectangleVertical,'#FF3F55'],
  ['end','Fine partita',Flag,'#DDCED7'],
  ['bulletin','Avvisi straordinari della regia',Bell,'#FFD375'],
] as const;
const studio = ['studio','Trasmissioni in diretta',Tv,'#FFCE80'] as const;
const chat = ['chat','Messaggi del Bar',MessagesSquare,'#FF8C9C'] as const;

export default function Settings(){
  const state = useSyncExternalStore(watchAlertStatus,getAlertStatus,getAlertStatus);
  const desktop=useDesktop();
  const values = useSyncExternalStore(watchAlertStatus,getTopics,getTopics);
  const problem = useSyncExternalStore(watchAlertStatus,getAlertProblem,getAlertProblem);
  const {info,change} = useFan();
  const [saving,setSaving] = useState<Topic | 'mute'|'preset'>();
  const [error,warn] = useState('');
  const lock = useRef(false);
  const muted = Date.parse(info?.muted_until ?? '') > Date.now();
  const busy = state === 'busy';
  const unavailable = state === 'unavailable';
  const denied = state === 'denied';
  const action = denied ? 'Apri impostazioni del telefono' : state === 'error' ? 'Riprova' : 'Attiva notifiche';
  const description = unavailable ? 'Gli avvisi di partita, chat e trasmissioni sono disponibili nell’app installata sul telefono.'
    : denied ? 'Consenti le notifiche di MolossoLive nelle impostazioni del telefono.'
    : state === 'error' ? problem || 'Impossibile aggiornare le notifiche. Riprova.'
    : busy ? 'Verifica del telefono in corso…'
    : 'Consenti gli avvisi sul telefono. Inizierai con i gol e potrai scegliere gli altri eventi.';

  async function enable(){
    warn('');
    try {
      if(denied) await openNotificationSettings();
      else await changeAlerts();
    } catch { warn('Apri le impostazioni del telefono e scegli MolossoLive.'); }
  }

  async function toggle(topic:Topic | 'mute'|'preset',enabled:boolean){
    if (!values || lock.current) return;
    lock.current = true;
    setSaving(topic);
    warn('');
    try {
      if (topic === 'mute') {
        if (!await change('mute',{hours:0})) throw Error();
      } else if(topic==='preset'){
        const keep=values.filter(t=>t==='chat'||t==='studio');
        await saveTopics([...keep,...(enabled?match.map(([key])=>key):['goal' as const])]);
      } else {
        const updated = enabled ? [...values,topic] : values.filter(v=>v!==topic);
        await saveTopics(updated);
      }
    } catch {
      warn('Modifica non salvata. Controlla la rete e riprova.');
    } finally { lock.current = false; setSaving(undefined); }
  }

  function option([key,label,Icon,tint]: typeof match[number] | typeof chat | typeof studio){
    const checked = !!values?.includes(key);
    return <View style={c.row} key={key}>
      <Icon size={19} color={tint} fill={key==='yellow'||key==='red'?tint:'transparent'}/>
      <ReadingText style={[s.flex,s.label]}>{label}</ReadingText>
      {saving===key&&<ActivityIndicator size="small" color="#FFCE80"/>}
      <Switch {...(Platform.OS==='web'?{activeThumbColor:'white'}:{})} accessibilityLabel={label} value={checked} disabled={!!saving}
        trackColor={{true:'#CB1939',false:'#52454D'}} thumbColor="white" onValueChange={v=>void toggle(key,v)}/>
    </View>;
  }

  return <LinearGradient style={s.flex} colors={gradients.stadium}>
    <SafeAreaView style={s.flex}>
      <FormScroll contentContainerStyle={[c.page,desktop&&{maxWidth:820,paddingVertical:26}]}>
        <View style={s.row}>
          <Pressable accessibilityRole="button" accessibilityLabel="Indietro" style={c.back}
            onPress={()=>router.canGoBack()?router.back():router.replace('/')}><ChevronLeft color="white"/></Pressable>
          <Text style={[s.title,s.flex,{fontSize:20,lineHeight:25}]} accessibilityRole="header">Impostazioni e notifiche</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Apri il mio profilo" onPress={()=>router.push('/profilo')}
          style={({pressed})=>[c.list,c.profile,pressed&&{opacity:.75}]}>
          <Avatar value={info?.avatar} size={40}/>
          <View style={[s.flex,{gap:2}]}>
            <Text numberOfLines={1} style={s.label}>{info?.nickname || 'Il mio profilo'}</Text>
            <Text style={c.caption}>Foto, nickname e settore</Text>
          </View>
          <ChevronRight color="#FFD495" size={20}/>
        </Pressable>
        {!values && <View style={[c.list,c.notice]}>
          <View style={s.row}>
            {busy?<ActivityIndicator color="#FFCE80"/>:<Bell size={20} color="#FFD495"/>}
            <Text style={s.label}>Notifiche sul telefono</Text>
          </View>
          <Text style={s.body}>{description}</Text>
          {!unavailable&&!busy&&<Pressable style={surfaces.action} accessibilityRole="button" onPress={enable}>
            <Text style={s.label}>{action}</Text>
          </Pressable>}
        </View>}
        {!!error&&<Text style={c.warning} accessibilityLiveRegion="polite">{error}</Text>}
        {values&&<>
          <View style={c.group}>
            <View style={s.row}>
              <Text style={[c.heading,s.flex]} accessibilityRole="header">Partita</Text>
              <Text style={c.caption}>{match.filter(([key])=>values.includes(key)).length} di {match.length} attivi</Text>
            </View>
            <View style={s.row}>
              {['Solo gol','Tutta la partita'].map((name,i)=>{
                const active=match.every(([k])=>values.includes(k)===(i===1||k==='goal'));
                return <Pressable key={name} accessibilityRole="button" disabled={!!saving} accessibilityState={{selected:active}}
                 style={[c.unmute,s.flex,{paddingHorizontal:6},active&&{backgroundColor:'#BC1736'}]}
                 onPress={()=>{if(!active)void toggle('preset',i===1)}}>
                  <Text style={[s.label,{textAlign:'center'}]}>{name}</Text>
                </Pressable>
              })}
            </View>
            <View style={c.list}>{match.map(option)}</View>
          </View>
          <View style={c.group}>
            <Text style={c.heading} accessibilityRole="header">Bar e Media</Text>
            <View style={c.list}>{option(chat)}{option(studio)}</View>
            {muted && <View style={[c.list,c.notice]}>
              <Text style={s.body}>{info?.muted_until?.startsWith('9999')?'Il Bar è silenziato.':
                'Bar silenziato fino alle '+new Date(info!.muted_until!).toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'})+'.'}</Text>
              <Pressable accessibilityRole="button" disabled={!!saving} style={c.unmute} onPress={()=>void toggle('mute',false)}>
                <Text style={s.label}>Rimuovi silenzioso</Text>
              </Pressable>
            </View>}
            <Text style={c.caption}>Fuori dal Bar ricevi il nickname e il messaggio. Possono apparire anche sullo schermo bloccato.</Text>
          </View>
        </>}
        <View style={c.group}>
          <Text style={c.heading} accessibilityRole="header">Dentro l’app</Text>
          <GoalToggle/>
          {Platform.OS!=='web'&&<Pressable accessibilityRole="button"
            style={({pressed})=>[c.list,c.profile,pressed&&{opacity:.75}]}
            onPress={()=>router.push('/widget')}>
            <LayoutGrid color="#FFD495" size={22}/>
            <View style={[s.flex,{gap:4}]}>
              <Text style={s.label}>Personalizza la tua Home</Text>
              <Text style={c.caption}>Cinque widget, tre temi. Scegli cosa seguire.</Text>
            </View>
            <ChevronRight color="#FFD495" size={20}/>
          </Pressable>}
        </View>
        <View style={c.group}>
          <CommunitySettings/>
        </View>
        <View style={c.group}>
          <Text style={c.heading} accessibilityRole="header">Privacy e account</Text>
          <View style={c.list}><PrivacyLinks/></View>
        </View>
        {!!values&&<Pressable accessibilityRole="button" style={c.system}
          onPress={()=>void openNotificationSettings().catch(()=>warn('Apri le impostazioni del telefono.'))}>
          <Bell size={17} color="#FFD495"/><Text style={[s.label,s.flex]}>Impostazioni del telefono</Text>
          <ChevronRight size={18} color="#FFD495"/>
        </Pressable>}
      </FormScroll>
    </SafeAreaView>
  </LinearGradient>;
}
const c=StyleSheet.create({
  page:{width:'100%',maxWidth:570,alignSelf:'center',paddingHorizontal:16,paddingTop:10,paddingBottom:30,gap:18},
  back:{width:44,height:44,borderRadius:22,justifyContent:'center',alignItems:'center',backgroundColor:'#FFFFFF16'},
  group:{gap:8},list:{backgroundColor:'#1D181D',borderRadius:18,overflow:'hidden',borderWidth:1,borderColor:'#FFFFFF19'},
  profile:{...s.row,padding:13,gap:12,backgroundColor:'#3F1923',borderColor:'#9A4358'},
  heading:{fontSize:17,fontWeight:'800',color:'#FFD495'},
  caption:{fontSize:13,lineHeight:18,color:'#D2C3CB'},
  notice:{padding:15,gap:12},
  warning:{color:'#FFADB9',fontSize:14,lineHeight:20},
  row:{...s.row,paddingHorizontal:14,minHeight:52,paddingVertical:8,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:'#FFFFFF14'},
  unmute:{alignItems:'center',justifyContent:'center',minHeight:44,borderRadius:12,backgroundColor:'#512330'},
  system:{...s.row,minHeight:48,paddingHorizontal:6},
});
