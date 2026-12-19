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
    node.disabled=disabled||node.dataset.unaffordable==='true';
  }
  if(!disabled && onlineRoom) $('start').disabled=game.players.length<(game.mode==='team'?4:2);
}
async function requestRoom(op, room, args) {
  const cfg=window.DOODLY_CONFIG;
  const access=await window.DoodlyAuth.access();
  if(!access && cityAccount) throw Error('Phiên đã hết hạn. Tải lại để đăng nhập.');
  const response=await fetch(cfg.url+'/rest/v1/rpc/doodly_city40_action',{
    method:'POST',
    headers:{apikey:cfg.key,...(access?{Authorization:'Bearer '+access}:{}),'Content-Type':'application/json'},
    body:JSON.stringify({op,room,token:credential,args}),
    signal:AbortSignal.timeout(10000)
  });
  const data=await response.json();
  if(data.serverNow)window.turnClockUI.align(data.serverNow);
  if(!response.ok) {
    if(data.code==='P0001') throw Error(data.message);
    if(data.code==='PGRST202') throw Error('Máy chủ chưa cập nhật chế độ online.');
    throw Error('Máy chủ đang bận. Vui lòng thử lại.');
  }
  return data;
}
function scheduleSync(delay=1700) {
  clearTimeout(polling);
  if(onlineRoom) polling=setTimeout(()=>sendAction('sync'),document.hidden?10000:delay);
}
function drawLobby(initial=false) {
  $('setup').hidden=true;
  $('lobby').hidden=false;
  $('play').hidden=true;
  clearTimeout(timer);
  window.cityView?.stop();
  window.chanceUI?.reset();
  for(const modal of document.querySelectorAll('dialog[open]'))modal.close();
  if(initial||$('roomChat').parentNode!==$('lobby')){
    $('lobby').append($('roomChat'));
    resetCityChat();
  }else receiveChat(onlineRoom);
  $('code').textContent=onlineRoom.code;
  $('invite').value=location.href;
  $('settings').textContent=cities[game.city].name+' · '+(game.initialCash??1500)+' xu · '+(game.mode==='rush'?'12 phút':game.mode==='classic'?'Không giới hạn vòng':game.limit+' vòng')+' · '+(game.seconds??90)+' giây/lượt · '+game.players.length+'/4';
  drawPreferences();
  $('settings').textContent+=' · '+variants[game.mode||'standard'][0]+' · Bot '+({easy:'dễ',normal:'vừa',hard:'khó'}[game.skill]||'vừa');
  $('inviteFriend').hidden=!cityAccount;
  $('guests').replaceChildren();
  game.players.forEach((p,index)=>{
    const row=element('div','','player');
    row.style.setProperty('--color',colors[index]);
    row.innerHTML=portrait(index);
    row.append(element('b',p.name+(index===onlineRoom.me?' (bạn)':'')));
    if(!index) row.append(element('small','Chủ phòng'));
    if(p.bot){
      row.append(element('small','Máy'));
      if(onlineRoom.me===0)row.append(marketButton('Gỡ bot',()=>sendAction('remove_bot',{seat:index})));
    }
    $('guests').append(row);
  });
  $('start').hidden=onlineRoom.me!==0;
  $('waiting').textContent=game.mode==='team'&&game.players.length<4?'Cần đủ 4 ghế cho trận 2v2. Mời bạn hoặc thêm bot.':game.players.length<2?'Mời bạn hoặc thêm bot để bắt đầu.':
    onlineRoom.me===0?'Bạn có thể bắt đầu hoặc chờ thêm bạn bè.':'Đang chờ chủ phòng bắt đầu…';
}
async function applyRoom(data) {
  if(data.unchanged){receiveChat(data);return;}
  if(onlineRoom?.revision!==data.revision||onlineRoom?.expired!==data.expired)$('marketDialog').close();
  const initial=!onlineRoom;
  const wasWaiting=initial || game.phase==='lobby'||game.matchId!==data.state.matchId;
  if(wasWaiting&&!initial){
    for(const modal of document.querySelectorAll('dialog[open]'))modal.close();
  }
  const motion=data.state.motion;
  if(!wasWaiting && data.state.phase!=='lobby' && motion && motion.id!==game.motion?.id){
    await animateJourney(motion);
  }
  const previousTurn=game?.turn;
  onlineRoom=data;
  tourConnect(data.state.channel);
  game=data.state;
  if(initial) {
    history.replaceState(null,'','?room='+data.code);
    previousCode=data.code;
    try {if(!cityAccount) localStorage.setItem(lastRoomKey,data.code);} catch {}
    $('copied').textContent='';
    window.scrollTo(0,0);
  }
  if(game.phase==='lobby') return drawLobby(initial);
  if(!initial&&game.turn!==previousTurn){
    for(const d of document.querySelectorAll('dialog[open]'))d.close();
  }
  $('lobby').hidden=true;
  game.tiles=makeTiles(cities[game.city],game.mode);
  for(const [pos,tile] of Object.entries(game.lots)) Object.assign(game.tiles[pos],tile);
  $('back').textContent=game.phase==='over'?'Rời phòng':'Rời ván';
  if(wasWaiting) openBoard();
  else {render();receiveChat(data);}
}
function returnToSetup() {
  clearTimeout(polling);
  for(const modal of document.querySelectorAll('dialog[open]'))modal.close();
  onlineRoom=null;
  clearCityChat();
  tourConnect(null);
  previousCode=null;
  try {if(!cityAccount) localStorage.removeItem(lastRoomKey);} catch {}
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
    if(!onlineRoom || code!==onlineRoom.code) return;
    if(op!=='leave' && revision!==onlineRoom.revision){
      showNetwork('Phòng vừa thay đổi. Hãy kiểm tra lượt và thử lại.');
      return;
    }
  }
  if(busy || !credential) return;
  busy=true;
  clearTimeout(polling);
  if(op!=='sync' || !onlineRoom) lockButtons(true);
  let delay=1700;
  // A sync finishes only after rendering and releasing the action lock.
  let finishSync;
  if(op==='sync') pendingSync=new Promise(resolve=>{finishSync=resolve;});
  try {
    const result=await requestRoom(op,code||'',{...args,seq:chatSeq,revision:onlineRoom?.revision});
    showNetwork('');
    if(op==='leave') returnToSetup();
    else await applyRoom(result);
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
    finishSync?.();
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
  try {if(!cityAccount) localStorage.setItem('doodly.city.name',name);} catch {}
  sendAction(op,{...options,name},op==='join'?code:'');
}
function onlineControls() {
  if(game.turn!==onlineRoom.me) {
    const waiting=game.players[onlineRoom.me].out?'Bạn đang xem ván đấu':'Đang chờ '+player().name+'…';
    $('action').append(element('small',waiting));

  } else if(game.phase==='draw') {
    action('Rút lá bài',drawChance);
  } else if(game.phase==='roll') {
    if(player().jail)return jailControls();
    action('Tung xúc xắc',()=>sendAction('roll'));
    travelOptions();
  } else if(game.phase==='offer')offerControls();
  else action(game.doubles?'Nhận lượt thêm':'Hết lượt',()=>sendAction('next'));
}
function exitOnline() {
  if(game.phase==='over') return sendAction('leave');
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
$('start').onclick=async()=>{
  if(!$('hostPrefs').reportValidity())return;
  if(preferencesChanged()){
    await sendAction('configure',roomPreferences(true));
    if(!onlineRoom||game.phase!=='lobby'||preferencesChanged())return;
  }
  await sendAction('start');
};
$('reconnect').onclick=()=>sendAction('sync',{},previousCode);
try {
  credential=localStorage.getItem('doodly.city.seat');
  if(!credential) {
    const bytes=crypto.getRandomValues(new Uint8Array(32));
    const token=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    localStorage.setItem('doodly.city.seat',token);
    credential=token;
  }
  if(!DoodlyAuth.signed()) previousCode=localStorage.getItem(lastRoomKey);
  if(!DoodlyAuth.signed()) $('nickname').value=localStorage.getItem('doodly.city.name')||'';
} catch {credential=null;}
const invitedCode=new URLSearchParams(location.search).get('room');
async function initializeCity() {
  let warning='';
  if(DoodlyAuth.signed()) {
    $('account').textContent='Đang đồng bộ…';
    lockButtons(true);
    try {
      cityAccount=await requestRoom('profile','',{});
      previousCode=cityAccount.room;
      $('account').textContent=window.DOODLY_OFFLINE?'Demo · Thoát':cityAccount.name||'Tài khoản Doodly';
      $('nickname').value=cityAccount.name||'';
      $('nickname').readOnly=!!cityAccount.name;
      const seat=$('seats').firstElementChild;
      seat.querySelector('input').value=cityAccount.name||'';
      seat.querySelector('img').src='/avatars/'+(avatarFiles[cityAccount.avatar]||'cat')+'.webp';
    } catch(error) {
      $('account').textContent='Tài khoản';
      warning=error.message;
    } finally {lockButtons(false);}
  }
  setMode(invitedCode!==null || !!previousCode);
  if(cityAccount){
    if(new URLSearchParams(location.search).has('career'))careerPanel();
    else loadCareer();
  }
  if(warning) showNetwork(warning);
  if(invitedCode!==null) {
    $('joinCode').value=roomCode(invitedCode);
    if(credential && previousCode===roomCode(invitedCode)) sendAction('sync',{},previousCode);
    else $('nickname').focus();
  }
}
let cityAccount=null;
initializeCity();
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden && onlineRoom && !busy) scheduleSync(0);
});
