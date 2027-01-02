import {dueFeeds,feedQueue,feeds,minute,scoreFallbackMs,inPlayWindow} from '../lib/refreshPolicy.ts';
import {visit,eligible,feedbackUrl,playUrl,openingPhase} from '../lib/experience.ts';

test('The welcome is only for a fresh normal start, including upgrades and skipped intros',()=>{
 assert.equal(openingPhase(false,false,false),'intro');
 assert.equal(openingPhase(false,false,true),'home');
 assert.equal(openingPhase(false,true,false),'guide');
 assert.equal(openingPhase(false,true,true),'home');
 for(const seen of [false,true])assert.equal(openingPhase(true,seen,false),'direct');
});
test('Skip first-run screens before kickoff, during a delay and while live',()=>{
 const now=Date.parse('2026-12-27T14:00:00Z');
 const game={status:'scheduled',kickoff:new Date(now).toISOString()};
 assert.equal(inPlayWindow([game],now-3*minute),false);
 assert.equal(inPlayWindow([game],now-2*minute),true);
 assert.equal(inPlayWindow([game],now+3*minute),true);
 assert.equal(inPlayWindow([game],now+240*minute),false);
 assert.equal(inPlayWindow([{...game,status:'live'}],now-6*minute),true);
 assert.equal(inPlayWindow([{...game,status:'finished'}],now),false);
});
test('Review eligibility needs three separate days and respects the interval regardless of game score',()=>{
 const first=visit(null,'2026-12-27'), second=visit(first,'2026-12-28');
 const now=Date.parse('2026-12-29');
 assert.equal(visit(first,first.last),first);
 assert.equal(eligible(second,now),false);
 const third=visit(second,'2026-12-29');
 assert.equal(eligible(third,now),true);
 const next=visit({...third,asked:now},'2027-01-02');
 assert.equal(eligible(next,now+119*86400000),false);
 assert.equal(eligible(next,now+120*86400000),true);
 assert.equal(new URL(playUrl).searchParams.get('id'),'it.molossolive.app');
});
test('Feedback opens an addressed draft and never puts entered text in mail headers',()=>{
 const message='Caffè & bar? #1\n&cc=another@example.org';
 const url=new URL(feedbackUrl('Idea',message));
 assert.equal(url.protocol,'mailto:');
 assert.equal(url.pathname,'marcoamantea18@gmail.com');
 assert.equal(url.searchParams.get('body'),message);
 assert.equal(url.searchParams.has('cc'),false);
});

test('Score fallback speeds up near kickoff, recovers a dead socket and stops after FT',()=>{
  const kickoff='2027-01-06T13:30:00Z', now=Date.parse(kickoff);
  const game={kickoff,status:'scheduled'};
  assert.equal(scoreFallbackMs([game],now-3*minute,true),minute);
  assert.equal(scoreFallbackMs([game],now,true),15000);
  assert.equal(scoreFallbackMs([{...game,status:'live'}],now,false),5000);
  assert.equal(scoreFallbackMs([{...game,status:'finished'}],now,false),minute);
});
import { validCalendar,readCalendar,bounded } from '../lib/calendarCache.ts';
import {temperature} from '../lib/heat.ts';
import { grade as fanGrade } from '../lib/fanGrade.ts';
import { aimAt,albumCounts,practiceShot,tally,duelResult,field,cards,rarity } from '../lib/arena.ts';
import { readReport, resolveLineup, surname } from '../lib/lineups.ts';
// Run with Node 24. Uses the real service modules, without Metro or a native build.
import { createHash } from 'node:crypto';
import { test } from 'node:test';
test('Sixty quiet minutes preserve every match check and reduce secondary reads',()=>{
  const reads={matches:0,teams:0,articles:0,players:0};
  const last=Object.fromEntries(feeds.map(key=>[key,0]));
  for(let i=1;i<=60;i++){
    for(const key of dueFeeds([],last,i*minute)){
      reads[key]++;
      last[key]=i*minute;
    }
  }
  assert.deepEqual(reads,{matches:60,teams:12,articles:6,players:4});
  for(const game of [{status:'live'},{status:'scheduled',kickoff:new Date(90*minute).toISOString()}]){
    assert.deepEqual(dueFeeds([game],last,61*minute),['matches','teams','articles']);
  }
});

test('A goal supersedes a pending score read, and a suspended screen discards old replies',async()=>{
  const replies=[],scores=[];
  const queue=feedQueue(async(key,current)=>{
    const value=await new Promise(resolve=>replies.push(resolve));
    if(current())scores.push(value);
  });
  const old=queue.request('matches');
  assert.equal(queue.request('matches'),old);
  await Promise.resolve();
  const goal=queue.request('matches',true);
  await Promise.resolve();
  replies[1](1);await goal;
  replies[0](0);await old;
  const pending=queue.request('matches');await Promise.resolve();
  queue.reset();replies[2](0);await pending;
  assert.deepEqual(scores,[1]);
});
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import base64 from 'base64-js';
import { createClient } from '@supabase/supabase-js';
import { remaining, chooseMatch, featuredMatch, frontPage, awaitingKickoff, matchClock, matchIncidents, leagueTable, activeStream, studioShows, matchVideo, radioStations, radioAudioUrl, zone, youtubeId, finishedGames } from '../lib/matchday.ts';
import { seasonRoster, summarize, personalTotals, validRating, displayRating } from '../lib/ratings.ts';
import { frameNames, matchStamp, photoMatch } from '../lib/curva.ts';
import { asProfile, messageError, visibleMessages, presenceCount, cooldownMs, exampleMessages } from '../lib/chat.ts';
import {remainingInset} from '../lib/keyboardGeometry.ts';
import {findMessages,suggestions,barPulse,dailyPlayer} from '../lib/barTools.ts';
import {fixturesOf,playerStats,seasonForm,tableRows,normalized} from '../lib/seasonStats.ts';
import {readScorerPage,validSheet} from '../lib/scorerPage.ts';

test('On-demand leaderboard rejects missing clubs, duplicate players and a different season',()=>{
 const saved=JSON.parse(readFileSync(new URL('../constants/scorers.json',import.meta.url),'utf8'));
 const html='Serie D girone H — Stagione 2026/2027'+saved.scorers.map(p=>
  '<tr><td><span>'+p.goals+'</span></td><td><span>'+p.name+'</span> <span>(<a href="/rosa-squadra/team/1-00021/2026">'+p.team+'</a>)</span></td></tr>').join('');
 const live=readScorerPage(html,2026);
 assert.equal(validSheet({...live,checked_at:'2098-01-01'},2026,saved),false);
 assert.equal(validSheet({...saved,checked_at:'2098-01-01'},2026,saved),true);
 assert.equal(live.scorers.length,saved.scorers.length);
 assert.throws(()=>readScorerPage(html,2025));
 assert.throws(()=>readScorerPage('Access denied',2026));
 assert.throws(()=>readScorerPage(html+html,2026));
 const earlier={...saved,checked_at:'2026-01-01T00:00:00Z'};
 assert.equal(validSheet({...live,scorers:live.scorers.filter(p=>p.team!=='Martina')},2026,earlier),false);
 assert.equal(validSheet(earlier,2026,live),false);
});

test('Girone H includes every team and preserves ties, club totals use only completed league games',()=>{
 const load=name=>JSON.parse(readFileSync(new URL('../constants/'+name+'.json',import.meta.url),'utf8'));
 const snap=load('offline'), lines=load('lineups');
 const played=fixturesOf(snap.matches,2026);
 assert.equal(played.length,17);
 const sheets=Object.fromEntries(played.map(g=>{
  const l=resolveLineup(lines[g.id],snap.players);
  return [g.id,{starters:l.rows.flat().map(p=>p.id),subs:l.subs.map(s=>s.player.id)}];
 }));
 const vote={match_id:played[0].id,player_id:snap.players[0].id,vote_count:2,rating_sum:16};
 const credits=load('assists');
 const st=playerStats(played,snap.players,sheets,[...credits,...credits],
   [vote,{...vote,match_id:played[1].id,vote_count:1,rating_sum:5},{...vote,match_id:'coppa'}]);
 assert.equal(st.covered,17);
 assert.equal(st.assists.reduce((n,r)=>n+r.value,0),12);
 assert.equal(st.ratings[0].value,7);
 assert.equal(st.games.reduce((n,r)=>n+r.value,0),17*11+Object.values(sheets).reduce((n,s)=>n+s.subs.length,0));
 assert.equal(seasonForm(played).results.length,5);
 const board=tableRows(load('scorers'));
 assert.equal(new Set(board.map(r=>r.team)).size,18);
 assert.deepEqual(board.slice(0,5).map(r=>r.position),[1,2,3,3,3]);
 assert.equal(board.reduce((n,r)=>n+r.value,0),382);
 assert.equal(normalized('Nardò'),'nardo');
});

test('A transfer keeps the goals of the old club, season totals, overrides and historical ballots',()=>{
 const player={season:2026,name:'Cardella Federico',team:'Nocerina',goals:7};
 const move={season:2026,name:player.name,from_team:'Nocerina',to_team:'Turris',goals:7,moved_on:'2026-12-11'};
 const board=(scorers,edits=[])=>tableRows({season:2026,scorers},[move],edits);
 const turris={...player,team:'Turris',goals:3};
 for(const source of [[player],[]]){
   assert.equal(board(source)[0].value,7);
   assert.equal(board(source)[0].team,'Turris');
   assert.deepEqual(board(source)[0].clubs,['Nocerina','Turris']);
 }
 for(const source of [[player,turris],[turris],[{...turris,goals:10}]]){
   assert.equal(board(source).length,1);
   assert.equal(board(source)[0].value,10);
   assert.match(board(source)[0].detail,/Nocerina 7.*Turris 3/);
   assert.equal(board(source,[{...turris,goals:11}])[0].value,11);
 }
 const roster=[{season:2026,departed_on:move.moved_on}];
 assert.equal(seasonRoster({kickoff:'2026-12-10T14:00:00Z'},roster).length,1);
 assert.equal(seasonRoster({kickoff:'2026-12-10T23:30:00Z'},roster).length,0);
 assert.equal(seasonRoster({kickoff:'2026-12-20T14:00:00Z'},roster).length,0);
});
test('Keep the last valid kickoff across restarts and recover from a damaged cache',async()=>{
 const match={id:'d-2026-17',home:'Nocerina',away:'Francavilla',competition:'Test',status:'scheduled',kickoff:'2026-12-20T14:00:00Z'};
 const snapshot={savedAt:'2026-12-17T13:00:00Z',matches:[match]};
 const bundled='2026-12-14T12:00Z';
 assert.deepEqual(readCalendar(JSON.stringify(snapshot),bundled),snapshot);
 assert.equal(readCalendar(JSON.stringify(snapshot),'2026-12-19T13:00Z'),undefined);
 for(const raw of [null,'{','{}','[]'])assert.equal(readCalendar(raw,bundled),undefined);
 for(const rows of [[],[match,match],[{...match,kickoff:'bad'}],[{...match,status:'live'}]])assert.equal(validCalendar(rows),false);
 const expired={...match,status:'live',id:'past',kickoff:'2010-10-10T12:00Z',home_score:1,away_score:0};
 assert.deepEqual(readCalendar(JSON.stringify({...snapshot,matches:[match,expired]}),bundled),snapshot);
 await assert.rejects(bounded(new Promise(()=>{}),10),/timeout/);
});
test('Bar search, mentions and activity only see supplied messages',()=>{
  const now=Date.now();
  const rows=exampleMessages(now);
  const [a,b]=rows;
  a.message='Un caffè per la curva!';
  assert.deepEqual(findMessages(rows,'caffe @vale',[],false),[a]);
  assert.deepEqual(findMessages(rows,'',[b.id,'hidden'],true),[b]);
  assert.deepEqual(suggestions([...rows,a],'Jà @va',b.author_id),[a]);
  assert.deepEqual(suggestions(rows,'@',a.author_id),rows.slice(1));
  assert.deepEqual(suggestions(rows,'@vale ',b.author_id),[]);
  assert.equal(barPulse(rows,now+600000).percent,0);
  assert.equal(barPulse(rows,now).fans,3);
});

test('Daily anagram has a stable solution and four different players',()=>{
  const roster=Array.from('ABCDEFGH',name=>({name:'Nome '+name,role:'Portiere'}));
  const puzzle=dailyPlayer(roster,'2026-12-17');
  assert.deepEqual(puzzle,dailyPlayer(roster.reverse(),'2026-12-17'));
  assert.ok(puzzle.choices.includes(puzzle.answer));
  assert.equal(new Set(puzzle.choices.map(p=>p.name)).size,4);
  assert.equal(dailyPlayer(roster.slice(0,3),'2026-12-17'),null);
});

test('Keyboard covers only the unresized part of the chat and keeps the safe area after hiding',()=>{
  assert.equal(remainingInset(800,800,490,310,24),310);
  assert.equal(remainingInset(490,800,490,310,0),0);
  assert.equal(remainingInset(600,800,490,310,0),110);
  assert.equal(remainingInset(800,800,null,330,24),330);
  assert.equal(remainingInset(800,800,800,330,24),330);
  assert.equal(remainingInset(470,800,800,330,0),0);
  assert.equal(remainingInset(800,800,null,0,24),24);
  assert.equal(remainingInset(640,640,293,0,0),347);
});
import { chants, findChants } from '../lib/chants.ts';
import { milestones, questions, initialQuiz, newQuiz, questionAt, quizReducer, grade } from '../lib/museum.ts';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const offline = JSON.parse(read('constants/offline.json'));
test('Owner keeps the highest fan grade regardless of earned XP',()=>{
  for(const xp of [0,99,1910,4900,5500]){
    assert.deepEqual(fanGrade(xp,true),{level:'MAX',title:'Leggenda della Curva',progress:100,next:'Livello massimo'});
  }
  assert.deepEqual(fanGrade(99),{level:1,title:'Simpatizzante',progress:99,next:'1 al livello 2'});
  assert.equal(fanGrade(4899,false).title,'Veterano della Sud');
  assert.equal(fanGrade(4900).title,'Leggenda della Curva');
  assert.equal(fanGrade(5500).level,56);
});
test('Bar profiles enforce sectors and reject blank, abusive or malformed names and messages',()=>{
  const badge='Curva Sud';
  assert.deepEqual(asProfile({nickname:'  Èrika  ',badge}),{nickname:'Èrika',badge});
  for (const nickname of [' ','A','x'.repeat(25),'m3rda','M.3.R.D.A','⚽️⚽️']) assert.equal(asProfile({nickname,badge}),null);
  assert.equal(asProfile({nickname:'Mario',badge:'VIP'}),null);
  for (const nickname of ['iniefiffh','jdjdije','jckccj','iniefiffh jdjdije jckccj','qwErTy','abABab','aaaaaa','1910'])
    assert.equal(asProfile({nickname,badge}),null,nickname);
  for (const nickname of ['MCMX','CR7','Sud1910','Gigi','D’Angelo','Èrika','Cuore Rossonero','小明'])
    assert.equal(asProfile({nickname,badge})?.nickname,nickname);
  for (const t of [' ','\u200B','x'.repeat(501),'Che c@zzo!', 'sTrOnZo','mer\u200Bda!']) assert.ok(messageError(t));
  assert.equal(messageError('Forza ragazzi! ❤️🖤'),'');
  assert.equal(cooldownMs,3000);
});
test('Presence counts one reader per member, not the Live observer or other tabs',()=>{
  assert.equal(presenceCount({first:[{member:'abc'}],second:[{member:'abc'},{member:'xyz'}],spectator:[{}]}),2);
  assert.equal(presenceCount({}),0);
});
test('Bar deduplicates own realtime echo and rejects hidden rows from a delayed snapshot',()=>{
  const [a,b,c]=exampleMessages(Date.now());
  assert.deepEqual(visibleMessages([c,a,b,a],new Set([b.id])),[a,c]);
  assert.equal(visibleMessages(Array.from({length:104},(_,i)=>({...a,id:String(i)})),new Set()).length,100);
});
test('Bar RPCs get an anonymous alias, send text without user-controlled IDs and report by id',async()=>{
  const {client,load}=await setup({device:false});
  const mod=await load('@/services/chat');
  await mod.evaluate();
  const {chatIdentity,sendChat,reportChat}=mod.namespace;
  const calls=[];
  const msg=exampleMessages(Date.now())[0];
  client.rpc=async(name,params)=>{
    calls.push([name,params]);
    return {data:{chat_identity:'member1',chat_send:msg,chat_report:'hidden'}[name],error:null};
  };
  assert.equal(await chatIdentity(),'member1');
  await assert.rejects(sendChat(msg,'merda'));
  assert.equal((await sendChat(msg,' Bella! ')).id,msg.id);
  assert.equal(await reportChat(msg.id),'hidden');
  assert.deepEqual(JSON.parse(JSON.stringify(calls)),[
    ['chat_identity',null],['chat_send',{p_nickname:msg.nickname,p_badge:msg.badge,p_message:'Bella!'}],['chat_report',{p_id:msg.id}]
  ]);
  client.rpc=async()=>({error:{message:'chat_rate_limit'}});
  await assert.rejects(sendChat(msg,'Dai!'),/chat_rate_limit/);
});
test('Matchday photos show the correct Italian match day, real score or scheduled time',()=>{
  assert.equal(new Set(frameNames).size,4);
  const now=Date.parse('2026-12-21T14:00:00Z');
  const last=photoMatch(offline.matches,now);
  assert.equal(last.id,'d-2026-17');
  assert.deepEqual(matchStamp(last,now),{date:'20/12/2026',score:'Nocerina   3 – 2   Francavilla',label:'FINALE'});
  const next=photoMatch(offline.matches,Date.parse('2027-01-05T23:30:00Z'));
  assert.equal(next.id,'d-2026-18');
  assert.match(matchStamp(next,now).score,/14:30/);
  const live={...last,status:'live',home_score:1,away_score:2};
  assert.equal(photoMatch([next,live],Date.parse(next.kickoff)),live);
  assert.equal(matchStamp(live,now).label,'IN DIRETTA');
  assert.equal(photoMatch([{...live,home:'Test'}],now),undefined);
  assert.equal(matchStamp(undefined,now).score,'');
});
test('Songbook matches titles, accent variants and lyrics and keeps sources distinct from originals',()=>{
  assert.equal(findChants('  ').length,chants.length);
  assert.equal(findChants("all'avversario")[0].title,'Giocatore che scendi in campo');
  assert.equal(findChants('COMBATTERO')[0].title,'Tu sei un Rossonero');
  assert.equal(findChants('t’AMO gelosa')[0].title,'Amore mio');
  assert.equal(findChants('nessun risultato').length,0);
  assert.ok(chants.filter(c=>c.url).length>=4);
  assert.ok(chants.every(c=>c.url.startsWith('https://')||c.context.includes('Originale')));
});
test('Songbook links each supplied MP3 to a searchable entry and preserves its download name',async()=>{
  const context=vm.createContext({require:path=>path});
  const mod=new vm.SourceTextModule(stripTypeScriptTypes(read('lib/chantAudio.ts')),{context});
  const imports={'expo-asset':['Asset'],'react-native':['Platform'],'expo-sharing':[]};
  await mod.link(name=>new vm.SyntheticModule(imports[name],function(){},{context}));
  await mod.evaluate();
  const {recordings}=mod.namespace;
  for(const query of ['Auteri','Serie B','MCMX','Foggia 2011','paura non ne ha']){
    const [entry]=findChants(query);
    assert.equal(entry.title,'La Nocerina paura non ne ha');
    assert.equal(recordings[entry.title].file,'la-nocerina-paura-non-ne-ha.mp3');
  }
  const bundled=readdirSync(new URL('../assets/cori/',import.meta.url)).filter(file=>file.endsWith('.mp3'));
  assert.deepEqual(Object.values(recordings).map(r=>r.file).sort(),bundled.sort());
  for(const [title,r] of Object.entries(recordings)){
    assert.equal(chants.filter(c=>c.title===title).length,1);
    assert.equal(r.source,'../assets/cori/'+r.file);
    assert.equal(r.mime,'audio/mpeg');
    assert.ok(r.seconds>0);
  }
  for(const [query,file] of [['gelosa','amore-mio'],['questa curva','ovunque-ti-seguirem'],['molosso che scendi','molosso-che-scendi-in-campo']]){
    assert.equal(recordings[findChants(query)[0].title].file,file+'.mp3');
  }
});
test('Seven stadium pads have distinct stereo PCM audio and matched percussion loops',()=>{
  const board=read('components/curva/Soundboard.tsx');
  const names=[...board.matchAll(/assets\/audio\/([\w-]+)\.wav/g)].map(m=>m[1]);
  assert.deepEqual(names,['boato-gol','tamburo','applausi','curva','tromba','sirena','finale']);
  const hashes=new Set();
  for(const name of names) {
    const bytes=readFileSync(new URL('../assets/audio/'+name+'.wav',import.meta.url));
    hashes.add(createHash('sha256').update(bytes).digest('hex'));
    if(['tamburo','applausi'].includes(name))assert.equal(bytes.length-44,8*44100*4);
    assert.equal(bytes.readUInt16LE(20),1);
    assert.equal(bytes.readUInt16LE(34),16);
    assert.equal(bytes.toString('ascii',0,4),'RIFF');
    assert.equal(bytes.toString('ascii',8,12),'WAVE');
    assert.equal(bytes.readUInt16LE(22),2);
    assert.equal(bytes.readUInt32LE(24),44100);
    assert.equal(bytes.readUInt32LE(40),bytes.length-44);
    let peak=0;
    for(let i=44;i<bytes.length;i+=2) peak=Math.max(peak,Math.abs(bytes.readInt16LE(i)));
    assert.ok(peak>10000 && peak<32767);
  }
  assert.equal(hashes.size,7);
});
test('History quiz awards a single point per correct answer, rejects skips and can restart',()=>{
  let state=initialQuiz;
  for (const q of questions) {
    assert.equal(quizReducer(state,{type:'next'}),state);
    state=quizReducer(state,{type:'pick',choice:q.answer});
    assert.equal(quizReducer(state,{type:'pick',choice:q.answer}),state);
    state=quizReducer(state,{type:'next'});
  }
  assert.equal(state.index,questions.length);
  assert.equal(grade(state.score),'Leggenda della Curva');
  assert.equal(quizReducer(state,{type:'reset'}),initialQuiz);
  assert.equal(quizReducer(initialQuiz,{type:'pick',choice:(questions[0].answer+1)%4}).score,0);
  assert.equal(new Set([0,15,24,30].map(grade)).size,4);
});
test('All thirty questions retain their answers after both shuffles',()=>{
  let state=newQuiz();
  assert.equal(questions.length,30);
  assert.equal(new Set(questions.map(q=>q.prompt)).size,30);
  assert.deepEqual([...state.order].sort((a,b)=>a-b),questions.map((_,i)=>i));
  for (const id of state.order){
    const q=questionAt(state), source=questions[id];
    assert.deepEqual(new Set(q.choices),new Set(source.choices));
    assert.equal(q.choices[q.answer],source.choices[source.answer]);
    state=quizReducer(quizReducer(state,{type:'pick',choice:q.answer}),{type:'next'});
  }
  assert.equal(state.score,30);
  assert.equal(questionAt(state),undefined);
});
test('Every historical explanation has a source and the timeline runs from 1910 through 2026',()=>{
  assert.equal(milestones[0].year,1910);
  assert.equal(milestones.at(-1).year,2026);
  assert.ok(milestones.every((m,i)=>m.source.startsWith('https://') && (!i||milestones[i-1].year<m.year)));
  for(const q of questions) {
    assert.ok(q.choices[q.answer] && new Set(q.choices).size===4);
    assert.ok(q.year>=1910 && q.year<=2026 && q.fact && q.source.startsWith('https://'));
  }
});
test('Pagelle select the last final, preserve season across January and use the offline roster',()=>{
  const [last] = finishedGames(offline.matches.slice().reverse());
  assert.equal(last.id,'d-2026-17');
  assert.deepEqual(finishedGames([{...last,home:'Others',away:'Two'}, {...last,status:'live'}, {...last,kickoff:'bad'}]),[]);
  const before=seasonRoster({kickoff:'2026-12-06T14:00Z'},offline.players);
  assert.equal(before.length,31);
  assert.ok(before.some(p=>p.name==='Federico Cardella'));
  assert.deepEqual(seasonRoster(last,offline.players),before.filter(p=>p.name!=='Federico Cardella'));
  assert.equal(seasonRoster({kickoff:'2027-01-03T14:00Z'},offline.players).length,30);
  assert.equal(seasonRoster({kickoff:'2027-07-01T14:00Z'},offline.players).length,0);
});
test('Pagelle support thirteen half steps, ignore S.V., and keep a personal preview separate',()=>{
  for(let n=4;n<=10;n+=0.5) assert.ok(validRating(n));
  for(const n of [undefined,null,'8',NaN,Infinity,3.5,6.01,6.25,10.5]) assert.equal(validRating(n),false);
  const id=offline.players[1].id;
  const totals=personalTotals(offline.players,{[id]:7.5,removed:8});
  assert.deepEqual(totals,[{player_id:id,vote_count:1,rating_sum:7.5}]);
  assert.equal(displayRating(summarize(offline.players,totals).average),'7,5');
  assert.equal(summarize(offline.players,[]).average,null);
});
test('Team average weights every vote, ranking resolves ties by count then name',()=>{
  const totals = [
    {player_id:'a',players:{name:'A'},vote_count:1,rating_sum:9},
    {player_id:'c',players:{name:'C'},vote_count:2,rating_sum:18},
    {player_id:'b',players:{name:'B'},vote_count:2,rating_sum:18},
    {player_id:'d',players:{name:'D'},vote_count:5,rating_sum:30},
    {player_id:'e',vote_count:0,rating_sum:0},
  ];
  const result=summarize([],totals);
  assert.equal(result.count,10);
  assert.equal(result.average,7.5);
  assert.deepEqual(result.ranked.map(r=>r.id),['b','c','a','d']);
});
test('One authenticated RPC sends all intentional ratings and propagates save failures',async()=>{
  const {client,load}=await setup({device:false});
  const {submitRatings}=(await load('@/services/club')).namespace;
  const requests=[];
  client.rpc=async(name,args)=>{requests.push([name,JSON.stringify(args)]);return {error:null}};
  await assert.rejects(submitRatings('test',{}));
  await assert.rejects(submitRatings('test',{a:4,b:9.1}));
  const ratings={a:4,b:6.5,c:10};
  await submitRatings('test',ratings);
  assert.deepEqual(requests,[['submit_ratings',JSON.stringify({p_match_id:'test',p_ratings:ratings})]]);
  client.rpc=async()=>({error:new Error('failed')});
  await assert.rejects(submitRatings('test',ratings),/failed/);
});
test('Heat decays and caps without inventing contributions',()=>{
 const now=Date.now(),h={energy:100,updated_at:new Date(now).toISOString(),cheers:50};
 assert.equal(temperature(h,now-2000).value,100);
 assert.deepEqual([0,20,60,90,120].map(n=>temperature(h,now+n*1000).label),['INFERNO ROSSONERO','Bolgia','Curva calda','Riscaldamento','Silenzio']);
 assert.equal(temperature(undefined,now).value,0);
});
test('Home keeps results for 12 hours from kickoff, yielding to a new live match or imminent kickoff',()=>{
 const now=Date.now(),last={home:'Test',away:'Nocerina',kickoff:new Date(now-7200000).toISOString(),status:'finished',home_score:0,away_score:2};
 const next={...last,status:'scheduled',kickoff:new Date(now+86400000).toISOString()};
 assert.equal(featuredMatch([last,next],now),last);
 assert.equal(featuredMatch([last,next],now+11*3600000),next);
 assert.equal(featuredMatch([last,{...next,status:'live'}],now).status,'live');
 assert.equal(featuredMatch([last,{...next,kickoff:new Date(now+60000).toISOString()}],now).status,'scheduled');
});
test('Archived scorer lists reproduce both sides of each documented final score',()=>{
 const games=offline.matches.filter(game=>game.status==='finished'&&game.kickoff.startsWith('2026-')&&game.kickoff<'2026-12-14');
 assert.equal(games.length,17);
 for(const game of games){
   assert.equal(frontPage(game).missing,false,game.id);
   const goals=matchIncidents(game).filter(e=>e.kind==='goal');
   for(const side of ['home','away'])assert.equal(goals.filter(e=>e.side===side).length,game[side+'_score'],game.id);
   assert.ok(goals.every(e=>e.player&&e.source.startsWith('https://')));
 }
 assert.deepEqual(frontPage(games.find(g=>g.id==='d-2026-16')).goals,['60′ Vitelli (Nocerina)','75′ Edera (Nocerina)']);
});
test('Gazzetta matches home and away outcomes and suppresses scorers after corrections',()=>{
 const game={home:'Test',away:'Nocerina',status:'finished',home_score:0,away_score:1,commentary:{home:0,away:1,events:[{kind:'goal',player:'Esempio',minute:90,added:3,side:'away'}]}};
 assert.deepEqual(frontPage(game),{headline:'Ruggito molosso!',goals:['90+3′ Esempio (Nocerina)'],missing:false});
 assert.deepEqual(frontPage({...game,home_score:1}),{headline:'Finisce in parità',goals:[],missing:true});
 assert.equal(frontPage({...game,home:'Nocerina',away:'Test'}).headline,'Nocerina battuta');
 assert.throws(()=>frontPage({...game,status:'live'}));
});
test('Matchday prioritises live matches and otherwise selects the next valid Nocerina fixture',()=>{
  const now=Date.parse(offline.date);
  const next=chooseMatch(offline.matches,now);
  assert.equal(next.id,'d-2026-18');
  const live={...next,status:'live',id:'test-live',home_score:2,away_score:1};
  assert.equal(chooseMatch([...offline.matches,live],now),live);
  assert.equal(chooseMatch([...offline.matches,{...live,away:'Others'}],now).id,next.id);
  assert.equal(chooseMatch(offline.matches.filter(m=>m.status==='finished'),now).id,'d-2026-17');
  assert.equal(chooseMatch([],now),undefined);
});
test('A delayed kickoff resets the countdown on the same match and shifts the pre-match window',()=>{
 const now=Date.parse('2026-12-20T14:31:00+01:00');
 const game={id:'d-2026-17',status:'scheduled',home:'Nocerina',away:'Test',kickoff:'2026-12-20T14:30:00+01:00'};
 const delayed={...game,kickoff:'2026-12-20T15:00:00+01:00'};
 assert.equal(awaitingKickoff(game,now),true);
 assert.equal(awaitingKickoff(delayed,now),false);
 assert.deepEqual(remaining(featuredMatch([delayed],now).kickoff,now),['00','00','29','00']);
 const at1315=Date.parse('2026-12-20T13:15:00+01:00');
 const desk={NocerinaLive:'RtPAo0SSz9Q'};
 assert.equal(radioStations([],at1315,{...game,desk}).length,1);
 assert.equal(radioStations([],at1315,{...delayed,desk}).length,0);
});
test('The scheduled game stays through kickoff, is rescheduled correctly and cannot mask a confirmed live game',()=>{
  const game=offline.matches.find(m=>m.id==='d-2026-18');
  const start=Date.parse(game.kickoff);
  const next={...game,id:'later',kickoff:new Date(start+7*86400000).toISOString()};
  for(const time of [start-1,start,start+60000,start+90*60000]){
    assert.equal(chooseMatch([next,game],time),game);
    assert.equal(awaitingKickoff(game,time),time>=start);
  }
  assert.equal(chooseMatch([game,next],start+4*3600000),next);
  assert.equal(chooseMatch([{...game,status:'finished'},next],start+5000),next);
  assert.equal(chooseMatch([game,{...next,status:'live'}],start).id,next.id);
  assert.equal(awaitingKickoff({...game,kickoff:next.kickoff},start),false);
  assert.match(matchClock(game,start),/Inizio da confermare/);
  assert.equal(matchClock(game,start+181000),'Inizio da confermare\n+03:01 dall’orario previsto');
  const live={...game,status:'live',live_since:new Date(start+181000).toISOString()};
  assert.equal(matchClock(live,start+181000),'1° tempo\n≈ 03:01');
  assert.equal(matchClock({...live,commentary:{status:'live',first_since:new Date(start+91000).toISOString()}},start+181000),'1° tempo\n≈ 01:30');
});
test('Official updates, half time, estimated minutes and score corrections stay separate',()=>{
  const start=Date.parse('2026-12-20T14:30:00+01:00');
  const now=start+30*60000;
  const game={status:'live',kickoff:new Date(start).toISOString(),live_since:new Date(start+10*60000).toISOString(),home_score:1,away_score:0};
  assert.equal(matchClock(game,now),'1° tempo\n≈ 20:00');
  const first_since=new Date(start+60000).toISOString();
  assert.equal(matchClock({...game,commentary:{status:'live',phase:'first',first_since}},now),'1° tempo\n≈ 29:00');
  const commentary={status:'live',home:1,away:0,checked:new Date(now).toISOString(),phase:'first',minute:45,added:2,events:[{kind:'goal'},{kind:'yellow'}]};
  assert.equal(matchClock({...game,commentary},now),'Recupero\n≈ 45+01:00');
  assert.equal(matchClock({...game,commentary:{...commentary,phase:'break'}},now),'Intervallo');
  assert.equal(matchClock(game,now+7*60000),'1° tempo\n≈ 27:00');
  assert.equal(matchIncidents({...game,commentary}).length,2);
  assert.deepEqual(matchIncidents({...game,home_score:0,commentary}),[{kind:'yellow'}]);
});
test('Live clock ticks through both stoppage periods and holds a confirmed break',()=>{
 const t=Date.parse('2026-12-20T13:30:00Z'), iso=s=>new Date(t+s*1000).toISOString();
 const base={status:'live',kickoff:iso(0),live_since:iso(0)};
 const clock=(sec,fields={})=>matchClock({...base,commentary:{status:'live',checked:iso(0),...fields}},t+sec*1000);
 assert.equal(clock(0),'1° tempo\n≈ 00:00');
 assert.equal(clock(666),'1° tempo\n≈ 11:06');
 assert.equal(clock(667),'1° tempo\n≈ 11:07');
 assert.equal(clock(2701),'Recupero\n≈ 45+00:01');
 assert.equal(clock(2810,{first_added:4}),'Recupero +4′\n≈ 45+01:50');
 assert.equal(clock(2970),'≈ Intervallo');
 assert.equal(clock(4050,{phase:'break'}),'Intervallo');
 const resumed={phase:'second',second_since:iso(3940)};
 assert.equal(clock(3940,resumed),'2° tempo\n≈ 45:00');
 assert.equal(clock(4042,resumed),'2° tempo\n≈ 46:42');
 assert.equal(clock(6640,resumed),'Recupero\n≈ 90+00:00');
 assert.equal(clock(6801,{...resumed,second_added:6}),'Recupero +6′\n≈ 90+02:41');
 assert.equal(clock(6900,{phase:'end'}),'In attesa del finale');
 assert.equal(matchClock({...base,status:'finished'},t+7000000),'Finale');
});
test('Countdown clamps to zero, handles elapsed time and Italian daylight saving',()=>{
  const start='2026-12-20T14:30:00+01:00';
  assert.deepEqual(remaining(start,Date.parse(start)-93784000),['01','02','03','04']);
  assert.deepEqual(remaining(start,Date.parse(start)+1500),['00','00','00','00']);
  assert.deepEqual(remaining('2027-03-28T03:01:00+02:00',Date.parse('2027-03-28T01:59:00+01:00')),['00','00','02','00']);
});
test('Standings show one season, all 18 clubs, consistent records and four positions in each zone',()=>{
  const table=leagueTable([...offline.teams.slice().reverse(), {...offline.teams[10],season:2025}]);
  assert.equal(table.length,18);
  assert.equal(table[8].team,'Nocerina');
  assert.equal(table[8].points,24);
  assert.ok(table.every((row,i)=>row.position===i+1&&row.won+row.drawn+row.lost===row.played));
  for(const [name,positions] of [['Playoff',[2,3,4,5]],['Playout',[13,14,15,16]]]){
    assert.deepEqual(table.filter(row=>zone(row.position,18)===name).map(row=>row.position),positions);
  }
});
test('All 17 opponents have separate offline crests, including both Francavilla teams',()=>{
  const keys=new Map([...read('components/TeamBadge.tsx').matchAll(/'([^']+)':require\('\.\.\/assets\/opponents\/([\w-]+\.png)'\)/g)].map(m=>[m[1],m[2]]));
  const names=new Set([...offline.teams.map(t=>t.team),...offline.matches.flatMap(m=>[m.home,m.away])]);
  names.delete('Nocerina');
  assert.equal(names.size,17);
  const logos=new Set();
  for(const name of names){
    const file=keys.get(name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''));
    assert.ok(file,name);
    const png=readFileSync(new URL('../assets/opponents/'+file,import.meta.url));
    assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
    logos.add(createHash('sha256').update(png).digest('hex'));
  }
  assert.equal(logos.size,names.size);
});
test('Media accepts only fresh live YouTube entries on the same Italian calendar day',()=>{
  const now=Date.parse('2026-12-15T00:02:00+01:00');
  const broadcast={url:'https://www.youtube.com/watch?v=RtPAo0SSz9Q',title:'Diretta',is_live:true,
    published_at:new Date(now-60000).toISOString(),live_checked_at:new Date(now).toISOString()};
  assert.equal(activeStream([broadcast],now).id,'RtPAo0SSz9Q');
  assert.equal(activeStream(offline.articles,now),null);
  assert.equal(activeStream([{...broadcast,is_live:false,kind:'diretta'}],now),null);
  assert.equal(activeStream([broadcast],now+360001),null);
  assert.equal(activeStream([{...broadcast,published_at:new Date(now-180000).toISOString()}],now),null);
  assert.equal(youtubeId('https://youtube.com.fake.invalid/watch?v=RtPAo0SSz9Q'),null);
  assert.equal(youtubeId('https://youtu.be/RtPAo0SSz9Q'),'RtPAo0SSz9Q');
  assert.equal(youtubeId('https://youtube.com/live/RtPAo0SSz9Q'),'RtPAo0SSz9Q');
});
test('Live radio trusts a fresh NocerinaLive confirmation, including a video announced days before the game',()=>{
  const now=Date.parse('2026-12-15T14:30:00+01:00');
  const game={status:'scheduled',kickoff:new Date(now).toISOString()};
  const liveCommentary=(items,time)=>radioStations(items,time,game)[0]??null;
  const current={url:'https://www.youtube.com/watch?v=RtPAo0SSz9Q',title:'Diretta Studio Stadio',source:'YouTube · Nocerina Live',
    published_at:new Date(now-86400000).toISOString(),live_checked_at:new Date(now).toISOString(),is_live:true};
  for(const title of ['Nardò - Nocerina LIVE','Nocerina–Brindisi','Radiocronaca in diretta','Diretta Studio Stadio']){
    assert.equal(liveCommentary([{...current,title}],now)?.id,'RtPAo0SSz9Q');
  }
  for(const patch of [{is_live:false},{is_live:null},{live_checked_at:null},{live_checked_at:'bad'},{source:'altro'},
    {url:'https://youtube.com.fake.invalid/watch?v=RtPAo0SSz9Q'},{title:'Nocerina-Brindisi | Conferenza stampa'},
    {title:'Replica della radiocronaca'}, {title:'Nocerina - Nardò Highlights'},{title:'Calciomercato'}]){
    assert.equal(liveCommentary([{...current,...patch}],now),null);
  }
  assert.equal(liveCommentary([current],now+360001),null);
  assert.equal(liveCommentary([current],now-61000),null);
  assert.equal(liveCommentary(offline.articles,now),null);
});
test('Radio offers both stations only during the fixture and never links to an archive',()=>{
  const now=Date.parse('2026-12-20T14:30:00+01:00');
  const iso=new Date(now).toISOString();
  const game={status:'live',kickoff:iso};
  const first={url:'https://www.youtube.com/watch?v=RtPAo0SSz9Q',title:'Diretta Studio Stadio',source:'YouTube · Nocerina Live',
    published_at:iso,live_checked_at:iso,is_live:true};
  const second={...first,url:'https://www.youtube.com/watch?v=Ufd3UllckCk',source:'YouTube · ForzaNocerina',title:'NARDÒ-NOCERINA, la diretta'};
  const both=[second,first,second];
  assert.deepEqual(radioStations(both,now,game).map(v=>v.station),['NocerinaLive','ForzaNocerina']);
  assert.deepEqual(radioStations([{...first,is_live:false},second],now,game).map(v=>v.station),['ForzaNocerina']);
  for(const g of [undefined,{...game,status:'finished'},{...game,kickoff:new Date(now+7200000).toISOString()},
    {...game,kickoff:new Date(now-86400000).toISOString()}])assert.deepEqual(radioStations(both,now,g),[]);
  for(const change of [{title:'Nardò-Nocerina | INTEGRALE'},{source:'FakeForzaNocerina'},{is_live:false},
    {live_checked_at:new Date(now-360001).toISOString()}])assert.deepEqual(radioStations([{...second,...change}],now,game),[]);
  assert.doesNotMatch(read('components/live/Radio.tsx'),/archivio|archive|openBrowserAsync/i);
});
test('Optional radio accepts an independent HTTPS feed and excludes YouTube links',()=>{
  for(const value of [undefined,'','http://example.org/audio','https://user:test@example.org/live','https://youtu.be/RtPAo0SSz9Q',
    'https://www.youtube.com/live/RtPAo0SSz9Q','https://a.googlevideo.com/videoplayback'])assert.equal(radioAudioUrl(value),null);
  assert.equal(radioAudioUrl('https://radio.example.org/live.mp3'),'https://radio.example.org/live.mp3');
});
const flush = () => new Promise(resolve => setImmediate(resolve));
const jwt = role => 'header.' + Buffer.from(JSON.stringify({role})).toString('base64url') + '.signature';

async function setup({url = 'https://test.invalid', key = jwt('anon'), platform = 'android',
  projectId = 'test-project', permission = 'granted', seen = false, device = true, failOnce = false,
  version=35,canAskAgain=true,answer='granted',initialTopics=['goal'],response=null,onOpen} = {}) {
  const calls = [], writes = [], routes = [], handlers = {};
  let enabled = initialTopics.includes('goal');
  let otherTopics=initialTopics.filter(t=>t!=='goal');
  const listen = name => fn => {
    handlers[name] = fn;
    return {remove: () => delete handlers[name]};
  };
  const db = {
    auth: {
      onAuthStateChange(fn) {
        handlers.auth=fn;
        fn('INITIAL_SESSION',{user:{id:'local-user',is_anonymous:true}});
        return {data:{subscription:{unsubscribe:()=>delete handlers.auth}}};
      },
      getSession: async () => ({data:{session:null}}),
      signInAnonymously: async () => ({data:{user:{id:'local-user'}}}),
    },
    rpc: async (method, params) => {
      if(method==='notification_topics'){
        if(params.p_topics){enabled=params.p_topics.includes('goal');otherTopics=params.p_topics.filter(t=>t!=='goal')}
        return {data:enabled?['goal',...otherTopics]:otherTopics,error:null};
      }
      if (method === 'goal_alerts') {
        enabled = params.p_enabled ?? enabled;
        return {data: enabled, error: null};
      }
      calls.push(method);
      if (failOnce) { failOnce = false; return {error: new Error('offline')}; }
      writes.push([params.p_token, params.p_platform]);
      return {error:null};
    },
  };
  const push = {
    AndroidImportance:{HIGH:4},
    setNotificationHandler(v) {push.handler=v.handleNotification},
    setNotificationChannelAsync: async name => calls.push(name),
    getPermissionsAsync: async () => ({status:permission, canAskAgain, granted:permission === 'granted'}),
    requestPermissionsAsync: async () => { calls.push('permission'); permission=answer; return push.getPermissionsAsync(); },
    grantInSettings:()=>{permission='granted'},
    getExpoPushTokenAsync: async options => {
      calls.push('token');
      return {data: 'ExpoPushToken[' + (options.devicePushToken?.data ?? 'initialToken') + ']'};
    },
    addNotificationResponseReceivedListener: listen('tap'),
    addPushTokenListener: listen('rotate'),
    getLastNotificationResponseAsync: async () => response,
    clearLastNotificationResponseAsync: async () => {},
  };
  const mocks = {
    'react-native-url-polyfill/auto':{},
    '@react-native-async-storage/async-storage':{default:{
      getItem:async()=>seen?'seen':null, setItem:async()=>{seen=true}
    }},
    '@supabase/supabase-js':{createClient:() => db, processLock:()=>{}},
    'base64-js':base64,
    'react':{useEffect:fn => {handlers.cleanup = fn()}},
    'expo-application':{applicationId:'it.molossolive.app'},
    'react-native':{Platform:{OS:platform,Version:version},Linking:{
      sendIntent:async(action,args)=>calls.push(action+' '+args[0].value),openSettings:async()=>calls.push('settings')
    }, AppState:{currentState:'active',addEventListener:(_,fn) => listen('state')(fn)}},
    'expo-device':{isDevice:device},
    'expo-constants':{default:{easConfig:{projectId}},ExecutionEnvironment:{StoreClient:'expoGo'}},
    'expo-router':{router:{push:route=>routes.push(route.params?.id??route)}},
  };
  const context = vm.createContext({URL, process:{env:{
    EXPO_PUBLIC_SUPABASE_URL:url, EXPO_PUBLIC_SUPABASE_ANON_KEY:key,
  }},require:name=>{assert.equal(name,'expo-notifications');return push}});
  const modules = new Map();
  async function load(name) {
    if (modules.has(name)) return modules.get(name);
    let mod;
    if (name.startsWith('@/')) {
      mod = new vm.SourceTextModule(stripTypeScriptTypes(read(name.slice(2)+'.ts')), {context});
    } else {
      const entries = Object.entries(mocks[name]);
      mod = new vm.SyntheticModule(Object.keys(mocks[name]), function() {
        for(const [k,v] of entries) this.setExport(k,v);
      },{context});
    }
    modules.set(name,mod);
    await mod.link(load);
    return mod;
  }
  const main=await load('@/lib/notifications');
  await main.evaluate();
  main.namespace.useGoalAlerts(onOpen);
  await flush();
  return {calls,writes,routes,handlers,load,push,alerts:main.namespace,client:modules.get('@/lib/supabase').namespace.supabase};
}

test('Media filters distinguish YouTube videos from RSS highlights and deduplicate links',async()=>{
  const {load}=await setup({device:false});
  const mod=await load('@/lib/media');
  await mod.evaluate();
  const {prepareMedia,covers,isNewsUrl,published}=mod.namespace;
  const all=prepareMedia(offline.articles,'all');
  const news=prepareMedia(offline.articles,'news');
  const video=prepareMedia(offline.articles,'video');
  assert.equal(all.length,48);
  assert.equal(video.length,30);
  assert.equal(news.length,18);
  for(const rows of [news,video,all]){
    assert.notEqual(mod.namespace.publisherName(rows[0].source),mod.namespace.publisherName(rows[1].source));
    assert.ok(rows.slice(2).every((v,i,rest)=>!i||Date.parse(rest[i-1].published_at)>=Date.parse(v.published_at)));
  }
  assert.equal(prepareMedia(offline.articles,'video','ForzaNocerina').length,15);
  assert.equal(prepareMedia(offline.articles,'video','NocerinaLive').length,15);
  const articles=prepareMedia(offline.articles,'news','ForzaNocerina');
  assert.ok(articles.length>0&&articles.every(a=>a.source==='ForzaNocerina'));
  assert.equal(prepareMedia([{...news[0],kind:'highlights'}],'news')[0].videoId,null);
  assert.ok(news.every(a=>isNewsUrl(a.url)));
  assert.equal(prepareMedia([...all,{...video[0],url:'https://youtu.be/'+video[0].videoId}],'all').length,48);
  assert.equal(prepareMedia([{...news[0],url:'https://www.nocerinalive.it.fake.invalid/x'}],'all').length,0);
  assert.equal(isNewsUrl('https://user@www.forzanocerina.it/story'),false);
  assert.equal(isNewsUrl('javascript:alert(1)'),false);
  assert.match(published('2026-12-14T17:30:55.000Z'),/18:30/);
  assert.match(covers(video[0].videoId)[0],/maxresdefault\.jpg$/);
  assert.match(covers(video[0].videoId)[1],/sddefault\.jpg$/);
});

test('Article reader targets the article landmark and confines navigation to that story',async()=>{
  const {load}=await setup({device:false});
  const mod=await load('@/lib/media');await mod.evaluate();
  const {articleTarget,sameArticle,savedStories}=mod.namespace;
  const story='https://www.nocerinalive.it/intervista/';
  const other='https://forzanocerina.it/intervista/';
  assert.equal(articleTarget(story),story+'#primary');
  assert.equal(articleTarget(other),other+'#content');
  assert.ok(sameArticle(story,story+'#primary'));
  assert.ok(sameArticle(story,'https://nocerinalive.it/intervista'));
  for(const u of ['https://nocerinalive.it.bad.test/a','javascript:alert(1)','http://nocerinalive.it','https://foo@forzanocerina.it','intent://a']){
    assert.equal(articleTarget(u),null);assert.ok(!sameArticle(story,u));
  }
  assert.ok(!sameArticle(story,other));assert.ok(!sameArticle(story,story+'altro'));
  assert.ok(!sameArticle(story,story+'?dest=other'));
  const good={title:'Articolo',published_at:'2026-12-30',url:story,source:'fake',html:'not stored'};
  const valid=savedStories(JSON.stringify([good,null,good,{...good,url:'file:///test'}]));
  assert.equal(valid.length,1);assert.equal(valid[0].source,'NocerinaLive');assert.equal(valid[0].html,undefined);
  assert.equal(savedStories('{').length,0);
  assert.equal(savedStories(JSON.stringify(Array.from({length:110},(_,i)=>({...good,url:story+i})))).length,100);
});
test('Doppia voce pairs distinct publishers on related topics and never matches by club alone',async()=>{
  const {load}=await setup({device:false});
  const mod=await load('@/lib/media');await mod.evaluate();
  const {doubleVoices}=mod.namespace;
  const first={url:'https://nocerinalive.it/a',title:'Nocerina, Zeman convoca Vitelli per Nardò',published_at:'2026-12-10',videoId:null};
  const second={...first,url:'https://www.forzanocerina.it/b',title:'Nardo – Nocerina, Vitelli tra i convocati di Zeman'};
  const map=doubleVoices([first,second]);
  assert.equal(map.get(first.url),second);assert.equal(map.get(second.url),first);
  for(const different of [{...second,published_at:'2026-12-13'},{...second,videoId:'video'},{...second,title:'Nocerina, la partita di Nardò'},{...second,url:'https://www.nocerinalive.it/b'}])
    assert.equal(doubleVoices([first,different]).size,0);
});

test('Supabase media pages read the archive beyond 60 items with stable ordering and server filters',async()=>{
  const {load,client}=await setup({device:false});
  const records=Array.from({length:73},(_,i)=>({...offline.articles[0],url:'https://www.nocerinalive.it/story-'+i+'/'}));
  const queries=[];
  const mock=createClient('https://test.invalid','public-test-key',{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch:async input=>{
      const url=new URL(input);
      assert.equal(url.pathname,'/rest/v1/news_videos');
      const params=url.searchParams;
      queries.push(params);
      if(params.has('source'))return Response.json([offline.articles.find(a=>a.source==='NocerinaLive')]);
      const offset=Number(params.get('offset'));
      return Response.json(records.slice(offset,offset+Number(params.get('limit'))));
    }},
  });
  client.from=mock.from.bind(mock);
  const {mediaPage}= (await load('@/services/club')).namespace;
  const signal=new AbortController().signal;
  const collected=[];
  for(let i=0;i<5;i++){
    const page=await mediaPage('all',collected.length,signal);
    if(!collected.length)assert.equal(page.extra[0].source,'NocerinaLive');
    collected.push(...page.entries);
    if(!page.more)break;
  }
  assert.equal(collected.length,73);
  assert.equal(new Set(collected.map(x=>x.url)).size,73);
  assert.equal(queries[0].get('order'),'published_at.desc,url.asc');
  assert.equal(queries[0].has('published_at'),false);
  await mediaPage('video',0,signal,'ForzaNocerina');
  assert.match(queries.at(-1).get('source'),/ForzaNocerina.*YouTube.*ForzaNocerina/);
  assert.match(queries.at(-1).get('url'),/^ilike\..*youtube/);
  await mediaPage('news',0,signal,'NocerinaLive');
  assert.match(queries.at(-1).get('source'),/NocerinaLive.*YouTube.*Nocerina Live/);
  assert.match(queries.at(-1).get('url'),/^not\.ilike\..*youtube/);
});

test('Pull refresh wins against late responses, preserves data on error and cancels on blur',async()=>{
  const {load}=await setup({device:false});
  const utils=await load('@/lib/media');
  await utils.evaluate();
  const results=[],pending=[];
  let blur;
  const hooks={
    useRef:current=>({current}),useCallback:fn=>fn,useMemo:fn=>fn(),
    useState:value=>[value,next=>{if(next?.entries)results.push(next)}],
    useEffect:fn=>fn(),
  };
  const fixtures={
    'react':hooks,
    'expo-router':{useFocusEffect:fn=>{blur=fn()}},
    '@/components/Stadium':{useClub:()=>({data:{date:offline.date},shows:[]})},
    '@/constants/offline.json':{default:offline},
    '@/lib/media':{prepareMedia:utils.namespace.prepareMedia},
    '@/lib/supabase':{supabase:{}},
    '@/services/club':{mediaPage:(filter,offset,signal)=>new Promise((resolve,reject)=>{
      pending.push({filter,offset,signal,resolve,reject});
    })},
  };
  const context=vm.createContext({AbortController,setTimeout,clearTimeout});
  const mod=new vm.SourceTextModule(stripTypeScriptTypes(read('components/media/useMediaFeed.ts')),{context});
  await mod.link(name=>new vm.SyntheticModule(Object.keys(fixtures[name]),function(){
    for (const [key,value] of Object.entries(fixtures[name])) this.setExport(key,value);
  },{context}));
  await mod.evaluate();
  const {request}=mod.namespace.useMediaFeed('all');
  assert.equal(pending.length,1);
  const fresh=request('pull');
  assert.equal(pending[0].signal.aborted,true);
  pending[1].resolve({entries:[offline.articles[0]],more:true});
  await fresh;
  pending[0].resolve({entries:[offline.articles[1]],more:false});
  await flush();
  assert.equal(results.length,1);
  assert.equal(results[0].entries[0].url,offline.articles[0].url);
  const more=request('next');
  assert.equal(pending[2].offset,1);
  pending[2].resolve({entries:[offline.articles[1]],more:false});
  await more;
  const failure=request('pull');
  pending[3].reject(new Error('offline'));
  await failure;
  assert.equal(results.at(-1).stale,true);
  assert.equal(results.at(-1).entries.length,2);
  const last=request('pull');
  blur();
  assert.equal(pending[4].signal.aborted,true);
  pending[4].resolve({entries:[],more:false});
  await last;
  assert.equal(results.at(-1).entries.length,2);
});

test('No network with missing, malformed or privileged configuration',async()=>{
  for(const options of [{url:''},{url:'http://test.invalid'},{url:'https://bad host'},{key:''},
    {key:'invalid'},{key:'sb_secret_private'},{key:jwt('service_role')}]) {
    const result = await setup(options);
    assert.equal(result.client,null);
    assert.deepEqual(result.calls,[]);
  }
});
test('Android channel, permission and one authenticated register_device RPC',async()=>{
  const {calls,writes,handlers,alerts} = await setup({permission:'undetermined'});
  assert.equal(alerts.getAlertStatus(),'invite');
  assert.deepEqual(calls,['gol','partita','bar','studio']);
  await alerts.changeAlerts();
  assert.equal(alerts.getAlertStatus(),'on');
  assert.deepEqual(calls,['gol','partita','bar','studio','gol','partita','bar','studio','permission','token','register_device']);
  assert.deepEqual(writes,[['ExpoPushToken[initialToken]','android']]);
  handlers.state('active');
  await flush();
  assert.equal(writes.length,1);
  handlers.rotate({data:'updatedToken'});
  await flush();
  assert.deepEqual(writes[1],['ExpoPushToken[updatedToken]','android']);
  handlers.cleanup();
  assert.deepEqual(Object.keys(handlers),['cleanup']);
});
test('Skipping the invite never requests permission and the bell can enable it later',async()=>{
  const {handlers,alerts,calls}=await setup({permission:'undetermined'});
  alerts.declineForNow();
  handlers.state('active');
  await flush();
  assert.equal(alerts.getAlertStatus(),'later');
  assert.equal(calls.includes('permission'),false);
  const reopened=await setup({permission:'undetermined',seen:true});
  assert.equal(reopened.alerts.getAlertStatus(),'invite');
  assert.equal(reopened.alerts.getInvitation(),'permission');
  await reopened.alerts.changeAlerts();
  assert.equal(reopened.alerts.getAlertStatus(),'on');
  assert.equal(reopened.writes.length,1);
});
test('Non ora lasts until a new foreground session, even on an installation marked seen',async()=>{
  const {alerts,handlers,calls}=await setup({permission:'undetermined',seen:true});
  assert.equal(alerts.getInvitation(),'permission');
  alerts.declineForNow();handlers.state('active');await flush();
  assert.equal(alerts.getInvitation(),null);
  handlers.state('background');handlers.state('active');await flush();
  assert.equal(alerts.getInvitation(),'permission');
  assert.ok(!calls.includes('permission'));
  await alerts.changeAlerts();
  handlers.state('background');handlers.state('active');await flush();
  assert.equal(alerts.getInvitation(),null);
  assert.equal(calls.filter(v=>v==='permission').length,1);
});
test('Android denial can be requested again only on tap and never loops after a refusal',async()=>{
  const {alerts,handlers,calls,writes}=await setup({permission:'denied',answer:'denied'});
  assert.equal(alerts.getInvitation(),'permission');
  assert.ok(!calls.includes('permission'));
  await alerts.changeAlerts();handlers.state('active');await flush();
  assert.equal(alerts.getInvitation(),null);
  assert.equal(calls.filter(v=>v==='permission').length,1);
  assert.equal(writes.length,0);
});
test('Blocked Android requests direct to notification settings and recheck on return',async()=>{
  for(const options of [{canAskAgain:false},{version:31}]){
    const {alerts,calls,handlers,push,writes}=await setup({permission:'denied',...options});
    assert.equal(alerts.getInvitation(),'settings');
    await alerts.openNotificationSettings();alerts.declineForNow();
    assert.ok(calls.includes('android.settings.APP_NOTIFICATION_SETTINGS it.molossolive.app'));
    handlers.state('background');handlers.state('active');await flush();
    assert.equal(alerts.getInvitation(),null);
    assert.equal(writes.length,0);
    handlers.state('background');push.grantInSettings();handlers.state('active');await flush();
    assert.equal(alerts.getAlertStatus(),'on');
    assert.equal(alerts.getInvitation(),null);
    assert.equal(writes.length,1);
    assert.ok(!calls.includes('permission'));
  }
});
test('All topics off allows explicit reactivation without another OS dialog. Chat alone is sufficient',async()=>{
  const {alerts,calls}=await setup({initialTopics:[]});
  assert.equal(alerts.getInvitation(),'goals');
  await alerts.changeAlerts();
  assert.equal(alerts.getAlertStatus(),'on');
  assert.equal(alerts.getInvitation(),null);
  assert.ok(!calls.includes('permission'));
  const chat=await setup({initialTopics:['chat']});
  assert.equal(chat.alerts.getInvitation(),null);
  const resumed=await setup({permission:'undetermined',initialTopics:['chat']});
  await resumed.alerts.changeAlerts();
  assert.deepEqual((await resumed.client.rpc('notification_topics',{})).data,['chat']);
});
test('Publishable key and existing iOS permission',async()=>{
  const {calls,writes} = await setup({key:'sb_publishable_abcdefghijklmnop',platform:'ios',permission:'granted'});
  assert.deepEqual(calls,['token','register_device']);
  assert.equal(writes[0][1],'ios');
});
test('No registration without consent, EAS project or supported device',async()=>{
  for(const options of [{permission:'denied'},{projectId:''},{device:false},{platform:'web'}]) {
    const result = await setup(options);
    assert.equal(result.writes.length,0);
    assert.equal(result.calls.includes('permission'),false);
    assert.equal(result.calls.includes('token'),false);
  }
});
test('A valid cold start alert bypasses the intro exactly once for match and Bar',async()=>{
 for(const data of [{matchId:'d-2026-16'},{kind:'chat'},{matchId:'../wrong'}]){
  let opens=0;
  const response={notification:{request:{identifier:'launch',content:{data}}}};
  const {handlers,routes}=await setup({response,onOpen:()=>opens++});
  handlers.tap(response);
  const target=data.kind?'/chat':data.matchId;
  assert.equal(opens,target==='../wrong'?0:1);
  assert.deepEqual(routes,opens?[target]:[]);
 }
});
test('Moderation taps allow only known sections and open once',async()=>{
 const {routes,handlers}=await setup({});
 for(const section of ['../malformed','reports','reports'])
   handlers.tap({notification:{request:{identifier:'same',content:{data:{kind:'moderation',section}}}}});
 assert.equal(routes.length,1);
 assert.equal(routes[0].pathname,'/amministratore');
 assert.equal(routes[0].params.section,'reports');
});
test('Studio notification opens the exact Media video once and rejects invalid links',async()=>{
 const {routes,handlers}=await setup({});
 for(const videoId of ['../malformed','abcdefghij1','abcdefghij1'])
   handlers.tap({notification:{request:{identifier:'same',content:{data:{kind:'studio',videoId}}}}});
 assert.equal(routes.length,1);
 assert.equal(routes[0].pathname,'/media');
 assert.equal(routes[0].params.videoId,'abcdefghij1');
});
test('Studio shows expire, deduplicate and yield to both match radios',()=>{
 const now=Date.now(), date=new Date(now).toISOString();
 const item={studio_checked_at:date,source:'YouTube · ForzaNocerina',title:'Salotto',kind:'video',published_at:date,url:'https://www.youtube.com/watch?v=abcdefghij1'};
 const items=[item,item,{...item,source:'YouTube · Nocerina Live',url:item.url.replace('1','2')}];
 assert.equal(studioShows(items,[],now).length,2);
 assert.equal(studioShows(items,[],now+360000).length,0);
 const game={status:'scheduled',kickoff:date};
 assert.equal(studioShows(items,[game],now).length,0);
 assert.equal(radioStations(items,now,game).length,0);
 assert.equal(studioShows([{...item,is_live:true}],[],now).length,0);
});
test('Retry after failed RPC and route only one valid tap',async()=>{
  const {handlers,writes,routes} = await setup({failOnce:true});
  assert.equal(writes.length,0);
  handlers.state('active');
  await flush();
  assert.equal(writes.length,1);
  for(const matchId of ['../test','d-2026-7','d-2026-7']) {
    handlers.tap({notification:{request:{identifier:'same',content:{data:{matchId}}}}});
  }
  assert.deepEqual(routes,['d-2026-7']);
});
test('Google recovery registers an unchanged Expo token again, without prompting or losing categories',async()=>{
  const {handlers,alerts,calls,writes}=await setup({initialTopics:['goal','chat']});
  const signedIn={user:{id:'google',is_anonymous:false}};
  handlers.auth('SIGNED_IN',signedIn);
  assert.equal(alerts.getAlertStatus(),'busy');
  assert.equal(alerts.getTopics(),undefined);
  await flush();
  assert.equal(writes.length,2);
  assert.deepEqual(writes[1],writes[0]);
  assert.deepEqual([...alerts.getTopics()],['goal','chat']);
  handlers.auth('TOKEN_REFRESHED',signedIn);handlers.auth('SIGNED_IN',signedIn);
  await flush();
  assert.equal(writes.length,2);
  assert.ok(!calls.includes('permission'));
  await alerts.saveTopics(['red','chat','start']);
  assert.deepEqual([...alerts.getTopics()],['red','chat','start']);
});
test('Stale guest registration cannot hide a successful Google recovery',async()=>{
  const {handlers,alerts,client}=await setup();
  const rpc=client.rpc;
  let release;
  client.rpc=(name,args)=>name==='register_device'?new Promise(resolve=>{release=resolve}):rpc(name,args);
  handlers.rotate({data:'inFlightToken'});
  await flush();
  handlers.auth('SIGNED_IN',{user:{id:'google',is_anonymous:false}});
  client.rpc=rpc;release({error:{message:'failure'}});
  await flush();
  assert.equal(alerts.getAlertStatus(),'on');
  assert.deepEqual([...alerts.getTopics()],['goal']);
});
test('Another linked account shows an actionable error and retry restores choices',async()=>{
  const {handlers,alerts,client}=await setup();
  const rpc=client.rpc;
  client.rpc=async()=>({error:{message:'device_already_linked'}});
  handlers.rotate({data:'blockedToken'});await flush();
  assert.equal(alerts.getAlertStatus(),'error');
  assert.match(alerts.getAlertProblem(),/Recupera la tessera/);
  client.rpc=rpc;await alerts.changeAlerts();
  assert.equal(alerts.getAlertStatus(),'on');
  assert.equal(alerts.getAlertProblem(),'');
});
test('Session loss clears the previous profile and a fresh sign-in restores settings',async()=>{
  const {handlers,alerts,writes}=await setup({initialTopics:['red','chat']});
  handlers.auth('SIGNED_OUT',null);
  assert.equal(alerts.getTopics(),undefined);
  assert.equal(alerts.getAlertStatus(),'error');
  handlers.auth('SIGNED_IN',{user:{id:'recovered',is_anonymous:false}});
  await flush();
  assert.equal(writes.length,2);
  assert.deepEqual([...alerts.getTopics()],['red','chat']);
});
test('Missing device registration can be repaired from settings',async()=>{
  const {alerts,client,writes}=await setup();
  const rpc=client.rpc;
  client.rpc=async()=>({data:null,error:null});
  await assert.rejects(alerts.saveTopics(['red']),/device_missing/);
  assert.equal(alerts.getAlertStatus(),'error');
  client.rpc=rpc;await alerts.changeAlerts();
  assert.equal(writes.length,2);
  assert.equal(alerts.getAlertStatus(),'on');
});
test('Bell respects the server preference through token rotation',async()=>{
  const {alerts,handlers}=await setup();
  assert.equal(alerts.getAlertStatus(),'on');
  await alerts.changeAlerts();
  assert.equal(alerts.getAlertStatus(),'off');
  handlers.rotate({data:'updatedToken'});
  await flush();
  assert.equal(alerts.getAlertStatus(),'off');
  await alerts.changeAlerts();
  assert.equal(alerts.getAlertStatus(),'on');
});
test('Five tab routes and separate match detail',()=>{
  const files = readdirSync(new URL('../app/(tabs)/',import.meta.url));
  assert.deepEqual(files.sort(),['_layout.tsx','bar.tsx','curva.tsx','index.tsx','media.tsx','museo.tsx']);
  const layout = read('app/(tabs)/_layout.tsx');
  assert.match(read('app/pagelle.tsx'),/RatingBoard/);
  assert.match(layout,/router.push\('\/chat'\)/);
  assert.match(read('app/_layout.tsx'),/Stack.Screen name="partita"/);
  assert.deepEqual([...layout.matchAll(/title: '([^']+)', Icon:/g)].map(m=>m[1]),['Live','Media','Bar','Curva','Arena']);
});

test('Arena coordinates, misses, keeper, duels and album',()=>{
  assert.deepEqual(aimAt(.5,field.line),{x:0,y:0});
  assert.deepEqual(aimAt(.918,field.bar),{x:100,y:100});
  const saved=practiceShot(aimAt(.5,.5),.5);
  const goal=practiceShot(aimAt(.82,.5),.5);
  assert.equal(saved.outcome,'save');
  assert.equal(goal.outcome,'goal');
  assert.equal(practiceShot(aimAt(.96,.54),.9).outcome,'out');
  assert.equal(practiceShot(aimAt(.5,.3),.2).outcome,'out');
  const five=[saved,goal,goal,saved,goal];
  assert.equal(tally(five),3);
  assert.equal(duelResult(five,2,4),'In corso');
  assert.equal(duelResult(five,2,5),'Hai vinto');
  assert.equal(duelResult(five,3,5),'Pareggio');
  assert.equal(duelResult(five,4,5),'Hai perso');
  assert.equal(cards.length,24);
  assert.equal(rarity(21),'Leggendaria');
  const album=albumCounts({1:2,2:1,23:3});
  assert.equal(album.owned,3);
  assert.equal(album.missing.length,21);
  assert.deepEqual(album.doubles,[1,23]);
});
test('Every completed fixture has a unique starting eleven and only named substitutes',()=>{
  const reports=JSON.parse(read('constants/lineups.json'));
  for(const game of finishedGames(offline.matches)){
    const sheet=resolveLineup(reports[game.id],seasonRoster(game,offline.players));
    assert.ok(sheet,game.id);
    assert.equal(sheet.rows.flat().length,11);
    assert.equal(sheet.rows[0][0].role,'Portiere');
    assert.equal(new Set(sheet.participants.map(p=>p.id)).size,11+sheet.subs.length);
  }
  const last=resolveLineup(reports['d-2026-16'],offline.players);
  assert.deepEqual(last.rows.map(r=>r.length),[1,4,3,3]);
  assert.deepEqual(last.subs.map(s=>surname(s.player.name)),['Petrucci','Stefanelli','Diop','Casari','Maspero']);
  assert.equal(surname(last.rows[0][0].name),'De Lorenzo');
  assert.equal(last.participants.some(p=>surname(p.name)==='Magalotti'),false);
});
test('Reject predictions, benches, duplicate players, wrong matches and ambiguous surnames',()=>{
  const game=offline.matches.find(g=>g.id==='d-2026-16');
  const post={date:'2026-12-13',link:'https://calciowebpuglia.it/2026/12/13/668297',
    content:{rendered:'<p>Nardò 0-2 Nocerina</p><p>NOCERINA (4-3-3): De Lorenzo; Russo, Brunetti, Sparandeo, Cecchi (1&#8217; st Petrucci); Romano, Scafetta, Di Nolfo (19’ s.t. Stefanelli); Edera, Vitelli, Renelus. A disposizione: Magalotti.</p>'}};
  const official={...post,link:post.link+'/formazioni-ufficiali',content:{rendered:post.content.rendered.replace(/\([^)]*\)/g,'')}};
  for(const status of ['live','scheduled']){
    assert.equal(readReport(post,{...game,status},offline.players),undefined);
    assert.equal(resolveLineup(readReport(official,{...game,status},offline.players),offline.players).participants.length,11);
  }
  const report=readReport(post,game,offline.players);
  assert.deepEqual(report.subs.map(p=>p.minute),[46,64]);
  const group=resolveLineup(report,offline.players);
  assert.equal(group.participants.length,13);
  assert.equal(readReport({...post,link:post.link+'/probabili-formazioni'},game,offline.players),undefined);
  assert.equal(readReport(post,{...game,home:'Altra squadra'},offline.players),undefined);
  assert.equal(readReport({...post,date:'2026-12-12'},game,offline.players),undefined);
  assert.equal(resolveLineup(report,[...offline.players,{name:'Altro Russo'}]),undefined);
  report.rows[1][0]='Edera';
  assert.equal(resolveLineup(report,offline.players),undefined);
});
test('Chat opt-in survives a token change, suppresses the open Bar, and routes the tap',async()=>{
  const {alerts,handlers,push,routes}=await setup();
  const selected=await alerts.saveTopics(['red','chat']);
  assert.deepEqual([...selected],['red','chat']);
  handlers.rotate({data:'updatedToken'});await flush();
  assert.equal(alerts.getAlertStatus(),'on');
  const note={request:{identifier:'chat1',content:{data:{kind:'chat',messageId:'x'}}}};
  alerts.setChatFocused(true);
  assert.equal((await push.handler(note)).shouldShowBanner,false);
  alerts.setChatFocused(false);
  assert.equal((await push.handler(note)).shouldShowBanner,true);
  handlers.tap({notification:note});handlers.tap({notification:note});
  assert.deepEqual(routes,['/chat']);
  const message='abc00000-1111-4111-b000-123456789014';
  handlers.tap({notification:{request:{identifier:'chat2',content:{data:{kind:'chat',messageId:message}}}}});
  assert.equal(routes[1].pathname,'/chat');
  assert.equal(routes[1].params.message,message);
  await alerts.saveTopics([]);assert.equal(alerts.getAlertStatus(),'off');
});
test('Song proposals enforce valid audio, ask for a private path and never set approval',async()=>{
  const {client,load}=await setup({platform:'web'});
  const mod=await load('@/services/chantSubmissions');await mod.evaluate();
  const {proposeSong,approvedSongs,audioLimit}=mod.namespace;
  const bytes=new Uint8Array([0x49,0x44,0x33]).buffer;
  const audio={name:'Inno.MP3',size:3,file:{arrayBuffer:async()=>bytes}};
  const path='fedcba98-0000-0000-0000-000000000000.mp3';
  const actions=[];
  client.rpc=async(name,args)=>{actions.push(name);assert.equal(args.p_title,'Inno');
    assert.equal(args.p_extension,'mp3');assert.equal(args.stato,undefined);return {data:path}};
  client.storage={from:bucket=>({upload:async(file,data,config)=>{
    actions.push(bucket);assert.equal(data,bytes);assert.equal(file,path);
    assert.equal(config.contentType,'audio/mpeg');assert.equal(config.upsert,false);return {error:null};
  }})};
  await assert.rejects(proposeSong({...audio,name:'bad.exe'},'Inno',''));
  await assert.rejects(proposeSong({...audio,size:audioLimit+1},'Inno',''));
  await proposeSong(audio,' Inno ','Curva');
  assert.deepEqual(actions,['reserve_chant','cori']);
  client.from=()=>({select:()=>({eq:(name,value)=>{assert.equal(name,'stato');assert.equal(value,'approvato');
    return {order:async()=>({data:[{file:path,titolo:'Inno',contesto:'Curva'}]})}}})});
  const [song]=await approvedSongs();
  assert.equal(song.item.file,path);assert.equal(song.item.source,null);
});

test('Regia Live prioritizes the pinned clock, added time and interval over delayed reports',()=>{
  const at='2026-12-20T13:30:00Z',now=Date.parse(at);
  const game={status:'live',kickoff:at,commentary:{status:'live',phase:'break'}};
  const clock=(phase,seconds,added)=>matchClock({...game,desk:{clock:{phase,at,seconds,added}}},now+12000);
  assert.equal(clock('first',0),'1° tempo\n00:12');
  assert.equal(clock('first',2698,3),'Recupero +3′\n45+00:10');
  assert.equal(clock('break',0),'Intervallo');
  assert.equal(clock('second',2700),'2° tempo\n45:12');
  assert.equal(clock('second',5400,5),'Recupero +5′\n90+00:12');
  assert.equal(matchClock(game,now),'Intervallo');
});
test('Match video respects game, source, freshness and radio slots',()=>{
 const kickoff='2026-12-20T13:30:00Z',now=Date.parse(kickoff);
 const game={kickoff,status:'live',home:'Nocerina',away:'Test'};
 const feed={url:'https://www.youtube.com/watch?v=RtPAo0SSz9Q',title:'Diretta video Nocerina - Test',source:'YouTube · ForzaNocerina',
  published_at:kickoff,live_checked_at:kickoff,is_live:true};
 assert.equal(matchVideo([feed],now,game)?.url,feed.url);
 assert.deepEqual(radioStations([feed],now,game),[]);
 assert.equal(matchVideo([feed],now,{...game,away:'Diversa'}),undefined);
 assert.equal(matchVideo([feed],now+370000,game),undefined);
 assert.equal(matchVideo([feed],now,{...game,status:'finished'}),undefined);
 assert.equal(matchVideo([feed],now,{...game,desk:{ForzaNocerina:'off'}}),undefined);
 assert.equal(matchVideo([{...feed,title:'Radiocronaca Nocerina - Test'}],now,game),undefined);
});
test('Regia Live allows a verified YouTube ID for each station only within matchday',()=>{
  const kickoff='2026-12-20T13:30:00Z',now=Date.parse(kickoff);
  const game={kickoff,status:'live',home:'Nocerina',away:'Test',desk:{NocerinaLive:'abcdefghijk',ForzaNocerina:'abc12345678'}};
  const feed={url:'https://www.youtube.com/watch?v=RtPAo0SSz9Q',title:'Diretta Studio Stadio',source:'YouTube · Nocerina Live',
    published_at:kickoff,live_checked_at:kickoff,is_live:true};
  assert.deepEqual(radioStations([],now,game).map(v=>v.id),['abcdefghijk','abc12345678']);
  assert.deepEqual(radioStations([feed],now,{...game,desk:{NocerinaLive:'off'}}),[]);
  assert.deepEqual(radioStations([],now,{...game,status:'finished'}),[]);
  assert.deepEqual(radioStations([],now-91*60000,game),[]);
  assert.deepEqual(radioStations([],now+4*3600000,game),[]);
});

test('Stack destinations preserve Menu and closing Menu returns to the previous tab',()=>{
 const source=readFileSync(new URL('../app/menu.tsx',import.meta.url),'utf8');
 for(const path of ['/profilo','/regia','/impostazioni','/pagelle','/gazzetta']){
   assert.ok(source.includes("router.push('"+path+"'")||source.includes("router.push({pathname:'"+path+"'"));
 }
 assert.equal(source.match(/router\.replace\(/g)?.length,1);
 assert.ok(source.includes("router.canGoBack()?router.back():router.replace('/')"));
});
