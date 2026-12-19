'use strict';

function construction(){
  const body=marketDialog('Nhà & khách sạn');
  const lots=myLots(game.turn,true).filter(({t})=>t.group!==8);
  body.append(element('h3',player().name+' · '+player().cash+' xu'),
    element('small','Đủ 3 đất cùng màu, xây đều từ ô ít nhà nhất. 4 nhà → Khách sạn. Bán thu lại 50%.'));
  if(!lots.length)body.append(element('p','Bạn cần sở hữu đất chưa thế chấp để xây nhà. Không xây trên ga và bến.'));
  for(const {t,i} of lots){
    const card=element('div','','propertyCard');
    const step=t.shops,hotel=step===5;
    const meter=element('div','','levels');
    for(let j=1;j<=5;j++)meter.append(element('span',j===5?'KS':String(j),j<=step?'filled':''));
    const row=element('div','','bankRow');
    async function change(op){
      const room=onlineRoom?.code,seat=game.turn,scroll=$('marketDialog').scrollTop;
      $('marketDialog').close();
      await marketAction(op,{lot:i});
      if(room===onlineRoom?.code&&game.turn===seat&&!$('buildings').disabled&&!$('marketDialog').open&&!$('play').hidden){
        construction();
        $('marketDialog').scrollTop=scroll;
      }
    }
    if(!hotel){
      const build=marketButton((step===4?'Khách sạn':'Xây nhà')+' −'+t.price/2,()=>change('build'),true);
      build.disabled=!!buildReason(t)||player().cash<t.price/2;
      row.append(build);
    }
    if(step)row.append(marketButton((hotel?'Hạ còn 4 nhà':'Bán nhà')+' +'+t.price/4,()=>change('sell')));
    card.append(element('b',lotLabel(t)),meter,element('small',buildReason(t)||'Có thể xây · '+t.price/2+' xu'),
      element('small','Thuê '+rent(t)+' xu'+(hotel?' · Tối đa':' → '+rent(t,step+1)+' xu khi nâng cấp')),row);
    body.append(card);
  }
}
$('buildings').onclick=construction;

let chatSeq=0,chatRows=[];
let chatSession=0,chatReadyAt=0,chatPinned=true;
function latestCityChat(){
  const list=$('chatList');
  chatPinned=true;
  $('chatLatest').hidden=true;
  list.scrollTop=list.scrollHeight;
}
$('chatLatest').onclick=latestCityChat;
$('chatList').onscroll=()=>{
  const list=$('chatList');
  chatPinned=list.scrollHeight-list.clientHeight-list.scrollTop<=6;
  if(chatPinned)$('chatLatest').hidden=true;
};
new ResizeObserver(()=>{if(chatPinned)latestCityChat();}).observe($('chatList'));
function clearCityChat(){
  chatSession++;
  chatReadyAt=0;chatPinned=true;
  $('chatList').replaceChildren();
  $('chatLatest').hidden=true;
  chatSeq=0;chatRows=[];
  $('chatText').value='';
  $('chatInfo').textContent='';
  $('chatForm').querySelector('button').disabled=false;
  $('roomChat').hidden=true;
}
function resetCityChat(){
  clearCityChat();
  $('roomChat').hidden=false;
  $('chatText').disabled=false;
  $('chatText').placeholder='Nhắn trong phòng…';
  $('chatTitle').textContent='Chat phòng';
  receiveChat(onlineRoom||{seq:game.chat?.[0]?.id||0,chat:game.chat||[]});
}
function receiveChat(data){
  if(!data.chat||data.seq<chatSeq)return;
  if(data.seq===chatSeq&&chatRows.length&&data.chat.length)return;
  const fresh=data.seq>chatSeq;
  if(fresh&&data.chat.length)window.cityView?.react?.(data.chat[0].seat,data.chat[0].text);
  chatSeq=data.seq;
  chatRows=data.chat;
  const list=$('chatList');
  const offset=list.scrollTop;
  list.replaceChildren();
  if(!chatRows.length)list.append(element('p','Chưa có tin nhắn. Gửi lời chào đầu tiên nhé!'));
  for(const m of [...chatRows].reverse()){
    const line=element('p','');
    const name=element('b',m.name+' ');
    name.style.color=colors[m.seat];
    line.append(name,document.createTextNode(m.text));list.append(line);
  }
  if(chatPinned)latestCityChat();
  else{
    list.scrollTop=offset;
    if(fresh)$('chatLatest').hidden=false;
  }
}
$('chatForm').onsubmit=async e=>{
  e.preventDefault();
  const field=$('chatText'),btn=e.currentTarget.querySelector('button');
  const text=field.value.trim(),room=onlineRoom?.code,session=chatSession;
  if(!text||btn.disabled||game.phase==='over')return;
  btn.disabled=true;$('chatInfo').textContent='';
  try{
    if(room){
      const delay=chatReadyAt-Date.now();
      if(delay>0){
        $('chatInfo').textContent='Đang chờ gửi…';
        await new Promise(resolve=>setTimeout(resolve,delay));
        if(session!==chatSession||room!==onlineRoom?.code)return;
        $('chatInfo').textContent='';
        if(game.phase==='over')return;
      }
      const result=await requestRoom('chat',room,{text});
      if(session!==chatSession||room!==onlineRoom?.code)return;
      chatReadyAt=Date.now()+1050;
      receiveChat(result);
    }else{
      const seat=marketActor();
      if(game.players[seat].bot)return;
      game.chat=[{id:chatSeq+1,seat,name:game.players[seat].name,text},...chatRows].slice(0,40);
      receiveChat({seq:chatSeq+1,chat:game.chat});
      if(game.phase!=='move'){
        try{localStorage.setItem(key,JSON.stringify(game));}catch{}
      }
    }
    if(field.value.trim()===text)field.value='';
    latestCityChat();
  }catch(err){
    if(session===chatSession&&room===onlineRoom?.code)$('chatInfo').textContent=err.message;
  }finally{if(session===chatSession&&room===onlineRoom?.code)btn.disabled=false;}
};
