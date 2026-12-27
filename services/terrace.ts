import {client,identify} from '@/lib/supabase';

export async function terrace<T>(op:string,args:object={}):Promise<T>{
  await identify();
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),15000);
  try{
    const {data,error}=await client().rpc('terrace',{op,args}).abortSignal(controller.signal);
    if(error||data==null){
      const messages:Record<string,string>={
        quota:'Puoi inviare due foto in 24 ore e averne tre in attesa.',
        profile:'Controlla il nickname e la partita selezionata.',
        expired:'Sfida scaduta. Aggiorna l’Arena.',
        stale:'Turno già giocato. Aggiorna la sfida.',
      };
      throw Error(messages[error?.message??'']??'Operazione non confermata. Aggiorna e riprova.');
    }
    return data as T;
  }finally{clearTimeout(timer)}
}
