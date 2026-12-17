import { useState, useSyncExternalStore } from 'react';
import {useFan} from '@/lib/fan';
import { router,usePathname } from 'expo-router';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BellRing } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { changeAlerts, declineForNow, getInvitation, openNotificationSettings, watchAlertStatus } from '@/lib/notifications';
import { surfaces } from '@/constants/theme';

export function NotificationInvite() {
  const prompt = useSyncExternalStore(watchAlertStatus,getInvitation,getInvitation);
  const [failed,setFailed] = useState(false);
  const path = usePathname();
  const {info}=useFan();
  const [postponed,postpone]=useState('');
  if(path!=='/')return null;
  if(info?.nickname_required&&info.player!==postponed){
    const dismiss=()=>postpone(info.player);
    return <Modal transparent animationType="fade" onRequestClose={dismiss}>
      <ScrollView contentContainerStyle={styles.dim} bounces={false}>
        <LinearGradient colors={['#43121D','#191417','#131316']} style={styles.box}>
          <Image source={require('../assets/images/crest.png')} resizeMode="contain" style={{width:68,height:76}}/>
          <Text accessibilityRole="header" style={styles.title}>Scegli un nuovo nickname</Text>
          <Text style={styles.copy}>Un altro tifoso aveva già scelto il tuo nome. Cambia solo il nickname per tornare a scrivere nel Bar. La tessera e i tuoi punti restano gli stessi.</Text>
          <Pressable accessibilityRole="button" style={surfaces.action} onPress={()=>{dismiss();router.push({pathname:'/profilo',params:{modify:'1'}})}}>
            <Text style={styles.button}>Scegli il nickname</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.skip} onPress={dismiss}><Text style={{color:'#DED6D9'}}>Più tardi</Text></Pressable>
        </LinearGradient>
      </ScrollView>
    </Modal>;
  }
  if(!prompt)return null;
  const settings = prompt === 'settings';
  const label = settings ? 'Apri impostazioni' : prompt === 'goals' ? 'Attiva avvisi gol' : 'Attiva notifiche';
  async function allow() {
    setFailed(false);
    if (!settings) return changeAlerts();
    try { await openNotificationSettings(); declineForNow(); }
    catch { setFailed(true); }
  }
  return <Modal transparent animationType="fade" onRequestClose={declineForNow} statusBarTranslucent>
    <ScrollView contentContainerStyle={styles.dim} bounces={false}>
      <LinearGradient colors={['#43121D','#191417','#131316']} style={styles.box}>
        <Image source={require('../assets/images/crest.png')} style={{width:84,height:84}} resizeMode="contain"/>
        <Text accessibilityRole="header" style={styles.title}>Non perderti un gol</Text>
        <Text style={styles.copy}>{settings
          ? 'Le notifiche sono bloccate sul telefono. Apri le impostazioni e consenti le notifiche di MolossoLive.'
          : 'Ricevi il risultato a ogni gol, anche a schermo spento. In “Impostazioni e notifiche” puoi scegliere anche gli avvisi di partita e del Bar.'}</Text>
        {failed && settings && <Text accessibilityRole="alert" style={styles.copy}>Dal telefono vai in Impostazioni → App → MolossoLive → Notifiche.</Text>}
        <View style={{alignSelf:'stretch',marginTop:8}}>
          <Pressable accessibilityRole="button" onPress={()=>void allow()} style={surfaces.action}>
            <BellRing color="white" size={20}/><Text style={styles.button}>{label}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={()=>{setFailed(false);declineForNow()}} style={styles.skip}>
            <Text style={{color:'#DED6D9',fontSize:16}}>Non ora</Text>
          </Pressable>
        </View>
      </LinearGradient>
    </ScrollView>
  </Modal>;
}
const styles=StyleSheet.create({
  dim:{flexGrow:1,backgroundColor:'#000000BC',alignItems:'center',justifyContent:'center',padding:22},
  box:{width:'100%',maxWidth:380,borderRadius:26,padding:22,paddingBottom:8,alignItems:'center',gap:12,borderWidth:1,borderColor:'#74303D'},
  title:{fontSize:25,fontWeight:'900',color:'white',textAlign:'center'},
  copy:{fontSize:16,lineHeight:23,color:'#E5DCE0',textAlign:'center'},
  button:{color:'white',fontSize:16,fontWeight:'800'},
  skip:{minHeight:50,justifyContent:'center',alignItems:'center'},
});
