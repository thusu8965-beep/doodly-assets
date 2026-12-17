'use strict';
const lastRoomKey='doodly.city.online';
const roomPattern=/^[A-F0-9]{8}$/;
let polling;
let busy=false;
let pendingSync;
let credential;
let previousCode;

function setMode(online) {
  $('online').hidden=!online;
  $('localMode').setAttribute('aria-pressed',String(!online));
  $('netMode').setAttribute('aria-pressed',String(online));
  $('begin').textContent=online?'Tạo phòng →':'Bắt đầu chơi →';
  $('countLabel').hidden=online;
  $('seats').hidden=online;
  $('resume').hidden=online || !saved;
  $('joinError').textContent='';
  $('notice').textContent='';
  $('network').hidden=true;
  $('reconnect').hidden=!previousCode;
  if(previousCode) $('reconnect').textContent='Trở lại phòng '+previousCode;
}
function roomCode(value) {
  let input=value.trim();
  try {input=new URL(input).searchParams.get('room')||'';} catch {}
  return input.trim().toUpperCase();
}
function showNetwork(text) {
  $('network').hidden=!text;
  $('network').textContent=text;
}
function lockButtons(disabled) {
  for(const node of document.querySelectorAll('#setup button,#start,#leave,#back,#action button')) {
    node.disabled=disabled;
  }
  if(!disabled && onlineRoom) $('start').disabled=game.players.length<2;
}
async function requestRoom(op, room, args) {
  const cfg=window.DOODLY_CONFIG;
  const response=await fetch(cfg.url+'/rest/v1/rpc/doodly_city_action',{
    method:'POST',
    headers:{apikey:cfg.key,'Content-Type':'application/json'},
    body:JSON.stringify({op,room,token:credential,args}),
    signal:AbortSignal.timeout(10000)
  });
  const data=await response.json();
  if(!response.ok) {
    if(data.code==='P0001') throw Error(data.message);
    if(data.code==='PGRST202') throw Error('Máy chủ chưa cập nhật chế độ online.');
    throw Error('Máy chủ đang bận. Vui lòng thử lại.');
  }
  return data;
}
function scheduleSync(delay=1700) {
  clearTimeout(polling);
  if(onlineRoom && game.phase!=='over') polling=setTimeout(()=>sendAction('sync'),document.hidden?10000:delay);
}
function drawLobby() {
  $('setup').hidden=true;
  $('lobby').hidden=false;
  $('code').textContent=onlineRoom.code;
  $('invite').value=location.href;
  $('settings').textContent=cities[game.city].name+' · '+game.limit+' lượt · '+game.players.length+'/4';
  $('guests').replaceChildren();
  game.players.forEach((p,index)=>{
    const row=element('div','','player');
    row.style.setProperty('--color',colors[index]);
    row.innerHTML=portrait(index);
    row.append(element('b',p.name+(index===onlineRoom.me?' (bạn)':'')));
    if(!index) row.append(element('small','Chủ phòng'));
    $('guests').append(row);
  });
  $('start').hidden=onlineRoom.me!==0;
  $('waiting').textContent=game.players.length<2?'Mời thêm ít nhất một người để bắt đầu.':
    onlineRoom.me===0?'Bạn có thể bắt đầu hoặc chờ thêm bạn bè.':'Đang chờ chủ phòng bắt đầu…';
}
function applyRoom(data) {
  if(data.unchanged) return;
  const initial=!onlineRoom;
  const wasWaiting=initial || game.phase==='lobby';
  onlineRoom=data;
  game=data.state;
  if(initial) {
    history.replaceState(null,'','?room='+data.code);
    previousCode=data.code;
    try {localStorage.setItem(lastRoomKey,data.code);} catch {}
    $('copied').textContent='';
    window.scrollTo(0,0);
  }
  if(game.phase==='lobby') return drawLobby();
  $('lobby').hidden=true;
  game.tiles=makeTiles(cities[game.city]);
  for(const [pos,tile] of Object.entries(game.lots)) Object.assign(game.tiles[pos],tile);
  if(game.die && land().price && game.phase!=='over') {
    const note=game.phase==='offer'?'Thuê '+rent(land())+' xu':game.message;
    game.message=land().name+' · '+note;
  }
  $('back').textContent=game.phase==='over'?'Về sảnh':'Rời ván';
  if(wasWaiting) openBoard();
  else render();
}
function returnToSetup() {
  clearTimeout(polling);
  onlineRoom=null;
  previousCode=null;
  try {localStorage.removeItem(lastRoomKey);} catch {}
  history.replaceState(null,'',location.pathname);
  $('back').textContent='Đổi ván';
  $('lobby').hidden=true;
  $('joinCode').value='';
  setup();
  setMode(true);
}
async function sendAction(op,args={},code=onlineRoom?.code) {
  if(pendingSync && op!=='sync') {
    const revision=onlineRoom?.revision;
    await pendingSync;
    if(!onlineRoom || revision!==onlineRoom.revision) return;
  }
  if(busy || !credential) return;
  busy=true;
  clearTimeout(polling);
  if(op!=='sync' || !onlineRoom) lockButtons(true);
  let delay=1700;
  try {
    const request=requestRoom(op,code||'',{...args,revision:onlineRoom?.revision});
    if(op==='sync') pendingSync=request.catch(()=>null);
    const result=await request;
    showNetwork('');
    if(op==='leave') returnToSetup();
    else applyRoom(result);
  } catch(error) {
    const offline=error.name==='TimeoutError'||error instanceof TypeError;
    const text=offline?'Mất kết nối. '+(onlineRoom?'Đang kết nối lại…':'Hãy thử lại.'):error.message;
    if(onlineRoom && /Phòng không tồn tại|chưa tham gia/.test(text)) returnToSetup();
    if(onlineRoom) showNetwork(text);
    else {
      $('joinError').textContent=text;
      $('joinError').scrollIntoView({block:'nearest'});
    }
    if(!onlineRoom && op!=='create') $('joinCode').focus();
    delay=offline?3200:500;
  } finally {
    pendingSync=null;
    busy=false;
    lockButtons(false);
    scheduleSync(delay);
  }
}
function enterRoom(op, options={}) {
  const name=$('nickname').value.trim();
  const code=roomCode($('joinCode').value);
  $('joinError').textContent='';
  if(!credential) {
    $('joinError').textContent='Cho phép lưu dữ liệu trang web để giữ ghế online.';
    $('joinError').scrollIntoView({block:'nearest'});
    return;
  }
  if(!name) {
    $('nickname').focus();
    $('joinError').textContent='Nhập tên của bạn để chơi online.';
    return;
  }
  if(op==='join' && !roomPattern.test(code)) {
    $('joinCode').focus();
    $('joinError').textContent='Nhập mã phòng 8 ký tự hoặc link mời hợp lệ.';
    return;
  }
  try {localStorage.setItem('doodly.city.name',name);} catch {}
  sendAction(op,{...options,name},op==='join'?code:'');
}
function onlineControls() {
  if(game.turn!==onlineRoom.me) {
    const waiting=game.players[onlineRoom.me].out?'Bạn đang xem ván đấu':'Đang chờ '+player().name+'…';
    $('action').append(element('small',waiting));
    if(onlineRoom.expired) action('Bỏ qua lượt quá giờ',()=>sendAction('skip'));
  } else if(game.phase==='roll') {
    action('Tung xúc xắc',()=>sendAction('roll'));
  } else if(game.phase==='offer') {
    action((land().owner===null?'Mua đất':'Xây quán')+' · '+cost(),()=>sendAction('buy'));
    action('Bỏ qua',()=>sendAction('next'),false);
  } else action('Hết lượt',()=>sendAction('next'));
}
function exitOnline() {
  if(game.phase==='over') return returnToSetup();
  if(game.phase==='lobby'||confirm('Rời ván sẽ bỏ cuộc và trả lại đất. Bạn muốn rời ván?')) sendAction('leave');
}
async function copyInvite(value) {
  try {
    await navigator.clipboard.writeText(value);
    $('copied').textContent='Đã sao chép. Gửi cho bạn bè để vào phòng.';
  } catch {
    const field=$('invite');
    field.value=value;
    field.select();
    const copied=document.execCommand('copy');
    if(copied) {
      field.value=location.href;
      $('copied').textContent='Đã sao chép. Gửi cho bạn bè để vào phòng.';
      return;
    }
    field.onblur=()=>{field.value=location.href;};
    $('copied').textContent='Hãy sao chép link hoặc mã phòng bên trên.';
  }
}
$('localMode').onclick=()=>setMode(false);
$('netMode').onclick=()=>setMode(true);
$('joinForm').onsubmit=e=>{e.preventDefault();enterRoom('join');};
$('copyCode').onclick=()=>copyInvite(onlineRoom.code);
$('copyInvite').onclick=()=>copyInvite(location.href);
$('leave').onclick=exitOnline;
$('start').onclick=()=>sendAction('start');
$('reconnect').onclick=()=>sendAction('sync',{},previousCode);
try {
  credential=localStorage.getItem('doodly.city.seat');
  if(!credential) {
    const bytes=crypto.getRandomValues(new Uint8Array(32));
    const token=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    localStorage.setItem('doodly.city.seat',token);
    credential=token;
  }
  previousCode=localStorage.getItem(lastRoomKey);
  $('nickname').value=localStorage.getItem('doodly.city.name')||'';
} catch {credential=null;}
const invitedCode=new URLSearchParams(location.search).get('room');
setMode(invitedCode!==null || !!previousCode);
if(invitedCode!==null) {
  $('joinCode').value=roomCode(invitedCode);
  if(credential && previousCode===roomCode(invitedCode)) sendAction('sync',{},previousCode);
  else $('nickname').focus();
}
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden && onlineRoom && !busy) scheduleSync(0);
});
