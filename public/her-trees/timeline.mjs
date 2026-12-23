import {create} from './scene.mjs'

// Only committed inputs enter the simulation. Mouse move, hover and packet
// arrival times must never affect the outcome of a replay.
const hz=60, idleLimit=30*hz
// The last door (2453) plays a 32.35 s sequence before enabling the book.
// Keep the longer budget for this transition in live play and in replay.
const lastDoor=2453, endRoomLimit=60*hz
const frameOf=ms=>Math.round(ms*hz/1000)
export function timeline(world,seed,emit){
 const log=[]
 let gap=idleLimit,prev=0,end=0,live,backup,quiet=false,lastFrame
 function replica(){
  let state=0x19ae7831
  const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296)
  const r={t:0,index:0}
  r.scene=create(world,structuredClone(seed),m=>{
   if(r!==live)return
   if(quiet)lastFrame=m
   else emit(m)
  },random)
  return r
 }
 live=replica()
 function run(r,to){
  function advance(n){while(r.t<n){r.scene.game.tick(1/hz);r.t++}}
  while(r.index<log.length&&log[r.index].at<=to){
   const {at,a}=log[r.index++]
   advance(at)
   const {seat,i,x,y,X,Y,drag}=a
   r.scene.frame(true)
   r.scene.action(seat,{event:'down',i,x,y})
   if(drag)r.scene.action(seat,{event:'drag',i,x:X,y:Y})
   r.scene.action(seat,{event:drag?'cancel':'up',i,x:X,y:Y})
  }
  advance(to)
  r.scene.frame()
 }
 function append(a){
  const t=frameOf(a.ms)
  end+=Math.min(gap,Math.max(0,t-prev));prev=Math.max(prev,t)
  log.push({at:end,a})
  gap=a.i===lastDoor?endRoomLimit:idleLimit
 }
 // Keep a second simulation at the last confirmed action. Late packets can
 // rewind to it without applying a click to the wrong scene or playing it twice.
 function commit(events,ms,cold=false){
  const first=log.length
  for(const a of events)append(a)
  const late=log[first]?.at<live.t
  if(late){
   live=backup||replica()
   backup=null
  }
  const to=end+Math.max(0,Math.min(gap,frameOf(ms)-prev))
  quiet=cold||late||events.length>1
  lastFrame=null
  run(live,to)
  if(quiet){
   const fx=cold?[]:lastFrame?.fx||[]
   live.scene.frame(true)
   emit({...lastFrame,fx})
  }
  quiet=false
  if(!backup&&!late)backup=replica()
  if(backup&&backup.index===first)run(backup,end)
 }
 function animate(ms){
  const to=end+Math.max(0,Math.min(gap,frameOf(ms)-prev))
  if(to>live.t)run(live,to)
 }
 // Restore a consumed checkpoint in small pieces outside the input handler.
 function maintain(){
  if(!backup)backup=replica()
  if(backup.index<log.length)run(backup,Math.min(end,backup.t+420))
 }
 return {commit,animate,maintain,get game(){return live.scene.game}}
}
// Keep replay and catch-up off the rendering thread. Never queue a backlog
// of animation frames while a long room history is being restored.
export async function roomSimulation(world,seed,emit,onError){
 if(typeof Worker==='undefined')return timeline(world,seed,emit)
 let worker
 try{worker=new Worker(new URL('./timeline.mjs',import.meta.url),{type:'module'})}catch{return timeline(world,seed,emit)}
 let busy=false
 const ready=await new Promise((resolve,reject)=>{
  worker.onerror=()=>{worker.terminate();reject(Error('Không mở được bộ đồng bộ phòng.'))}
  worker.onmessage=()=>resolve(true)
  worker.postMessage({world,seed})
 }).catch(()=>worker.terminate())
 if(!ready)return timeline(world,seed,emit)
 worker.onerror=onError
 worker.onmessage=({data})=>{
  if(data.committed)callbacks.shift()?.()
  else if(data.done)busy=false
  else emit(data)
 }
 const callbacks=[]
 return {
  commit(events,ms,cold){return new Promise(resolve=>{callbacks.push(resolve);worker.postMessage({events,ms,cold})})},
  animate(ms){if(!busy){busy=true;worker.postMessage({ms})}},
  maintain(){},
  close(){worker.terminate()}
 }
}
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
 let room
 self.onmessage=({data})=>{
  if(data.world){
   room=timeline(data.world,data.seed,m=>self.postMessage(m))
   self.postMessage({ready:true})
  }else if(data.events){room.commit(data.events,data.ms,data.cold);self.postMessage({committed:true})}
  else{
   room.animate(data.ms)
   room.maintain()
   self.postMessage({done:true})
  }
 }
}
