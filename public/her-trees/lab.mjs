import {connectRoom,identity,persist,read,exitGame} from './lab-cloud.mjs'
import {painter} from './lab-paint.mjs'
const $=k=>document.getElementById(k),canvas=document.querySelector('canvas'),view=painter(canvas),side=document.querySelector('aside'),form=document.querySelector('form')
const colors=['#efbe6b','#7ee0c5','#ee9abe','#9ac4ff','#d5acfa','#bdd880']
let ws,room,me,players=[],muted=true,tip,drag,hover=0,last=0,solo=false,live=false,manual=false
let sounds=new Map(),local,volume=Number(localStorage.herVol??48)/100,pen=false,stroke=false,strokes={}
$('volume').value=volume*100
$('volume').oninput=e=>{localStorage.herVol=e.target.value;volume=Number(e.target.value)/100;for(const a of sounds.values())a.volume=Math.min(1,a.base*volume)}
$('return').onclick=()=>$('settings').close()
$('quit').onclick=()=>$('leave').click()
$('reset').onclick=()=>{if(confirm('Xóa toàn bộ tiến độ chơi cá nhân trên trình duyệt này?')){persist('solo',{},toast).then(exitGame)}}
$('pen').onclick=()=>{pen=!pen;$('pen').classList.toggle('primary',pen)}
function ink(m){
 const i=m.cursor
 if(m.line===1||!strokes[i]){
  const layer=document.createElementNS('http://www.w3.org/2000/svg','svg')
  layer.setAttribute('viewBox','0 0 960 540');layer.classList.add('drawing')
  const path=document.createElementNS(layer.namespaceURI,'polyline')
  path.setAttribute('stroke',colors[i]);path.setAttribute('fill','none');path.setAttribute('stroke-width',3);path.setAttribute('stroke-linecap','round')
  strokes[i]=path;layer.append(path);$('cursors').append(layer)
  setTimeout(()=>{layer.remove();if(strokes[i]===path)delete strokes[i]},5100)
 }
 const path=strokes[i];path.setAttribute('points',(path.getAttribute('points')||'')+' '+(480+m.x)+','+(270-m.y))
}
async function startLocal(){
 $('solo').disabled=true;$('solo').textContent='Đang mở giấc mơ…'
 try{
  const [{create},data]=await Promise.all([import('./scene.mjs'),fetch('world.json').then(r=>r.json())])
  solo=true;local=create(data,progress(),update)
  update({code:'solo',me:0,chat:[]})
  local.frame(true)
  let lastTime=performance.now()
  function step(now){if(now-lastTime>14){local.tick((now-lastTime)/1000);lastTime=now}requestAnimationFrame(step)}
  requestAnimationFrame(step)
 }catch(e){console.error(e);toast('Không mở được dữ liệu game.');$('solo').disabled=false;$('solo').textContent='Thử lại'}
}

const progress=()=>read('solo')
const invitation=new URL(location.href).searchParams.get('room')
$('code').value=invitation||''
$('name').value=localStorage.herName||''
function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(tip);tip=setTimeout(()=>$('toast').hidden=true,3500)}
function send(data){if(ws)return ws.send(data);if(local){if(data.event)local.action(0,data);return}}
function links(code){return location.origin+location.pathname+'?room='+code}
function audio([i,clip,volume,pitch,stop,loop]){
 const old=sounds.get(i);old?.pause()
 if(stop||muted||!clip)return
 const a=new Audio('media/'+clip+'.mp3');sounds.set(i,a)
 a.base=Math.max(0,volume);a.volume=Math.min(1,a.base*Number(localStorage.herVol??48)/100);a.playbackRate=Math.min(3,Math.max(.4,pitch||1));a.loop=!!loop
 a.play().catch(()=>{})
}
function message(m){
 const p=document.createElement('p'),b=document.createElement('strong')
 b.style.color=colors[m.seat];b.textContent=m.name+'　';p.append(b,m.text);$('messages').append(p);$('messages').scrollTop=$('messages').scrollHeight
}
const transformCursor=CSS.supports('width','1cqw')
function cursor(m){
 const id='peer'+m.cursor
 let b=$(id)
 if(!b){
  b=document.createElement('span');b.id=id;b.className='cursor'
  b.style.setProperty('--c',colors[m.cursor])
  $('cursors').append(b)
 }
 const label=players.find(([i])=>i===m.cursor)?.[1]||'Bạn'
 if(b.textContent!==label)b.textContent=label
 const x=50+m.x/9.6,y=50-m.y/5.4
 b.style.transitionDuration=m.settled?'0s':''
 if(transformCursor)b.style.transform='translate3d('+x+'cqw,'+y+'cqh,0)'
 else{b.style.left=x+'%';b.style.top=y+'%'}
 clearTimeout(b.t);b.t=setTimeout(()=>b.remove(),3000)
 if(m.pin){
  const q=document.createElement('span');q.className='pin'
  q.style.setProperty('--c',colors[m.cursor]);q.style.left=x+'%';q.style.top=y+'%'
  $('cursors').append(q);setTimeout(()=>q.remove(),2000)
 }
}
function update(m){
 if(m.error)return toast(m.error)
 if(m.code){$('account').hidden=true;
  me=m.me;room=m.code;live=true
  $('home').hidden=true;$('play').hidden=false;side.hidden=solo;$('pen').hidden=solo;$('reset').hidden=!solo;$('invite').hidden=solo
  $('invite').textContent='Mời · '+room

  $('stage').scrollIntoView({block:'nearest'})
  $('messages').replaceChildren();m.chat.forEach(message)
 }
 if(m.tap){
  const dot=document.createElement('i')
  dot.className='tap'
  dot.style.cssText='left:'+(50+m.x/9.6)+'%;top:'+(50-m.y/5.4)+'%;color:'+colors[m.cursor]
  $('cursors').append(dot);setTimeout(()=>dot.remove(),520)
 }
 if(m.motion)view.motion(m.motion)
 if(m.members&&JSON.stringify(m.members)!==JSON.stringify(players)){
  players=m.members;$('count').textContent='Cùng giải đố · '+players.length+'/6'
  $('names').replaceChildren(...players.map(([i,n])=>{let s=document.createElement('span');s.textContent='● '+n+(i===me?' (bạn)':'');s.style.color=colors[i];return s}))
  for(const b of $('cursors').querySelectorAll('.cursor'))if(!players.some(([i])=>'peer'+i===b.id))b.remove()
 }
 if(m.msg)message(m.msg)
 if(m.cursor!=null&&m.cursor!==me){cursor(m);if(m.line)ink(m)}
 if(m.shapes){
  if(m.score===42&&!view.warmed){view.warmed=true;view.warm(898)}
  view.set(m.shapes);canvas.setAttribute('aria-busy',String(m.blocked))
  m.fx.forEach(audio)




  $('saved').textContent=m.score+' / 43 bí ẩn'+(m.finished?' · Kết thúc':'')
  const has=i=>m.shapes.some(a=>a[8]===i)

 }
}
async function openGame(mode,code=''){
 if(ws)return
 solo=false
 const name=$('name').value.trim().slice(0,20)||'Người lữ hành'
 localStorage.herName=name
 const seed=!code&&read('party').Flowers&&confirm('Tiếp tục tiến độ đã lưu của phòng trước?')?read('party'):{}
 for(const id of ['solo','join','create'])$(id).disabled=true
 try{ws=await connectRoom(name,code,seed,update,toast)}
 catch(e){toast(e.message);for(const id of ['solo','join','create'])$(id).disabled=false}
}
$('solo').onclick=startLocal
$('create').onclick=()=>openGame('create')
$('join').onclick=()=>{
 let s=$('code').value.trim()
 try{s=new URL(s).searchParams.get('room')||''}catch{}
 if(!/^[a-f0-9]{12}$/i.test(s))return toast('Nhập mã phòng gồm 12 ký tự.')
 openGame('join',s.toUpperCase())
}
$('leave').onclick=()=>{$('leave').disabled=true;Promise.resolve(ws?.close()).catch(()=>{}).then(exitGame)}
$('help').onclick=()=>document.querySelector('dialog').showModal()
$('close').onclick=()=>document.querySelector('dialog').close()
$('invite').onclick=async()=>{try{await navigator.clipboard.writeText(links(room));toast('Đã chép link mời')}catch{prompt('Sao chép link phòng',links(room))}}
$('full').onclick=()=>$('stage').requestFullscreen?.().catch(()=>toast('Hãy xoay ngang màn hình.'))
$('sound').onclick=()=>{muted=!muted;for(const a of sounds.values())a.muted=muted;$('sound').textContent=muted?'Tắt tiếng':'♫ Âm thanh'}
function point(e,hit=true){
 const r=canvas.getBoundingClientRect(),x=Math.max(-480,Math.min(480,(e.clientX-r.left)*960/r.width-480)),y=Math.max(-270,Math.min(270,270-(e.clientY-r.top)*540/r.height))
 return {x,y,...(hit?view.hit(x,y):{})}
}
canvas.oncontextmenu=e=>e.preventDefault()
canvas.onpointerdown=e=>{
 if(!e.isPrimary)return
 const q=point(e)
 if(pen){
  stroke=true;canvas.setPointerCapture(e.pointerId);send({...q,line:1});ink({...q,cursor:me,line:1});return
 }
 if(q.i===2643&&!e.shiftKey&&e.button===0){$('details').textContent=$('saved').textContent+(solo?' · Tự lưu theo tài khoản hoặc máy khách':' · Phòng '+room);$('settings').showModal();return}
 if(e.shiftKey||e.button===2){send({...q,pin:true});cursor({...q,pin:true,cursor:me});return}
 if(!q.i)return
 canvas.setPointerCapture(e.pointerId);drag=q;send({...q,event:'down'})
}
canvas.onpointermove=e=>{
 if(!e.isPrimary)return
 const q=drag?.draggable&&!pen?point(e,false):point(e)
 if(pen){
  canvas.style.cursor='crosshair'
  if(stroke&&performance.now()-last>28){send({...q,line:2});ink({...q,cursor:me,line:2});last=performance.now()}
  return
 }
 if(drag?.draggable&&Math.hypot(drag.x-q.x,drag.y-q.y)>2)drag.moved=true
 if(solo&&!drag&&hover!==q.i){
  if(hover)send({...q,event:'out',i:hover})
  if(q.i)send({...q,event:'over'})
  hover=q.i
 }
 const style=drag?.moved?'grabbing':q.draggable?'grab':q.i?'pointer':'default'
 if(canvas.style.cursor!==style)canvas.style.cursor=style
 // The network sender coalesces moves and always sends the final point.
 if(drag?.moved)send({...q,i:drag.i,event:'drag'})
 else if(!solo)send({x:q.x,y:q.y})
}
function drop(e){stroke=false;
 if(!drag||!e.isPrimary)return
 const q=point(e)
 if(drag.draggable&&Math.hypot(drag.x-q.x,drag.y-q.y)>2)drag.moved=true
 if(drag.moved&&solo)send({...q,i:drag.i,event:'drag'})
 send({...q,i:drag.i,moved:!!drag.moved,event:e.type!=='pointerup'||drag.moved||drag.i!==q.i?'cancel':'up'})
 drag=null
}
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=drop
canvas.onpointerleave=()=>{if(hover&&!drag){send({i:hover,event:'out',x:0,y:0});hover=0}}
// Only bundled in the isolated test deployment.
const code=new URL(location.href).searchParams.get('lab')||location.hash.slice(1)
document.body.classList.add('lab')
const info=$('guide'),join=$('join')
$('home').replaceChildren()
$('home').innerHTML='<section class="box"><div class="label">DOODLY / HER TREES</div><h1>Thử cùng 6 máy</h1><p>Dùng một mạng riêng cho mỗi máy. Bấm tham gia, giữ trang này mở và không chạm vào tranh. Khi đủ 6 máy, trò chơi tự chạy trong khoảng 45 giây.</p><p>Phòng thử dùng tên khách. Chỉ gửi số đo thời gian, vị trí thử và số khung hình về phòng. Không lưu vào tài khoản.</p></section>'
const panel=$('home').firstElementChild
panel.append(join)
join.className='primary';join.textContent='Tham gia thử';join.disabled=false
const notice=document.createElement('p');panel.append(notice)
let frameData={},ready=false,started=false,finished=false,mark=0,lock
const pause=n=>new Promise(r=>setTimeout(r,n))
const clock=()=>ws.now()
async function until(check,limit=35000){
 const start=performance.now()
 while(!check()){
  if(performance.now()-start>limit)throw Error('Đang chờ quá lâu. Báo chủ phòng để kiểm tra.')
  await pause(75)
 }
}
function fail(e){info.textContent=notice.textContent='Lỗi · '+e.message;lock?.release()}
function observe(m){
 if(m.shapes)frameData=m
 if(m.msg?.text==='GO'&&m.msg.seat===0)mark=m.msg.ms
 if(m.msg)return
 update(m)
 if(m.members&&!started)info.textContent='Máy '+(me+1)+' · Đã vào '+players.length+'/6. Giữ trang mở.'
}
function target(i){return frameData.shapes?.some(z=>z[8]===i)}
function act(i,x,y){send({i,x,y,event:'down'});send({i,x,y,event:'up'})}
async function report(text){await ws.send({text})}
async function run(){
 await until(()=>players.length===6,3600000)
 started=true
 info.textContent='Đủ 6 máy · Đang mở cánh cửa…'
 await until(()=>frameData.shapes)
 if(me===0&&target(56)){await pause(1800);act(56,344,8)}
 if(me===0&&!target(479)){await until(()=>target(2113));await pause(800);act(2113,-135,29)}
 await until(()=>target(479)&&window.treeXY)
 if(me===0&&!mark){await pause(3000);await report('GO')}
 await until(()=>mark)
 const start=mark+4000
 if(clock()>start+500)throw Error('Lượt thử đã chạy. Hãy báo chủ phòng.')
 const at=async ms=>{const left=start+ms-clock();if(left>0)await pause(left)}
 const received=[],sent=[],gaps=[]
 let then,heldAt=null,initial=null,atRest=null,lastPos,hidden=false
 function sample(now){
  const t=clock()-start
  if(finished)return
  if(t>=0){
   if(then)gaps.push(Math.round(now-then))
   then=now
   const j=Math.floor(t/2000)
   const r=canvas.getBoundingClientRect()
   if(j<4)for(let i=0;i<6;i++){
    if(i===me)continue
    const el=$('peer'+i)
    if(!el)continue
    const p=el.getBoundingClientRect(),x=(j%2?1:-1)*(155+i*30),y=-110+i*40
    if(Math.abs(p.x-r.x-(x+480)*r.width/960)<1&&Math.abs(p.y-r.y-(270-y)*r.height/540)<1)
     received[j*6+i]??=Math.round(t-2000*j)
   }
   const x=window.treeXY[0]
   if(t>8100&&x<337)initial??=Math.round(t-8100)
   if(t>8100&&Math.abs(x-65.95)<1)heldAt??=Math.round(t-8100)
   if(t>10200&&Math.abs(x+209.05)<1)atRest??=Math.round(t-10200)
  }
  requestAnimationFrame(sample)
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)hidden=true})
 requestAnimationFrame(sample)
 for(let j=0;j<4;j++){
  await at(j*2000)
  info.textContent='Máy '+(me+1)+' · Đo con trỏ '+(j+1)+'/4'
  for(let n=1;n<=6;n++){
   await new Promise(requestAnimationFrame)
   const r=canvas.getBoundingClientRect()
   const x=(j%2?1:-1)*(155+me*30)*(.4+n*.1),y=-110+me*40
   canvas.dispatchEvent(new PointerEvent('pointermove',{isPrimary:true,pointerType:'mouse',clientX:r.x+(x+480)*r.width/960,clientY:r.y+(270-y)*r.height/540}))
  }
  sent.push(Math.round(clock()-start-j*2000))
 }
 await at(8100)
 info.textContent='Đo kéo, giữ và thả cây…'
 const trace=[]
 if(me===0){
  if(view.hit(340,0).i!==479)throw Error('Cây chưa sẵn sàng')
  send({event:'down',i:479,x:340,y:0})
  trace.push(Math.round(clock()-start-8100))
  for(let k=1;k<=22;k++){
   send({event:'drag',i:479,x:340-275*k/22,y:10*k/22})
   if(k<22)await pause(18)
  }
  trace.push(Math.round(clock()-start-8100))
  await at(10200)
  for(let k=1;k<18;k++){
   send({event:'drag',i:479,x:65-275*k/18,y:10+10*k/18})
   await pause(18)
  }
  trace.push(Math.round(clock()-start-10200))
  send({event:'cancel',moved:true,i:479,x:-210,y:20})
 }else{
  for(let n=0;n<20;n++){send({x:-270+n*25,y:me*35-110});await pause(64)}
 }
 await at(14300)
 finished=true
 gaps.sort((a,b)=>a-b)
 await report('C '+JSON.stringify(Array.from({length:24},(_,i)=>received[i]??-1)))
 await report('D '+JSON.stringify({sent,trace,initial,heldAt,atRest,xy:window.treeXY.map(v=>Math.round(v*100)/100),p95:gaps[Math.floor(gaps.length*.95)],max:gaps.at(-1),hidden,rtt:ws.rtt(),keys:target(2844)}))
 info.textContent='Máy '+(me+1)+' · Đã xong. Có thể đóng trang.'
 lock?.release()
}
join.onclick=async()=>{
 if(!/^[0-9A-F]{12}$/.test(code)){notice.textContent='Thiếu mã phòng thử. Mở lại đúng link.';return}
 join.disabled=true;join.textContent='Đang vào phòng…'
 navigator.wakeLock?.request('screen').then(x=>lock=x).catch(()=>{})
 try{
  ws=await connectRoom('LabSix',code,{},observe,toast)
  await run()
 }catch(e){fail(e);join.disabled=false;join.textContent='Thử lại'}
}

