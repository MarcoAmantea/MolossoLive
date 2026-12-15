import {useFan} from './fan';
import { useCallback, useId, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { ratingTotals, submitRatings, votes, type Player } from '@/services/club';
import { personalTotals, summarize, type Ballot, type RatingTotal, type Summary } from './ratings';

export type Recap = { summary: Summary; personal: boolean };

export function useRatings(matchId: string, roster: Player[], local: boolean) {
  const {change:refreshFan}=useFan();
  const instance = useId();
  const [submitted,setSubmitted] = useState<Ballot>({});
  const [changes,setChanges] = useState<Ballot>({});
  const [totals,setTotals] = useState<RatingTotal[]>([]);
  const [stale,setStale] = useState(false);
  const [notice,setNotice] = useState('');
  const [saving,setSaving] = useState(false);
  const [recap,setRecap] = useState<Recap>();
  const sequence = useRef(0);
  const writing = useRef(false);
  const revision = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++sequence.current;
    try {
      const current = await ratingTotals(matchId);
      if (id === sequence.current) {
        setTotals(current);
        setStale(false);
      }
      return current;
    } catch {
      if (id === sequence.current) setStale(true);
    }
  },[matchId]);

  useFocusEffect(useCallback(()=>{
    if (local || !supabase) return;
    const db = supabase;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      if (!active || AppState.currentState === 'background') return;
      clearTimeout(timer);
      timer = setTimeout(()=>void refresh(),200);
    }
    const requestedRevision = revision.current;
    void votes(matchId).then(ballot=>{
      if (active && !writing.current && requestedRevision === revision.current) setSubmitted(ballot);
    }).catch(()=>{if (active) setNotice('Non riesco a recuperare i tuoi voti precedenti.')});
    void refresh();
    const channel = db.channel('pagelle-'+instance+'-'+matchId)
      .on('postgres_changes',{event:'*',schema:'public',table:'rating_totals',filter:'match_id=eq.'+matchId},schedule)
      .subscribe(status=>{if(status==='SUBSCRIBED') schedule()});
    const interval = setInterval(schedule,30000);
    const listener = AppState.addEventListener('change',state=>{if(state==='active') schedule()});
    return ()=>{
      active = false;
      sequence.current++;
      clearTimeout(timer);
      clearInterval(interval);
      listener.remove();
      void db.removeChannel(channel);
    };
  },[instance,local,matchId,refresh]));

  const choose = useCallback((player: string,value?: number)=>{
    if (writing.current) return;
    setChanges(prev=>{
      const next = {...prev};
      if (value === undefined || value === submitted[player]) delete next[player];
      else next[player] = value;
      return next;
    });
    setNotice('');
  },[submitted]);

  // Send only intentional edits to active players. Unrated players never get a default six.
  const dirty = personalTotals(roster,changes);
  const values = {...submitted,...changes};
  const personal = personalTotals(roster,values);
  const ids = new Set(roster.map(p=>p.id));
  const summary = summarize(roster,local ? personal : totals.filter(t=>ids.has(t.player_id)));

  async function send() {
    if (writing.current || !dirty.length) return;
    if (local) {
      setRecap({summary,personal:true});
      return;
    }
    writing.current = true;
    setSaving(true);
    setNotice('');
    const payload = Object.fromEntries(dirty.map(row=>[row.player_id,row.rating_sum]));
    try {
      await submitRatings(matchId,payload);
      void refreshFan();
      revision.current++;
      setSubmitted(prev=>({...prev,...payload}));
      setChanges({});
      setNotice('');
      const current = await refresh();
      const community = current && summarize(roster,current.filter(t=>ids.has(t.player_id)));
      if (community?.count) setRecap({summary:community,personal:false});
      else {
        setNotice('Pagelle inviate. In attesa delle medie dei tifosi.');
        setRecap({summary:summarize(roster,personal),personal:true});
      }
    } catch {
      setNotice('Invio non confermato. I voti restano qui, puoi riprovare.');
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }
  return {values,changes,summary,choose,send,saving,notice,stale,recap,setRecap,
    selected:personal.length,dirty:dirty.length};
}
