import {create} from './scene.mjs'
const cfg=window.DOODLY_CONFIG,auth=window.DoodlyAuth
const $=k=>document.getElementById(k)
const token=localStorage.herSession||=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('')
export async function rpc(a){
 const access=await auth.access()
 const r=await fetch(cfg.url+'/rest/v1/rpc/her_preview_v1',{method:'POST',headers:{apikey:cfg.key,'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},body:JSON.stringify({a:{...a,token}}),cache:'no-store',signal:AbortSignal.timeout(15000)})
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
 let sock,ref=0,online=false,closed=false,beat,attempts=0
 const tx=(event,payload,t=topic)=>{if(sock.readyState===1)sock.send(JSON.stringify({topic:t,event,payload,ref:String(++ref)}))}
 function connect(){
  if(closed)return
  sock=new WebSocket(cfg.url.replace('https:','wss:')+'/realtime/v1/websocket?apikey='+encodeURIComponent(cfg.key)+'&vsn=1.0.0')
  sock.onopen=()=>{
   tx('phx_join',{config:{broadcast:{ack:false,self:false},presence:{enabled:false},postgres_changes:[],private:false}})
   beat=setInterval(()=>tx('heartbeat',{},'phoenix'),22000)
  }
  sock.onmessage=e=>{
   const m=JSON.parse(e.data)
   if(m.topic!==topic)return
   if(m.event==='phx_reply'&&m.payload?.status==='ok'){online=true;attempts=0;refresh()}
   if(m.event==='broadcast')receive(m.payload?.payload)
   if(m.event==='phx_error')sock.close()
  }
  sock.onclose=()=>{online=false;clearInterval(beat);if(!closed)setTimeout(connect,Math.min(12000,1200*++attempts))}
 }
 connect()
 return {send(payload){if(online)tx('broadcast',{type:'broadcast',event:'signal',payload})},get online(){return online},close(){closed=true;clearInterval(beat);sock.close()}}
}
export async function connectRoom(name,code,seed,update,toast){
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
 const first=await rpc({op:code?'join':'create',name,code,seed:clean(seed)})
 code=first.code
 let me=first.me,since=0,closed=false,queue=Promise.resolve(),wire,latest,hidden=true,lastSync=0,wasOffline=false,drag=null,prev=0,timer,ticks=0
 const game=create(world,clean(first.seed),m=>{if(!hidden)update(m)})
 function advance(n){
  for(let j=0;j<n;j++){game.game.tick(1/45);ticks++}
 }
 function consume(data,cold=false,skip=-1){
  if(closed)return
  update({members:data.members})
  for(const a of data.events){
   if(a.seq<=since)continue
   since=a.seq
   if(a.text!==undefined){update({msg:a});continue}
   const delta=Math.max(0,Math.min(1350,Math.round((a.ms-prev)*.045)))
   if(delta>ticks)advance(delta-ticks)
   game.frame(true)
   ticks=0;prev=a.ms
   if(a.seq===skip&&a.seat===me&&a.drag)continue
   const {i,x,y,X,Y,seat,drag:move}=a
   game.action(seat,{event:'down',i,x,y})
   if(move)game.action(seat,{event:'drag',i,x:X,y:Y})
   game.action(seat,{event:move?'cancel':'up',i,x:X,y:Y})
  }
  if(cold){advance(Math.max(2,Math.min(1350,Math.floor((data.ms-prev)*.045))));hidden=false;game.frame(true)}
  if(wasOffline){toast('Đã kết nối lại.');wasOffline=false}
 }
 function request(op,event){
  const nonce=crypto.randomUUID()
  queue=queue.then(async()=>{
   if(closed)return
   let result
   for(let n=0;n<2;n++){
    try{result=await rpc({op,name,code,since,event,nonce});break}
    catch(e){if(n)throw e;await new Promise(r=>setTimeout(r,500))}
   }
   consume(result,false,op==='post'&&event?.drag?result.rev:-1)
   if(op==='post')wire.send({rev:result.rev})
  }).catch(e=>{if(!wasOffline)toast(e.message+' · Thử kết nối lại…');wasOffline=true})
  return queue
 }
 function sync(){if(!closed){lastSync=Date.now();request('sync')}}
 function broadcast(m){
  if(!m||closed)return
  if(m.refresh||Number.isInteger(m.rev)&&m.rev>since){clearTimeout(timer);timer=setTimeout(sync,50);return}
  if(m.cursor===me||!Number.isInteger(m.cursor)||m.cursor<0||m.cursor>5||!Number.isFinite(m.x)||!Number.isFinite(m.y)||Math.abs(m.x)>481||Math.abs(m.y)>271)return
  update({x:m.x,y:m.y,cursor:m.cursor,pin:m.pin===true,line:m.line===1||m.line===2?m.line:0})
 }
 update({me,code,chat:[]});consume(first,true)
 wire=realtime(first.channel,broadcast,()=>{wire.send({refresh:true});sync()})
 const poll=setInterval(()=>{if(Date.now()-lastSync>(wire.online?11000:1800))sync()},750)
 let last=performance.now()
 function frame(now){
  if(closed)return
  let count=0
  while(now-last>=1000/45&&count++<6){game.tick(1/45);ticks++;last+=1000/45}
  if(now-last>200)last=now
  requestAnimationFrame(frame)
 }
 requestAnimationFrame(frame)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){last=performance.now();sync()}})
 let signalAt=0
 return {
  send(a){
   if(a.text)return request('post',{text:a.text})
   const {i,x,y,event}=a
   if(!Number.isFinite(x)||!Number.isFinite(y))return
   if(a.pin||a.line||performance.now()-signalAt>80){
    signalAt=performance.now();wire.send({cursor:me,x,y,pin:a.pin,line:a.line})
   }
   if(event==='over'||event==='out')game.action(me,a)
   if(event==='down')drag={i,x,y}
   if(event==='drag'&&drag){
    if(!drag.drag)game.action(me,{...drag,event:'down'})
    drag.drag=true;game.action(me,a)
   }
   if((event==='up'||event==='cancel')&&drag){
    const p=drag;drag=null
    if(p.drag)game.action(me,{...a,event:'cancel'})
    if(event==='up'||p.drag)request('post',{...p,X:x,Y:y})
   }
  },
  async close(){
   clearInterval(poll);clearTimeout(timer);await queue;closed=true
   try{await rpc({op:'leave',code})}finally{wire.send({refresh:true});wire.close()}
  }
 }
}