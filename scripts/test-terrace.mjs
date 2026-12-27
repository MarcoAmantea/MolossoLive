// Standalone PostgreSQL test. Install @electric-sql/pglite@0.3.15 in a scratch directory,
 // copy this script there and pass the absolute migration path as its first argument.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
const sql=async(q)=>{try{return (await db.query(q)).rows[0]}catch(e){throw Error(e.message+' '+e.where)}};
try{
await db.exec(`
create role anon; create role authenticated; create schema private; create schema auth; grant usage on schema private to authenticated;
create function auth.uid() returns uuid language sql as $$select current_setting('mock.uid')::uuid$$;
create function auth.jwt() returns jsonb language sql as $$select '{"is_anonymous":false}'::jsonb$$;
create function private.chat_identity() returns uuid language sql as $$select auth.uid()$$;
create function private.bar_admin(text,uuid,text) returns jsonb language sql as $$select jsonb_build_object('can_manage',auth.uid()::text like '%3')$$;
create function private.fan_xp(uuid) returns int language sql as $$select 400$$;
create function private.arena_name(uuid) returns text language sql as $$select $1::text$$;
create table private.tessere(player uuid primary key,nickname text);
create table private.ignored(player uuid,other uuid);
create table private.bar_bans(player uuid,until_at timestamptz);
create table private.arena_cards(player uuid,card int,copies int,primary key(player,card));
create table private.arena_offers(player uuid,want int);
create table private.arena_duels(day date,sender uuid,rival uuid,accepted bool,primary key(sender,rival,day));
create table public.matches(id text primary key,home text,away text,kickoff timestamptz,status text);
insert into public.matches values('match','N','F',now(),'live');
`);
await db.exec(readFileSync(process.argv[2]??new URL('../supabase/migrations/20261227123928_community_arena.sql',import.meta.url),'utf8'));
const id=n=>'00000000-0000-0000-0000-00000000000'+n;
const day=(await sql("select (now() at time zone 'Europe/Rome')::date::text d")).d;
await db.exec(`insert into private.arena_duels values('${day}','${id(1)}','${id(2)}',true);
insert into private.tessere values ('${id(1)}','Tifo'),('${id(2)}','Tifo2'),('${id(3)}','Admin');set role authenticated`);
async function call(n,op,args={}){
 await db.exec("set mock.uid='"+id(n)+"'");
 return (await sql("select public.terrace('"+op+"','"+JSON.stringify(args)+"') v")).v
}
const play=(n,args={})=>call(n,'duel',{target:id(n===1?2:1),day,game:1,...args});
await assert.rejects(play(3));
for(let turn=0;turn<12;turn++){
 const first=await play(1,{turn,pick:1});
 assert.equal(first.waiting,true);
 await assert.rejects(play(1,{turn,pick:0}));
 const view=await play(2);
 assert.equal(view.turn,turn);assert.equal(view.waiting,false);
 assert.equal(view.won,null);
 const next=await play(2,{turn,pick:turn===10?0:1});
 assert.equal(next.turn,turn+1);
}
assert.equal((await play(1)).won,true);
assert.equal((await call(1,'table'))[0].score,1);
await play(2,{turn:12,replay:true});
assert.equal((await play(1,{turn:12,replay:true})).game,2);
await assert.rejects(play(1,{turn:0,pick:1}));
await assert.rejects(call(1,'packs',{level:10}));
assert.deepEqual(await call(1,'packs',{level:5}),await call(1,'packs',{level:5}));
const jpg=Buffer.from('ffd8ff'+'00'.repeat(150)+'ffd9','hex').toString('base64');
const photo={id:(await call(1,'submit',{consent:true,jpg,fixture:'match'})).photos[0].id};
assert.equal(await call(2,'photo',photo),null);
await assert.rejects(call(2,'approve',photo));
await call(3,'approve',photo);
assert.equal(await call(2,'photo',photo),jpg);
assert.equal((await call(2,'heart',{...photo,like:true})).photos[0].hearts,1);
await call(2,'report',photo);
assert.equal(await call(2,'photo',photo),null);
await call(1,'withdraw',photo);
assert.equal(await call(3,'photo',photo),null);
await assert.rejects(call(1,'publish',{author:'Test',story:'Il mio ricordo'}));
assert.equal((await call(3,'publish',{author:'Test',story:'Il mio ricordo'})).stories.length,1);
await assert.rejects(call(3,'setBroadcast',{fixture:'match',url:'https://nocerina.it.example.com/bad',paid:false}));
await call(3,'setBroadcast',{fixture:'match',url:'https://www.nocerina.it/test',paid:true});
await assert.rejects(call(1,'editBroadcast',{fixture:'match'}));
assert.equal((await call(3,'editBroadcast',{fixture:'match'})).paid,true);
assert.equal((await call(1,'broadcast',{fixture:'match'})).paid,true);
console.log('PASS duel, replay, standings, rewards, photo moderation, editorial permissions and TV');
}catch(e){console.error(e.message,e.where);process.exitCode=1}finally{await db.close()}