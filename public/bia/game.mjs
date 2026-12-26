import {connect,sharedClock,matches,flightTime,validPreview} from './shared.mjs'
import {create,begin,settle,seat,auto,legal,modes,catalog} from './match.mjs'
import {step,free,DT} from './physics.mjs'
import {view,colors} from './view.mjs'
const $=id=>document.getElementById(id),table=view($('stage')),sides=[...document.querySelectorAll('.side')]
const text=(id,value)=>$(id).textContent=value
let g,phase,angle,bot,names,shot,action,drag,muted=false,audio,lastSound=0,lastDraw,clock=0,debt=0
let side=0,follow=0,call=0,selected='8',room=null,joining=false,polling=false,cup=null,info,account=false
const panel=$('panel')

const token=localStorage.poolKey||=Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,'0')).join('')
const myTurn=()=>room?room.me===seat(g)&&room.players.length===g.size:!bot||g.turn===0
const ready=()=>phase==='aim'&&myTurn()&&!panel.open
const timeline=sharedClock()
let wire,flight,aimPreview,lastSignal=0,lastAim='',queued=false,lastPoll=0,refreshTimer
const copy=state=>structuredClone(state)
const nick=()=>info?.p.name||'Bạn'
const on=(id,f)=>$(id).onclick=async()=>{try{await f()}catch(e){warn(e.message)}}
const warn=s=>text(panel.open?'warning':'message',s)
function button(parent,label,fn,selected=false){
 const el=document.createElement('button');el.textContent=label
 el.onclick=async()=>{try{await fn()}catch(e){warn(e.message)}}
 el.classList.toggle('selected',selected);$(parent).append(el);return el
}
async function api(op,params={}){
 const access=await DoodlyAuth.access()
 const engine=['create','shot','again'].includes(op)
 const {url,key}=window.DOODLY_CONFIG
 const headers={'Content-Type':'application/json',...(engine?{'x-pool':token}:{apikey:key})}
 if(access)headers.Authorization='Bearer '+access
 const payload=engine?{op,...params}:{a:{op,...params,token}}
 const sent=performance.now()
 const resp=await fetch(engine?'/api/pool':url+'/rest/v1/rpc/pool_club_v2',{
  method:'POST',headers,body:JSON.stringify(payload),cache:'no-store',signal:AbortSignal.timeout(15000)
 })
 if(!resp.headers.get('content-type')?.includes('json'))throw Error('Máy chủ đang bận. Thử lại sau.')
 const result=await resp.json()
 if(!resp.ok)throw Error(result.error||result.message||'Kết nối thất bại')
 if(!engine||op==='create')timeline.record(sent,result?.serverMs)
 return result
}
function chatVisible(show){
 $('chatBox').hidden=!show
 $('chatToggle').setAttribute('aria-expanded',String(show))
 if(show){
  $('badge').hidden=true
  $('messages').scrollTop=$('messages').scrollHeight
 }
}
let latest=0,unread=0
function clearChat(){
 latest=unread=0
 text('messages','');text('chatError','')
 $('say').value='';$('badge').hidden=true
 chatVisible(false);$('chatToggle').hidden=true
}
function paintChat(data){
 if(!room||data.code!==room.code||!data.messages||data.msgId<=latest)return
 const log=$('messages'),bottom=log.scrollHeight-log.scrollTop-log.clientHeight<34
 const fresh=data.messages.filter(m=>m.id>latest)
 for(const m of fresh){
  const line=document.createElement('div'),name=document.createElement('b')
  name.textContent=m.name
  line.className=m.seat%2?'teamB':'teamA'
  line.append(name,document.createTextNode(m.body))
  log.append(line)
  if(m.seat!==room.me&&$('chatBox').hidden)unread++
 }
 while(log.childElementCount>50)log.firstElementChild.remove()
 latest=data.msgId
 if(bottom||fresh.at(-1)?.seat===room.me)log.scrollTop=log.scrollHeight
 if(unread){text('badge',String(unread));$('badge').hidden=false}
}
function toggleChat(show){
 unread=0;chatVisible(show)
 if(show&&!matchMedia('(pointer:coarse)').matches)$('say').focus()
}
on('chatToggle',()=>toggleChat($('chatBox').hidden))
on('hideChat',()=>toggleChat(false))
on('lobbyChat',()=>{panel.close();toggleChat(true)})
$('chatForm').onsubmit=async e=>{
 e.preventDefault()
 const body=$('say').value.trim()
 if(!body||!room||$('sendChat').disabled)return
 const code=room.code
 $('sendChat').disabled=true;text('chatError','')
 try{
  const response=await api('chat',{code,text:body})
  if(room?.code!==code)return
  paintChat(response)
  if($('say').value.trim()===body)$('say').value=''
  $('say').focus()
 }catch(e){text('chatError',e.message)}
 finally{$('sendChat').disabled=false}
}
function goHome(){
 if(!room||confirm('Về kho trò chơi? Bạn có thể vào lại bằng mã phòng khi phòng còn hoạt động.'))location.href='/'
}
on('library',goHome)
function sound(kind,strength){
 if(!audio||muted||strength<.15)return
 if(kind!=='pot'&&audio.currentTime-lastSound<.025)return
 lastSound=audio.currentTime
 const o=audio.createOscillator(),gain=audio.createGain()
 o.frequency.value={hit:1050,rail:340,pot:185,cue:680}[kind]
 const t=audio.currentTime,d=kind==='pot'?.22:.07
 o.frequency.exponentialRampToValueAtTime(80,t+d)
 gain.gain.setValueAtTime(Math.min(.22,strength*.06),t);gain.gain.exponentialRampToValueAtTime(.0001,t+d)
 o.connect(gain).connect(audio.destination);o.start();o.stop(t+d)
}
const pockets=['Trái trên','Trái dưới','Giữa trên','Giữa dưới','Phải trên','Phải dưới']
function hud(message){
 const over=g.winner!==null
 const t=over?g.winner:g.turn
 const label=room?'#'+room.code:cup?'Cúp '+(cup.index===2?'CK':'BK'+(cup.index+1)):bot?'Đấu máy':'Chung máy'
 text('mode',modes[g.mode]+' · '+label+' ⌄')
 sides.forEach((el,i)=>{
  el.classList.toggle('active',i===t)
  const grp=g.groups[i]
  const name=names[g.order[i]]||'Đang chờ'
  el.querySelector('b').textContent=name+(grp?(grp===1?' · Trơn':' · Sọc'):g.mode==='carom'?' · '+g.points[i]+'/5':'')
  const dots=el.querySelector('.dots');dots.replaceChildren()
  const total=g.mode==='carom'?5:g.mode==='8'?7:Number(g.mode)
  for(let j=1;j<=total;j++){
   const n=grp===2?j+8:j,b=g.balls.find(o=>o.n===n),dot=document.createElement('i')
   if(g.mode==='carom'){if(j<=g.points[i])dot.style.background='#ffcd68'}
   else if(b&&!b.out&&(grp||g.mode!=='8')){
    const color=colors[n>8?n-8:n]
    dot.style.background=n>8?'linear-gradient(white 24%, '+color+' 24% 76%,white 76%)':color
   }
   dots.append(dot)
  }
 })
 const aim=phase==='aim'&&myTurn()
 if(room&&g.size===4)for(let k=0;k<2;k++){
  const other=(g.order[k]+2)%4
  const b=sides[k].querySelector('b')
  b.title='Đồng đội · '+(names[other]||'Đang chờ')
 }
 for(const id of ['power','minus','plus','spin'])$(id).disabled=!aim
 $('shoot').disabled=over?!!room&&room.me!==0:!aim
 $('shoot').firstChild.nodeValue=over?(cup?'Giải đấu':'Ván mới'):'Đánh '
 $('call').hidden=g.mode!=='10'||over||!aim||legal(g)[0]?.n!==10
 text('call','Lỗ · '+pockets[call])
 const who=names[seat(g)]||'Khách'
 const target=over?'':g.mode==='carom'?(g.turn?'bi vàng':'bi trắng'):legal(g).length===1?'bi '+legal(g)[0].n:''
 const turn=room&&myTurn()?'Lượt bạn':who
 const winner=g.size===4?'Đội '+(t+1):names[t]
 text('message',message||(over?winner+' thắng!':phase==='wait'?'Chờ đủ người':phase==='place'?g.note+' · Chạm bàn đặt bi trắng':phase==='think'?'Máy đang ngắm':turn+' · '+(target||(!g.seq?'Phá bi':g.note))))
}
function resetSpin(){
 side=follow=0;updateSpin()
}
function updateSpin(){
 for(const el of document.querySelectorAll('#pad i,#spin i')){
  el.style.left=(50+side*42)+'%';el.style.top=(50-follow*42)+'%'
 }
 text('effect',(follow>.05?'Cu-lê tới':follow<-.05?'Trô lùi':'Tâm')+' '+Math.abs(Math.round(follow*100))+'% · '+(side<0?'Trái ':'Phải ')+Math.abs(Math.round(side*100))+'%')
}
function applyStyle(){
 const gear=info?.p.equip||{cue:'ash',felt:'green',fx:'plain'}
 if(room&&room.players[seat(g)])table.style({...(room.me===seat(g)?gear:room.players[seat(g)].equip),felt:room.me===0?gear.felt:room.players[0].equip.felt})
 else table.style(gear)
 lastDraw=null
}
function prepare(){
 flight=null;aimPreview=null;lastAim=''
 clock=0;drag=false;lastDraw=null;resetSpin();call=0;applyStyle()
 if(g.winner!==null){
  phase='over'
  if(cup){cup.winners[cup.index]=names[g.winner];drawCup()}
  if(room)api('me').then(profile).catch(()=>{})
 }else{
  phase=room&&room.players.length<g.size?'wait':!myTurn()?(room?'other':'think'):g.place?'place':'aim'
  angle=g.seq&&phase==='aim'&&g.mode!=='carom'?auto(g).angle:0
 }
 hud()
}
function start(cpu=false,players=null,mode=selected){
 if(room)return openTab('network')
 panel.close();bot=cpu
 if(!players)cup=null
 names=players||[info?.account?nick():cpu?'Bạn':'Người 1',cpu?'Máy':'Người 2']
 g=create(mode)
 $('power').value=82;$('power').oninput()
 prepare()
}
function controls(){
 const {x,y}=g.balls[0]
 return {angle,power:+$('power').value,side,follow,call,...(g.place?{x,y}:{})}
}
function beginFlight(a,start,rev,confirmed=false){
 flight={start,rev,confirmed,timeout:performance.now()+6500}
 aimPreview=null
 strike(a)
}
function finishFlight(){
 g=copy(room.g);prepare()
}
function signal(m){
 if(!room||!m)return
 if(m.kind==='refresh'){
  if(!m.rev||m.rev>room.rev||m.msgId>latest)schedule()
  return
 }
 if(m.rev!==room.rev||m.by!==seat(room.g)||room.me===m.by||m.round!==room.round)return
 if(m.kind==='cancel'){
  if(flight&&!flight.confirmed){finishFlight();schedule()}
  return
 }
 if(phase!=='other'||!validPreview(g,m.a)||!Number.isFinite(m.at))return
 const a=m.a
 if(g.place&&!free(g.balls,a.x,a.y))return
 if(m.kind==='strike'){
  const now=timeline.time()
  beginFlight(a,Math.min(now,Math.max(now-900,m.at)),m.rev)
 }else if(m.kind==='aim'){
  aimPreview=a
  if(g.place)Object.assign(g.balls[0],{x:a.x,y:a.y})
  lastDraw=null
 }
}
function publishAim(now){
 if(!wire?.live||phase!=='aim'||now-lastSignal<60)return
 const a=controls(),key=JSON.stringify(a)
 if(key===lastAim&&now-lastSignal<1900)return
 lastSignal=now;lastAim=key
 wire.send({kind:'aim',by:room.me,round:room.round,rev:room.rev,a,at:timeline.time()})
}
function strike(a){
 action=a;phase='strike';angle=a.angle;clock=0;drag=false
 if(g.place)Object.assign(g.balls[0],{x:a.x,y:a.y})
 hud(names[seat(g)]+' đang đánh')
}
async function shoot(){
 if(phase==='over'){
  if(cup)return openTab('cup')
  if(room)return sync(await api('again',{code:room.code}))
  return start(bot,null,g.mode)
 }
 if(!ready())return
 if(window.AudioContext){audio??=new AudioContext();audio.resume()}
 const a=controls()
 if(!room)return strike(a)
 const {code,rev,round,me}=room,at=timeline.time()
 beginFlight(a,at,rev)
 wire?.send({kind:'strike',by:me,round,rev,a,at})
 try{
  const res=await api('shot',{code,rev,action:a})
  if(room?.code===res.code)sync(res)
 }catch(e){
  if(room?.code!==code||room.rev!==rev)return
  wire?.send({kind:'cancel',by:me,round,rev})
  finishFlight();warn(e.message);schedule()
 }
}
function aim(e){
 if(!drag||!ready())return
 const p=table.point(e),c=g.balls[0]
 angle=Math.atan2(p.y-c.y,p.x-c.x)
}
$('stage').onpointerdown=e=>{
 if(phase==='place'){
  const {x,y}=table.point(e)
  if(!free(g.balls,x,y))return hud('Hãy chọn chỗ trống trên mặt bàn')
  Object.assign(g.balls[0],{x,y});phase='aim';angle=auto(g).angle;hud('Đã đặt bi · Ngắm và đánh');return
 }
 if(!ready())return
 drag=true;$('stage').setPointerCapture(e.pointerId);aim(e)
}
$('stage').onpointermove=aim
$('stage').onpointercancel=$('stage').onpointerup=()=>drag=false
$('power').oninput=()=>text('val',$('power').value+'%')
on('shoot',shoot)
on('left',()=>{table.rotate(-1);lastDraw=null})
on('right',()=>{table.rotate(1);lastDraw=null})
on('top',()=>{table.toggle();lastDraw=null})
on('crowd',()=>{text('crowd','Khán giả · '+(table.crowd()?'Bật':'Tắt'));lastDraw=null})
on('minus',()=>{if(ready())angle-=.004})
on('plus',()=>{if(ready())angle+=.004})
on('sound',()=>{$('sound').style.opacity=(muted=!muted)?.45:1})
on('cpu',()=>start(true));on('duo',()=>start(false))
on('spin',()=>openTab('english'));on('reset',resetSpin);on('ok',()=>panel.close())
on('call',()=>openTab('pocket'))
for(const n of [0,2,4,1,3,5])button('holes',pockets[n],()=>{call=n;hud();panel.close()})
function pad(e){
 const r=$('pad').getBoundingClientRect()
 const x=(e.clientX-r.left-r.width/2)/(.42*r.width),y=-(e.clientY-r.top-r.height/2)/(.42*r.height)
 const scale=Math.max(1,Math.hypot(x,y))
 side=x/scale;follow=y/scale;updateSpin()
}
$('pad').onpointerdown=e=>{$('pad').setPointerCapture(e.pointerId);pad(e)}
$('pad').onpointermove=e=>{if($('pad').hasPointerCapture(e.pointerId))pad(e)}
window.onkeydown=e=>{
 if(e.key==='Escape'&&!$('chatBox').hidden&&!panel.open){toggleChat(false);return}
 if(!ready()||e.target.closest('input,form,dialog,#chatBox'))return
 if(e.code==='Space'){e.preventDefault();if(!e.repeat)$('shoot').click()}
 if(e.code==='ArrowRight')angle+=.004
 if(e.code==='ArrowLeft')angle-=.004
}
const titles={games:'Chọn bàn',network:'Phòng Online',store:'Cửa hàng',rank:'Bảng xếp hạng',user:'Tài khoản Doodly',cup:'Cúp Doodly',english:'Điểm chạm bi',pocket:'Gọi lỗ bi 10'}
const rules={
 '8':'Bi màu vào lỗ hợp lệ đầu tiên chia nhóm trơn và sọc. Dọn hết nhóm, rồi đánh bi 8 ở cú tiếp theo. Rơi bi 8 sớm hoặc phạm lỗi khi bi 8 vào lỗ sẽ thua, kể cả cú phá.',
 '9':'Chạm bi có số nhỏ nhất trước. Đưa bi 9 vào bằng cú đánh hợp lệ để thắng, kể cả khi đánh kết hợp.',
 '10':'Chạm bi nhỏ nhất trước. Khi chỉ còn bi 10, chọn lỗ rồi đưa bi 10 vào đó để thắng. Bi 10 vào sớm hoặc sai lỗ được đặt lại và đổi lượt.',
 carom:'Carom tự do trên bàn không lỗ. Lượt đầu dùng bi trắng, đối thủ dùng bi vàng. Chạm đủ hai bi còn lại trong một cú để được một điểm và đánh tiếp. Chạm 5 điểm trước để thắng.'
}
function pick(mode){
 selected=mode;$('rule').value=mode;$('format').value=mode
 text('guide',rules[mode]+(mode==='carom'?'':' Rơi bi trắng, chạm sai bi hoặc không chạm băng và không vào lỗ sau va chạm sẽ cho đối thủ đặt bi trắng.'))
 for(const b of $('types').children)b.classList.toggle('selected',b.dataset.kind===mode)
}
for(const [id,name] of Object.entries(modes)){
 for(const k of ['rule','format'])$(k).add(new Option(name,id))
 const b=button('types',name,()=>pick(id));b.dataset.kind=id
 const ball=document.createElement('i');ball.textContent=id==='carom'?'●':id;b.prepend(ball)
}
function openTab(id){
 text('heading',titles[id]);text('warning','')
 for(const el of document.querySelectorAll('.page'))el.hidden=el.id!==id
 for(const el of document.querySelectorAll('.tabs button'))el.classList.toggle('selected',el.dataset.tab===id)
 if(id==='rank')rank().catch(e=>warn(e.message))
 if(id==='store')shop()
 if(id==='cup')drawCup()
 if(id==='games')pick(g.mode)
 if(!panel.open)panel.showModal()
}
for(const el of document.querySelectorAll('[data-tab]'))el.onclick=()=>openTab(el.dataset.tab)
on('mode',()=>openTab(room?'network':cup?'cup':'games'))
on('menu',()=>openTab('rank'));on('home',()=>openTab('games'));on('shop',()=>openTab('store'));on('close',()=>panel.close())
function drawCup(){
 if(!cup){text('bracket','');return}
 const {entries,winners,index}=cup
 const match=(a,b,n)=>(n<2?'Bán kết '+(n+1):'Chung kết')+' · '+a+' – '+b+(winners[n]?' → '+winners[n]:'')
 text('bracket','\n'+match(entries[0],entries[1],0)+'\n'+match(entries[2],entries[3],1)+'\n'+match(winners[0]||'?',winners[1]||'?',2)+'\n')
 if(winners[2])$('bracket').append('🏆 Vô địch · '+winners[2])
 else if(winners[index])button('bracket','Trận tiếp theo',()=>{
  cup.index++
  start(false,cup.index===2?winners.slice(0,2):entries.slice(2),cup.mode)
 },true)
 else button('bracket','Trở lại trận',()=>panel.close())
}
on('beginCup',()=>{
 if(room)return openTab('network')
 const entries=[...$('entries').children].map(o=>o.value.trim().slice(0,18))
 if(!entries.every(Boolean)||new Set(entries).size!==4)return warn('Nhập bốn tên khác nhau')
 cup={entries,winners:[],index:0,mode:$('format').value}
 start(false,entries.slice(0,2),cup.mode)
})
function profile(data){
 info=data;account=data.account
 const p=data.p
 $('nickname').value=p.name;$('nickname').readOnly=account
 text('who',p.name+' · '+(account?'Doodly':'Khách'))
 text('record',p.rating+' điểm · '+p.w+' thắng · '+p.l+' thua · '+p.coins+' xu bi-a')
 $('login').hidden=account;$('logout').hidden=!account
 text('privacy','Đăng nhập Doodly để đồng bộ hồ sơ bi-a trên các thiết bị. Xu bi-a và xếp hạng được tính riêng cho trò này.')
 if(account&&!room&&!cup){names[0]=p.name;hud()}
 applyStyle()
}
async function identity(){
 profile(await api('me',{name:'Cơ thủ '+token.slice(0,4)}))
}
$('login').onsubmit=async e=>{
 e.preventDefault()
 if(room)return warn('Rời phòng trước khi đổi tài khoản')
 try{
  await DoodlyAuth.login($('username').value,$('password').value)
  $('password').value='';await identity();text('warning','')
 }catch(e){warn(e.message)}
}
on('logout',async()=>{
 if(room)return warn('Rời phòng trước khi đăng xuất')
 await DoodlyAuth.logout();location.reload()
})
function shop(){
 if(!info)return warn('Chưa kết nối máy chủ')
 text('wallet',info.p.coins+' xu bi-a · Thắng trận Online nhận 80 xu, thua nhận 20 xu.')
 text('catalog','')
 for(const [type,title] of [['cue','Gậy cơ'],['felt','Nỉ bàn'],['fx','Hiệu ứng bi']]){
  const h=document.createElement('h4');h.textContent=title;$('catalog').append(h)
  for(const [kind,id,label,cost,color] of catalog){
   if(type!==kind)continue
   const active=info.p.equip[kind]===id,owned=info.p.items.includes(id)
   const el=button('catalog',label,async()=>{
    if(!owned&&!confirm('Mua '+label+' với '+cost+' xu bi-a?'))return
    profile(await api('equip',{item:id}));shop()
   },active)
   const i=document.createElement('i');i.style.background=color;el.prepend(i)
   const small=document.createElement('small');small.textContent=active?'Đang dùng':owned?'Trang bị':cost+' xu';el.append(small)
  }
 }
}
async function rank(){
 const list=await api('rank')
 text('board',list.length?'':'Chưa có trận hoàn tất. Hãy chơi một ván trong phòng Online.')
 list.forEach((p,i)=>{
  const el=document.createElement('div')
  el.textContent=(i+1)+'. '+p.name+' · '+p.rating+' điểm · '+p.w+' thắng / '+p.l+' thua';$('board').append(el)
 })
}
function disconnect(){
 wire?.close();wire=null;flight=null;clearTimeout(refreshTimer)
 clearChat();room=null;history.replaceState(null,'',location.pathname)
 $('lobby').hidden=false;$('waiting').hidden=true;start(true)
}
function sync(data){
 const old=room
 if(old&&data.rev<old.rev)return
 if(!data.g&&old)data.g=old.g
 if(!old||old.channel!==data.channel){
  wire?.close()
  wire=connect(data.channel,signal,schedule)
 }
 room=data;names=data.players.map(p=>p.name)
 $('chatToggle').hidden=false
 paintChat(data)
 $('waiting').hidden=false;$('lobby').hidden=true
 text('roomName',modes[data.g.mode]+' · Phòng '+data.code+' · '+names.length+'/'+data.g.size)
 text('seats',data.players.map((p,i)=>'Đội '+(i%2+1)+' · '+p.name+(i===data.me?' (bạn)':'')+(p.here?'':' · Mất kết nối')).join('\n'))
 $('link').value=location.origin+'/bia/?room='+data.code
 if(old&&old.rev===data.rev){
  if(JSON.stringify(old.players.map(p=>p.equip))!==JSON.stringify(data.players.map(p=>p.equip)))applyStyle()
  return
 }
 bot=false;cup=null
 if(data.players.length===data.g.size&&(!old||old.players.length<data.g.size))panel.close()
 const now=timeline.time()
 // A prediction never grants a turn. Only the committed revision unlocks input.
 if(old&&flight&&!flight.confirmed&&flight.rev+1===data.rev&&old.round===data.round&&data.last&&matches(action,data.last.action)){
  flight.confirmed=true
  if(data.readyMs<=now)finishFlight()
  return
 }
 const before=old?.round===data.round?old.g:data.previous
 if(before&&data.g.seq===before.seq+1&&data.last&&data.readyMs>now){
  g=copy(before)
  beginFlight(data.last.action,data.startedMs??now,data.rev-1,true);return
 }
 finishFlight()
}
async function join(op){
 if(joining||room)return
 joining=true
 try{
  const nickname=$('nickname').value.trim()
  if(!account&&nickname)profile(await api('name',{name:nickname}))
  const data=await api(op,{mode:$('rule').value,size:+$('size').value,code:$('code').value.trim()})
  history.replaceState(null,'','?room='+data.code)
  sync(data)
 }finally{joining=false}
}
on('create',()=>join('create'));on('join',()=>join('join'))
on('resume',()=>panel.close())
on('copy',async()=>{
 $('link').select()
 if(navigator.clipboard)await navigator.clipboard.writeText($('link').value)
 else if(!document.execCommand('copy'))return warn('Hãy sao chép liên kết đã chọn')
 warn('Đã sao chép link mời')
})
on('leave',async()=>{
 if(!confirm('Rời phòng? Ván đang chơi sẽ đóng cho cả phòng.'))return
 await api('leave',{code:room.code});disconnect()
})
function schedule(){
 clearTimeout(refreshTimer)
 refreshTimer=setTimeout(refresh,Math.max(0,lastPoll+110-performance.now()))
}
async function refresh(){
 if(!room||document.hidden)return
 if(polling){queued=true;return}
 const code=room.code
 polling=true;lastPoll=performance.now()
 try{
  const data=await api('state',{code,since:room.rev,after:latest})
  if(code===room?.code)sync(data)
 }catch(e){
  if(room?.code===code){
   if(e.message==='Phòng đã đóng'||e.message==='Bạn chưa tham gia')disconnect()
   warn(e.message)
  }
 }finally{
  polling=false
  if(queued){queued=false;schedule()}
 }
}
setInterval(()=>{
 if(!room||polling||document.hidden)return
 const interval=flight&&!flight.confirmed?500:wire?.live?3000:650
 if(performance.now()-lastPoll>=interval)refresh()
},150)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule()})
window.addEventListener('online',schedule)
setInterval(()=>{if(account)identity().catch(e=>warn(e.message))},1800000)
pick('8');start(true)
identity().catch(e=>warn(e.message))
const invitation=new URLSearchParams(location.search).get('room')
if(invitation){$('code').value=invitation;openTab('network')}
let prev=performance.now()
function frame(now){
 const elapsed=Math.max(0,Math.min(.12,(now-prev)/1000));prev=now
 if(!panel.open||room){
  const before=clock
  clock=flight?flightTime(clock,timeline.time(),flight.start):clock+elapsed
  if(room)publishAim(now)
  if(phase==='other'&&aimPreview&&room){
   const d=aimPreview.angle-angle
   angle+=Math.atan2(Math.sin(d),Math.cos(d))*Math.min(1,elapsed*23)
   if(Math.abs(d)<.0001)angle=aimPreview.angle
  }
  if(flight&&!flight.confirmed&&now>flight.timeout){
   finishFlight();schedule()
  }else if(flight?.confirmed&&timeline.time()>=room.readyMs){
   finishFlight()
  }
  if(phase==='think'&&clock>1.12){
   const a=auto(g)
   a.angle+=(Math.random()-.5)*.025
   strike({...a,x:g.balls[0].x,y:g.balls[0].y})
  }
  if(phase==='strike'&&clock>.26){
   phase='move';debt=0;sound('cue',5);shot=begin(g,action)
  }
  if(phase==='move'){
   debt+=Math.max(0,clock-Math.max(.26,before))
   while(debt>=DT){
    debt-=DT
    const moving=step(g.balls,shot,debt>.1?undefined:sound)
    table.roll(g.balls,g.turn,DT)
    if(!moving){
     if(flight){phase='confirm';hud('Đang chốt lượt…');schedule()}
     else {g=settle(g,shot);prepare()}
     break
    }
   }
  }
 }
 const key=[phase,angle,side,follow,g.balls[0].x,g.balls[0].y,$('power').value,innerWidth,innerHeight].join('/')
 if(key!==lastDraw||['move','strike'].includes(phase)){
  lastDraw=key
  const pulling=phase==='strike'
  const shown=pulling?action:aimPreview
  const charge=(shown?.power??+$('power').value)/100
  const reach=pulling ? .19+.52*charge+.12*Math.sin(Math.min(1,clock/.26)*Math.PI)-(.52*charge+.027)*(clock/.26)**3:.19+.52*charge
  table.draw(g.balls,angle,['aim','strike','think'].includes(phase)||!!aimPreview,reach,g.turn,shown?.side??side,shown?.follow??follow)
 }
 requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
