import * as Browser from 'expo-web-browser';
import {Platform} from 'react-native';
import {client,identify} from './supabase';
import * as Crypto from 'expo-crypto';

export async function googleIdentity(recover:boolean){
 const auth=client().auth;
 const web=Platform.OS==='web';
 // Native PKCE needs a cryptographically secure random source.
 if(!web){
   if(!globalThis.crypto)Object.defineProperty(globalThis,'crypto',{value:{},configurable:true});
   const api=globalThis.crypto;
   if(!api.getRandomValues)Object.defineProperty(api,'getRandomValues',{value:Crypto.getRandomValues});
   if(!api.subtle)Object.defineProperty(api,'subtle',{value:{digest:Crypto.digest}});
   if(typeof TextEncoder==='undefined')throw Error('PKCE');
 }
 const redirectTo=web?window.location.origin+'/profilo':'molossolive://profilo';
 if(!recover)await identify();
 const options={provider:'google' as const,options:{redirectTo,skipBrowserRedirect:!web,queryParams:{prompt:'select_account'}}};
 const result=recover?await auth.signInWithOAuth(options):await auth.linkIdentity(options);
 if(result.error||!result.data.url)throw Error('Google');
 if(web)return;
 const session=await Browser.openAuthSessionAsync(result.data.url,redirectTo);
 if(session.type!=='success')return;
 const params=new URL(session.url).searchParams;
 const code=params.get('code'),flowId=params.get('sb_flow_id');
 if(!code||(await auth.exchangeCodeForSession(code,flowId?{flowId}:undefined)).error)throw Error('Google');
}
