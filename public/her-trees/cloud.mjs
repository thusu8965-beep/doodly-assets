import {roomSimulation} from './timeline.mjs'
const cfg=window.DOODLY_CONFIG,auth=window.DoodlyAuth
const $=k=>document.getElementById(k)
const token=localStorage.herSession||=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('')
export async function rpc(a,managed=false){
 const access=await auth.access()
 const r=await fetch(cfg.url+'/rest/v1/rpc/'+(managed?'her_room_v2':'her_preview_v1'),{method:'POST',headers:{apikey:cfg.key,'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},body:JSON.stringify({a:{...a,token}}),cache:'no-store',signal:AbortSignal.timeout(15000)})
 const data=await r.json()
 if(!r.ok)throw Error(data.message||'Không kết nối được Supabase')
 return data
}
let profile=null,pending=Promise.resolve(),signature={}
export const key=k=>(profile?profile.id+':':'guest:')+k
export const read=k=>JSON.parse(localStorage[key(k)]||'{}')
export function persist(slot,value,toast){
 const json=JSON.stringify(value)
 const k=key(slot)
 if(localStorage[k]!==json)localStorage[k]=json
 if(!profile||signature[slot]===json)return pending
 signature[slot]=json
 pending=pending.then(async()=>{
   if(signature[slot]===json)await rpc({op:'save',slot,value})
 }).catch(()=>{signature[slot]=null;toast('Đã lưu trên máy. Chưa đồng bộ được với Doodly.')})
 return pending
}
export async function identity(toast){
 const account=$('account'),box=$('accountBox')
 account.onclick=()=>box.showModal()
 $('dismiss').onclick=()=>box.close()
 $('signin').onsubmit=async e=>{
  e.preventDefault()
  $('status').textContent='Đang đăng nhập…'
  try{
   auth.setRemember($('remember').checked)
   await auth.login($('username').value,$('password').value)
   location.reload()
  }catch(e){$('status').textContent=e.message}
 }
 $('logout').onclick=async()=>{try{await auth.logout();location.reload()}catch(e){$('status').textContent=e.message}}
 $('logout').hidden=!auth.signed();$('signin').hidden=auth.signed()
 if(!auth.signed())return
 try{
  profile=await rpc({op:'profile'})
  for(const k of ['solo','party']){
   if(profile[k]){
    const value=JSON.stringify(profile[k])
    signature[k]=value;localStorage[key(k)]=value
   }
  }
  account.textContent=profile.name
  $('name').value=profile.name;$('name').readOnly=true
  $('status').textContent='Đăng nhập với tên '+profile.name+' · Đã đồng bộ tiến độ Doodly.'
  if(profile.recent&&!$('code').value)$('code').value=profile.recent
 }catch(e){toast('Chưa tải được tài khoản. Hãy đăng nhập lại.');$('status').textContent=e.message}
}
export async function exitGame(){await pending;location.replace(location.pathname)}
function realtime(channel,receive,refresh){
 const topic='realtime:her-preview-'+channel
 const waiting=[]
 // Retry only the latest unacknowledged pointer position. Gameplay stays
 // on the ordered room RPC and is never submitted through this path.
 const stream=crypto.randomUUID()
 let serial=0,awaiting=null,retry,lastRetry=-Infinity,ackAt=0,timeout=130
 function track(payload){
  clearTimeout(retry)
  awaiting=String(ref);ackAt=performance.now()
  if(payload.line||payload.tap||payload.pin)return
  retry=setTimeout(()=>{
   if(closed||!awaiting)return
   lastRetry=performance.now()
   fetch(cfg.url+'/realtime/v1/api/broadcast',{
    method:'POST',headers:{apikey:cfg.key,'Content-Type':'application/json'},
    body:JSON.stringify({messages:[{topic:topic.slice(9),event:'signal',payload}]}),
    signal:AbortSignal.timeout(1800)
   }).catch(()=>{})
  },Math.max(payload.release?95:timeout,lastRetry+ (payload.release?130:500)-performance.now()))
 }
 let sock,ref=0,online=false,closed=false,beat,attempts=0
 const tx=(event,payload,t=topic)=>{if(sock.readyState===1)sock.send(JSON.stringify({topic:t,event,payload,ref:String(++ref)}))}
 function connect(){
  if(closed)return
  sock=new WebSocket(cfg.url.replace('https:','wss:')+'/realtime/v1/websocket?apikey='+encodeURIComponent(cfg.key)+'&vsn=1.0.0')
  sock.onopen=()=>{
   tx('phx_join',{config:{broadcast:{ack:true,self:false},presence:{enabled:false},postgres_changes:[],private:false}})
   beat=setInterval(()=>tx('heartbeat',{},'phoenix'),22000)
  }
  sock.onmessage=e=>{
   const m=JSON.parse(e.data)
   if(m.topic!==topic)return
   if(m.event==='phx_reply'&&m.payload?.status==='ok'){
    if(String(m.ref)===awaiting){
     clearTimeout(retry);awaiting=null
     const rtt=performance.now()-ackAt
     timeout=Math.max(95,Math.min(165,timeout*.75+(rtt+32)*.25))
    }
    if(!online){
     online=true;attempts=0;refresh()
     for(const m of waiting.splice(0))if(performance.now()-m.at<1500)tx('broadcast',m.data)
    }
   }
   if(m.event==='broadcast')receive(m.payload?.payload)
   if(m.event==='phx_error')sock.close()
  }
  sock.onclose=()=>{online=false;clearInterval(beat);if(!closed)setTimeout(connect,Math.min(12000,1200*++attempts))}
 }
 connect()
 return {send(payload){
  const pointer=payload.cursor!=null
  if(pointer)payload={...payload,stream,serial:++serial}
  const data={type:'broadcast',event:'signal',payload}
  if(online){
   tx('broadcast',data)
   if(pointer)track(payload)
  }
  else if(payload.line||payload.pin){if(waiting.length>=40)waiting.shift();waiting.push({data,at:performance.now()})}},get online(){return online},close(){closed=true;clearTimeout(retry);clearInterval(beat);sock.close()}}
}
export const listRooms=()=>rpc({op:'list'},true)
export async function connectRoom(name,code,seed,update,toast,options={}){
 let managed=true
 const call=data=>rpc(data,managed)
 const world=await fetch('world.json').then(r=>r.json())
 function clean(raw){
  let result={}
  for(const [k,v] of Object.entries(world.saved)){
   const z=raw?.[k]
   if(Array.isArray(v)){if(Array.isArray(z)&&z.length<=100&&z.every(Number.isInteger))result[k]=z}
   else if(typeof v===typeof z&&(typeof z==='boolean'||Number.isFinite(z)))result[k]=z
  }
  return result
 }
 const start=performance.now()
 let first
 try{
  first=await call({op:code||options.listing?'join':'create',name,code,seed:clean(seed),...options})
 }catch(e){
  if(!code||!e.message.includes('không tồn tại'))throw e
  managed=false
  first=await call({op:'join',name,code})
 }
 if(first.closed)throw Error('Phòng đã hết hạn.')
 code=first.code
 const me=first.me,game=await roomSimulation(world,clean(first.seed),update,()=>toast('Hãy tải lại trang để kết nối lại với phòng.'))
 let since=0,closed=false,queue=Promise.resolve(),wire,lastSync=0,wasOffline=false,drag=null,timer
 let offset=0,best=Infinity,syncing=false,again=false,membershipAt=-1
 const hold=180
 const previews=new Map(),lastDrop=new Map()
 function clear(seat){
  const old=previews.get(seat)
  if(old){clearTimeout(old.timer);previews.delete(seat);update({motion:{seat}})}
 }
 function preview(seat,a){
  const old=previews.get(seat)
  if(old)clearTimeout(old.timer)
  previews.set(seat,{i:a.i,timer:setTimeout(()=>clear(seat),3500)})
  update({motion:{...a,seat,remote:seat!==me}})
 }
 function consume(data,sent,cold=false){
  if(closed)return
  // Use the lowest round-trip sample to estimate the room clock. A slow
  // response must not restart a transition several seconds behind the host.
  const now=performance.now(),rtt=now-sent
  if(rtt<=best){offset=data.ms-(sent+now)/2;best=rtt}
  else best+=2
  if(data.ms>=membershipAt){
   membershipAt=data.ms
   update({members:data.members||[],lobby:data.lobby})
  }
  const actions=[],finished=[]
  for(const a of data.events){
   if(a.seq<=since)continue
   since=a.seq
   if(a.text!==undefined){update({msg:a});continue}
   if(a.drag)lastDrop.set(a.i,a.seq)
   if(a.drag&&previews.get(a.seat)?.i===a.i)finished.push([a.seat,previews.get(a.seat)])
   actions.push(a)
  }
  if(actions.length||cold){
   const done=game.commit(actions,Math.max(data.ms,now+offset-hold),cold)
   Promise.resolve(done).then(()=>{
    for(const [seat,p] of finished)if(previews.get(seat)===p)clear(seat)
   })
  }
  if(wasOffline){toast('Đã kết nối lại.');wasOffline=false}
 }
 function request(op,event){
  const nonce=crypto.randomUUID()
  const job=async()=>{
   if(closed)return
   let result,sent
   for(let n=0;n<2;n++){
    try{sent=performance.now();result=await call({op,name,code,since,event,nonce});break}
    catch(e){if(n)throw e;await new Promise(r=>setTimeout(r,500))}
   }
   if(result.closed){end();return}
   consume(result,sent)
   if(op==='post')wire.send({rev:result.rev})
  }
  const task=(op==='sync'?job():queue.then(job)).catch(e=>{if(event?.drag)clear(me);if(!wasOffline)toast(e.message+' · Thử kết nối lại…');wasOffline=true})
  if(op!=='sync')queue=task
  return task
 }
 function sync(){
  if(closed)return
  if(syncing){again=true;return}
  syncing=true;lastSync=Date.now()
  request('sync').finally(()=>{syncing=false;if(again){again=false;sync()}})
 }
 function end(){
  if(closed)return
  shutdown()
  wire.close()
  update({closed:true})
 }
 let releaseTimer
 const samples=new Map()
 function broadcast(m){
  if(!m||closed)return
  if(m.refresh||Number.isInteger(m.rev)&&m.rev>since){timer??=setTimeout(()=>{timer=null;sync()},0);return}
  if(m.cursor===me||!Number.isInteger(m.cursor)||m.cursor<0||m.cursor>5||!Number.isFinite(m.x)||!Number.isFinite(m.y)||Math.abs(m.x)>481||Math.abs(m.y)>271)return
  if(typeof m.stream==='string'&&m.stream.length===36&&Number.isSafeInteger(m.serial)){
   const key=m.cursor+'/'+m.stream
   if(m.serial<=(samples.get(key)||0))return
   if(samples.size>=24&&!samples.has(key))samples.delete(samples.keys().next().value)
   samples.set(key,m.serial)
  }
  if(m.move&&Number.isInteger(m.move.i)&&Number.isFinite(m.move.x)&&Number.isFinite(m.move.y)
     &&Math.abs(m.move.x)<=480&&Math.abs(m.move.y)<=270&&Number.isInteger(m.move.base)&&m.move.base>=(lastDrop.get(m.move.i)||0)){
   preview(m.cursor,{i:m.move.i,x:m.move.x,y:m.move.y,X:m.x,Y:m.y,settled:m.settled===true})
   // If a delayed revision notice is holding up a drop, read the ordered
   // log instead of waiting for the next periodic poll.
   if(m.release===true&&!releaseTimer){
    releaseTimer=setTimeout(()=>{
     releaseTimer=null
     if(previews.has(m.cursor)&&m.move.base>=(lastDrop.get(m.move.i)||0))sync()
    },280)
   }
  }
  update({x:m.x,y:m.y,cursor:m.cursor,settled:m.settled===true,tap:m.tap===true,pin:m.pin===true,line:m.line===1||m.line===2?m.line:0})
 }
 update({me,code,chat:[]});consume(first,start,true)
 wire=realtime(first.channel,broadcast,()=>{wire.send({refresh:true});sync()})
 const poll=setInterval(()=>{if(Date.now()-lastSync>(wire.online?4500:1100))sync()},750)
 function frame(now){
  if(closed)return
  game.animate(now+offset-hold)
  game.maintain()
  requestAnimationFrame(frame)
 }
 requestAnimationFrame(frame)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})
 function shutdown(){
  for(const seat of previews.keys())clear(seat)
  clearTimeout(releaseTimer);clearTimeout(trailing);clearInterval(heartbeat)
  clearInterval(poll);clearTimeout(timer);closed=true;game.close?.()
 }
 let signalAt=-Infinity,trailing,heartbeat,latest
 function flush(settled=false){
  clearTimeout(trailing);trailing=null
  if(!latest||closed)return
  signalAt=performance.now()
  if(settled)latest.settled=true
  wire.send(latest);latest=null
 }
 function signal(payload,urgent){
  latest=payload
  const age=performance.now()-signalAt
  // Coalesce rapid moves, but release the last sample as soon as motion
  // pauses. A pointer-up always takes priority over buffered movement.
  const interval=payload.move?32:50
  if(urgent||age>=interval){flush(urgent);return}
  clearTimeout(trailing)
  const remaining=interval-age
  trailing=setTimeout(()=>flush(remaining>=18),Math.min(remaining,18))
 }
 return {
  send(a){
   if(a.text)return request('post',{text:a.text})
   const {i,x,y,event}=a
   if(!Number.isFinite(x)||!Number.isFinite(y))return
   if(event==='down')drag={i,x,y}
   const starting=event==='drag'&&drag&&!drag.drag
   if((event==='drag'||a.moved)&&drag){
    drag.drag=true
    preview(me,{...drag,X:x,Y:y})
   }
   const finish=event==='up'||event==='cancel'
   const move=drag?.drag?{i:drag.i,x:drag.x,y:drag.y,base:since}:undefined
   const payload={cursor:me,x:Math.round(x*100)/100,y:Math.round(y*100)/100,pin:a.pin,line:a.line,move,release:finish&&!!move,tap:event==='up'}
   if(payload.tap)update(payload)
   signal(payload,starting||a.pin||a.line||finish||event==='down')
   clearInterval(heartbeat)
   if(move&&!finish)heartbeat=setInterval(()=>{
    if(!drag)return
    preview(me,{...drag,X:x,Y:y})
    wire.send({...payload,move:{...move,base:since}})
   },1200)
   if(finish&&drag){
    const p=drag;drag=null
    if(event==='up'||p.drag)request('post',{...p,X:x,Y:y})
   }
  },
  async manage(settings){
   if(!managed||closed)return
   const sent=performance.now()
   const result=await call({op:settings.close?'close':'manage',...settings,code,since})
   wire.send({refresh:true})
   if(result.closed)end()
   else consume(result,sent)
  },
  async close(){
   await queue
   if(closed)return
   shutdown()
   try{await call({op:'leave',code})}finally{wire.send({refresh:true});wire.close()}
  }
 }
}
