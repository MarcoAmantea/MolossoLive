import {createContext,useContext,useEffect,useRef,useState,type PropsWithChildren} from 'react';
import {StyleSheet,Text, type TextProps} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const key='molosso.reading.v1';
const defaults={large:false,contrast:false};
type Preferences=typeof defaults;
const Reading=createContext({...defaults,save:(_next:Preferences)=>{},failed:false});
export const useReading=()=>useContext(Reading);

export function ReadingProvider({children}:PropsWithChildren){
 const [value,set]=useState(defaults),[failed,mark]=useState(false);
 const changed=useRef(false);
 useEffect(()=>{
   void AsyncStorage.getItem(key).then(raw=>{
     if(changed.current||!raw)return;
     const v=JSON.parse(raw);
     set({large:v.large===true,contrast:v.contrast===true});
   }).catch(()=>{});
 },[]);
 function save(next:Preferences){
   changed.current=true;set(next);mark(false);
   void AsyncStorage.setItem(key,JSON.stringify(next)).catch(()=>mark(true));
 }
 return <Reading.Provider value={{...value,save,failed}}>{children}</Reading.Provider>;
}

export function ReadingText({style,numberOfLines,...props}:TextProps){
 const {large,contrast}=useReading();
 const base=StyleSheet.flatten(style)??{};
 const size=base.fontSize??15;
 return <Text {...props} numberOfLines={large?undefined:numberOfLines} style={[style,
   large&&{fontSize:Math.ceil(size*1.22),lineHeight:Math.ceil((base.lineHeight??size*1.35)*1.22)},
   contrast&&{color:'#FFFFFF',backgroundColor:'#000000',fontWeight:base.fontWeight??'600'}]}/>;
}
