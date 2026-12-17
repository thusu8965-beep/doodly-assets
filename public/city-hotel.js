'use strict';

function construction(){
  const body=marketDialog('Nhà & khách sạn');
  const lots=myLots(game.turn,true).filter(({t})=>t.group!==8);
  body.append(element('h3',player().name+' · '+player().cash+' xu'),
    element('small','4 nhà → Khách sạn. Bán một cấp thu lại 50% phí xây.'));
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
      build.disabled=player().cash<t.price/2;
      row.append(build);
    }
    if(step)row.append(marketButton((hotel?'Hạ còn 4 nhà':'Bán nhà')+' +'+t.price/4,()=>change('sell')));
    card.append(element('b',lotLabel(t)),meter,
      element('small','Thuê '+rent(t)+' xu'+(hotel?' · Tối đa':' → '+rent(t,step+1)+' xu khi nâng cấp')),row);
    body.append(card);
  }
}
$('buildings').onclick=construction;

let chatSeq=0,chatRows=[],unread=0;
function resetCityChat(){
  chatSeq=0;chatRows=[];unread=0;
  $('chatText').value='';
  $('chatInfo').textContent='';
  $('chatForm').querySelector('button').disabled=false;
  toggleChat(false);
  receiveChat(onlineRoom||{seq:game.chat?.[0]?.id||0,chat:game.chat||[]});
}
function receiveChat(data){
  if(!data.chat||data.seq<chatSeq)return;
  if($('roomChat').hidden&&onlineRoom){
    unread+=data.chat.filter(m=>m.id>chatSeq&&m.seat!==onlineRoom.me).length;
    $('unread').textContent=unread||'';
  }
  chatSeq=data.seq;
  chatRows=data.chat;
  const list=$('chatList');
  const follow=list.scrollHeight-list.clientHeight-list.scrollTop<40;
  list.replaceChildren();
  if(!chatRows.length)list.append(element('p','Chưa có tin nhắn. Gửi lời chào đầu tiên nhé!'));
  for(const m of [...chatRows].reverse()){
    const line=element('p','');
    const name=element('b',m.name+' ');
    name.style.color=colors[m.seat];
    line.append(name,document.createTextNode(m.text));list.append(line);
  }
  if(follow)list.scrollTop=list.scrollHeight;
}
function toggleChat(open){
  $('roomChat').hidden=!open;
  $('chatToggle').setAttribute('aria-expanded',String(open));
  unread=0;$('unread').textContent='';
  if(open){
    $('chatList').scrollTop=$('chatList').scrollHeight;
    $('chatText').focus();
  }
}
$('chatToggle').onclick=()=>toggleChat($('roomChat').hidden);
$('chatClose').onclick=()=>toggleChat(false);
$('roomChat').onkeydown=e=>{if(e.key==='Escape')toggleChat(false);};
$('chatForm').onsubmit=async e=>{
  e.preventDefault();
  const field=$('chatText'),btn=e.currentTarget.querySelector('button');
  const text=field.value.trim(),room=onlineRoom?.code;
  if(!text||btn.disabled||game.phase==='over')return;
  btn.disabled=true;$('chatInfo').textContent='';
  try{
    if(room){
      const result=await requestRoom('chat',room,{text});
      if(room!==onlineRoom?.code)return;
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
    $('chatList').scrollTop=$('chatList').scrollHeight;
  }catch(err){
    if(room===onlineRoom?.code)$('chatInfo').textContent=err.message;
  }finally{if(room===onlineRoom?.code)btn.disabled=false;}
};
