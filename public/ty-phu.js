'use strict';
const $ = id => document.getElementById(id);
const cities = {
  sg: { name:'Sài Gòn', stops:['Bến Bạch Đằng','Ga Sài Gòn','Bến Miền Đông','Ga Suối Tiên'],
    places:['Bình Tây','Chợ Lớn','Hào Sĩ Phường','Bà Chiểu','Thanh Đa','Bình Quới','Gò Vấp','Tân Bình','Phú Nhuận','Tân Định','Đa Kao','Bến Nghé','Bến Vân Đồn','Tân Phong','Phú Mỹ Hưng','An Phú','Thảo Điền','Thủ Thiêm','Hàm Nghi','Lê Lợi','Bến Thành','Đồng Khởi','Nguyễn Huệ','Lê Duẩn'] },
  hn: { name:'Hà Nội', stops:['Ga Long Biên','Ga Hà Nội','Ga Cát Linh','Ga Hà Đông'],
    places:['Hà Đông','Vạn Phúc','Yên Nghĩa','Mỹ Đình','Cầu Giấy','Nghĩa Tân','Đống Đa','Khâm Thiên','Kim Liên','Long Biên','Ngọc Lâm','Bát Tràng','Ba Đình','Kim Mã','Trúc Bạch','Nhật Tân','Tây Hồ','Quảng An','Đồng Xuân','Mã Mây','Hàng Bạc','Tràng Tiền','Hồ Gươm','Hàng Đào'] }
};
const districts=['#bf6a42','#16a4c9','#9557df','#ec7260','#089979','#4361cf','#cf3984','#eaa318'];
const events=[['Đơn hàng lớn',160],['Sửa mặt tiền',-100],['Hội chợ',100],['Phí vận chuyển',-60]];
const faces = ['cat','fox','panda','frog'];
const colors = ['#ffbe56','#52e2d0','#fc87bd','#a6a1ff'];
const key = 'doodly.city.v2';
let game;
let onlineRoom = null;
let timer;
let saved;
try {
  saved = JSON.parse(localStorage.getItem(key));
  if (saved?.version!==2 || !cities[saved?.city] || !saved.players?.length || saved.tiles?.length !== 40) saved = null;
} catch { saved = null; }

const avatarFiles=['cat','frog','panda','fox','koala','penguin','bear','rabbit','cat','panda','fox','rabbit',...Array.from({length:8},(_,i)=>'skin'+(12+i))];
function avatarFile(i) {
  const id=game?.players[i]?.avatar;
  return Number.isInteger(id)&&avatarFiles[id]||faces[i];
}
function portrait(i) {
  return '<img class="avatar" alt="" src="/avatars/'+avatarFile(i)+'.webp" style="--player:'+colors[i]+'">';
}
function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}
function seats() {
  for(let i=0;i<4;i++) {
    const row = element('div','','seat');
    row.innerHTML = portrait(i);
    const input = document.createElement('input');
    input.placeholder = 'Người chơi '+(i+1);
    input.maxLength = 24;
    input.setAttribute('aria-label','Tên người chơi '+(i+1));
    row.append(input);
    if(i) {
      const bot = document.createElement('input');
      bot.type = 'checkbox';
      bot.checked = true;
      input.disabled = true;
      bot.onchange = () => {input.disabled = bot.checked;};
      const label = element('label',' Máy');
      label.prepend(bot);
      row.append(label);
    }
    $('seats').append(row);
  }
  $('count').onchange = () => {
    Array.from($('seats').children).forEach((row,i) => row.hidden = i >= Number($('count').value));
  };
  $('count').onchange();
}
function makeTiles(city) {
  const special={0:'Xuất phát',10:'Trạm nghỉ',20:'Lễ hội',30:'Kẹt xe',7:'Thuế đất',27:'Phí đô thị'};
  let n=0;
  return Array.from({length:40},(_,i)=>{
    if (i%10===3) return {name:city.stops[Math.floor(i/10)],price:200,group:8,owner:null,shops:0};
    if (special[i] || [5,7].includes(i%10)) return {name:special[i]||'Cơ hội'};
    const group=Math.floor(n/3);
    return {name:city.places[n++],price:100+40*group,group,owner:null,shops:0};
  });
}
function player() {return game.players[game.turn];}
function land() {return game.tiles[player().pos];}
function owned(t) {
  return t.owner===null?0:game.tiles.filter(x=>x.group===t.group && x.owner===t.owner && !x.pledged).length;
}
function rent(t,level=t.shops) {
  if(t.pledged)return 0;
  if(t.group===8) return 30 * 2**Math.max(0,owned(t)-1);
  return t.price/5 * ((owned(t)===3?2:1)+(level===5?14:2*level));
}
function capacity(t) {return t.pledged||t.group===8?0:5;}
function assets(i) {
  return game.tiles.filter(t=>t.owner===i).reduce((sum,t)=>sum+t.price*(1+t.shops/2)-(t.pledged?t.price*11/20:0),game.players[i].cash);
}
function record(message) {
  game.message = message;
  game.log.unshift(player().name+' · '+message);
  game.log.length = Math.min(game.log.length, 8);
}
function pay(amount, owner) {
  const p = player();
  const lots=game.tiles.filter(t=>t.owner===game.turn&&!t.pledged).sort((a,b)=>a.price-b.price);
  for(const t of lots){
    while(t.shops>0&&p.cash<amount){
      t.shops--;p.cash+=t.price/4;
      game.log.unshift('Tự bán một cấp tại '+t.name+' · +'+t.price/4+' xu');
      game.log.length=Math.min(8,game.log.length);
    }
  }
  for(const t of lots){
    if(p.cash>=amount)break;
    t.pledged=true;p.cash+=t.price/2;
    game.log.unshift('Tự thế chấp '+t.name+' · +'+t.price/2+' xu');
    game.log.length=Math.min(8,game.log.length);
  }
  if(owner !== undefined) game.players[owner].cash += Math.min(p.cash,amount);
  p.cash -= amount;
  if(p.cash < 0) {
    p.cash=0;
    p.out=true;
    for(const t of game.tiles) {
      if(t.owner===game.turn) {t.owner=null; t.shops=0;t.pledged=false;}
    }
    record(game.message+' · Phá sản!');
  }
}
// Rotate through the six buildable lots on each edge. Keep in sync with city40_action.
function starAt(i) {
  return i%10===[4,8,2,6,9,1][(game.round-1+Math.floor(i/10)+(game.city==='hn'?2:0))%6];
}
function travel(steps){
  const p=player();
  if(game.phase!=='roll'||!(p.tickets>0)||!Number.isInteger(steps)||steps<1||steps>6)return;
  if(onlineRoom)return sendAction('travel',{steps});
  p.tickets--;
  game.doubles=game.die=game.second=0;
  game.steps=steps;
  game.phase='move';
  game.message='Đi thẳng '+steps+' ô';
  render();
}
function travelOptions(){
  const p=player();
  if(!p.tickets)return;
  action('Vé đi thẳng ×'+p.tickets,()=>{
    const section=$('routes');
    section.replaceChildren();
    for(let step=1;step<=6;step++){
      const index=(p.pos+step)%40,t=game.tiles[index],button=element('button','');
      const effect=t.price?(t.owner===null?'Mua '+t.price:t.owner===game.turn?'Đất của bạn':'Thuê '+rent(t)):
        ({0:'+200',7:'−100',10:'An toàn',20:'+150 và 1 vé',27:'−100',30:'Về ô 10'})[index]||'Rút thẻ';
      const bonus=(p.pos+step>40?200:0)+(starAt(index)?120:0);
      button.append(element('b','+'+step+'  '+t.name),element('span',(bonus?'★ +'+bonus+' · ':'')+effect));
      button.classList.toggle('prize',starAt(index));
      button.onclick=()=>{$('routeDialog').close();if(player()===p)travel(step);};
      section.append(button);
    }
    $('routeDialog').showModal();
  },false);
}
function arrive() {
  const p=player(), t=land();
  game.phase='end';
  if(starAt(p.pos)){
    p.cash+=120;
    record('★ Săn sao · +120 xu');
  }
  if(t.price) {
    if(t.pledged)record(t.name+' · Đang thế chấp, miễn tiền thuê');
    else if(t.owner===null || t.owner===game.turn) {
      if(t.owner===null || (t.shops<capacity(t) && p.cash>=cost())) game.phase='offer';
      record(t.name+' · '+(game.phase==='offer'?'Thuê '+rent(t)+' xu':t.owner!==null && t.shops>=capacity(t)?'Đã đạt giới hạn xây dựng':'Không đủ xu'));
    } else {
      record(t.name+' · Trả '+rent(t)+' xu cho '+game.players[t.owner].name);
      pay(rent(t),t.owner);
    }
  } else if(p.pos===0) record('Xuất phát · Đã nhận 200 xu');
  else if(p.pos===10) record('Trạm nghỉ · An toàn');
  else if(p.pos===30) {
    p.pos=10;
    game.doubles=0;
    record('Kẹt xe · Về trạm nghỉ, mất lượt tung thêm');
  } else if(t.name==='Cơ hội'){
    game.phase='draw';
    record('Cơ hội · Rút một lá bài');
  } else {
    if(p.pos===20)p.tickets=(p.tickets??2)+1;
    const [title,amount]=p.pos===20?[t.name+' · +1 vé',150]:[t.name,-100];
    record(title+' · '+(amount>0?'+':'')+amount+' xu');
    pay(-amount);
  }
  if(game.players.filter(p=>!p.out).length===1) game.phase='over';
  else if(p.out) return next();
  render();
}
function drawChance(){
  if(game.phase!=='draw')return;
  if(onlineRoom)return sendAction('draw');
  const kind=Math.floor(Math.random()*events.length);
  const [title,amount]=events[kind];
  game.cards??=[];
  game.cards.unshift({id:(game.cards[0]?.id||0)+1,seat:game.turn,round:game.round,pos:player().pos,kind});
  game.cards.length=Math.min(8,game.cards.length);
  game.phase='end';
  record(title+' · '+(amount>0?'+':'')+amount+' xu');
  pay(-amount);
  if(game.players.filter(p=>!p.out).length===1)game.phase='over';
  else if(player().out)return next();
  render();
}
function roll() {
  const dice=()=>1+Math.floor(Math.random()*6);
  game.die=dice();
  game.second=dice();
  game.doubles=game.die===game.second?game.doubles+1:0;
  game.steps=game.doubles===3?0:game.die+game.second;
  game.phase='move';
  game.message='Đang tung xúc xắc…';
  render();
}
function move() {
  if(game.doubles===3){
    player().pos=10;
    game.doubles=0;
    game.phase='end';
    record('Ba đôi liên tiếp · Về trạm nghỉ');
    render();
    return;
  }
  const p=player();
  p.pos=(p.pos+1)%game.tiles.length;
  if(!p.pos) {
    p.cash+=200;
    record('Qua Xuất phát · +200 xu');
  }
  if(--game.steps===0) arrive();
}
function cost() {return land().price/(land().owner===null?1:2);}
function invest() {
  const t=land(), price=cost();
  if(t.pledged||player().cash<price||game.phase!=='offer')return;
  if(t.owner===null) t.owner=game.turn;
  else if(t.owner===game.turn&&t.shops<capacity(t))t.shops++;
  else return;
  player().cash-=price;
  record((t.shops===5?'Xây khách sạn tại ':t.shops?'Xây nhà tại ':'Mua ')+t.name+' · −'+price+' xu');
  game.phase='end';
  render();
}
function next() {
  if(!game.doubles || player().out) {
    game.doubles=0;
    do {
      game.turn=(game.turn+1)%game.players.length;
      if(!game.turn && ++game.round>game.limit) {
        game.round=game.limit;
        game.phase='over';
        render();
        return;
      }
    } while(player().out);
  }
  game.second=0;
  game.phase='roll';
  game.die=0;
  game.message=game.doubles?'Đổ đôi · Tung thêm một lần':'Đến lượt tung xúc xắc';
  render();
}
function describe(t,i) {
  if(!t.price) return ({
    0:'Qua đây hoặc dừng đúng ô nhận 200 xu một lần.',
    10:'Dừng chân miễn phí, lượt sau đi bình thường.',
    20:'Tham gia lễ hội và nhận 150 xu.',
    30:'Chuyển thẳng về trạm nghỉ, hủy lượt tung thêm.',
    7:'Nộp thuế đất 100 xu.',27:'Đóng phí đô thị 100 xu.'
  })[i]||'Rút ngẫu nhiên một thẻ từ −100 đến +160 xu.';
  const owner=t.owner===null?'Chưa có chủ':game.players[t.owner].name+' · Sở hữu '+owned(t)+' ô cùng nhóm';
  const details=t.group===8?'Sở hữu 1 / 2 / 3 / 4 bến hoặc ga thu 30 / 60 / 120 / 240 xu. Không xây nhà.':
    (t.shops===5?'Khách sạn':t.shops+'/4 nhà')+' · '+t.price/2+' xu mỗi cấp. Đủ bộ nhân đôi tiền thuê cơ bản.';
  return (t.pledged?'Đang thế chấp · Chuộc '+t.price*11/20+' xu. ':'')+owner+'\nGiá mua '+t.price+' xu · Tiền thuê '+rent(t)+' xu\n'+details+'\n\nCùng nhóm\n'+game.tiles.filter(x=>x.group===t.group).map(x=>x.name+' · '+(x.owner===null?'Trống':game.players[x.owner].name)).join('\n');
}
function drawBoard() {
  const board=$('board');
  if(board.dataset.city!==game.city) {
    board.dataset.city=game.city;
    drawAtlas($('view'),game.city);
    board.querySelectorAll('.tile').forEach(t=>t.remove());
    game.tiles.forEach((t,i)=>{
      const tile=element('button','','tile '+(t.group===8?'station':t.price?'lot':'special')+(i%10?'':' corner'));
      tile.style.gridColumn=i<=10?i+1:i<=20?11:i<=30?31-i:1;
      tile.style.gridRow=i<=10?1:i<=20?i-9:i<=30?11:41-i;
      tile.style.setProperty('--band',districts[t.group]||'#243459');
      const icon=({0:'➜',10:'☕',20:'★',30:'↰',7:'−',27:'−'})[i]||(t.price?'◆':'?');
      tile.append(element('b',t.group===8?'🚆':t.price?String(i).padStart(2,'0'):icon),element('span',t.name),element('small',''),element('div','','tokens'));
      tile.onclick=()=>{
        $('detail').querySelector('h2').textContent=game.tiles[i].name;
        $('detail').querySelector('p').textContent=(starAt(i)?'★ +120 xu khi dừng tại đây trong vòng này.\n':'')+describe(game.tiles[i],i);
        $('detail').showModal();
      };
      board.append(tile);
    });
  }
  board.querySelectorAll('.tile').forEach((tile,i)=>{
    const t=game.tiles[i];
    tile.style.setProperty('--owner',colors[t.owner]||'transparent');
    tile.classList.toggle('here',player().pos===i);
    tile.classList.toggle('prize',starAt(i));
    tile.classList.toggle('owned',t.owner!=null);
    const label=t.pledged?'Thế chấp':t.price?(t.owner===null?t.price:(t.shops===5?'KS':'◆'.repeat(t.shops))+' '+rent(t)):({0:'+200',10:'An toàn',20:'+150',30:'Về 10',7:'−100',27:'−100'})[i]||'Rút thẻ';
    const amount=tile.querySelector('small');
    amount.textContent=label;
    amount.dataset.short=t.pledged?'TC':t.price?(t.owner===null?t.price:rent(t)):({0:'+200',10:'Nghỉ',20:'+150',30:'↰10',7:'−100',27:'−100'})[i]||'Thẻ';
    tile.title=t.name+' · '+label+(t.owner!=null?' · '+game.players[t.owner].name:'');
    tile.setAttribute('aria-label',i+' '+t.name+' '+label);
    const tokens=tile.lastChild;
    tokens.replaceChildren();
    game.players.forEach((p,n)=>{
      if(!p.out && p.pos===i) tokens.insertAdjacentHTML('beforeend',portrait(n));
    });
  });
  $('nowAt').textContent=player().pos+' · '+land().name;
}
function portfolio() {
  const seat=onlineRoom?.me??game.turn;
  $('portfolioTitle').textContent='Tài sản · '+game.players[seat].name;
  const groups=[];
  for(let group=0;group<=8;group++) {
    const lots=game.tiles.filter(t=>t.group===group);
    const total=lots.filter(t=>t.owner===seat&&!t.pledged).length;
    const button=element('button','');
    button.style.setProperty('--band',districts[group]||'#93d6ff');
    button.append(element('b',group===8?'Ga & bến':lots[0].name),element('span',total+'/'+lots.length));
    button.classList.toggle('complete',total===lots.length);
    button.onclick=()=>{
      $('detail').querySelector('h2').textContent=group===8?'Mạng lưới giao thông':'Nhóm '+lots[0].name;
      $('detail').querySelector('p').textContent=lots.map(t=>lotLabel(t)+' · '+(t.owner===null?'Mua '+t.price:game.players[t.owner].name+' · Thuê '+rent(t))+' xu').join('\n')+'\n\n'+(group===8?'Mỗi tuyến mới nhân đôi giá thuê của tất cả tuyến đang có.':'Đủ bộ tăng gấp đôi giá thuê cơ bản.');
      $('detail').showModal();
    };
    groups.push(button);
  }
  $('portfolio').replaceChildren(...groups);
}
function action(label, fn, primary=true) {
  const button=element('button',label,primary?'primary':'');
  button.onclick=fn;
  $('action').append(button);
}
function rankings(){
  if(game.phase==='over')return window.cityCeremony?.(true);
  const rows=game.players.map((p,i)=>({name:p.name,cash:p.cash,value:p.out?-1:assets(i)}));
  rows.sort((a,b)=>b.value-a.value);
  $('detail').querySelector('h2').textContent='Xếp hạng · Vòng '+game.round;
  $('detail').querySelector('p').textContent=rows.map(p=>p.value<0?p.name+' · Đã bị loại':
    (rows.findIndex(q=>q.value===p.value)+1)+'. '+p.name+' · '+p.value+' xu\n'+p.cash+' tiền mặt + '+(p.value-p.cash)+' tài sản').join('\n\n');
  $('detail').showModal();
}
function offerText(){
  const t=land();
  if(t.owner!==null)return t.name+' · Thuê '+rent(t)+' → '+rent(t,t.shops+1)+' xu';
  const count=game.tiles.filter(x=>x.owner===game.turn&&!x.pledged&&x.group===t.group).length+1;
  if(player().cash<t.price)return t.name+' · Không đủ xu. Thế chấp hoặc đấu giá.';
  const after=t.group===8?30*2**(count-1):rent(t)*(count===3?2:1);
  const bonus=t.group===8?count+' tuyến · ':count===3?'Đủ bộ · ':'';
  return t.name+' · '+bonus+'Thuê '+after+' xu · Còn '+(player().cash-cost())+' xu sau mua';
}
function controls() {
  const p=player(), box=$('action');
  box.replaceChildren();
  if(marketControls())return;
  if(game.phase==='over') {
    const scores=game.players.map((p,i)=>p.out?-1:assets(i));
    const best=Math.max(...scores);
    const winners=game.players.filter((p,i)=>scores[i]===best);
    box.append(element('h3',winners.map(p=>p.name).join(' & ')+' thắng!'),element('p',best+' xu tài sản'));
    window.cityCeremony?.();
    action(onlineRoom?'Về sảnh':'Chơi lại',onlineRoom?exitOnline:setup);
    return;
  }
  const title=element('h3',p.name);
  if(game.die && game.phase!=='move') {
    for(const value of [game.second,game.die]) title.prepend(element('i','⚀⚁⚂⚃⚄⚅'[value-1]));
  }
  const prize=['end','offer'].includes(game.phase)&&starAt(p.pos)&&p.tickets!=null;
  const note=(prize?'★ +120 xu · ':'')+(game.phase==='offer'?offerText():game.message);
  box.append(title,element('p',note));
  if(game.doubles && game.phase!=='move'&&game.phase!=='draw' && game.phase!=='roll') box.append(element('small','Đổ đôi · Được tung thêm'));

  if(onlineRoom) {
    onlineControls();
    return;
  }
  if(game.phase==='move') playLocalMotion();
  else if(game.phase==='draw'){
    if(p.bot)timer=setTimeout(drawChance,1400);
    else action('Rút lá bài',drawChance);
  }
  else if(p.bot) {
    const choose=game.phase==='offer' && p.cash>=cost()+100;
    const target=[1,2,3,4,5,6].find(step=>{
      const pos=(p.pos+step)%40,t=game.tiles[pos];
      return starAt(pos)&&(t.owner===null||t.owner===game.turn);
    });
    const play=p.tickets&&target?()=>travel(target):roll;
    const fallback=game.phase==='offer'&&land().owner===null?()=>marketAction('auction'):next;
    timer=setTimeout(game.phase==='roll'?play:choose?invest:fallback,$('chanceDialog').open?4200:1000);
  } else if(game.phase==='roll') {action('Tung xúc xắc',roll);travelOptions();}
  else if(game.phase==='offer')offerControls();
  else action(game.doubles?'Nhận lượt thêm':'Hết lượt',next);
}
function render() {
  clearTimeout(timer);
  if($('routeDialog').open)$('routeDialog').close();
  const stars=game.tiles.map((t,i)=>starAt(i)?i:null).filter(i=>i!==null);
  $('prizes').replaceChildren(...stars.map(i=>{
    const chip=element('button',game.tiles[i].name);
    chip.onclick=()=>$('board').querySelectorAll('.tile')[i].click();
    return chip;
  }));
  $('round').textContent='Vòng '+game.round+'/'+game.limit;
  drawBoard();
  $('players').replaceChildren();
  $('balances').replaceChildren();
  game.players.forEach((p,i)=>{
    const row=element('div','','player'+(i===marketActor() && game.phase!=='over'?' active':''));
    row.style.setProperty('--color',colors[i]);
    row.innerHTML=portrait(i);
    const info=element('div','');
    info.append(element('b',p.name),element('small',p.out?'Phá sản':p.cash+' xu · '+(p.tickets??0)+' vé · Tổng '+assets(i)));
    row.append(info);
    $('players').append(row);
    const chip=element('button','',i===marketActor()?'current':'');
    chip.style.setProperty('--seat',colors[i]);
    chip.append(element('span',p.name),element('b',p.out?'Đã loại':p.cash+' xu'));
    chip.onclick=()=>$('sideToggle').click();
    $('balances').append(chip);
  });
  window.cityView?.sync();
  window.chanceUI?.sync();
  portfolio();
  $('log').replaceChildren(...game.log.map(m=>element('li',m)));
  if(onlineRoom) {
    $('saveInfo').textContent='Phòng '+onlineRoom.code+' · Bạn là '+game.players[onlineRoom.me].name;
    controls();
    return;
  }
  saved=game.phase==='over'?null:game;
  try {
    if(saved) localStorage.setItem(key,JSON.stringify(saved));
    else localStorage.removeItem(key);
    $('saveInfo').textContent=saved?'Đã lưu trên thiết bị này':'Ván đã kết thúc';
  } catch { $('saveInfo').textContent='Trình duyệt chưa cho phép lưu ván.'; }
  controls();
}
function openBoard() {
  resetCityChat();
  window.chanceUI?.reset();
  $('setup').hidden=true;
  $('play').hidden=false;
  $('play').classList.remove('showPanel');
  $('sideToggle').setAttribute('aria-expanded','false');
  window.cityView?.open();
  $('cityName').textContent=cities[game.city].name;
  $('view').dataset.city=game.city;
  $('frame').classList.remove('big');
  $('zoom').textContent='Phóng to';
  $('zoom').onclick=()=>{
    if(window.cityView?.zoom()) return;
    const big=$('frame').classList.toggle('big');
    $('zoom').textContent=big?'Thu nhỏ':'Phóng to';
    if(big) $('board').querySelector('.here').scrollIntoView({block:'nearest',inline:'nearest'});
  };
  window.scrollTo(0,0);
  render();
}
function setup() {
  clearTimeout(timer);
  $('marketDialog').close();
  $('play').hidden=true;
  window.cityView?.stop();
  window.chanceUI?.reset();
  $('setup').hidden=false;
  $('resume').hidden=!saved;
  if(saved) $('resume').textContent='Tiếp tục · '+cities[saved.city].name+' · Vòng '+saved.round;
  window.scrollTo(0,0);
}
$('newGame').onsubmit=event=>{
  event.preventDefault();
  const city=new FormData(event.target).get('city');
  if(!$('online').hidden) {
    enterRoom('create',{city,limit:Number($('limit').value)});
    return;
  }
  const players=Array.from($('seats').children).filter(row=>!row.hidden).map((row,i)=>{
    const input=row.querySelector('input');
    const bot=input.disabled;
    return {name:bot?'Máy '+i:input.value.trim()||input.placeholder,bot,avatar:i===0?cityAccount?.avatar:null,cash:1500,tickets:2,pos:0,out:false};
  });
  if(new Set(players.map(p=>p.name.toLowerCase())).size!==players.length) {
    $('notice').textContent='Hãy chọn tên khác nhau cho từng người.';
    return;
  }
  if(saved && !confirm('Bắt đầu ván mới sẽ thay ván đã lưu. Tiếp tục?')) return;
  game={version:2,second:0,doubles:0,city,players,tiles:makeTiles(cities[city]),turn:0,round:1,limit:Number($('limit').value),phase:'roll',die:0,log:[],message:'Tung xúc xắc để bắt đầu'};
  $('notice').textContent='';
  openBoard();
};
$('resume').onclick=()=>{game=saved;game.players.forEach(p=>p.tickets??=2);openBoard();};
$('rank').onclick=rankings;
$('viewRules').onclick=$('help').onclick=()=>$('rules').showModal();
$('back').onclick=()=>onlineRoom?exitOnline():setup;
seats();
setup();
