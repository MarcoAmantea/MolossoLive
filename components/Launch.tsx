import {useCallback,useEffect,useState} from 'react';
import {AppState} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {usePathname} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import {bounded} from '@/lib/calendarCache';
import {guideKey,openingPhase,welcomeKey,type Opening} from '@/lib/experience';
import {inPlayWindow} from '@/lib/refreshPolicy';
import {registerVisit} from '@/lib/reviews';
import {useClub} from './Stadium';
import {Guide} from './Guide';
import {NotificationInvite} from './NotificationInvite';
import {Welcome} from './Welcome';

export function Launch({fromAlert}:{fromAlert:boolean}){
  const path=usePathname();
  const {data}=useClub();
  const [opening,setOpening]=useState<Opening>();
  const urgent=fromAlert||path!=='/'||inPlayWindow(data.matches,Date.now());
  const enter=useCallback(()=>setOpening(step=>step==='intro'?'guide':step),[]);
  const close=useCallback(()=>{
    setOpening('home');
    void AsyncStorage.setItem(guideKey,'1').catch(()=>{});
  },[]);

  useEffect(()=>{
    registerVisit();
    let active=true;
    // The local read runs in parallel with navigation and the calendar.
    // The deadline is a fail-open guard, never a minimum display time.
    void bounded(AsyncStorage.multiGet([welcomeKey,guideKey]),180)
      .then(rows=>{
        if(!active)return;
        const seen=new Map(rows);
        const first=seen.get(welcomeKey)!=='1';
        if(first)void AsyncStorage.setItem(welcomeKey,'1').catch(()=>{});
        setOpening(previous=>previous??openingPhase(false,!first,seen.get(guideKey)==='1'));
      })
      .catch(()=>{if(active)setOpening(previous=>previous??'home')});
    const sub=AppState.addEventListener('change',state=>{
      if(state==='background')setOpening(previous=>previous==='home'?'home':'direct');
    });
    return ()=>{active=false;sub.remove()};
  },[]);

  // A restored deep link, a push or a freshly confirmed kickoff wins even
  // if it arrives during the first animation. Never restart it on return.
  useEffect(()=>{
    if(urgent)setOpening(previous=>previous==='home'?'home':'direct');
  },[urgent]);
  const ready=urgent||opening!==undefined;
  useEffect(()=>{
    if(ready)void SplashScreen.hideAsync().catch(()=>{});
  },[ready]);

  if(urgent||!opening||opening==='direct')return null;
  if(opening==='intro')return <Welcome finish={enter}/>;
  if(opening==='guide')return <Guide close={close}/>;
  return <NotificationInvite/>;
}
