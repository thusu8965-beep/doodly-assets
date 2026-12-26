import {test} from 'node:test'
import assert from 'node:assert/strict'
import {matches,flightTime,sharedClock,validPreview} from '../public/bia/shared.mjs'
import {create,begin,simulate,settle} from '../public/bia/match.mjs'
import {step,DT} from '../public/bia/physics.mjs'
test('server time uses minimum latency and ignores wall clock skew',()=>{
 let t=1000
 const clock=sharedClock(()=>t)
 clock.record(900,8000)
 assert.equal(clock.time(),8050)
 t+=500;clock.record(1000,8400)
 assert.equal(clock.time(),8550)
 assert.equal(flightTime(2,8550,7200),2)
 assert.equal(flightTime(2,11200,7200),4)
})
test('only the same contact, placement and call match a prediction',()=>{
 const a={angle:.15,power:50,side:0,follow:0,call:0}
 assert.ok(matches(a,{...a}))
 for(const key of [...Object.keys(a),'x','y'])assert.ok(!matches(a,{...a,[key]:34}))
 assert.ok(validPreview(create(),a))
 assert.ok(!validPreview(create(),{...a,power:140}))
 assert.ok(!validPreview({...create(),place:true},a))
})
for(const mode of ['8','9','10','carom'])test('late and throttled clients reach identical state: '+mode,()=>{
 const start=create(mode,4),a={angle:.012,power:83,side:-.4,follow:.3,call:1}
 const {g:end}=simulate(start,a)
 for(const frames of [[0,67,430,762,2400,30000],[890,1000,4000,25000],[20000]]){
  const g=structuredClone(start),s=begin(g,a)
  let t=0,ongoing=true
  for(const frame of frames){
   const elapsed=flightTime(0,frame,0)-.26
   while(ongoing&&t+DT<=elapsed){ongoing=step(g.balls,s);t+=DT}
  }
  assert.equal(ongoing,false)
  assert.deepEqual(settle(g,s),end)
 }
})
