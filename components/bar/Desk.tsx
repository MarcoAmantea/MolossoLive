import {useEffect,useState} from 'react';
import {View,Text} from 'react-native';
import {client} from '@/lib/supabase';
import {type Panel,type Review} from '@/lib/barSocial';
import {a,Action} from '../arena/Common';
import {s} from '../Stadium';
import {Listen} from './Voice';
import type {Run} from './Polls';
function Song({file,title,busy,run}:{file:string;title:string;busy:boolean;run:Run}){
 const [url,set]=useState('');
 useEffect(()=>{void client().storage.from('cori').createSignedUrl(file,600).then(({data})=>set(data?.signedUrl??''))},[file]);
 return <View style={a.panel}><Text style={s.label}>{title}</Text>
 {url?<Listen uri={url}/>:<Text style={a.sub}>Audio non caricato.</Text>}
 <Action disabled={!url||busy} onPress={()=>void run('review',{value:file,approve:true})}>Approva e pubblica</Action>
 <Action disabled={busy} secondary onPress={()=>void run('review',{value:file,approve:false})}>Rifiuta</Action></View>
}
export function Desk({page,report,run,busy,open,slow,hasPoll}:{page:Panel;report:Review;run:Run;busy:boolean;open:(p:Panel,id?:string)=>void;slow:boolean;hasPoll:boolean}){
 const [confirm,ask]=useState('');
 if(page==='songs')return <>{report.songs?.map(s=><Song key={s.file} {...s} busy={busy} run={run}/>)??<Text style={a.sub}>Nessun coro da rivedere.</Text>}</>;
 if(page==='bans')return <>{report.bans?.map(b=><View key={b.id} style={a.panel}><Text style={s.label}>{b.name}</Text><Text style={a.sub}>{b.until.startsWith('9999')?'Sospensione a tempo indeterminato':new Date(b.until).toLocaleString('it-IT')}</Text>
 <Action secondary disabled={busy} onPress={()=>void run('ban',{target:b.id,seconds:0})}>Riabilita</Action></View>)??<Text style={a.sub}>Nessuna sospensione.</Text>}</>;
 if(page==='reports')return <>{report.flags?.map(f=><View key={f.id} style={a.panel}>
 <Text style={a.gold}>{f.nickname} · {f.n} segnalazioni</Text><Text style={s.body}>{f.message}</Text>
 <Action secondary onPress={()=>open('moderate',f.author_id)}>Gestisci autore</Action>
 <Action disabled={busy} onPress={()=>confirm===f.id?void run('delete',{id:f.id}):ask(f.id)}>{confirm===f.id?'Conferma eliminazione per tutti':'Elimina messaggio'}</Action>
 </View>)??<Text style={a.sub}>Nessun messaggio segnalato.</Text>}</>;
 return <>
  <Text style={a.gold}>{report.fans} visite uniche oggi · {report.count} messaggi in 24 h</Text>
  <Action onPress={()=>open('announce')}>Scrivi annuncio</Action>
  <Action secondary onPress={()=>open(hasPoll?'poll':'create')}>{hasPoll?'Gestisci sondaggio':'Crea sondaggio o sfida'}</Action>
  <Action secondary disabled={busy} onPress={()=>void run('slow',{enabled:!slow})}>{slow?'Disattiva modalità lenta':'Modalità lenta · 15 secondi'}</Action>
  <Action secondary onPress={()=>open('reports')}>{'Messaggi segnalati · '+(report.flags?.length??0)}</Action>
  <Action secondary onPress={()=>open('bans')}>{'Sospensioni · '+(report.bans?.length??0)}</Action>
  <Action secondary onPress={()=>open('songs')}>{'Cori da approvare · '+(report.songs?.length??0)}</Action>
 </>
}
