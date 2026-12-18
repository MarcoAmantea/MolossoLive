import {Platform} from 'react-native';
import {useEffect,useState} from 'react';
import * as Crypto from 'expo-crypto';
import * as Apple from 'expo-apple-authentication';
import {client,identify} from '@/lib/supabase';

type Props={
  recover:boolean;
  busy:boolean;
  onBusy:(value:boolean)=>void;
  onError:(message:string)=>void;
  onSuccess:()=>void;
};

export function AppleAccess({recover,busy,onBusy,onError,onSuccess}:Props){
  const [available,setAvailable]=useState(false);
  useEffect(()=>{
    if(Platform.OS==='ios')void Apple.isAvailableAsync().then(setAvailable).catch(()=>{});
  },[]);
  if(!available)return null;
  async function signIn(){
    if(busy)return;
    onBusy(true);
    onError('');
    try{
      const current=recover?null:await identify();
      const nonce=Crypto.randomUUID();
      const credential=await Apple.signInAsync({
        requestedScopes:[Apple.AppleAuthenticationScope.EMAIL],
        nonce:await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,nonce),
      });
      if(!credential.identityToken)throw Error('missing_token');
      const auth=client().auth;
      const params={provider:'apple' as const,token:credential.identityToken,nonce};
      if(current&&(await auth.getSession()).data.session?.user.id!==current)throw Error('session_changed');
      const result=recover?await auth.signInWithIdToken(params):await auth.linkIdentity(params);
      if(result.error)throw result.error;
      onSuccess();
    }catch(error){
      const code=(error as {code?:string})?.code;
      if(code==='ERR_REQUEST_CANCELED')return;
      onError(code==='identity_already_exists'?'Questo account Apple ha già una tessera. Scegli Recupera una tessera.':
        'Accesso con Apple non riuscito. Riprova tra poco.');
    }finally{onBusy(false)}
  }
  return <Apple.AppleAuthenticationButton
    buttonType={Apple.AppleAuthenticationButtonType.CONTINUE}
    buttonStyle={Apple.AppleAuthenticationButtonStyle.WHITE}
    cornerRadius={14} style={{width:'100%',height:50}} onPress={signIn}/>;
}
