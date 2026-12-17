import {useEffect,useState} from 'react';
import {Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import {cleanText,nicknameError,nicknameFailure} from '@/lib/chat';
import {client,identify,supabase} from '@/lib/supabase';
import {useFan} from '@/lib/fan';

export function NicknameField({value,onChange,onSubmit,busy,problem}:{
 value:string;onChange:(name:string)=>void;onSubmit?:()=>void;busy:boolean;problem?:string;
}){
 const {info}=useFan();
 const name=cleanText(value),issue=nicknameError(name);
 const [result,set]=useState<{key:string;status:string}>();
 const key=(info?.player??'')+'|'+name;
 const status=key===result?.key?result.status:'';
 const own=!!name&&name===info?.nickname;
 useEffect(()=>{
   if(!supabase||issue||own)return;
   let current=true;
   const controller=new AbortController();
   const timer=setTimeout(async()=>{
     const deadline=setTimeout(()=>controller.abort(),6000);
     try{
       await identify();
       if(!current)return;
       const {data,error}=await client().rpc('nickname_status',{candidate:name}).abortSignal(controller.signal);
       if(current)set({key,status:!error&&typeof data==='string'?data:'unknown'});
     }catch{if(current)set({key,status:'unknown'})}
     finally{clearTimeout(deadline)}
   },450);
   return ()=>{current=false;clearTimeout(timer);controller.abort()};
 },[key,issue,own,name]);
 const warn=problem||(name&&issue)||nicknameFailure(status);
 const good=!warn&&!!supabase&&(own||status==='available');
 const hint=warn||(!name?'Scegli un nome unico, anche di fantasia.':!supabase?'Anteprima offline · Nome non riservato.':
   own?'È il tuo nickname.':good?'✓ Nickname disponibile':status==='unknown'?'Verifica al salvataggio.':'Verifico disponibilità…');
 const suffix=String(info?.number||1910);
 return <View style={{gap:7}}>
   <TextInput value={value} onChangeText={v=>{set(undefined);onChange(v)}} maxLength={24}
    editable={!busy} accessibilityLabel="Nickname" placeholder="Il tuo nickname" placeholderTextColor="#C5B7BA"
    autoCapitalize="none" style={[c.input,warn?c.invalid:good?c.valid:null]} autoCorrect={false} returnKeyType="done" onSubmitEditing={onSubmit}/>
   <Text accessibilityLiveRegion="polite" style={{fontSize:13,lineHeight:18,color:warn?'#FFB2B7':good?'#80E7B5':'#DED0D6'}}>{hint}</Text>
   {(!name||!!warn)&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
    {['Molosso','Sud','Cuore'].map(prefix=>prefix+suffix).filter(v=>v!==name).map(n=>
      <Pressable key={n} accessibilityRole="button" disabled={busy} onPress={()=>{set(undefined);onChange(n)}} style={c.choice}>
       <Text style={{fontSize:13,color:'#FFD18E',fontWeight:'700'}}>{n}</Text>
      </Pressable>)}
   </View>}
 </View>;
}
const c=StyleSheet.create({
 input:{fontSize:17,color:'white',borderRadius:14,backgroundColor:'#110C11',padding:14,borderWidth:1,borderColor:'#644550'},
 choice:{minHeight:40,justifyContent:'center',paddingHorizontal:10,borderRadius:18,backgroundColor:'#3F232B'},
 invalid:{borderColor:'#E15368'},valid:{borderColor:'#42916B'}
});
