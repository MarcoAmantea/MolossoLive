import {NativeModules,Platform} from 'react-native';
import type {Match} from '@/services/club';

const bridge=Platform.OS==='android'?NativeModules.MolossoWidget:undefined;
let previous='',sent=0;

export function syncWidget(matches:Match[]){
 if(!bridge)return;
 const json=JSON.stringify(matches.map(g=>({
  id:g.id,kickoff:g.kickoff,status:g.status,home:g.home,away:g.away,
  home_score:g.home_score,away_score:g.away_score,
  phase:g.commentary?.phase,manual_phase:g.desk?.clock?.phase
 })));
 const now=Date.now();
 if(json===previous&&now>=sent&&now-sent<300000)return;
 bridge.sync(json);
 previous=json;sent=now;
}

export async function pinWidget():Promise<boolean>{
 try{return !!(await bridge?.pin())}catch{return false}
}
