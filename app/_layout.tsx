import {GoalShow} from '@/components/live/GoalShow';
import { ClubProvider } from '@/components/Stadium';
import { FanProvider } from '@/lib/fan';
import { FirstVisit } from '@/components/Guide';
import { ReadingProvider } from '@/components/Reading';
import {registerVisit} from '@/lib/reviews';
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
  const enter=useCallback(()=>{registerVisit();setOpening(false)},[]);
  useGoalAlerts();
  return (
    <KeyboardProvider preload={false}>
      <ReadingProvider><FanProvider><ClubProvider><BarPresence>
        <StatusBar style="light" />
        <Stack screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="menu" options={{presentation:'transparentModal',animation:'fade'}} />
          <Stack.Screen name="partita" />
          <Stack.Screen name="radio" />
          <Stack.Screen name="widget" />
          <Stack.Screen name="pagelle" />
          <Stack.Screen name="campionato" />
          <Stack.Screen name="statistiche" />
          <Stack.Screen name="gazzetta" />
          <Stack.Screen name="profilo" />
          <Stack.Screen name="regia" />
          <Stack.Screen name="impostazioni" options={{presentation:'modal',title:'Impostazioni e notifiche'}} />
          <Stack.Screen name="chat" options={{presentation:'modal',title:'Bar del Molosso'}} />
        </Stack>
        <GoalShow/>
        {opening?<Welcome finish={enter}/>:<FirstVisit/>}
      </BarPresence></ClubProvider></FanProvider></ReadingProvider>
    </KeyboardProvider>
  );
}
