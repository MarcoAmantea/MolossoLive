import {useState} from 'react';
import {Linking,Platform,Pressable,StyleSheet,Switch,Text,TextInput,View} from 'react-native';
import {BookOpen,ChevronRight,Mail,Star} from 'lucide-react-native';
import * as Review from 'expo-store-review';
import {contact,feedbackUrl,playUrl} from '@/lib/experience';
import {Guide} from './Guide';
import {ReadingText,useReading} from './Reading';

export function CommunitySettings(){
 const [guide,open]=useState(false),[form,toggle]=useState(false);
 const [body,edit]=useState(''),[topic,choose]=useState('Idea'),[error,warn]=useState('');
 const {large,contrast,save,failed}=useReading();
 const store=Platform.OS==='ios'?Review.storeUrl():playUrl;
 const label=Platform.OS==='ios'?'App Store':'Google Play';
 async function rate(){
   warn('');
   if(!store)return;
   try{
     if(Platform.OS==='android'){
       try{await Linking.openURL('market://details?id=it.molossolive.app');return}catch{}
     }
     await Linking.openURL(store);
   }catch{warn('Apri '+label+' e cerca MolossoLive.')}
 }
 async function write(){
   warn('');
   try{await Linking.openURL(feedbackUrl(topic,body))}
   catch{warn('Apri la tua app di posta e scrivi a '+contact)}
 }
 return <>
  <View style={c.section}>
    <Text accessibilityRole="header" style={c.heading}>Lettura</Text>
    <View style={c.list}>
      {(['large','contrast'] as const).map(key=>{
        const title=key==='large'?'Testo più grande':'Contrasto elevato';
        return <View style={c.row} key={key}>
          <ReadingText style={c.label}>{title}</ReadingText>
          <Switch accessibilityLabel={title} trackColor={{true:'#CB1939',false:'#52454D'}} thumbColor="white"
            value={key==='large'?large:contrast} onValueChange={v=>save({large,contrast,[key]:v})}/>
        </View>;
      })}
      <ReadingText style={c.note}>Anteprima del testo in chat, notizie, quiz e statistiche. Le preferenze valgono su questo dispositivo.</ReadingText>
      {failed&&<Text accessibilityRole="alert" style={c.note}>Preferenze attive solo per questa sessione.</Text>}
    </View>
  </View>
  <View style={c.section}>
   <Text accessibilityRole="header" style={c.heading}>Guida e feedback</Text>
   <View style={c.list}>
    <Pressable style={c.row} accessibilityRole="button" onPress={()=>open(true)}>
      <BookOpen color="#FFD495" size={20}/><ReadingText style={c.label}>Rivedi la guida</ReadingText><ChevronRight color="#EADCE3" size={18}/>
    </Pressable>
    {!!store&&<Pressable style={c.row} accessibilityRole="link" onPress={rate}>
      <Star color="#FFD495" size={20}/><ReadingText style={c.label}>Valuta su {label}</ReadingText><ChevronRight color="#EADCE3" size={18}/>
    </Pressable>}
    <Pressable style={c.row} accessibilityRole="button" accessibilityState={{expanded:form}} onPress={()=>{toggle(!form);warn('')}}>
      <Mail color="#FFD495" size={20}/><ReadingText style={c.label}>Scrivi a Marco</ReadingText><ChevronRight color="#EADCE3" size={18} style={form&&{transform:[{rotate:'90deg'}]}}/>
    </Pressable>
    {form&&<View style={{padding:14,gap:12}}>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
       {['Idea','Problema','Altro'].map(t=><Pressable accessibilityRole="button" accessibilityState={{selected:topic===t}} key={t} onPress={()=>choose(t)} style={[c.chip,topic===t&&c.chosen]}><Text style={c.text}>{t}</Text></Pressable>)}
      </View>
      <TextInput value={body} onChangeText={edit} placeholder="Cosa vorresti migliorare?" placeholderTextColor="#C8BFC4" multiline maxLength={700} accessibilityLabel="Il tuo feedback" style={c.input}/>
      <Text style={{color:'#E6DDE2',lineHeight:20}}>Controlla la bozza nella tua app di posta prima di inviarla a <Text selectable>{contact}</Text>.</Text>
      <Pressable disabled={!body.trim()} accessibilityRole="button" style={[c.chip,c.chosen,!body.trim()&&{opacity:.5}]} onPress={write}><Text style={c.text}>Prepara email</Text></Pressable>
    </View>}
    {!!error&&<Text selectable accessibilityRole="alert" style={c.note}>{error}</Text>}
   </View>
   {guide&&<Guide close={()=>open(false)}/>}
  </View>
 </>;
}
const c=StyleSheet.create({
 section:{gap:8},list:{borderRadius:18,backgroundColor:'#1D181D',borderColor:'#FFFFFF24',borderWidth:1,overflow:'hidden'},
 row:{minHeight:56,paddingHorizontal:14,paddingVertical:10,flexDirection:'row',alignItems:'center',gap:12,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:'#FFFFFF20'},
 label:{color:'white',fontSize:16,fontWeight:'700',flex:1},
 text:{fontSize:15,color:'white',fontWeight:'700'},heading:{fontWeight:'800',fontSize:17,color:'#FFD495'},
 note:{color:'#E1D2D9',lineHeight:20,padding:14,fontSize:14},
 chip:{minHeight:44,paddingHorizontal:12,borderRadius:14,justifyContent:'center',alignItems:'center',backgroundColor:'#383039'},
 chosen:{backgroundColor:'#BF1536'},input:{padding:12,borderWidth:1,borderColor:'#71545D',backgroundColor:'#100E12',color:'white',borderRadius:14,fontSize:16,minHeight:116,maxHeight:210,textAlignVertical:'top'}
});
