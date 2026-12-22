import {useCallback,useMemo,useState} from 'react';
import {useVisibleEffect} from '@/lib/useVisibleEffect';

import {Platform} from 'react-native';
import type {Move,Correction} from './seasonStats';
import {leagueURL,readScorerPage,validSheet} from './scorerPage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import archived from '@/constants/lineups.json';
import offline from '@/constants/scorers.json';
import credits from '@/constants/assists.json';
import {useClub} from '@/components/Stadium';
import {client,supabase} from './supabase';
import {resolveLineup,type Report} from './lineups';
import {search,feeds} from './useLineup';
import {fixturesOf,playerStats,seasonForm,tableRows,type Appearance,type Sheet,type Assist,type Total} from './seasonStats';

export function useSeason(){
 const {data,local}=useClub();
 const season=Math.max(...data.teams.map(t=>t.season));
 const games=useMemo(()=>fixturesOf(data.matches,season),[data.matches,season]);
 const roster=useMemo(()=>data.players.filter(p=>p.season===season),[data.players,season]);
 const [sheet,setSheet]=useState<Sheet>(offline);
 const [moves,setMoves]=useState<Move[]>([
  {season:2026,name:'Cardella Federico',from_team:'Nocerina',to_team:'Turris',moved_on:'2026-12-11',goals:7,roster_name:'Federico Cardella'},
  {season:2026,name:'Messina Antonio',from_team:'Ebolitana',to_team:'Brindisi',moved_on:'2026-12-11',goals:1,roster_name:null}
 ]);
 const [edits,setEdits]=useState<Correction[]>([]);
 const [assists,setAssists]=useState<Assist[]>(credits);
 const [votes,setVotes]=useState<Total[]>([]);
 const [voteState,mark]=useState<'loading'|'offline'|'ok'>('loading');
 const [reports,save]=useState<Record<string,Report>>(archived);
 const [revision,retry]=useState(0);
 const [refreshing,refresh]=useState(false);
 const [stale,flag]=useState(false);
 useVisibleEffect(useCallback(()=>{
   let active=true;
   const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),18000);
   const id='molosso.stats.v2.'+season;
   refresh(true);
   flag(false);
   let best:Sheet|undefined=offline.season===season?offline:undefined;
   function accept(candidate:Sheet,save=true){
     if(!active||!validSheet(candidate,season,best))return;
     best=candidate;
     setSheet(candidate);
     if(save)void AsyncStorage.setItem(id,JSON.stringify(candidate)).catch(()=>{});
   }
   async function load(){
     const [cached,history]=await Promise.all([id,id+'.desk'].map(k=>AsyncStorage.getItem(k).catch(()=>null)));
     if(!active)return;
     try{
       const h=JSON.parse(history??'null');
       if(Array.isArray(h?.moves)&&Array.isArray(h.edits)&&Array.isArray(h.assists)){
         setMoves(h.moves);setEdits(h.edits);setAssists(h.assists);
       }
     }catch{}
     try{
       const p=cached?JSON.parse(cached):null;
       accept(p,false);
     }catch{}
     if(!supabase){mark('offline');return}
     const db=client();
     const [goal,assist,ratings,transfers,overrides]=await Promise.all([
       db.from('season_scorers').select('*').eq('season',season).abortSignal(ctrl.signal).maybeSingle(),
       db.from('season_assists').select('*').like('match_id','d-'+season+'-%').abortSignal(ctrl.signal),
       db.from('rating_totals').select('match_id,player_id,vote_count,rating_sum').like('match_id','d-'+season+'-%').gt('vote_count',0).abortSignal(ctrl.signal),
       db.from('season_moves').select('*').eq('season',season).abortSignal(ctrl.signal),
       db.from('season_overrides').select('*').eq('season',season).abortSignal(ctrl.signal)
     ]);
     if(!active)return;
     accept(goal.data);
     if(Array.isArray(assist.data))setAssists(assist.data);
     if(transfers.data&&overrides.data&&assist.data){
       setMoves(transfers.data);setEdits(overrides.data);
       void AsyncStorage.setItem(id+'.desk',JSON.stringify({moves:transfers.data,edits:overrides.data,assists:assist.data})).catch(()=>{});
     }
     if(!ratings.error&&Array.isArray(ratings.data)){setVotes(ratings.data);mark('ok')}else mark('offline');
   }
   async function onDemand(){
     if(!active||best?.coverage||best&&Date.now()-Date.parse(best.checked_at)<3600000)return;
     const web=Platform.OS==='web';
     const response=await fetch(web?'/.netlify/functions/scorers':leagueURL(season),
       {signal:ctrl.signal,credentials:'omit'});
     if(!response.ok)throw Error('source');
     accept(web?await response.json():readScorerPage(await response.text(),season));
   }
   void load().catch(()=>{if(active)mark('offline')}).then(onDemand).catch(()=>{}).finally(()=>{
     if(active){
       flag(!best||Date.now()-Date.parse(best.checked_at)>7200000);
       refresh(false);
     }
   });
   return ()=>{active=false;clearTimeout(timeout);ctrl.abort()};
 },[season,revision]));
 useVisibleEffect(useCallback(()=>{
   const ctrl=new AbortController();
   const timeout=setTimeout(()=>ctrl.abort(),24000);
   // Reuse the same verified team sheets as Pagelle. Read missing fixtures in order.
   async function find(){
    if(!roster.length)return;
    for(const g of games.slice().reverse()){
      if(ctrl.signal.aborted)break;
      if(reports[g.id])continue;
      const key='lineup.v1.'+g.id;
      let report:Report|undefined;
      try{report=JSON.parse(await AsyncStorage.getItem(key)??'null')??undefined}catch{}
      if(!resolveLineup(report,roster)&&!local){
        const found=await Promise.all(feeds.map(host=>search(host,g,roster,ctrl.signal).catch(()=>undefined)));
        report=found.filter((r):r is Report=>!!r).sort((a,b)=>b.subs.length-a.subs.length)[0];
      }
      if(!ctrl.signal.aborted&&report&&resolveLineup(report,roster)){
        const valid=report;
        save(last=>({...last,[g.id]:valid}));
        void AsyncStorage.setItem(key,JSON.stringify(valid)).catch(()=>{});
      }
    }
   }
   void find().catch(()=>{});
   return ()=>{clearTimeout(timeout);ctrl.abort()};
 },[games,roster,local,revision]));
 const stats=useMemo(()=>{
   const sheets:Record<string,Appearance>={};
   for(const g of games){
     const result=resolveLineup(reports[g.id],roster);
     if(result)sheets[g.id]={source:result.source,starters:result.rows.flat().map(p=>p.id),subs:result.subs.map(s=>s.player.id)};
   }
   return playerStats(games,roster,sheets,assists,votes);
 },[games,roster,reports,assists,votes]);
 const league=useMemo(()=>sheet.season===season?tableRows(sheet,moves,edits):[],[sheet,season,moves,edits]);
 return {season,games,stats,sheet,league,voteState,stale,refreshing,reload:()=>retry(v=>v+1),form:seasonForm(games),
   edits,moves,assists,roster,
   club:data.teams.find(t=>t.season===season&&t.team==='Nocerina')};
}
