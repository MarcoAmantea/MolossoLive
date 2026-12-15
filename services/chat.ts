import { client, identify } from '@/lib/supabase';
import { asProfile, cleanText, maxMessages, messageError, type ChatMessage, type Profile } from '@/lib/chat';

export async function chatIdentity():Promise<string> {
  await identify();
  const {data,error} = await client().rpc('chat_identity');
  if(error || typeof data!=='string' || !data) throw Error('Accesso non disponibile');
  return data;
}

export async function history() {
  const {data,error} = await client().from('chat_messages').select('*')
    .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(maxMessages);
  if(error) throw error;
  return (data??[]) as ChatMessage[];
}

export async function sendChat(profile:Profile,text:string):Promise<ChatMessage> {
  const valid=asProfile(profile);
  if(!valid || messageError(text)) throw Error('Messaggio non valido');
  const {data,error}=await client().rpc('chat_send',{
    p_nickname:valid.nickname,p_badge:valid.badge,p_message:cleanText(text),
  });
  if(error) throw Error(error.message);
  const message=Array.isArray(data)?data[0]:data;
  if(!message?.id) throw Error('Invio non confermato');
  return message;
}

export async function reportChat(id:string) {
  const {data,error}=await client().rpc('chat_report',{p_id:id});
  if(error || !['hidden','reported','duplicate'].includes(data)) throw Error('Segnalazione non confermata');
  return data as 'hidden'|'reported'|'duplicate';
}
