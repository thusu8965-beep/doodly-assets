// Run with node tests/city-preview.mjs listening locally.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
const first=randomBytes(32).toString('hex'),second=randomBytes(32).toString('hex');
let room='';
async function request(op,token,member,args={}) {
  const res=await fetch('http://127.0.0.1:3308/rest/v1/rpc/doodly_city40_action',{
    method:'POST',headers:{'Content-Type':'application/json',...(member?{Authorization:'Bearer local-demo'}:{})},
    body:JSON.stringify({op,token,room,args})
  });
  const data=await res.json();
  if(!res.ok) throw Error(data.message);
  return data;
}
const created=await request('create',first,true,{name:'Alias',city:'sg',limit:20});
room=created.code;
assert.equal(created.state.players[0].name,'Doodly Demo');
assert.equal(created.state.players[0].avatar,5);
assert.equal((await request('profile',second,true)).room,room);
assert.equal((await request('sync',second,true)).me,0);
await assert.rejects(request('sync',first,false),/chưa tham gia/);
await assert.rejects(request('profile',second,false),/đăng nhập/);
const guest=await request('join',first,false,{name:'Guest',avatar:10});
assert.equal(guest.me,1);
assert.equal(guest.state.players[1].avatar,null);
await assert.rejects(request('start',first,false,{revision:guest.revision}),/chủ phòng/);
const start=await request('start',second,true,{revision:guest.revision});
await assert.rejects(request('roll',first,false,{revision:start.revision}),/lượt/);
await assert.rejects(request('travel',second,true,{revision:start.revision,steps:7}),/Vé/);
const travel=await request('travel',second,true,{revision:start.revision,steps:4});
assert.equal(travel.state.players[0].tickets,1);
assert.equal(travel.state.players[0].cash,1620);
const bought=await request('buy',second,true,{revision:travel.revision});
assert.equal(bought.state.players[0].cash,1520);
const turn=await request('next',second,true,{revision:bought.revision});
const chance=await request('travel',first,false,{revision:turn.revision,steps:5});
assert.equal(chance.state.phase,'draw');
assert.equal(chance.state.players[1].cash,1500);
await assert.rejects(request('next',first,false,{revision:chance.revision}));
await assert.rejects(request('draw',second,true,{revision:chance.revision}));
const reveal=await request('draw',first,false,{revision:chance.revision});
assert.equal(reveal.state.cards.length,1);
assert.equal(reveal.state.players[1].cash,1500+[160,-100,100,-60,0,0,0,200,50,50][reveal.state.cards[0].kind]);
await assert.rejects(request('draw',first,false,{revision:chance.revision}));
await assert.rejects(request('draw',first,false,{revision:reveal.revision}));
assert.deepEqual((await request('sync',second,true)).state.cards,reveal.state.cards);
await request('leave',first,false);
assert.equal((await request('sync',second,true)).state.phase,'over');
console.log('Verified profile, guest isolation, cross-device reconnect and turn ownership.');
