import {timeline} from '../public/her-trees/timeline.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
const world=JSON.parse(fs.readFileSync('public/her-trees/world.json'))
function events(taps){
 const log=[]
 let p
 for(const [t,i,x,y,type] of taps){
  if(type==='OnPointerDown'){p={i,x,y,drag:true};continue}
  if(type==='OnDrag')continue
  log.push({seat:log.length%2,ms:Math.round(t*1000/60),...p||{i,x,y},X:x,Y:y})
  p=null
 }
 return log
}
test('shared timeline reproduces 43 puzzles on delayed clients and rejoin',()=>{
 const taps=JSON.parse(fs.readFileSync('tests/trees-route.json'))
 ;[taps[86],taps[88]]=[[taps[86][0],...taps[88].slice(1)],[taps[88][0],...taps[86].slice(1)]]
 const log=events(taps)
 let first,last
 const a=timeline(world,{},m=>first=m),b=timeline(world,{},m=>last=m)
 a.commit([],0,true)
 for(const [j,e] of log.entries()){
  a.animate(e.ms+(j%29===0?430:-120))
  a.commit([e],e.ms)
  a.maintain()
 }
 const end=log.at(-1).ms+60000
 a.animate(end)
 b.commit(log,end,true)
 assert.equal(first.score,43)
 assert.equal(first.finished,true)
 for(const frame of [first,last]){
  assert.equal(frame.blocked,false)
  assert.ok(frame.shapes.some(shape=>shape[8]===3596),'book must be interactive')
 }
 assert.deepEqual(first.saved,last.saved)
 assert.deepEqual(first.shapes,last.shapes)
})
