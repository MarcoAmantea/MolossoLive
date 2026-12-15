import { NotificationInvite } from '@/components/NotificationInvite';
import 'react-native-reanimated';
import { useCallback, useState } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { Welcome } from '@/components/Welcome';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { colors } from '@/constants/theme';
import { useGoalAlerts } from '@/lib/notifications';
import { BarPresence } from '@/components/BarPresence';

void SplashScreen.preventAutoHideAsync().catch(()=>{});

export default function RootLayout() {
  const [opening,setOpening]=useState(true);
  const enter=useCallback(()=>setOpening(false),[]);
  useGoalAlerts();
  return (
    <KeyboardProvider preload={false}>
      <BarPresence>
        <StatusBar style="light" />
        <Stack screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="partita" />
          <Stack.Screen name="impostazioni" options={{presentation:'modal',title:'Notifiche'}} />
          <Stack.Screen name="chat" options={{presentation:'modal',title:'Bar del Molosso'}} />
        </Stack>
        {opening?<Welcome finish={enter}/>:<NotificationInvite/>}
      </BarPresence>
    </KeyboardProvider>
  );
}
