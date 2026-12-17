'use strict';
(() => {
const $=id=>document.getElementById(id), AVATARS=[{id:'cat',name:'Mèo phiêu lưu'},{id:'frog',name:'Ếch khám phá'},{id:'panda',name:'Panda DJ'},{id:'fox',name:'Cáo phi công'},{id:'koala',name:'Koala năng động'},{id:'penguin',name:'Cánh cụt mùa đông'},{id:'bear',name:'Gấu nắng vàng'},{id:'rabbit',name:'Thỏ hồng'},{id:'cat',name:'Mèo Hoàng kim',skin:'gold'},{id:'panda',name:'Panda Thiên hà',skin:'galaxy'},{id:'fox',name:'Cáo Hỏa diệm',skin:'fire'},{id:'rabbit',name:'Thỏ Ánh trăng',skin:'moon'},{"id":"skin12","name":"Mèo Phù thủy màu","src":"/avatars/skin12.webp?v=3.1.1"},{"id":"skin13","name":"Ếch Thủy mặc","src":"/avatars/skin13.webp?v=3.1.1"},{"id":"skin14","name":"Panda Họa sĩ sao","src":"/avatars/skin14.webp?v=3.1.1"},{"id":"skin15","name":"Cáo Cọ lửa","src":"/avatars/skin15.webp?v=3.1.1"},{"id":"skin16","name":"Koala Vườn hoa","src":"/avatars/skin16.webp?v=3.1.1"},{"id":"skin17","name":"Cánh cụt Băng mực","src":"/avatars/skin17.webp?v=3.1.1"},{"id":"skin18","name":"Gấu Mật ong","src":"/avatars/skin18.webp?v=3.1.1"},{"id":"skin19","name":"Thỏ Bút phấn","src":"/avatars/skin19.webp?v=3.1.1"}];
const cfg=window.DOODLY_CONFIG;
let state=null, code='', cursor=0, paintKey='', avatar=Number(localStorage.getItem('doodly-avatar')||0), queue=Promise.resolve(),pollTimer,toastTimer,offset=0,requestActive=0,failures=0,lastMessages='',lastOverlay='',lastPlayers='',generation=0;
let token=sessionStorage.getItem('doodly-token');
if(!token){token=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');sessionStorage.setItem('doodly-token',token);}
if(!Number.isInteger(avatar)||avatar<0||avatar>=AVATARS.length)avatar=0;
const nameStored=localStorage.getItem('doodly-name');if(nameStored)$('name').value=nameStored;
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function toast(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,4500);}
function button(text,cls,fn){const b=el('button',cls,text);b.type='button';b.addEventListener('click',fn);return b;}
function portrait(index,cls='avatar-portrait',decorative=false,frame=''){
 const i=Number.isInteger(index)&&index>=0&&index<AVATARS.length?index:0,a=AVATARS[i],img=el('img',cls);
 const legacy=a.src||window.DOODLY_AVATAR_IMAGES?.[a.id]||'/avatars/'+a.id+'.webp?v=1.3.3';
 const artwork=window.DoodlyItemArt?.url('skin'+i);
 img.src=artwork||legacy;
 if(artwork)img.addEventListener('error',()=>{img.src=legacy;if(a.skin)img.classList.add('skin-'+a.skin);},{once:true});
 img.alt=decorative?'':a.name;img.width=256;img.height=256;img.draggable=false;img.decoding='async';if(a.skin&&!artwork)img.classList.add('skin-'+a.skin);if(!['frame_rainbow','frame_fire','frame_aurora','frame_ink','frame_petals','frame_stardust',"frame_gilded_quill","frame_solar_palette","frame_crimson_myth"].includes(frame))return img;const wrap=el('span',cls+' doodly-framed'),overlay=el('span','doodly-frame-overlay');wrap.dataset.frame=frame;img.classList.remove(cls);img.classList.add('doodly-frame-avatar');overlay.setAttribute('aria-hidden','true');wrap.append(img,overlay);return wrap;
}
function selectAvatar(i){if(i>7&&!window.DoodlyShop?.owns('skin'+i))return;avatar=i;localStorage.setItem('doodly-avatar',i);drawAvatars();window.DoodlyShop?.selectionChanged();window.DoodlyProfile?.selectionChanged();}
function drawAvatars(){
 const row=$('avatars'),shop=$('shopAvatars');
 const active=document.activeElement,focused=active?.dataset.avatarIndex,wasShop=shop.contains(active),wasHome=row.contains(active);
 row.replaceChildren();shop.replaceChildren();
 AVATARS.slice(0,8).forEach((a,i)=>{
  const selected=avatar===i,b=button(undefined,'avatar-choice'+(selected?' active':''),()=>selectAvatar(i));
  b.dataset.avatarIndex=i;b.title=a.name;b.setAttribute('aria-label','Hình đại diện '+a.name);b.setAttribute('aria-pressed',String(selected));b.append(portrait(i,'avatar-portrait',true));row.append(b);
  const card=button(undefined,'shop-item'+(selected?' active':''),()=>selectAvatar(i));card.dataset.avatarIndex=i;card.setAttribute('aria-label',a.name+(selected?' – Đang dùng':' – Chọn'));card.setAttribute('aria-pressed',String(selected));
  card.append(portrait(i,'shop-portrait',true),el('span','avatar-name',a.name),el('span','avatar-status',selected?'Đang dùng':'Miễn phí · Chọn'));shop.append(card);
 });
 for(let i=8;i<AVATARS.length;i++){if(!window.DoodlyShop?.owns('skin'+i))continue;const selected=i===avatar,b=button(undefined,'avatar-choice'+(selected?' active':''),()=>selectAvatar(i));b.dataset.avatarIndex=i;b.title=AVATARS[i].name;b.setAttribute('aria-label',AVATARS[i].name);b.setAttribute('aria-pressed',String(selected));b.append(portrait(i,'avatar-portrait',true));row.append(b);}
 $('selectedAvatarName').textContent=AVATARS[avatar].name;
 if(focused!==undefined&&(wasShop||wasHome))(wasShop?shop:row).querySelector('[data-avatar-index="'+focused+'"]')?.focus({preventScroll:true});
}drawAvatars();
const board=window.DoodlyDrawing.create({act,toast});
async function request(action,payload={},targetCode=code){
 let access;try{access=await window.DoodlyAuth?.access();}catch(e){if(e.authExpired)showAuthGate(e.message);throw e;}let response,data;try{response=await fetch(cfg.url+'/rest/v1/rpc/doodly_party_action',{method:'POST',headers:{apikey:cfg.key,'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},body:JSON.stringify({a:action,token,code:targetCode,payload:{cursor,paint_turn:state?.turn??null,paint_epoch:state?.epoch??null,...payload}}),signal:AbortSignal.timeout(15000),cache:'no-store'});
 data=await response.json();}catch(e){console.warn('Doodly network',e.name);throw new Error('Kết nối gián đoạn. Thử lại nhé.');}if(!response.ok){const msg=String(data.message||'');console.warn('Doodly RPC',response.status,data.code);throw new Error(data.code==='P0001'?msg:'Không thể kết nối. Thử lại nhé.');}return data;
}
const shop=window.DoodlyShop?.init({request,act,toast,portrait,selectAvatar,drawAvatars,getAvatar:()=>avatar,getState:()=>state});
function act(action,payload={},quiet=false){
 const g=generation;
 const job=queue.then(async()=>{if(g!==generation)return;requestActive++;try{const next=await request(action,payload);if(g!==generation)return next;failures=0;setConnection('Đã kết nối');if(action==='draw')board.ack(payload);if(action!=='leave')apply(next,action,payload);return next;}finally{requestActive--;}});
 queue=job.catch(()=>{});
 return job.catch(e=>{if(g===generation){if(!quiet)toast(e.message);if(/chưa tham gia|hết hạn|Không tìm thấy/.test(e.message)&&state)exitLocal();}throw e;});
}
function setConnection(s){$('connection').textContent=s;}
let waitingKey='',waitingBusy=false;
const gameGrid=document.querySelector('#game .game-grid'),roomHeading=document.querySelector('#game .room-heading'),roomChat=document.querySelector('#game .chat-panel');
function showWaiting(s){
 const inLobby=s.phase==='lobby',waiting=$('waitingRoom');
 if(inLobby){if(roomChat.parentElement!==$('waitingChatMount'))$('waitingChatMount').append(roomChat);waiting.hidden=false;gameGrid.hidden=true;roomHeading.hidden=true;}
 else{if(roomChat.parentElement!==gameGrid)gameGrid.append(roomChat);waiting.hidden=true;gameGrid.hidden=false;roomHeading.hidden=false;waitingKey='';waitingBusy=false;return;}
 const isHost=s.host===s.me,ready=window.DoodlyParty.canStart(s),host=s.players.find(p=>p.id===s.host);
 $('waitingRoomName').textContent=s.room_name||'Phòng '+s.code;$('waitingCode').textContent=s.code;$('waitingCount').textContent=s.players.length+'/8';
 $('waitingStatus').textContent=ready?'Đã đủ người! Chuẩn bị vào chơi.':'Đang chờ thêm bạn tham gia…';
 $('waitingRounds').textContent=s.rounds+' vòng';$('waitingDuration').textContent=s.duration+' giây';$('waitingItems').textContent=s.items_enabled===false?'Tắt':s.items_enabled===true?'Bật':'—';
 $('waitingStartBtn').hidden=!isHost;$('waitingStartBtn').disabled=!isHost||!ready||waitingBusy;
 $('waitingStartBtn').textContent=waitingBusy?'Đang bắt đầu…':'✦ Bắt đầu chơi';
 $('waitingStartNote').textContent=isHost?(ready?'Mọi thành viên đã sẵn sàng.':'Chờ đủ người và tất cả thành viên sẵn sàng.'):'Chờ '+(host?.name||'chủ phòng')+' bắt đầu ván chơi.';
 const fingerprint=JSON.stringify([s.players.map(p=>[p.id,p.name,p.avatar,p.cosmetics]),s.host,s.me,s.ready]);if(fingerprint===waitingKey)return;waitingKey=fingerprint;
 const list=$('waitingPlayers');list.replaceChildren();
 for(const p of s.players){const card=el('article','waiting-player'+(p.id===s.me?' self':''));card.dataset.playerId=p.id;card.setAttribute('role','listitem');const photo=portrait(p.avatar,'waiting-avatar',true,p.cosmetics?.frame);const name=el('strong','waiting-player-name',p.name);const role=el('span','waiting-role',p.id===s.host?'♛ Chủ phòng':(s.ready||[]).includes(p.id)?'✓ Sẵn sàng':p.id===s.me?'Bạn · Chưa sẵn sàng':'Chưa sẵn sàng');card.append(photo,name,role);if(p.id===s.me&&p.id===s.host)card.append(el('span','waiting-you','Bạn'));if(isHost&&p.id!==s.me){const kick=button('×','waiting-kick',()=>{if(state?.phase==='lobby'&&state.host===state.me&&confirm('Mời '+p.name+' ra khỏi phòng?'))act('kick',{id:p.id}).catch(()=>{});});kick.setAttribute('aria-label','Mời '+p.name+' ra khỏi phòng');card.append(kick);}list.append(card);}
 for(let i=s.players.length;i<8;i++){const card=el('article','waiting-player empty');card.setAttribute('role','listitem');card.append(el('span','waiting-empty-avatar','＋'),el('span','muted','Chỗ trống'));list.append(card);}
}
$('waitingStartBtn').onclick=async()=>{if(waitingBusy||state?.phase!=='lobby'||state.host!==state.me||!window.DoodlyParty.canStart(state))return;waitingBusy=true;showWaiting(state);try{await act('start');}catch{}finally{waitingBusy=false;if(state)showWaiting(state);}};
$('waitingInvite').onclick=invite;
$('waitingCopyCode').onclick=async()=>{if(!code)return;try{await navigator.clipboard.writeText(code);toast('Đã sao chép mã phòng.');}catch{invite();}};
function resetWaiting(){waitingKey='';waitingBusy=false;$('waitingRoom').hidden=true;gameGrid.hidden=false;roomHeading.hidden=false;if(roomChat.parentElement!==gameGrid)gameGrid.append(roomChat);$('waitingPlayers').replaceChildren();}
function apply(s,action,payload){
 const previous=state;state=s;code=s.code;shop?.sync(s,previous);offset=s.server_time*1000-Date.now();
 const nextKey=s.turn+':'+s.epoch;
 const reset=nextKey!==paintKey; if(reset){paintKey=nextKey;cursor=0;}
 board.sync(s,reset,action,payload);for(const e of s.events||[])cursor=Math.max(cursor,e.id);
 if($('game').hidden){window.DoodlyLibrary.inRoom(true);window.DoodlyProfile?.inRoom(true);$('home').hidden=true;$('game').hidden=false;$('leaveBtn').hidden=false;$('connection').hidden=false;}
 sessionStorage.setItem('doodly-party-room',code);try{history.replaceState(null,'','/?room='+encodeURIComponent(code));}catch{}
 $('gameRoomName').textContent=s.room_name||'Phòng '+code;$('codeText').textContent=code;$('roundText').textContent=s.round>0?'Vòng '+s.round+' / '+s.rounds:s.rounds+' vòng · '+s.duration+' giây';$('playerCount').textContent=s.players.length+'/8';
 const d=s.players.find(p=>p.id===s.drawer), isMine=s.drawer===s.me, guessed=s.guessed.includes(s.me);
 const phase={lobby:'Đang chờ hội bạn',choosing:isMine?'Tới lượt bạn chọn từ':(d?.name||'Họa sĩ')+' đang chọn từ',drawing:isMine?'Tới lượt bạn vẽ':(d?.name||'Họa sĩ')+' đang vẽ',reveal:'Đáp án của lượt này',finished:'Ván chơi kết thúc'};
 $('phaseText').textContent=phase[s.phase]||'';
 const wordStrip=$('wordStrip'), hint=$('hint'), showWord=['drawing','reveal'].includes(s.phase);
 const mask=s.phase==='drawing'&&!isMine&&!guessed;
 wordStrip.hidden=!showWord;
 wordStrip.dataset.mode=mask?'guess':s.phase==='reveal'?'reveal':isMine?'draw':'solved';
 $('wordStripLabel').textContent=mask?'TỪ CẦN ĐOÁN':s.phase==='reveal'?'ĐÁP ÁN':isMine?'TỪ BẠN CẦN VẼ':'BẠN ĐÃ ĐOÁN ĐÚNG';
 hint.classList.toggle('masked-hint',mask);
 const visibleWord=mask?(s.hint||'…'):(s.word||s.hint||'…');
 if(hint.textContent!==visibleWord)hint.textContent=visibleWord;
 const fingerprint=JSON.stringify([s.players,s.host,s.drawer,s.guessed,s.phase]);
 if(fingerprint!==lastPlayers){lastPlayers=fingerprint;$('players').replaceChildren();s.players.slice().sort((a,b)=>b.score-a.score).forEach(p=>{const row=el('div','player-row'+(p.id===s.me?' self':''));row.dataset.playerId=p.id;row.append(portrait(p.avatar,'player-avatar',true,p.cosmetics?.frame));const info=el('div','player-info');info.append(el('div','player-name',p.name+(p.id===s.me?' (bạn)':'')),el('div','player-score',p.score+' điểm'+(p.lives!=null?' · '+p.lives+' ♥':'')+(p.team?' · '+(p.team==='mint'?'Mint':'Tím'):'')));row.append(info);row.append(el('span','player-status',p.id===s.drawer&&['drawing','choosing'].includes(s.phase)?'✎':s.guessed.includes(p.id)?'✓':p.id===s.host?'♛':''));if(s.host===s.me&&p.id!==s.me){const kick=button('×','kick',()=>{if(confirm('Mời '+p.name+' ra khỏi phòng?'))act('kick',{id:p.id}).catch(()=>{});});kick.setAttribute('aria-label','Mời '+p.name+' ra khỏi phòng');row.append(kick);}$('players').append(row);});}
 const canDraw=()=>s.phase==='drawing'&&s.drawer===s.me;
 $('drawingNote').textContent=s.phase==='lobby'?'Mời bạn bằng mã phòng hoặc liên kết.':canDraw()?'Vẽ gợi ý bằng hình ảnh. Không viết đáp án!':guessed&&s.phase==='drawing'?'Bạn đã đoán đúng. Giữ bí mật nhé!':'Nhìn tranh và gửi ở ô Đáp án. Trò chuyện ở ô Chat riêng.';
 document.querySelector('.answer-zone').hidden=s.phase==='drawing'&&isMine;const canAnswer=s.phase==='drawing'&&!isMine&&!guessed;$('guess').disabled=!canAnswer;$('sendBtn').disabled=!canAnswer;$('guess').placeholder=isMine?'Bạn đang vẽ':guessed?'Đã đoán đúng!':s.phase==='drawing'?'Nhập đáp án…':'Chờ lượt vẽ…';
 const overlayKey=JSON.stringify([s.phase,s.host===s.me,s.me===s.drawer,s.choices,s.players.length,s.phase==='finished'?s.players.map(p=>[p.name,p.score,p.avatar,p.lives,p.team,p.cosmetics?.frame]):null,s.relay_step,s.relay_actor]);
 if(overlayKey!==lastOverlay){lastOverlay=overlayKey;const box=$('boardOverlay');box.replaceChildren();box.dataset.phase=s.phase;box.classList.toggle('empty',['drawing','reveal'].includes(s.phase));
  if(s.phase==='lobby'){box.append(el('div','overlay-icon','🎨'),el('h2','','Hội bạn sắp đông đủ!'),el('p','',s.players.length<2?'Cần thêm ít nhất một người bạn để bắt đầu.':'Vẽ xấu cũng được, vui là được.'));
   box.append(button('Sao chép liên kết mời','btn secondary',invite));
   if(s.host===s.me){const b=button('✦ Bắt đầu chơi','btn primary',()=>act('start').catch(()=>{}));b.disabled=s.players.length<2;box.append(b);}else box.append(el('p','invite-help','Chờ chủ phòng bắt đầu ván chơi.'));
  }else if(s.phase==='choosing'){box.append(el('div','overlay-icon',isMine?'✎':'🤔'),el('h2','',isMine?'Bạn sẽ vẽ gì?':'Chờ một chút nhé…'),el('p','',isMine?'Chọn một từ. Mọi người sẽ đoán từ nét vẽ của bạn.':(d?.name||'Bạn của bạn')+' đang tìm cảm hứng.'));
   if(isMine&&s.choices){const words=el('div','word-choices');for(const w of s.choices)words.append(button(w,'btn secondary',()=>act('choose',{word:w}).catch(()=>{})));box.append(words);}
  }else if(s.phase==='finished'){box.append(el('div','overlay-icon','🏆'),el('h2','','Đỉnh nóc, kịch trần!'));const ranks=el('div','rank-list');s.players.slice().sort((a,b)=>b.score-a.score).forEach((p,i)=>{const r=el('div','rank-item');const identity=el('div','rank-identity');identity.append(portrait(p.avatar,'rank-avatar',true,p.cosmetics?.frame),el('span','',(i+1)+'. '+p.name));r.append(identity,el('b','',p.score));ranks.append(r);});box.append(ranks);if(s.host===s.me)box.append(button('✦ Chơi ván nữa','btn primary',()=>act('start').catch(()=>{})));else box.append(el('p','','Chờ chủ phòng bắt đầu ván tiếp theo.'));}
 }
 showWaiting(s);
 window.DoodlyParty.render(s,previous);
 window.DoodlyCatStickers.sync(s);window.DoodlyRoomUI.render(s,previous);if(s.feedback&&s.feedback.channel!=='chat')window.DoodlyRoomUI.feedback(s.feedback);
 shop?.trigger(s,previous);
 tick();
}
function tickHints(s){
 const row=$('timedHints'),active=s.phase==='drawing'&&s.drawer!==s.me&&!s.guessed.includes(s.me)&&Number.isInteger(s.hint_total);
 row.hidden=!active;if(!active)return;
 const now=(Date.now()+offset)/1000;
 const countdown=at=>at==null?'':Math.ceil(at-now)>0?Math.ceil(at-now)+'s':'…';
 $('hint').classList.add('masked-hint');
 $('letterHintLabel').textContent=s.hint_next_at!=null?'Chữ tiếp theo':'Đã mở gợi ý';
 $('letterHintTimer').textContent=s.hint_next_at!=null?countdown(s.hint_next_at):'';
 $('topicHintLabel').textContent=s.topic?'Chủ đề: '+s.topic:'Chủ đề';
 $('topicHintTimer').textContent=s.topic?'':countdown(s.topic_next_at);
}
function tick(){if(!state)return;window.DoodlyParty.tick(state,(Date.now()+offset)/1000);tickHints(state);shop?.tick(state,(Date.now()+offset)/1000);const seconds=state.deadline?Math.max(0,Math.ceil((state.deadline*1000-Date.now()-offset)/1000)):null;$('timer').textContent=seconds===null?'—':seconds;$('timer').style.color=seconds!==null&&seconds<=10?'#e65b7a':'';window.DoodlyRoomUI.tick(seconds,state);}
setInterval(tick,250);
function schedulePoll(){clearTimeout(pollTimer);if(!state)return;pollTimer=setTimeout(async()=>{if(!state)return;if(board.hasWork()||requestActive){schedulePoll();return;}try{await act('poll',board.needsSnapshot()?{cursor:0,paint_turn:null,paint_epoch:null}:{},true);}catch(e){failures++;setConnection('Đang nối lại…');if(failures===3)toast('Mạng chập chờn. Đang tự kết nối lại…');}schedulePoll();},document.hidden?12000:Math.min(5000,850+failures*500));}
let entering=false,booting=true,resuming=false;
function showAuthGate(message=''){for(const id of ['home','game','profilePage','libraryPage','shopPage','battlePassPage'])$(id).hidden=true;$('authPage').hidden=false;$('leaveBtn').hidden=true;$('connection').hidden=true;if(message)$('authStatus').textContent=message;document.body.classList.add('auth-required');}
function showLobby(){document.body.classList.remove('auth-required');$('authPage').hidden=true;$('home').hidden=false;}
async function resumeAfterAuth(){if(resuming||!window.DoodlyAuth.signed())return;resuming=true;try{showLobby();const remembered=sessionStorage.getItem('doodly-party-room');if(remembered&&(!invited||invited===remembered)){code=remembered;try{await act('poll',{},true);schedulePoll();return;}catch{sessionStorage.removeItem('doodly-party-room');if(!invited)toast('Phiên phòng cũ đã kết thúc. Bạn có thể vào lại phòng.');}}if(invited){if(remembered&&remembered!==invited){sessionStorage.removeItem('doodly-party-room');token=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');sessionStorage.setItem('doodly-token',token);}for(const id of ['profilePage','libraryPage','shopPage','battlePassPage'])$(id).hidden=true;$('home').hidden=false;$('roomCode').value=invited;const known=$('name').value.trim();if(known&&known.length<=24&&await enter('join'))return;$('quickJoinName').value=known.slice(0,24);$('quickJoinStatus').textContent=known?'Không vào được phòng. Kiểm tra mã hoặc thử lại.':'';$('quickJoinDialog').showModal();$('quickJoinName').focus();return;}if(invitedRaw)toast('Liên kết mời không hợp lệ.');if(shop?.hasWallet())shop.refresh();}finally{resuming=false;}}
async function enter(action){
 if(!window.DoodlyAuth.signed()){showAuthGate('Bạn cần đăng nhập hoặc đăng ký trước khi vào phòng chơi.');return false;}
 if(entering||booting||state)return false;
 const name=$('name').value.trim();if(!name){toast('Đặt tên hiển thị trong Hồ sơ trước nhé.');$('profileNav').click();return false;}
 if(action==='create'&&!$('roomName').value.trim()){$('roomName').focus();toast('Nhập tên phòng trước khi tạo.');return false;}
 if(name.length>24){toast('Tên tối đa 24 ký tự.');return false;}
 localStorage.setItem('doodly-name',name);let pack={custom:[],custom_topics:{}};if(action==='create'){try{pack=window.DoodlyLibrary.payload();}catch(e){toast(e.message);return false;}}
 if(action==='join'){code=$('roomCode').value.trim().toUpperCase();if(!/^[A-F0-9]{8}$/.test(code)){toast('Mã phòng gồm 8 ký tự.');return false;}}
 entering=true;$('createBtn').disabled=$('joinBtn').disabled=$('quickJoinSubmit').disabled=true;
 try{await act(action,{name,avatar,...(shop?{wallet:shop.token,items_enabled:$('allowItems').checked}:{}),language:$('language').value,rounds:Number($('rounds').value),duration:Number($('duration').value),...pack,...(action==='create'?{room_name:$('roomName').value.trim()}:{}),party_mode:$('partyMode').value,visibility:$('partyVisibility').value});schedulePoll();return true;}catch(e){if($('quickJoinDialog').open)$('quickJoinStatus').textContent=e.message;return false;}finally{entering=false;$('createBtn').disabled=$('joinBtn').disabled=$('quickJoinSubmit').disabled=false;}
}
$('createForm').addEventListener('submit',e=>{e.preventDefault();enter('create');});$('joinForm').addEventListener('submit',e=>{e.preventDefault();enter('join');});
$('rulesBtn').addEventListener('click',()=>$('rulesDialog').showModal());for(const b of document.querySelectorAll('.close-dialog'))b.addEventListener('click',()=>b.closest('dialog').close());
async function invite(){const link=location.origin+'/?room='+code;try{await navigator.clipboard.writeText(link);toast('Đã sao chép liên kết. Gửi cho hội bạn nhé!');}catch{$('inviteLink').value=link;$('inviteDialog').showModal();$('inviteLink').select();}}
$('inviteBtn').addEventListener('click',invite);
function exitLocal(){window.DoodlyRPG?.reset();window.DoodlyCatStickers.sync(null);window.DoodlyParty.exit();resetWaiting();shop?.exit();generation++;state=null;code='';cursor=0;paintKey='';board.reset();clearTimeout(pollTimer);sessionStorage.removeItem('doodly-party-room');window.DoodlyLibrary.inRoom(false);window.DoodlyProfile?.inRoom(false);$('home').hidden=false;$('game').hidden=true;$('leaveBtn').hidden=true;$('connection').hidden=true;try{history.replaceState(null,'','/ve.html');}catch{}lastOverlay=lastPlayers=lastMessages='';window.DoodlyRoomUI.reset();}
$('leaveBtn').addEventListener('click',async()=>{if(!confirm('Rời phòng chơi này?'))return;try{await act('leave');}catch{}exitLocal();});
$('guessForm').addEventListener('submit',async e=>{e.preventDefault();const input=$('guess'),text=input.value.trim();if(!text)return;input.value='';try{await act('guess',{text,turn:state.turn});}catch{input.value=text;}});
$('chatForm').addEventListener('submit',async e=>{e.preventDefault();const input=$('chatInput'),text=input.value.trim();if(!text)return;input.value='';$('chatSendBtn').disabled=true;try{const result=await act('chat',{text});$('chatFeedback').textContent=result?.feedback?.kind==='info'?result.feedback.text:'';if(result?.feedback?.kind==='info')input.value=text;}catch{input.value=text;}finally{$('chatSendBtn').disabled=false;}});
$('saveBtn').addEventListener('click',()=>{const link=document.createElement('a');link.download='doodly-'+code+'.png';link.href=$('canvas').toDataURL('image/png');link.click();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state){if(!board.hasWork())act('poll',board.needsSnapshot()?{cursor:0,paint_turn:null,paint_epoch:null}:{},true).catch(()=>{});schedulePoll();}});
window.addEventListener('online',()=>{if(state){if(!board.hasWork())act('poll',board.needsSnapshot()?{cursor:0,paint_turn:null,paint_epoch:null}:{},true).catch(()=>{});schedulePoll();}});
const invitedRaw=(new URLSearchParams(location.search).get('room')||'').trim().toUpperCase();
const invited=/^[A-F0-9]{8}$/.test(invitedRaw)?invitedRaw:'';
if(invited){$('roomCode').value=invited;$('joinBtn').textContent='Tham gia';$('quickJoinCode').textContent=invited;}
$('quickJoinForm').addEventListener('submit',async e=>{e.preventDefault();if(entering||booting)return;$('name').value=$('quickJoinName').value.trim();$('roomCode').value=invited;$('quickJoinStatus').textContent='Đang vào phòng…';if(await enter('join'))$('quickJoinDialog').close();});
$('shopNav').addEventListener('click',()=>shop?.refresh());$('walletNav').addEventListener('click',()=>{$('shopNav').click();});
async function boot(){
 $('createBtn').disabled=$('joinBtn').disabled=true;
 try{await window.DoodlyProfile?.init({request,portrait,selectAvatar,getAvatar:()=>avatar,onAuthenticated:resumeAfterAuth},shop);}catch(e){console.warn('Profile init',e.message);}
 booting=false;$('createBtn').disabled=$('joinBtn').disabled=false;
 if(!window.DoodlyAuth.signed()){showAuthGate();return;}
 try{await window.DoodlyAuth.access();}catch(e){if(e.authExpired){showAuthGate(e.message);return;}console.warn('Auth session check',e.message);}
 await resumeAfterAuth();
}

window.DoodlyCatStickers.init({send:async text=>{const result=await act('chat',{text});if(!result||result.feedback?.kind==='info')throw Error(result?.feedback?.text||'Chưa gửi được sticker');return result;}});window.DoodlyParty.init({request,act,toast,portrait,getState:()=>state,getWallet:()=>shop,join:async c=>{if(state)return;$('roomCode').value=c;await enter('join');},boardBusy:()=>board.hasWork()});window.DoodlyRPG.init({shop,portrait,getAvatar:()=>avatar});boot().catch(e=>toast(e.message));
})();
