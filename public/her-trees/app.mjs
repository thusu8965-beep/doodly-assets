import {connectRoom,identity,persist,read,exitGame} from './cloud.mjs'
import {painter} from './paint.mjs'
const $=k=>document.getElementById(k),canvas=document.querySelector('canvas'),view=painter(canvas),side=document.querySelector('aside'),form=document.querySelector('form')
const colors=['#efbe6b','#7ee0c5','#ee9abe','#9ac4ff','#d5acfa','#bdd880']
let ws,room,me,players=[],muted=false,tip,drag,hover=0,last=0,solo=true,live=false,manual=false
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
  if(!solo)history.replaceState({},'',links(room))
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


  if(!m.blocked)persist(solo?'solo':'party',m.saved,toast)

  $('saved').textContent=m.score+' / 43 bí ẩn'+(m.finished?' · Kết thúc':'')
  const has=i=>m.shapes.some(a=>a[8]===i)
  $('guide').textContent=m.blocked?'Đang chuyển cảnh…':m.finished?'Đã tới căn phòng cuối. Khám phá những vật còn lại trong phòng.':has(56)?'Chạm biểu tượng cây bên phải để bắt đầu.':m.pass?'Đã chọn '+m.pass.split('').join(' · ')+'　/　Chạm cây để xác nhận.':m.shapes.some(a=>a[10])?'Kéo vật trong tranh để tìm manh mối.':m.keys?'Chọn ký hiệu theo thứ tự, sau đó chạm cây để xác nhận.':'Chạm vào một chi tiết trong tranh để khám phá.'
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
await identity(toast)
for(const id of ['solo','join','create'])$(id).disabled=false
if(invitation){
 $('join').classList.add('primary')
 $('create').classList.remove('primary')
 $('resume').textContent='Bạn được mời vào phòng '+invitation.slice(0,12)+'. Nhập tên rồi chọn Tham gia.'
 $('name').focus()
}else if(progress().Flowers)$('resume').textContent='Đã lưu '+progress().Flowers+' / 43 bí ẩn cá nhân.'
form.onsubmit=e=>{e.preventDefault();const a=form.querySelector('input');if(a.value.trim())send({text:a.value});a.value=''}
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
