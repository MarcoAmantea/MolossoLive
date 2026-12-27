import {useEffect,useRef} from 'react';
import {AppState,Platform} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Review from 'expo-store-review';
import {eligible,visit,type Visits} from './experience';

const key='molosso.store.visits.v1';
let session:Promise<Visits>|undefined;
let checking=false;
export function registerVisit(){
  if(Platform.OS==='web'||__DEV__)return;
  session??=(async()=>{
    const raw=await AsyncStorage.getItem(key);
    const value=visit(raw?JSON.parse(raw):null,new Date().toDateString());
    await AsyncStorage.setItem(key,JSON.stringify(value));
    return value;
  })().catch(()=>({last:'',days:0}));
}

// Only a transition to a completed activity counts. Never filter on score.
export function useReviewAfterGame(complete:boolean){
  const focused=useIsFocused();
  const previous=useRef(complete);
  useEffect(()=>{
    const justFinished=complete&&!previous.current;
    previous.current=complete;
    if(!justFinished||!focused||!session)return;
    let active=true;
    const wait=setTimeout(async()=>{
      if(checking||!session)return;
      checking=true;
      try{
        const state=await session;
        if(!eligible(state,Date.now())||!await Review.isAvailableAsync()||!active||AppState.currentState!=='active')return;
        state.asked=Date.now();
        await AsyncStorage.setItem(key,JSON.stringify(state));
        if(active&&AppState.currentState==='active')await Review.requestReview();
      }catch{/* A review is optional, even on a device without a store. */}
      finally{checking=false}
    },2800);
    return ()=>{active=false;clearTimeout(wait)};
  },[complete,focused]);
}
