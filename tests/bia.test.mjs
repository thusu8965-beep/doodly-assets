import {test} from 'node:test'
import assert from 'node:assert/strict'
import {launch,rack,step,targets,resolve,plan,free} from '../public/bia/physics.mjs'

test('break: legal contact and cushion on the 9 ft rack',()=>{
 const b=rack(),s={pots:[],legal:targets(b,0).map(o=>o.n)}
 launch(b[0],.004*9,98,0,0)
 let ticks=0
 while(step(b,s))assert.ok(++ticks<3000)
 assert.equal(s.first,1)
 assert.ok(s.rail)
 assert.deepEqual(s.pots,[])
 assert.deepEqual(resolve(s,0),{foul:'',next:0,again:false})
 assert.ok(!free(b,5,2.5))
 const hit=b.find(o=>o.n&&!o.out)
 assert.ok(!free(b,hit.x,hit.y))
})
test('eight ball requires a cleared group and no scratch',()=>{
 const b=rack()
 b.filter(o=>o.n>0&&o.n<8).forEach(o=>o.out=true)
 assert.deepEqual(targets(b,1).map(o=>o.n),[8])
 const s={legal:[8],pots:[8],first:8}
 assert.equal(resolve(s,1).win,true)
 assert.equal(resolve({...s,pots:[8,0]},1).win,false)
 assert.equal(resolve({...s,legal:[1]},1).win,false)
})
test('wrong ball, scratch and missing cushion give ball in hand',()=>{
 const s={first:2,legal:[2],pots:[]}
 for(const change of [{},{first:3,rail:true},{pots:[0,2]}])assert.ok(resolve({...s,...change},1).foul)
 assert.equal(resolve({...s,rail:true},1).again,false)
 assert.equal(resolve({...s,pots:[9]},1).again,false)
})
test('machine can line up a straight shot into a side pocket',()=>{
 const b=rack().slice(0,2)
 Object.assign(b[0],{x:0,y:-1})
 Object.assign(b[1],{x:0,y:1})
 const {angle,power}=plan(b,1),s={legal:[1],pots:[]}
 launch(b[0],angle,power,0,0)
 for(let i=0;i<3000&&step(b,s);i++){}
 assert.deepEqual(s.pots,[1])
 assert.deepEqual(resolve(s,0),{foul:'',next:1,again:true})
})
import {create,settle,begin,simulate,auto,legal,seat} from '../public/bia/match.mjs'
for(const mode of ['8','9','10','carom']){
 test(mode+' complete game, deterministic replay and legal targets',()=>{
  let state=create(mode)
  assert.equal(state.balls.length,({8:16,9:10,10:11,carom:3})[mode])
  for(let i=0;i<90&&state.winner===null;i++){
   if(mode==='10'||mode==='9')assert.equal(legal(state)[0].n,Math.min(...state.balls.filter(b=>b.n&&!b.out).map(b=>b.n)))
   const action={...auto(state),x:state.balls[0].x,y:state.balls[0].y}
   const result=simulate(state,action)
   assert.deepEqual(result,simulate(state,action))
   state=result.g
  }
  assert.notEqual(state.winner,null)
  assert.throws(()=>begin(state,{}))
 })
}
test('scotch doubles rotates on both made and missed shots',()=>{
 let g=create('carom',4)
 for(const next of [1,2,3,0]){
  g=simulate(g,{angle:0,power:4}).g
  assert.equal(seat(g),next)
 }
 settle(g,{contacts:new Set([1,3])})
 assert.equal(g.turn,0);assert.equal(seat(g),2)
})
test('called final ball, respot on an early or wrong pocket',()=>{
 for(const first of [2,10])for(const hole of [2,4]){
  const g=create('10'),b=g.balls.find(b=>b.n===10);b.out=true
  settle(g,{first,legal:[first],pots:[10],hole,call:4})
  assert.equal(g.winner,first===10&&hole===4?0:null)
  assert.equal(b.out,g.winner!==null)
 }
})
test('spin changes cue ball direction after rebound and contact',()=>{
 const g=create()
 const shot=(angle,follow,side)=>{const v=structuredClone(g),s=begin(v,{power:58,angle,follow,side});for(let i=0;i<163;i++)step(v.balls,s);return v.balls[0]}
 assert.notEqual(shot(-Math.PI/2,0,1).x,shot(-Math.PI/2,0,-1).x)
 assert.ok(shot(0,1,0).x>shot(0,-1,0).x)
 assert.throws(()=>begin(g,{angle:0,power:55,follow:1,side:1}))
 assert.throws(()=>begin(g,{angle:NaN,power:55}))
})
test('foul gives opponent free placement but never on another ball',()=>{
 let g=simulate(create('9'),{angle:0,power:5}).g
 assert.ok(g.place)
 assert.throws(()=>begin(g,{power:10,angle:0,x:2.3,y:0}))
})


test('sliding converts to natural roll, then stops without reversal',()=>{
 const b=rack()[0],s={pots:[],mode:'carom'}
 launch(b,0,25,0,0)
 assert.equal(b.rx,0)
 for(let i=0;i<45;i++)step([b],s)
 assert.equal(b.rx,b.v)
 for(let i=0;i<1400;i++){step([b],s);assert.ok(b.v>=0)}
 assert.equal(b.v,0)
})
test('draw reverses after contact, topspin carries through',()=>{
 for(const follow of [-1,1]){
  const g=create();g.balls.length=2;g.balls[1].x=-1
  const s=begin(g,{power:54,angle:0,follow})
  for(let i=0;i<135;i++)step(g.balls,s)
  assert.equal(s.first,1);assert.ok(g.balls[0].v*follow>1)
 }
})
test('side pocket accepts a centre shot, rejects a glancing jaw, and closes in carom',()=>{
 for(const [x,mode,potted] of [[0,'8',true],[.22,'8',false],[0,'carom',false]]){
  const b={...rack()[0],x,y:1},s={mode,pots:[]}
  launch(b,Math.PI/2,35,0,0)
  for(let i=0;i<120;i++)step([b],s)
  assert.equal(b.out,potted)
  if(potted){assert.ok(b.drop);for(let i=0;i<50;i++)step([b],s);assert.ok(!b.drop)}
  else assert.ok(b.w<0)
 }
})
test('head-on impact preserves momentum and dissipates energy',()=>{
 const a={...rack()[0],x:0,v:8,rx:8},b={...rack()[1],x:.25}
 const s={pots:[]};step([a,b],s)
 assert.ok(a.v+b.v>7.9&&a.v+b.v<=8)
 assert.ok(b.v>7.5&&a.v*a.v+b.v*b.v<64)
})
test('vertical shot on the exact centre line clears both jaws',()=>{
 const b={...rack()[0],x:0,y:2.35,w:3},s={mode:'9',pots:[]}
 for(let i=0;i<30;i++)step([b],s)
 assert.deepEqual(s.pots,[0])
})
test('each of the six mouths captures the right pocket number and completes its drop',()=>{
 for(const mode of ['8','9','10']){
  let index=0
  for(const x of [-5,0,5])for(const y of [-2.5,2.5]){
   const b={n:10,x:0,y:0},s={mode,pots:[]}
   launch(b,Math.atan2(y,x),60,0,0)
   let falling=false
   for(let i=0;i<1200&&step([b],s);i++)falling||=!!b.drop
   assert.ok(falling&&b.out&&!b.drop)
   assert.deepEqual(s.pots,[10])
   assert.equal(s.hole,index++)
  }
 }
})
import {X,Y,R,dist,rails,pockets,cornerMouth,sideMouth} from '../public/bia/physics.mjs'
test('9 ft dimensions measured at cushion tips, not the diameter of the slate cutout',()=>{
 const eq=(a,b)=>assert.ok(Math.abs(a-b)<1e-8)
 eq(20*X,100);eq(20*Y,50);eq(R*20,2.25)
 eq(rack()[1].x,2.5)
 const ends=rails.flatMap(([a,b])=>[a,b].map(([x,y])=>({x,y})))
 for(const p of pockets){
  const [a,b]=ends.slice().sort((a,b)=>dist(p,a)-dist(p,b))
  eq(dist(a,b)*10,p.x?4.5:5)
  eq(Math.hypot(p.x-(a.x+b.x)/2,p.y-(a.y+b.y)/2)-p.radius,p.x?.13:.018)
 }
 eq(cornerMouth,.45);eq(sideMouth,.50)
})
test('a shot past the cushion nose rebounds instead of dropping',()=>{
 for(const corner of [false,true]){
  const b={n:1,x:corner?X-1.2*Math.SQRT1_2:.2,y:corner?Y-.8*Math.SQRT1_2:Y-1,out:false}
  launch(b,corner?Math.PI/4:Math.PI/2,40,0,0)
  const s={mode:'8',pots:[],first:1}
  for(let tick=0;tick<170;tick++)step([b],s)
  assert.ok(s.rail);assert.ok(!b.out);assert.ok(b.y<Y-.4)
 }
})
