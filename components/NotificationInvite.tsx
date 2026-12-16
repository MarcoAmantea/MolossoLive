import { useState, useSyncExternalStore } from 'react';
import { usePathname } from 'expo-router';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BellRing } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { changeAlerts, declineForNow, getInvitation, openNotificationSettings, watchAlertStatus } from '@/lib/notifications';
import { surfaces } from '@/constants/theme';

export function NotificationInvite() {
  const prompt = useSyncExternalStore(watchAlertStatus,getInvitation,getInvitation);
  const [failed,setFailed] = useState(false);
  const path = usePathname();
  if (!prompt || path !== '/') return null;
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
