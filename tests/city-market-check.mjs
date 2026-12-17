// Run with node tests/city-preview.mjs listening locally.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
const first=randomBytes(32).toString('hex'),second=randomBytes(32).toString('hex');
let room='';
async function request(op,token,member,args={}) {
  const res=await fetch('http://127.0.0.1:3284/rest/v1/rpc/doodly_city40_action',{
    method:'POST',headers:{'Content-Type':'application/json',...(member?{Authorization:'Bearer local-demo'}:{})},
    body:JSON.stringify({op,token,room,args})
  });
  const data=await res.json();
  if(!res.ok) throw Error(data.message);
  return data;
}

let result=await request('create',first,false,{name:'Alice',city:'sg',limit:20});
room=result.code;
async function act(token,op,args={}){
  result=await request(op,token,false,{revision:result.revision,...args});
  return result.state;
}
await act(second,'join',{name:'Bob'});
await act(first,'start');
await act(first,'travel',{steps:1});
await act(first,'auction');
await assert.rejects(act(second,'bid',{bid:30}));
await assert.rejects(act(first,'bid',{bid:9999}));
await act(first,'bid',{bid:50});
await act(second,'bid',{bid:70});
let s=await act(first,'pass');
assert.equal(s.lots[1].owner,1);
assert.equal(s.players[1].cash,1430);
await act(first,'next');
await act(second,'travel',{steps:2});
await act(second,'buy');
s=await act(second,'pledge',{lot:1});
assert.equal(s.players[1].cash,1380);
const offer={actor:0,give:1,take:null,cash:-100};
await assert.rejects(act(second,'propose',offer));
await act(second,'redeem',{lot:1});
await act(second,'propose',offer);
await assert.rejects(act(second,'accept'));
s=await act(first,'accept');
assert.equal(s.players[1].cash,1425);
assert.equal(s.lots[1].owner,0);
const swap={actor:0,give:2,take:1,cash:20};
await act(second,'propose',swap);
s=await act(first,'reject');
assert.equal(s.lots[1].owner,0);
await act(second,'propose',swap);
s=await act(first,'accept');
assert.equal(s.lots[1].owner,1);
assert.equal(s.lots[2].owner,0);
assert.equal(s.players[1].cash,1405);
console.log('Verified auction, mortgage, sale, swap and invalid actions');

room='';
const seats=Array.from({length:4},()=>randomBytes(32).toString('hex'));
const [host,...others]=seats;
result=await request('create',host,false,{name:'Host',city:'hn',limit:20});
room=result.code;
for(const [i,key] of others.entries())await act(key,'join',{name:'Guest'+i});
await act(host,'start');
await act(host,'travel',{steps:1});
await act(host,'auction');
await act(host,'bid',{bid:1490});
for(const key of others) s=await act(key,'pass');
assert.equal(s.players[0].cash,10);
await act(host,'next');
for(const key of others){
  await act(key,'travel',{steps:1});
  await act(key,'next');
}
s=await act(host,'travel',{steps:6});
assert.equal(s.lots[1].pledged,true);
assert.equal(s.players[0].cash,20);
assert.equal(s.players[0].out,false);
console.log('Verified 4 seats, rent, emergency mortgage and tax');

room='';
result=await request('create',first,false,{name:'A',city:'sg',limit:20});
room=result.code;
await act(second,'join',{name:'B'});
await act(first,'start');
const rev=result.revision;
const chat=await request('chat',second,false,{text:'Hello 🏨',name:'A'});
assert.equal(chat.chat[0].name,'B');
const sync=await request('sync',first,false,{revision:rev,seq:0});
assert.ok(sync.unchanged);
assert.equal(sync.chat[0].text,'Hello 🏨');
await assert.rejects(request('chat',randomBytes(32).toString('hex'),false,{text:'outside'}));
await assert.rejects(request('chat',first,false,{text:'x'.repeat(181)}));
await act(first,'travel',{steps:1});
await act(first,'auction');
await act(first,'bid',{bid:1250});
await act(second,'pass');
await assert.rejects(act(second,'build',{lot:1}));
for(let i=1;i<=5;i++){
  s=await act(first,'build',{lot:1});
  assert.equal(s.lots[1].shops,i);
}
await assert.rejects(act(first,'build',{lot:1}));
await assert.rejects(act(first,'pledge',{lot:1}));
await act(first,'next');
s=await act(second,'travel',{steps:1});
assert.equal(s.players[1].cash,1200);
assert.equal(s.players[0].cash,300);
await act(second,'next');
s=await act(first,'sell',{lot:1});
assert.equal(s.players[0].cash,325);
assert.equal(s.lots[1].shops,4);
console.log('Hotel, rent, downgrade, chat isolation and unchanged game revision verified');
room='';
result=await request('create',first,false,{name:'A',city:'sg',limit:20});
room=result.code;
await act(second,'join',{name:'B'});
await act(first,'start');
await act(first,'travel',{steps:1});
await act(first,'auction');
await act(first,'bid',{bid:1250});
await act(second,'pass');
for(let i=1;i<=5;i++) await act(first,'build',{lot:1});
await act(first,'next');
await act(second,'travel',{steps:2});
await act(second,'buy');
await act(second,'next');
s=await act(first,'travel',{steps:6});
assert.equal(s.players[0].cash,0);
assert.equal(s.lots[1].shops,1);
assert.ok(!s.lots[1].pledged);
console.log('Emergency building sales covered tax before mortgage');
