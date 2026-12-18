import {NativeModules,Platform} from 'react-native';
import type {Match,Team} from '@/services/club';

const bridge=Platform.OS==='android'?NativeModules.MolossoWidget:undefined;
let previous='',sent=0;

export function syncWidget(matches:Match[]){
 if(!bridge)return;
 const json=JSON.stringify(matches.map(g=>({
  id:g.id,kickoff:g.kickoff,status:g.status,home:g.home,away:g.away,
  home_score:g.home_score,away_score:g.away_score,
  live_since:g.live_since,clock:g.desk?.clock,
  commentary:g.commentary&&{...g.commentary,events:g.commentary.events?.filter(e=>e.kind==='goal').map(
    ({kind,player,minute,added})=>({kind,player,minute,added})
  ),checked:g.status==='live'&&g.commentary.minute?g.commentary.checked:undefined}
 })));
 const now=Date.now();
 if(json===previous&&now>=sent&&now-sent<300000)return;
 bridge.sync(json);
 previous=json;sent=now;
}

export function syncStandings(teams:Team[]){
 bridge?.standings?.(JSON.stringify(teams.map(({season,position,team,points})=>({season,position,team,points}))));
}
export async function pinWidget(index:number):Promise<boolean>{
 try{return !!(await bridge?.pin(index))}catch{return false}
}
export const widgetTheme=async():Promise<number>=>bridge?.getTheme?.()??0;
export const changeTheme=async(theme:number):Promise<boolean>=>!!(await bridge?.setTheme?.(theme));
export const previewWidget=async(index:number,theme:number):Promise<string|undefined>=>bridge?.preview?.(index,theme);
