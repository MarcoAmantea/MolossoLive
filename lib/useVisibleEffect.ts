import {useCallback} from 'react';
import {AppState} from 'react-native';
import {useFocusEffect} from 'expo-router';

// Stack screens often remain mounted underneath a new screen. Pause work both
// there and on screen lock. Recreate it once when focus and visibility return.
export function useVisibleEffect(effect:()=>void|(()=>void)){
 useFocusEffect(useCallback(()=>{
   let running=false,stop:void|(()=>void);
   function change(active:boolean){
     if(active===running)return;
     running=active;
     if(active)stop=effect();
     else{stop?.();stop=undefined}
   }
   change(AppState.currentState==null||AppState.currentState==='active');
   const sub=AppState.addEventListener('change',state=>change(state==='active'));
   return ()=>{sub.remove();change(false)};
 },[effect]));
}
