export const guideKey='molosso.guide.v1';
export const playUrl='https://play.google.com/store/apps/details?id=it.molossolive.app';
export const contact='marcoamantea18@gmail.com';
export function feedbackUrl(topic:string,body:string){
  return 'mailto:'+contact+'?subject='+encodeURIComponent('MolossoLive · '+topic)+'&body='+encodeURIComponent(body.trim());
}
export type Visits={last:string;days:number;asked?:number};
export function visit(previous:Visits|null,today:string):Visits{
  if(previous?.last===today)return previous;
  return {last:today,days:Math.min(3,(previous?.days||0)+1),asked:previous?.asked};
}
export function eligible(state:Visits,now:number){
  return state.days>=3 && (!state.asked||now-state.asked>=120*86400000);
}
