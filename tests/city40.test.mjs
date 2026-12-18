import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

// Run the actual browser rules with rendering suspended and deterministic dice.
const source=readFileSync(new URL('../public/ty-phu.js',import.meta.url),'utf8');
function match(city='sg') {
  const ctx=vm.createContext({document:{getElementById:()=>({})}});
  const evaluate=code=>vm.runInContext(code,ctx);
  evaluate(source.slice(0,source.lastIndexOf('\nseats();')));
  evaluate(readFileSync(new URL('../public/city-market.js',import.meta.url),'utf8').split('function marketButton(')[0]);
  evaluate(readFileSync(new URL('../public/city-tour.js',import.meta.url),'utf8').split('function tourOptions(')[0]);
  evaluate(`render=()=>{};
    game={city:'${city}',tiles:makeTiles(cities.${city}),doubles:0,turn:0,round:1,limit:20,
      players:['A','B'].map(name=>({name,pos:0,cash:1500,out:false})),log:[]};
    function throwDice(a,b) {
      const queue=[a,b,1];
      Math.random=()=> (queue.shift()-.5)/6;
      roll();
      while(game.phase==='move') move();
    }`);
  return evaluate;
}
for (const city of ['sg','hn','dn','dl','ha','pq','vn']) test(city+' has 40 spaces and eight complete districts',()=>{
  const run=match(city);
  assert.equal(run('game.tiles.length'),40);
  assert.equal(run('game.tiles.filter(t=>t.group===8).length'),4);
  assert.equal(run('game.tiles.filter(t=>t.name==="Cơ hội").length'),3);
  assert.equal(run('game.tiles.filter(t=>t.name==="Khí vận").length'),3);
  for(let i=0;i<8;i++) assert.equal(run('game.tiles.filter(t=>t.group==='+i+').length'),3);
});
test('cross the start once, extra turn and third double penalty',()=>{
  const run=match();
  run('player().pos=36;throwDice(2,2)');
  assert.equal(run('player().cash'),1700);
  run('next();throwDice(3,3);next();throwDice(1,1)');
  assert.equal(run('game.turn'),0);
  assert.equal(run('player().pos'),10);
  assert.equal(run('game.doubles'),0);
  assert.equal(run('next();game.turn'),1);
});
test('jail cancels extra roll without a start bonus',()=>{
  const run=match();
  run('player().pos=22;throwDice(4,4)');
  assert.equal(run('player().pos'),10);
  assert.equal(run('player().cash'),1500);
  assert.equal(run('next();game.turn'),1);
});
test('rent, development limits and rail network',()=>{
  const run=match();
  run('player().pos=1;arrive();invest();arrive();invest()');
  assert.equal(run('game.phase'),'end');
  assert.equal(run('rent(land())'),20);
  run('game.tiles[2].owner=game.tiles[4].owner=0;arrive();invest();arrive()');
  assert.equal(run('rent(land())'),80);
  assert.equal(run('game.phase'),'end');
  assert.equal(run('assets(0)'),1700);
  run("marketAction('build',{lot:1})");
  assert.equal(run('land().shops'),1);
  run("for(let n=1;n<=4;n++){marketAction('build',{lot:2});marketAction('build',{lot:4});marketAction('build',{lot:1})}");
  assert.equal(run('rent(land())'),320);
  assert.equal(run('game.phase'),'end');
  run('for(const t of game.tiles) if(t.group===8)t.owner=0;player().pos=3;arrive()');
  assert.equal(run('rent(land())'),240);
  assert.equal(run('game.phase'),'end');
});
test('insolvency transfers available cash only, clears assets and ends match',()=>{
  const run=match();
  run('game.tiles[1].owner=1;game.tiles[8].owner=0;game.tiles[8].pledged=true;player().cash=15;player().pos=1;arrive()');
  assert.equal(run('game.players[1].cash'),1515);
  assert.equal(run('game.tiles[8].owner'),null);
  assert.equal(run('game.phase'),'over');
});

test('star sites rotate among four purchasable properties',()=>{
  for(const city of ['sg','hn']){
    const run=match(city);
    const seen=new Set();
    for(let round=1;round<=6;round++){
      run('game.round='+round);
      const stars=run('game.tiles.flatMap((t,i)=>starAt(i)&&t.price?[i]:[])');
      assert.equal(stars.length,4);
      stars.forEach(i=>seen.add(i));
    }
    assert.equal(seen.size,24);
  }
});
test('direct travel consumes one ticket and awards the star only once',()=>{
  const run=match();
  run('player().tickets=2;game.phase="roll";travel(7);travel(0)');
  assert.equal(run('player().tickets'),2);
  run('game.doubles=2;travel(4);while(game.phase==="move")move()');
  assert.equal(run('player().cash'),1620);
  assert.equal(run('game.doubles'),0);
  assert.equal(run('player().tickets'),1);
  run('invest()');
  assert.equal(run('player().cash'),1520);
  run('player().pos=19;game.phase="roll";travel(1);move()');
  assert.equal(run('player().tickets'),1);
  assert.equal(run('player().cash'),1670);
});

test('chance waits for a draw, settles once, and retains eight recent cards',()=>{
  const run=match();
  run('player().pos=5;arrive();Math.random=()=>0');
  assert.equal(run('game.phase'),'draw');
  assert.equal(run('player().cash'),1500);
  run('drawChance();drawChance()');
  assert.equal(run('player().cash'),1660);
  assert.equal(run('game.cards.length'),1);
  run('for(let i=0;i<9;i++){arrive();drawChance()}');
  assert.equal(run('game.cards.length'),8);
  assert.equal(run('game.cards[0].id'),10);
  assert.equal(run('game.cards[7].id'),3);
});
test('a negative chance card can end the game',()=>{
  const run=match();
  run('player().cash=50;player().pos=17;arrive();Math.random=()=>.11;drawChance()');
  assert.equal(run('player().out'),true);
  assert.equal(run('game.phase'),'over');
  assert.equal(run('game.cards[0].kind'),11);
});

test('mortgage blocks rent and sale until redeemed',()=>{
  const run=match();
  run("game.phase='roll';game.tiles[1].owner=0;marketAction('pledge',{lot:1})");
  assert.equal(run('rent(game.tiles[1])'),0);
  assert.equal(run('tradeOK({actor:1,give:1,take:null,cash:-50})'),false);
  run("marketAction('redeem',{lot:1})");
  assert.equal(run('player().cash'),1495);
  assert.ok(run('rent(game.tiles[1])')>0);
});
test('auction settles once and a swap requires consent',()=>{
  const run=match('hn');
  run("game.phase='offer';player().pos=1;marketAction('auction');marketAction('bid',{bid:80});marketAction('pass')");
  assert.equal(run('land().owner'),0);
  assert.equal(run('player().cash'),1420);
  run("game.tiles[2].owner=1;marketAction('propose',{actor:1,give:1,take:2,cash:20})");
  assert.equal(run('land().owner'),0);
  run("marketAction('accept');marketAction('accept')");
  assert.equal(run('land().owner'),1);
  assert.equal(run('game.tiles[2].owner'),0);
  assert.equal(run('player().cash'),1400);
});

test('sell a hotel back to four houses, then liquidate only enough for debt',()=>{
  const run=match();
  run("game.phase='end';game.tiles[1].owner=game.tiles[2].owner=game.tiles[4].owner=0;game.tiles[2].shops=game.tiles[4].shops=4;for(let i=0;i<6;i++)marketAction('build',{lot:1})");
  assert.equal(run('game.tiles[1].shops'),5);
  assert.equal(run('player().cash'),1250);
  run("marketAction('pledge',{lot:1});marketAction('sell',{lot:1})");
  assert.equal(run('player().cash'),1275);
  assert.equal(run('game.tiles[1].shops'),4);
  run('player().cash=10;pay(60,1)');
  assert.equal(run('game.tiles[1].shops'),2);
  assert.equal(run('game.players[1].cash'),1560);
  assert.equal(run('player().cash'),0);
  assert.ok(!run('game.tiles[1].pledged'));
});

test('visits are safe, prisoners cannot use tickets, bail and pardons are single-use',()=>{
  const r=match();
  r("player().pos=10;arrive()");
  assert.ok(!r('player().jail'));
  r("player().pos=30;arrive();game.phase='roll';player().tickets=2;travel(1)");
  assert.equal(r('player().tickets'),2);
  assert.equal(r("release('pardon');player().jail"),3);
  r("release('bail');release('bail')");
  assert.equal(r('player().cash'),1450);
  r("jail(player());player().pardons=1;release('pardon')");
  assert.equal(r('player().jail+player().pardons'),0);
});
test('jail doubles move once, third miss charges and moves using same dice',()=>{
  const r=match();
  r("jail(player());throwDice(1,1)");
  assert.equal(r('player().pos'),12);
  assert.equal(r('game.doubles'),0);
  r("jail(player());throwDice(1,2);throwDice(2,3)");
  assert.equal(r('player().jail'),1);
  assert.equal(r('player().pos'),10);
  r('throwDice(3,4)');
  assert.equal(r('player().pos'),17);
  assert.equal(r('player().cash'),1450);
  assert.equal(r('game.phase'),'draw');
});
test('all 20 card effects are resolved once with the original draw location',()=>{
  const amounts=[160,-100,100,-60,0,0,0,200,110,50,120,-80,100,-120,-40,0,0,-50,115,200];
  for(let i=0;i<20;i++){
    const r=match(),pos=i<10?5:17;
    r('player().tickets=2;game.tiles[1].owner=game.tiles[3].owner=0;game.tiles[1].shops=2;player().pos='+pos+';arrive();Math.random=()=>'+((i%10+.5)/10)+';drawChance();drawChance()');
    assert.equal(r('game.cards[0].kind'),i);
    assert.equal(r('game.cards[0].pos'),pos);
    assert.equal(r('player().cash'),1500+amounts[i]);
    assert.equal(r('player().pos'),i===7?0:i===4?10:pos);
    assert.equal(r('player().pardons||0'),[5,15].includes(i)?1:0);
    assert.equal(r('player().tickets'),i===6?4:[9,16].includes(i)?3:2);
    assert.equal(r('game.players[1].cash'),i===17?1550:1500);
  }
});

test('City Tour trades multiple lots, reverses counteroffer and settles cash',()=>{
  const run=match();
  run("game.phase='roll';game.tiles[1].owner=game.tiles[2].owner=0;game.tiles[4].owner=1;marketAction('propose',{give:[1,2],take:[4],actor:1,cash:0})");
  run("marketAction('counter',{give:[4],take:[1,2],actor:0,cash:50});marketAction('accept')");
  assert.equal(run('[game.tiles[1].owner,game.tiles[2].owner,game.tiles[4].owner,player().cash].join()'),'1,1,0,1550');
});
test('City Tour manual debt, rent and automatic settlement',()=>{
  const run=match();
  run('game.tour=true;player().cash=10;game.tiles[1].owner=0;game.tiles[1].shops=1;pay(75,1)');
  assert.equal(run('game.debt'),65);
  run("settleDebt('sell',1);settleDebt('pledge',1)");
  assert.equal(run('player().cash'),10);
  assert.equal(run('game.players[1].cash'),1575);
  assert.equal(run('game.phase'),'end');
  run("game.tiles[2].owner=0;pay(45,1);settleDebt('liquidate')");
  assert.equal(run('player().cash'),15);
});
test('Team support, rich prices and bot construction',()=>{
  const run=match();
  run("game.mode='team';game.players.push({...player()},{...player()});helpTeam()");
  assert.equal(run('game.players[2].cash'),1600);
  assert.equal(run('teamScore(0)'),3000);
  assert.equal(run("makeTiles(cities.dn,'rich')[1].price"),200);
  run("game.skill='hard';game.phase='roll';for(const i of [1,2,4])game.tiles[i].owner=0;localBotStep()");
  assert.equal(run("game.tiles[1].shops"),1);
});
