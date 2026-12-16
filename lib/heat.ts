export type Heat={energy:number;cheers:number;updated_at:string};
export function temperature(heat:Heat|undefined,now:number){
  const elapsed=heat?Math.max(0,(now-Date.parse(heat.updated_at))/1000):0;
  const value=heat?Math.max(0,Math.min(100,Math.ceil(heat.energy-elapsed))):0;
  const label=value>=95?'INFERNO ROSSONERO':value>=65?'Bolgia':value>=30?'Curva calda':value>0?'Riscaldamento':'Silenzio';
  return {value,label};
}
