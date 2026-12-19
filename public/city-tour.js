'use strict';
const variants={
 standard:['Tự chọn','Đặt số vòng, vốn và thời gian theo ý bạn.'],
 classic:['Cổ điển','Không giới hạn số vòng. Người cuối cùng còn tài sản thắng.'],
 rush:['Tốc chiến','12 phút, mỗi lượt 20 giây theo mặc định. Hết giờ so tổng tài sản.'],
 rich:['Đại gia','Khởi đầu mặc định 5.000 xu. Giá mua, xây, thế chấp và thuê gấp đôi.'],
 chaos:['Hỗn loạn','Mỗi vòng mới tiền thuê biến động ngẫu nhiên từ 50% đến 200%.'],
 team:['Đồng đội 2v2','P1 + P3 đấu P2 + P4. Miễn thuê cùng đội, hỗ trợ 100 xu mỗi lần. Cộng tài sản cả đội.']
};
const listLots=x=>Array.isArray(x)?x:x==null?[]:[x];
function teamScore(i){
  const score=j=>game.players[j].out?-1:assets(j);
  return game.mode==='team'?Math.max(0,score(i))+Math.max(0,score((i+2)%4)):score(i);
}
function sameTeam(i,j){return game.mode==='team'&&i%2===j%2;}
function teamOver(){return game.mode==='team'&&[0,1].some(i=>game.players[i].out&&game.players[i+2].out);}
function lotValue(i){return game.tiles[i].price*(1+game.tiles[i].shops/2);}
function settleDebt(op,i){
  if(onlineRoom)return sendAction(op,{lot:i});
  if(game.phase!=='debt')return;
  const p=player(),t=game.tiles[i];
  if(op!=='liquidate'){
    if(!t||t.owner!==game.turn||t.pledged)return;
    p.cash+=t.price/(t.shops?4:2);
    if(t.shops)t.shops--;else t.pledged=true;
    if(p.cash<game.debt)return render();
  }
  const due=game.debt,to=game.creditor;
  delete game.debt;delete game.creditor;
  game.phase='end';record('Thanh toán khoản nợ '+due+' xu');
  pay(due,to>=0?to:undefined,true);
  if(teamOver()||game.players.filter(q=>!q.out).length===1)game.phase='over';
  else if(p.out)return next();
  render();
}
function debtControls(){
  const box=$('action');
  box.append(element('b',player().name+' · Nợ '+game.debt+' xu · Có '+player().cash));
  if(onlineRoom&&onlineRoom.me!==game.turn)return;
  function show(){
    const body=marketDialog('Thanh toán nợ');
    body.append(element('p','Cần thêm '+(game.debt-player().cash)+' xu. Khi đủ tiền, khoản nợ sẽ tự được trả. Hết giờ ngân hàng tự thanh lý.'));
    for(const {t,i} of myLots(game.turn,true)){
      const row=element('div','','bankRow');
      row.append(element('b',lotLabel(t)),marketButton((t.shops?'Bán 1 cấp +':'Thế chấp +')+t.price/(t.shops?4:2),()=>{
        $('marketDialog').close();settleDebt(t.shops?'sell':'pledge',i);
      }));
      body.append(row);
    }
    body.append(marketButton('Để ngân hàng xử lý',()=>{$('marketDialog').close();settleDebt('liquidate');}));
  }
  action('Chọn tài sản',show);
  if(!$('chanceDialog').open&&!$('marketDialog').open)show();
}
function helpTeam(){
  if(onlineRoom)return sendAction('support');
  const ally=game.players[(game.turn+2)%4];
  if(!ally.out&&player().cash>=100){player().cash-=100;ally.cash+=100;record('Hỗ trợ '+ally.name+' 100 xu');render();}
}
function botPriority(t,seat){
  const group=game.tiles.filter(x=>x.group===t.group&&x.owner!=null);
  return group.some(x=>x.owner===seat)||group.length>=2;
}
function botReserve(t){
  return game.skill==='easy'?260:game.skill==='hard'?(botPriority(t,game.turn)?0:180):100;
}
function localBotStep(){
  if(game.phase==='roll'&&game.skill==='hard'&&!game.built&&player().cash>350){
    const lot=game.tiles.findIndex(t=>t.owner===game.turn&&capacity(t)&&t.price/2<=player().cash-180);
    if(lot>=0){game.built=true;marketAction('build',{lot});return true;}
  }
  return false;
}

function tourOptions(){return {tour:true,mode:$('variant').value,skill:$('difficulty').value};}
function tourStatus(){
  const mode=game.mode||'standard';
  $('variantTag').textContent=variants[mode][0]+(mode==='chaos'?' · Thuê '+game.factor+'%':mode==='team'?' · P1+3 / P2+4':'');
  $('rushTime').hidden=mode!=='rush';
  $('support').hidden=mode!=='team';
  $('support').disabled=!['roll','end'].includes(game.phase)||player().cash<100||player().bot||game.players[(game.turn+2)%4]?.out||(onlineRoom&&onlineRoom.me!==game.turn);
  if(onlineRoom&&game.assistAt&&Date.now()-game.assistAt<5000)$('variantTag').textContent+=' · Bot thay P'+(game.assisted+1);
}
function tourFinale(rows){
  if(game.mode==='team')$('awardTitle').textContent='ĐỒNG ĐỘI · TỔNG TÀI SẢN ĐỘI';
  if(onlineRoom&&cityAccount)loadCareer();
}
let settings={};
try{settings=JSON.parse(localStorage.getItem('tourVisuals'))||{};}catch{}
let career=null;
async function loadCareer(){
  try{
    career=await requestRoom('career','',{});
    $('careerBtn').textContent='Hồ sơ · Cấp '+(1+Math.floor(career.earned/100))+(career.invites?.length?' · Có lời mời':'');
    document.body.dataset.perk=career.earned>=100?'gold':career.earned>=40?'aqua':'';
  }catch{$('careerBtn').textContent='Hồ sơ · Thử lại';}
}
async function careerPanel(inviting=false){
  const body=marketDialog(inviting?'Mời bạn Doodly':'Hành trình của bạn');
  if(!cityAccount){body.append(element('p','Đăng nhập Doodly để xem lịch sử, bạn bè và nhận thưởng.'));return;}
  body.append(element('p','Đang tải…'));await loadCareer();body.replaceChildren();
  if(!career){body.append(element('p','Chưa tải được hồ sơ.'));return;}
  const c=career;
  if(inviting){
    if(!c.friends?.length)body.append(element('p','Chưa có bạn bè đã xác nhận trong Doodly.'));
    for(const f of c.friends||[]){
      const button=marketButton('Mời '+f.name,async()=>{
        try{await requestRoom('invite',onlineRoom.code,{friend:f.code});button.textContent='Đã mời '+f.name;button.disabled=true;}
        catch(e){button.textContent=e.message;}
      });body.append(button);
    }
    return;
  }
  for(const v of c.invites||[])body.append(marketButton('Vào phòng của '+v.name,()=>{$('marketDialog').close();setMode(true);$('joinCode').value=v.code;enterRoom('join');},true));
  body.append(element('h3','Cấp '+(1+Math.floor(c.earned/100))+' · '+c.earned+' XP'),
   element('p',c.matches+' trận · '+c.wins+' thắng · '+(c.matches?Math.round(100*c.wins/c.matches):0)+'%'),
   element('small','Hôm nay · '+c.daily+'/5 trận thưởng. Trận đầu +10 xu. Thắng +40 XP và 10 xu, còn lại +20 XP và 5 xu.'),
   element('small','Cần 2 tài khoản ở lại đến cuối, ít nhất 3 vòng, 2 phút và tự đi 2 lượt. Điểm xếp hạng là XP đã nhận.'),
   element('h3','Bộ sưu tập'),
   element('p',[[20,'Quân sao'],[40,'Vệt xúc xắc'],[100,'Khung vàng']].map(([xp,name])=>(c.earned>=xp?'✓ ':'🔒 ')+name+' · '+xp+' XP').join('\n')),
   element('p',(c.wins?'🏆':'○')+' Chiến thắng đầu tiên · '+(c.maps>=3?'🌏':'○')+' Nhà du lịch '+c.maps+'/3 bản đồ'),
   element('h3','Xếp hạng thành phố'));
  for(const [i,r] of (c.leaders||[]).entries())body.append(element('small',(i+1)+'. '+r.name+' · '+r.score+' XP'));
  body.append(element('h3','12 trận gần nhất'));
  for(const r of c.recent||[])body.append(element('small',new Date(r.ended).toLocaleDateString('vi-VN')+' · '+cities[r.city].name+' · '+variants[r.mode][0]+' · '+(r.won?'Thắng':'Thua')+' · '+r.score+' · +'+r.xp+' XP · +'+r.coins+' xu'));
}
let liveChannel,wire,heartbeat;
function tourConnect(channel){
  if(channel===liveChannel)return;
  liveChannel=channel;
  clearInterval(heartbeat);wire?.close();wire=null;
  if(!channel)return;
  let recent=0;
  function sync(){
    if(Date.now()-recent<220||!onlineRoom||busy)return;
    recent=Date.now();sendAction('sync');
  }
  if(window.DOODLY_OFFLINE){
    wire=new EventSource('/updates/'+channel);wire.onmessage=sync;return;
  }
  const cfg=window.DOODLY_CONFIG;
  const ws=wire=new WebSocket(cfg.url.replace('https:','wss:')+'/realtime/v1/websocket?apikey='+encodeURIComponent(cfg.key)+'&vsn=1.0.0');
  const topic='realtime:city:'+channel;
  let ref=0;
  function send(topic,event,payload){if(ws.readyState===1)ws.send(JSON.stringify({topic,event,payload,ref:String(++ref)}));}
  ws.onopen=()=>send(topic,'phx_join',{config:{broadcast:{ack:false,self:false},presence:{enabled:false},postgres_changes:[],private:false}});
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.topic===topic&&m.event==='broadcast')sync();};
  heartbeat=setInterval(()=>send('phoenix','heartbeat',{}),25000);
  ws.onclose=()=>{if(liveChannel===channel)setTimeout(()=>{if(liveChannel===channel){liveChannel=null;tourConnect(channel);}},6000);};
}
function setupTour(){
  const maps=document.querySelector('.choices');
  for(const [id,[name,,,desc]] of Object.entries(tourMaps)){
    const l=element('label','','map tourMap');
    const radio=element('input','');radio.type='radio';radio.name='city';radio.value=id;
    const cover=element('img','','festivalCover');cover.src='/tour-'+id+'.jpg';cover.alt='';
    l.dataset.map=id;l.append(radio,cover,element('strong',name),element('small',desc));maps.append(l);
  }
  for(const [id,[name]] of Object.entries(variants))$('variant').add(new Option(name,id));
  $('variant').onchange=()=>{
    const mode=$('variant').value;
    $('variantDesc').textContent=variants[mode][1];
    $('limit').disabled=$('limit').parentNode.hidden=['rush','classic'].includes(mode);
    if($('limit').disabled)$('limit').value=20;
    $('count').disabled=mode==='team';
    $('startTime').value=mode==='rush'?20:90;
    $('startCash').value=mode==='rich'?5000:1500;
    if(mode==='team'){$('count').value=4;$('count').onchange();}
  };
  $('variant').onchange();
  for(const k of ['quality','cinema','weather']){
    const sel=$(k);sel.value=settings[k]||sel.value;settings[k]=sel.value;
    sel.onchange=()=>{settings[k]=sel.value;localStorage.setItem('tourVisuals',JSON.stringify(settings));};
  }
  $('support').onclick=helpTeam;
  $('careerBtn').onclick=()=>careerPanel();
  $('inviteFriend').onclick=()=>careerPanel(true);
  for(const icon of ['😍','😂','😱','👏','😡','💸']){
    const button=marketButton(icon,()=>{
      const field=$('chatText');
      if(field.disabled||$('chatForm').querySelector('button').disabled)return;
      if(field.value){field.setRangeText(icon,field.selectionStart,field.selectionEnd,'end');field.focus();return;}
      field.value=icon;$('chatForm').requestSubmit();
    });
    $('reactions').append(button);
  }
}
setupTour();
