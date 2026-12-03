'use strict';
// Room UI keeps private answer feedback separate from the shared, typed activity feed.
window.DoodlyRoomUI = (()=>{
 const $=id=>document.getElementById(id), node=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 let filter='all',messages=[],latestState=null,seen=new Set(),initialFeed=true,noticeKey='',scoreMap=new Map(),feedbackId='',scoreKey='';
 const labels={chat:'TRÒ CHUYỆN',guess:'ĐÁP ÁN · SAI',correct:'ĐÁP ÁN · ĐÚNG',join:'VÀO PHÒNG',leave:'RỜI PHÒNG',turn:'ĐỔI LƯỢT',drawing:'BẮT ĐẦU VẼ',reveal:'HẾT LƯỢT',finished:'TỔNG KẾT',system:'THÔNG BÁO'};
 function kind(m){return m.kind||(m.correct?'correct':'chat');}
 function key(m){return m.id!==undefined?'event-'+m.id:m.at+':'+m.text;}
 function breakdown(b){if(!b)return'';return 'Cơ bản '+b.base+' + tốc độ '+b.speed+' + đoán đầu '+b.first+(b.assist_penalty?' − hỗ trợ '+b.assist_penalty:'')+' = '+b.total+' điểm';}
 function renderFeed(animate=true){
  renderChannel($('messages'),messages.filter(m=>kind(m)==='chat'),'Chưa có tin nhắn. Chào hội bạn nhé!',animate);
  renderChannel($('systemMessages'),messages.filter(m=>kind(m)!=='chat'&&(filter==='all'||['guess','correct'].includes(kind(m)))),'Chưa có thông báo mới.',animate);
 }
 function renderChannel(box,visible,empty,animate){
  const signature=JSON.stringify(visible);if(box._feedSignature===signature)return;box._feedSignature=signature;
  const oldTop=box.scrollTop,stick=box.scrollHeight-box.scrollTop-box.clientHeight<90;box.replaceChildren();
  if(!visible.length)box.append(node('div','chat-empty',empty));
  for(const m of visible){const type=kind(m),fresh=!seen.has(key(m))&&!initialFeed&&animate;const item=node('article','message feed-item kind-'+type+(fresh?' feed-enter':''));item.dataset.eventId=key(m);
   const header=node('div','message-head');header.append(node('span','message-kind',labels[type]||labels.system));if(m.name&&['chat','guess'].includes(type))header.append(node('b','message-author',m.name));item.append(header);const sticker=type==='chat'?window.DoodlyCatStickers.find(m.text):null;if(sticker){item.classList.add('has-cat-sticker');item.append(window.DoodlyCatStickers.image(sticker,'chat-cat-sticker'));}else item.append(node('div','message-body',m.text));
   if(type==='correct'){if(Number.isFinite(m.points))item.append(node('div','points-award','+'+m.points+' điểm')); if(m.breakdown)item.append(node('div','message-breakdown',breakdown(m.breakdown)));if(m.drawer_points)item.append(node('div','message-breakdown','Người vẽ +'+m.drawer_points+' điểm'));}
   if(type==='guess')item.append(node('small','wrong-note','Chưa đúng · không trừ điểm'));
   box.append(item);
  }
  if(stick||!animate)box.scrollTop=box.scrollHeight;else box.scrollTop=oldTop;
 }
 for(const b of $('feedFilters').querySelectorAll('button'))b.addEventListener('click',()=>{filter=b.dataset.filter;for(const t of $('feedFilters').querySelectorAll('button'))t.setAttribute('aria-selected',String(t===b));renderFeed(false);});
 $('scoreRulesBtn').addEventListener('click',()=>$('scoreDialog').showModal());
 function render(s,previous){
  latestState=s;const drawer=s.players.find(p=>p.id===s.drawer),mine=s.drawer===s.me,name=drawer?.name||'Họa sĩ',guessed=s.guessed.includes(s.me);
  const next=s.next_drawer?s.players.find(p=>p.id===s.next_drawer):null;
  const content={lobby:['🎨','Hội bạn đang tụ họp',s.players.length<2?'Mời thêm một người bạn để bắt đầu.':'Đã đủ người! Chủ phòng có thể bắt đầu.'],choosing:[mine?'✎':'👀',mine?'Tới lượt bạn chọn từ và vẽ!':'Tới lượt '+name+' vẽ',mine?'Chọn một trong ba từ trong 15 giây.':'Chờ '+name+' chọn từ. Chuẩn bị gửi đáp án nhé!'],drawing:[mine?'✎':guessed?'✅':'🎯',mine?'Bạn đang vẽ — cả hội đang đoán':guessed?'Bạn đã đoán đúng. Giữ bí mật nhé!':name+' đang vẽ',mine?'Dùng hình ảnh để gợi ý. Bạn vẫn có thể trò chuyện.':guessed?'Có thể giao lưu bằng ô Gửi chat, chờ lượt tiếp theo.':'Nhập dự đoán vào ô Gửi đáp án. Chat ở ô riêng bên phải.'],reveal:['✨','Hết lượt! Đáp án: '+(s.word||'—'),next?'Tiếp theo: '+next.name+' vẽ.':'Đang chuẩn bị lượt tiếp theo hoặc tổng kết.'],finished:['🏆','Ván chơi kết thúc!', 'Xem bảng điểm. Chủ phòng có thể mở ván mới.']};
  const text=content[s.phase]||content.lobby,nk=[s.phase,s.turn,s.drawer,guessed,s.players.length].join(':');
  if(nk!==noticeKey){noticeKey=nk;$('noticeIcon').textContent=text[0];$('noticeTitle').textContent=text[1];$('noticeDetail').textContent=text[2];$('turnNotice').dataset.phase=s.phase;$('turnNotice').classList.remove('notice-enter');void $('turnNotice').offsetWidth;$('turnNotice').classList.add('notice-enter');}
  if(scoreKey!=='speed'){scoreKey='speed';$('currentScoreMode').textContent='⚡ Công thức chung cho mọi phòng';$('scoreRulesBtn').textContent='⚡';$('scoreSummary').textContent='Đúng 100–550 điểm trước giảm do vật phẩm. Người vẽ: tối đa 300 điểm/lượt.';$('answerModeHint').textContent='Sai không trừ · hỗ trợ −20%';}
  if(!previous||s.turn!==previous.turn||s.phase!==previous.phase){
   const f=$('answerFeedback');f.className='answer-feedback';
   f.textContent='';
  }
  const mp=JSON.stringify(s.messages);if(mp!==render.lastMessages){render.lastMessages=mp;messages=Array.isArray(s.messages)?s.messages:[];renderFeed();for(const m of messages)seen.add(key(m));initialFeed=false;if(seen.size>500)seen=new Set(messages.map(key));}
  for(const p of s.players){const old=scoreMap.get(p.id);if(old!==undefined&&p.score>old){const score=document.querySelector('[data-player-id="'+p.id+'"] .player-score');if(score){score.classList.add('score-pop');score.append(node('span','score-delta',' +'+(p.score-old)));setTimeout(()=>{score.classList.remove('score-pop');score.querySelector('.score-delta')?.remove();},1400);}}}scoreMap=new Map(s.players.map(p=>[p.id,p.score]));
 }
 function feedback(f){if(!f||f.id===feedbackId)return;feedbackId=f.id;if(f.kind==='sent')return;
  const box=$('answerFeedback');box.className='answer-feedback feedback-'+f.kind;box.replaceChildren(node('strong','',f.title),node('span','',f.breakdown?breakdown(f.breakdown):f.text));
  const zone=$('guessForm');zone.classList.remove('answer-shake','answer-win');void zone.offsetWidth;zone.classList.add(f.kind==='wrong'?'answer-shake':f.kind==='correct'?'answer-win':'answer-info');
  // The shop effect dispatcher supplies the default or equipped correct-answer animation.
 }
 function celebrate(){if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;const wrap=node('div','celebration');wrap.setAttribute('aria-hidden','true');for(let i=0;i<14;i++){const piece=node('i','confetti');piece.style.setProperty('--x',((i*73)%100)+'%');piece.style.setProperty('--r',(i*47)+'deg');piece.style.setProperty('--delay',(i%5)*.04+'s');piece.style.background=['#7652ee','#f7c94d','#ef5788','#4da77a'][i%4];wrap.append(piece);}$('game').append(wrap);setTimeout(()=>wrap.remove(),1600);}
 function tick(seconds,s){$('timer').classList.toggle('urgent',seconds!==null&&seconds<=10&&s.phase==='drawing');const full=s.phase==='choosing'?15:s.phase==='drawing'?s.duration:5;$('roundProgress').style.width=(seconds===null?0:Math.min(100,Math.max(0,seconds/full*100)))+'%';$('roundProgress').classList.toggle('urgent',seconds!==null&&seconds<=10&&s.phase==='drawing');}
 function reset(){filter='all';messages=[];latestState=null;seen.clear();initialFeed=true;noticeKey=scoreKey=feedbackId='';scoreMap.clear();render.lastMessages='';for(const id of ['messages','systemMessages']){const box=$(id);box._feedSignature=null;box.replaceChildren();}for(const b of $('feedFilters').querySelectorAll('button'))b.setAttribute('aria-selected',String(b.dataset.filter==='all'));}
 return{render,feedback,tick,reset};
})();
