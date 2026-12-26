// Synchronise to Supabase time using the least delayed recent RPC.
// Local timers use the monotonic clock so a device's wall clock is irrelevant.
export function sharedClock(now=()=>performance.now()){
 let samples=[]
 return {
  record(sent,server){
   const end=now()
   if(!Number.isFinite(server)||end<sent)return
   samples=samples.filter(s=>end-s.end<45000)
   samples.push({end,rtt:end-sent,offset:server-(sent+end)/2})
   samples.sort((a,b)=>a.rtt-b.rtt)
   samples.length=Math.min(8,samples.length)
  },
  time(){return now()+(samples[0]?.offset??0)}
 }
}
export function matches(a,b){
 return ['angle','power','side','follow','x','y','call'].every(k=>a[k]===b[k])
}
export function validPreview(g,a){
 return a&&[a.angle,a.power,a.follow,a.side].every(Number.isFinite)&&
  Math.abs(a.angle)<1e4&&a.power>=4&&a.power<=100&&Math.hypot(a.side,a.follow)<=1.001&&
  Number.isInteger(a.call)&&a.call>=0&&a.call<6&&
  (!g.place||(Number.isFinite(a.x)&&Number.isFinite(a.y)))
}
export function flightTime(previous,now,start){
 return Math.max(previous,Math.min(22,(now-start)/1000))
}
export function connect(channel,receive,refresh){
 const cfg=window.DOODLY_CONFIG,topic='realtime:pool-'+channel
 let sock,closed=false,joined=false,ref=0,beat,retry,attempt=0,lastRx
 function tx(event,payload,target=topic){
  if(sock?.readyState!==1)return false
  sock.send(JSON.stringify({topic:target,event,payload,ref:String(++ref)}))
  return true
 }
 function open(){
  if(closed)return
  sock=new WebSocket(cfg.url.replace('https:','wss:')+'/realtime/v1/websocket?apikey='+encodeURIComponent(cfg.key)+'&vsn=1.0.0')
  sock.onopen=()=>{
   lastRx=performance.now()
   tx('phx_join',{config:{broadcast:{ack:false,self:false},presence:{enabled:false},postgres_changes:[],private:false}})
   beat=setInterval(()=>{
    if(performance.now()-lastRx>37000)return sock.close()
    tx('heartbeat',{},'phoenix')
   },15000)
  }
  sock.onmessage=e=>{
   lastRx=performance.now()
   let m
   try{m=JSON.parse(e.data)}catch{return}
   if(m.topic!==topic||closed)return
   if(m.event==='phx_reply'&&m.payload?.status==='ok'){
    joined=true;attempt=0;refresh()
   }else if(m.event==='broadcast'&&m.payload?.event==='signal')receive(m.payload.payload)
   else if(['phx_error','phx_close','phx_reply'].includes(m.event))sock.close()
  }
  sock.onclose=()=>{
   joined=false;clearInterval(beat)
   if(!closed)retry=setTimeout(open,Math.min(5000,400*2**Math.min(attempt++,4)))
  }
 }
 open()
 return {
  get live(){return joined&&sock.readyState===1},
  send(payload){return joined&&tx('broadcast',{type:'broadcast',event:'signal',payload})},
  close(){closed=true;clearTimeout(retry);clearInterval(beat);sock.close()}
 }
}
