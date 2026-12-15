import {client,identify} from '@/lib/supabase';
import type {ArenaAction,ArenaState,Shot} from '@/lib/arena';
const failures:Record<string,string>={
  arena_day:'Giornata cambiata. Aggiorna l’Arena.',
  arena_shot:'Tiro già registrato. Controlla la serie.',
  arena_challenge:'Puoi sfidare fino a cinque tifosi al giorno.',
  arena_pair:'Avete già una sfida oggi. Apri Rigori.',
  arena_pack:'Hai già aperto la bustina di oggi.',
  arena_trade:'Questo scambio non è più disponibile.',
  arena_duplicate:'Occorre un doppione per una figurina mancante.',
  arena_locked:'Pronostico chiuso. Controlla la prossima gara.',
};
export function arena(action:'shoot',args:object):Promise<Shot>;
export function arena(action:ArenaAction,args?:object):Promise<ArenaState>;
export async function arena(action:string,args:object={}){
  await identify();
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),12000);
  try{
    const {data,error}=await client().rpc('arena',{p_action:action,p_args:args}).abortSignal(controller.signal);
    if(error||!data)throw Error(failures[error?.message??'']??'Connessione interrotta. Aggiorna prima di riprovare.');
    return data;
  }finally{clearTimeout(timeout)}
}
