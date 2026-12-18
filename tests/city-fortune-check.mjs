// Preview only. In-memory data and one simulated account. Run from the repository root with @electric-sql/pglite installed.
import {PGlite} from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const db=new PGlite()
try {
await db.exec("create role anon; create role authenticated; create schema doodly; grant usage on schema doodly to anon,authenticated;")
await db.exec(`
 create schema auth;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('demo.uid',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;
 create table doodly.account_wallets(user_id uuid,wallet_hash text);
 create table doodly.wallets(hash text,display_name text,avatar int);
 insert into doodly.account_wallets values('00000000-0000-0000-0000-000000000001','one');
 insert into doodly.wallets values('one','Doodly Demo',5);
`)
await db.exec(fs.readFileSync('supabase/migrations/20261217090000_city40.sql','utf8'))
await db.exec(fs.readFileSync('supabase/migrations/20261217120000_city_market.sql','utf8'))
await db.exec(fs.readFileSync('supabase/migrations/20261217120001_city_hotels_chat.sql','utf8'))
await db.exec(fs.readFileSync('supabase/migrations/20261217120002_city_fortune.sql','utf8'))
await db.exec(fs.readFileSync('supabase/migrations/20261217120003_city_room_settings.sql','utf8'))
await db.exec(`alter table doodly.wallets add xp bigint default 0,add coins integer default 100;
create table doodly.party_friend_codes(uid uuid,code uuid);
create table doodly.party_friends_links(sender uuid,receiver uuid,accepted boolean);`)
await db.exec(fs.readFileSync('supabase/migrations/20261218090749_city_tour.sql','utf8'))

// Fixtures exist only in this isolated, in-memory PostgreSQL instance.
let code='',revision;
async function act(op,args={},seat=0){
  const result=(await db.query('select public.doodly_city40_action($1,$2,$3,$4) as data',
    [op,code,String(seat+1).repeat(64),{...args,revision}])).rows[0].data;
  code=result.code??code; revision=result.revision??revision; return result.state;
}
await act('create',{name:'Alice',city:'sg',limit:20});
await act('join',{name:'Bob'},1);
const start=await act('start');
async function fixture(pos,fields={},phase='roll',doubles=0){
  const s=structuredClone(start);
  Object.assign(s.players[0],fields,{pos});
  Object.assign(s,{phase,doubles,lots:{1:{owner:0,district:0,shops:2},3:{owner:0,district:8,shops:0}}});
  await db.query('update doodly.city40_rooms set state=$1 where code=$2',[s,code]);
}
const seeds={};
for(let i=0;i<200;i++){
  const seed=i/200;
  await db.query('select setseed($1)',[seed]);
  const {a,b}=(await db.query('select random() a,random() b')).rows[0];
  seeds[Math.floor(a*10)]=seed;
  if(Math.floor(a*6)===Math.floor(b*6))seeds.double=seed;
  if(Math.floor(a*6)+Math.floor(b*6)===5)seeds.miss=seed;
}
async function seed(key){await db.query('select setseed($1)',[seeds[key]]);}
const amounts=[160,-100,100,-60,0,0,0,200,110,50,120,-80,100,-120,-40,0,0,-50,115,200];
for(let i=0;i<20;i++){
  const pos=i<10?5:17;
  await fixture(pos,{},'draw');await seed(i%10);
  const s=await act('draw');
  assert.equal(s.cards[0].kind,i);
  assert.equal(s.cards[0].pos,pos);
  assert.equal(s.players[0].cash,1500+amounts[i]);
  assert.equal(s.players[0].pos,i===4?10:i===7?0:pos);
  assert.equal(s.players[0].pardons||0,[5,15].includes(i)?1:0);
  assert.equal(s.players[0].tickets,i===6?4:[9,16].includes(i)?3:2);
  assert.equal(s.players[1].cash,i===17?1550:1500);
  await assert.rejects(act('draw'));
}
await fixture(29);
let s=await act('travel',{steps:1});
assert.equal(s.players[0].jail,3);
assert.equal(s.players[0].pos,10);
await fixture(10,{jail:3});
await assert.rejects(act('travel',{steps:1}));
await assert.rejects(act('pardon'));
await assert.rejects(act('bail',{},1));
assert.equal((await act('bail')).players[0].cash,1450);
await assert.rejects(act('bail'));
await fixture(10,{jail:3,pardons:1});
s=await act('pardon');assert.equal(s.players[0].jail+s.players[0].pardons,0);
await fixture(10,{jail:3});await seed('double');
s=await act('roll');assert.equal(s.doubles,0);assert.equal(s.players[0].pos,10+s.die*2);
await fixture(32,{},'roll',2);await seed('double');
s=await act('roll');assert.equal(s.players[0].jail,3);assert.equal(s.players[0].cash,1500);
for(let jail=3;jail>0;jail--){
  await fixture(10,{jail});await seed('miss');s=await act('roll');
  assert.equal(s.players[0].jail,jail-1);
  assert.equal(s.players[0].pos,jail===1?17:10);
  assert.equal(s.players[0].cash,jail===1?1450:1500);
}
console.log('Postgres: 20 cards, jail, three rolls, bail, pardon and turn permissions passed');

await fixture(1,{},'offer');
await assert.rejects(act('buy'));
await fixture(2,{cash:99},'offer');
s=await act('decline');
assert.equal(s.turn,1);assert.equal(s.lots[2],undefined);
await fixture(2,{cash:100},'offer');
await assert.rejects(act('decline'));
await fixture(1);
async function lots(levels){
  const titles=Object.fromEntries([1,2,4].map((key,i)=>[key,{owner:0,district:0,shops:levels[i]}]));
  await db.query("update doodly.city40_rooms set state=jsonb_set(state,'{lots}',$1::jsonb) where code=$2",[titles,code]);
}
await lots([0,0,0]);
for(let i=1;i<=5;i++){
  s=await act('build',{lot:1});
  assert.equal(s.lots[1].shops,i);
  await assert.rejects(act('build',{lot:1}));
  if(i<5){await act('build',{lot:2});await act('build',{lot:4});}
}
assert.equal(s.players[0].cash,850);
await db.query("update doodly.city40_rooms set state=jsonb_set(state,'{turn}','1') where code=$1",[code]);
const paid=await act('travel',{steps:1},1);
assert.equal(paid.players[1].cash,1180);
assert.equal(paid.players[0].cash,1170);
await act('next',{},1);

s=await act('sell',{lot:1});
assert.equal(s.players[0].cash,1195);
await fixture(1,{cash:0});
await lots([5,4,4]);
s=await act('travel',{steps:6});
assert.equal(s.lots[1].shops,1);
assert.equal(s.players[0].cash,0);
await fixture(10,{cash:0,jail:1});
await db.query("update doodly.city40_rooms set state=jsonb_set(state,'{lots}','{}') where code=$1",[code]);
await seed('miss');s=await act('roll');
assert.equal(s.phase,'over');
await db.query("update doodly.city40_rooms set changed_at=now()-interval '10 seconds' where code=$1",[code]);
s=await act('sync');
assert.equal(s.phase,'lobby');
assert.equal(s.players.length,2);
assert.ok(s.players.every(p=>!p.out&&p.cash===1500&&p.pos===0));
assert.deepEqual(s.lots,{});
await act('start');
await act('leave',{},0);
s=await act('rematch',{},1);
assert.equal(s.players.length,1);
assert.equal(s.players[0].name,'Bob');
await act('join',{name:'Alice'},0);
s=await act('start',{},1);assert.equal(s.phase,'roll');
console.log('Verified skip, complete sets, even builds, hotel, emergency sales, automatic rematch and host transfer');

// Settings, timeouts and AI use the real production function under an in-memory row lock.
const prefs={name:'Host',city:'sg',limit:7,seconds:15,initialCash:2300};
await assert.rejects(act('create',{...prefs,seconds:14}));
await assert.rejects(act('create',{...prefs,limit:101}));
await assert.rejects(act('create',{...prefs,initialCash:99}));
s=await act('create',prefs);
await act('add_bot');
s=await act('join',{name:'Guest'},1);
assert.equal(s.players[2].cash,2300);
await assert.rejects(act('configure',prefs,1));
await assert.rejects(act('add_bot',{},1));
await assert.rejects(act('remove_bot',{seat:2}));
s=await act('add_bot');
assert.equal(s.players.length,4);
await assert.rejects(act('add_bot'));
await act('remove_bot',{seat:3});
s=await act('configure',{limit:6,seconds:20,initialCash:2700});
assert.ok(s.players.every(p=>p.cash===2700));
s=await act('start');
await assert.rejects(act('add_bot'));
await assert.rejects(act('configure',prefs));
const deadline=s.deadline;
s=await act('travel',{steps:1});
assert.equal(s.deadline,deadline);
s=await act('auction');
assert.ok(s.remaining>0 && s.remaining<=20000);
s=await act('pass');
assert.equal(s.market.actor,1);
async function ageBot(){
  await db.query("update doodly.city40_rooms set changed_at=now()-interval '2 seconds' where code=$1",[code]);
}
async function expire(){
  await db.query("update doodly.city40_rooms set state=jsonb_set(state,'{deadline}','1') where code=$1",[code]);
}
await ageBot();
const prev=revision;
s=await act('sync',{},1);
assert.equal(s.market.actor,2);
assert.equal(s.market.leader,1);
assert.equal(s.market.high,30);
const after=revision;
await act('sync',{revision:prev});
assert.equal(revision,after);
await expire();
s=await act('sync');
assert.equal(s.phase,'end');
assert.equal(s.lots[1].owner,1);
assert.ok(s.deadline>1&&!s.remaining);
s=await act('propose',{actor:1,take:1,give:null,cash:100});
await ageBot();s=await act('sync');
assert.equal(s.lots[1].owner,0);
assert.equal(s.phase,'end');
s=await act('propose',{actor:2,take:null,give:1,cash:-100});
await expire();s=await act('sync');
assert.equal(s.phase,'end');
assert.equal(s.lots[1].owner,0);
await expire();s=await act('sync',{},1);
assert.equal(s.turn,1);
const timeoutRev=revision;
await act('sync',{revision:timeoutRev-1});
assert.equal(revision,timeoutRev);
await ageBot();s=await act('sync');
assert.equal(s.motion.seat,1);
await act('leave');
await expire();
s=await act('sync',{},1);
if(s.phase!=='over'){
  await db.query("update doodly.city40_rooms set state=jsonb_set(state,'{phase}',to_jsonb('over'::text)) where code=$1",[code]);
}
s=await act('rematch',{},1);
assert.equal(s.players[0].name,'Guest');
assert.ok(s.players[1].bot);
assert.deepEqual([s.initialCash,s.limit,s.seconds],[2700,6,20]);
await act('start',{},1);
console.log('Settings limits, host permissions, bot seats, bids, trades, roll, timeout races, rematch and host transfer verified');

// Exercise the server worker and social RPCs without any production credentials.
const uid=i=>'00000000-0000-0000-0000-00000000000'+i;
const login=async i=>db.query("select set_config('demo.uid',$1,false)",[i?uid(i):'']);
await db.exec(`insert into doodly.account_wallets values('${uid(2)}','two');
insert into doodly.wallets values('two','Binh',3);
insert into doodly.party_friend_codes values('${uid(2)}','10000000-0000-0000-0000-000000000002');
insert into doodly.party_friends_links values('${uid(1)}','${uid(2)}',true)`);
const social=async(op,args={})=>(await db.query('select public.doodly_city40_action($1,$2,$3,$4) as data',[op,code,'f'.repeat(64),args])).rows[0].data;
await login(1);
await act('create',{city:'vn',mode:'rush',tour:true,skill:'hard',limit:20});
assert.equal((await social('career')).friends[0].name,'Binh');
await social('invite',{friend:'10000000-0000-0000-0000-000000000002'});
await login(2);
assert.equal((await social('career')).invites[0].code,code);
await act('join');
await login(1);
s=await act('start');
async function put(t){
 await db.query("update doodly.city40_rooms set state=$1,changed_at=now()-interval '3 seconds' where code=$2",[t,code]);
}
s.lots={1:{owner:0,shops:0,district:0},2:{owner:0,shops:0,district:0},4:{owner:1,shops:0,district:0}};
await put(s);
await act('propose',{give:[1,2],take:[4],cash:0,actor:1});
await login(2);
await act('counter',{give:[4],take:[1,2],cash:50,actor:0});
await login(1);
s=await act('accept');
assert.equal(s.lots[1].owner,1);assert.equal(s.players[0].cash,1550);
s.players[0].cash=10;s.players[0].pos=6;
await put(s);
s=await act('travel',{steps:1});
assert.equal(s.phase,'debt');
s=await act('pledge',{lot:4});assert.equal(s.players[0].cash,50);
s=await act('liquidate');assert.equal(s.phase,'over');
assert.equal((await social('career')).earned,0);
await act('rematch');s=await act('start');
s.round=3;s.started=Date.now()-130000;s.until=Date.now()-2000;
s.players.forEach(p=>p.moves=2);s.players[0].cash=2500;
await put(s);
await db.exec('select doodly.city_tick()');
s=await act('sync');
assert.equal(s.phase,'over');
assert.equal((await social('career')).earned,40);
assert.equal((await db.query("select coins from doodly.wallets where hash='one'")).rows[0].coins,120);
await login(0);
await act('create',{name:'Andy',city:'ha',mode:'team',tour:true,skill:'hard',limit:5});
await act('add_bot');await assert.rejects(act('start'));
await act('add_bot');await act('add_bot');s=await act('start');
s=await act('support');assert.equal(s.players[2].cash,1600);
s.lots=Object.fromEntries([1,2,4].map(i=>[i,{owner:0,shops:0,district:0}]));
await put(s);
await db.query("delete from doodly.city_presence where code=$1",[code]);
await db.exec('select doodly.city_tick()');
s=await act('sync');assert.equal(s.assisted,0);assert.equal(s.lots[1].shops,1);
await put(s);
await db.exec('select doodly.city_tick()');
assert.equal((await db.query('select state from doodly.city40_rooms where code=$1',[code])).rows[0].state.phase,'roll');
console.log('City Tour worker, friend invitations, career, rewards, 2v2, debt, counteroffer and reconnection verified');
}finally{await db.close()}
