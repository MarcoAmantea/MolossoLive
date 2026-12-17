import {useCallback,useEffect,useRef,useState} from 'react';
import {useFocusEffect} from 'expo-router';
import {client,supabase} from './supabase';
import {useBar} from '@/components/BarPresence';

export type Poll={id:string;question:string;choices:string[];counts:Record<string,number>|null;mine:number|null;answer:number|null;ends:string;game:string|null};
export type Board={day:string;now:string;slow:boolean;ban:string|null;winner:{id:string;name:string}|null;
 pin:{id:string;name:string;author:string;text:string;until:string|null;official:boolean;game?:string}|null;poll:Poll|null};
export type Details={cover:number;bio:string;favourite:string;memory:string;since_year?:number;city_visible:boolean;stats_visible:boolean};
export type Stats={messages:number;wins:number;cards:number;games:number;picks:number;likes:number;streak:boolean;quiz:boolean;cups:number};
export type Card={id:string;name:string;avatar?:string;badge:string;number:number;city?:string;xp:number;joined:string;extra?:Details;stats?:Stats};
export type Review={count:number;fans:number;bans?:{name:string;until:string;id:string}[];flags?:{id:string;nickname:string;message:string;author_id:string;n:number}[];songs?:{file:string;title:string}[]};
export type Paper={home:string;away:string;score:string;date:string;cheers:number;fans:number;messages:number;picks:number;applause:number};
const errors:Record<string,string>={
 chat_rate_limit:'Attendi tre secondi fra due messaggi.',bar_slow:'Modalità lenta. Attendi 15 secondi tra gli invii.',
 bar_suspended:'La scrittura nel Bar è sospesa.',not_live:'La gara non è più in diretta.',poll_closed:'Tempo scaduto.',
 poll_active:'Chiudi il sondaggio o assegna prima i punti della sfida.',already_voted:'Hai già votato.',
 gift_limit:'Hai già inviato 5 regali oggi.',voice_full:'Spazio vocali pieno. Riprova più tardi.',voice_limit:'Limite di 5 vocali in 24 ore raggiunto.',
 locked:'Sticker ancora bloccato.',unavailable:'Contenuto non disponibile.',invalid:'Controlla i dati inseriti.',
};
export async function bar<T=unknown>(op:string,args:object={}):Promise<T>{
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),16000);
 try{
  const {data,error}=await client().rpc('bar_social',{op,args}).abortSignal(controller.signal);
  if(error||!data){
    if(error?.code==='42501')throw Error('Accesso non autorizzato. Verifica l’account collegato.');
    if(error?.code==='P0002'&&op==='pin')throw Error('Il messaggio non è più disponibile.');
    if(!error?.code)throw Error('Connessione al Bar interrotta. Controlla se la modifica è visibile prima di riprovare.');
    throw Error(errors[error.message]??('Operazione non confermata ('+error.code+'). Riprova.'));
  }
  return data as T;
 }finally{clearTimeout(timer)}
}
export function useBoard(me:string){
 const [board,set]=useState<Board>(),[offset,adjust]=useState(0),[failed,fail]=useState(false);
 const {active}=useBar(),seq=useRef(0);
 const refresh=useCallback(async()=>{
   if(!me||!supabase||!active)return;
   const ticket=++seq.current;
   try{const b=await bar<Board>('board');if(ticket===seq.current&&b.day){set(b);fail(false);adjust(Date.parse(b.now)-Date.now())}}
   catch{if(ticket===seq.current)fail(true)}
 },[me,active]);
 useEffect(()=>{set(undefined);fail(false)},[me]);
 useFocusEffect(useCallback(()=>{
   const db=supabase;if(!me||!db||!active)return;
   let pending:ReturnType<typeof setTimeout>|undefined;
   const schedule=()=>{pending??=setTimeout(()=>{pending=undefined;void refresh()},550)};
   const sub=db.channel('bar-board-'+me).on('postgres_changes',{schema:'public',table:'bar_revision',event:'UPDATE'},schedule)
    .subscribe(status=>{if(status==='SUBSCRIBED')schedule()});
   void refresh();
   const poll=setInterval(schedule,45000);
   return ()=>{++seq.current;clearTimeout(pending);clearInterval(poll);void db.removeChannel(sub)};
 },[refresh,me,active]));
 return {board,offset,failed,refresh};
}
export function dilemma(day:string){
 const questions=[
 'La tua prima volta al San Francesco?','Quale gol rivedresti cento volte?','A chi affideresti la fascia da capitano?',
 'Quale coro vorresti far partire oggi?','La trasferta che non dimenticherai mai?','Con chi hai visto la prima partita?',
 'Chi vorresti rivedere in rossonero?','Quale maglia storica indosseresti oggi?','Dove hai festeggiato la promozione in B?',
 'La parata più bella che ricordi?','Che messaggio lasceresti alla squadra nello spogliatoio?',
 'Il tuo undici ideale di sempre?','Chi ti ha trasmesso la passione per la Nocerina?','Quale derby vorresti rivivere?'];
 return questions[Math.floor(Date.parse(day)/86400000)%questions.length]??questions[0]!;
}
export const stickers=['JA’ MOLOSSO!','FORZA NOCERINA!','ARBITROOO!','NUN È POSSIBILE','TI AMO NOCERINA','MA CHE STAMM FACENN?','TUTTI IN CURVA','TE L’AVEVO DETTO','SI GODE!','FINO ALLA FINE'];
export type Panel='home'|'card'|'edit'|'sticker'|'voice'|'gift'|'pin'|'poll'|'create'|'announce'|'moderate'|'admin'|'paper'|'weekly'|'pinned'|'listen'|'songs'|'reports'|'bans'|'mystery';
