export type Shot={outcome:'goal'|'save'|'out';keeper:number};
export type Aim={x:number;y:number};
export type Rank={player:string;name:string;score:number;pos:number};
export type ArenaState={
  day:string;me:string;name:string;badge:string|null;season:number;
  shots:Shot[];weekly:Rank[];seasonal:Rank[];
  match:{id:string;home:string;away:string;kickoff:string}|null;
  pick:[number,number]|null;
  past:{host:string;guest:string;home:number;away:number;home_score:number|null;away_score:number|null;points:number|null;kickoff:string}[];
  cards:Record<number,number>;pack:number[]|null;
  offers:{id:string;player:string;name:string;give:number;want:number}[];
  duels:{player:string;name:string;incoming:boolean;accepted:boolean;played:number;goals:number}[];
};
export type ArenaAction='state'|'pick'|'pack'|'offer'|'cancel'|'trade'|'challenge'|'accept';
export const tally=(shots:Shot[])=>shots.filter(s=>s.outcome==='goal').length;
export const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));
// Coordinates relative to the width of the field. 100 units from centre to each goalpost.
export const field={left:0.082,width:0.836,bar:0.396,line:0.675,ball:1.074,height:1.25};
export function aimAt(u:number,v:number):Aim{
  return {x:clamp(Math.round((u-.5)*200/field.width),-150,150),
    y:clamp(Math.round((field.line-v)*100/(field.line-field.bar)),-30,145)};
}
export function practiceShot({x,y}:Aim,random=Math.random()):Shot{
  const keeper=(Math.floor(random*5)-2)*40;
  const reach=y>78?20:y<18?27:36;
  return {keeper,outcome:Math.abs(x)>98||y<0||y>97?'out':Math.abs(x-keeper)<=reach?'save':'goal'};
}
export const cards=[
  ['Magalotti','Portiere'],['Casari','Difensore'],['Sparandeo','Difensore'],['Romano','Centrocampista'],
  ['La Monica','Centrocampista'],['Vitelli','Attaccante'],['Edera','Attaccante'],['Giannone','Attaccante'],
  ['La sciarpa','Rosso e nero'],['Il tamburo','Il ritmo della Sud'],['Il bandierone','In trasferta'],['La Curva','San Francesco'],
  ['Primo pallone','Piazza d’Armi · 1914'],['Campioni','Dilettanti · 1962'],['Le torri faro','In notturna · 2000'],['San Francesco','Nocera Inferiore'],
  ['Ugo Bartoli','Portiere · 1924'],['Remo Galli','La prima B · 1947'],['Bruno Giorgi','Lo spareggio · 1978'],['Luigi Delneri','Serie C1 · 1995'],
  ['Le origini','Nocera · 1910'],['La prima B','1947/48'],['Catanzaro','Catania battuto · 1978'],['La B di Auteri','Promozione · 2011'],
] as const;
export const rarity=(id:number)=>id>20?'Leggendaria':id>12?'Rara':'Base';
export const cardName=(id:number)=>cards[id-1]?.[0]??'';
export function albumCounts(collection:Record<number,number>){
  const ids=cards.map((_,i)=>i+1);
  const missing=ids.filter(id=>!collection[id]);
  const doubles=ids.filter(id=>(collection[id]??0)>1);
  return {missing,doubles,owned:ids.length-missing.length};
}
export function duelResult(mine:Shot[],opponent:number,played:number){
  if(mine.length<5||played<5)return 'In corso';
  const diff=tally(mine)-opponent;
  return diff>0?'Hai vinto':diff<0?'Hai perso':'Pareggio';
}
