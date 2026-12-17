'use strict';
const $ = id => document.getElementById(id);
const cities = {
  sg: {
    name: 'Sài Gòn',
    places: ['Bến Thành','Hàm Nghi','Bến Nghé','Đồng Khởi','Nguyễn Huệ','Thủ Thiêm','Thảo Điền','An Phú','Bình Thạnh','Tân Định','Phú Nhuận','Tân Bình','Gò Vấp','Bà Chiểu','Chợ Lớn','Bình Tây','Bến Vân Đồn','Phú Mỹ Hưng'],
    events: [['Hội chợ Bến Thành',160],['Kẹt xe giờ cao điểm',-60],['Đơn hàng từ Chợ Lớn',100],['Sửa quán sau mưa',-100]],
    bonus: 'Chợ đêm', fee: 'Vé buýt sông', bonusAt:6, feeAt:15, eventAt:[3,12,18]
  },
  hn: {
    name: 'Hà Nội',
    places: ['Hồ Gươm','Hàng Bạc','Mã Mây','Đồng Xuân','Phố cổ','Trúc Bạch','Tây Hồ','Nhật Tân','Ba Đình','Kim Mã','Cầu Giấy','Mỹ Đình','Hà Đông','Đống Đa','Khâm Thiên','Tràng Tiền','Hồ Tây','Long Biên'],
    events: [['Bán hàng phố đi bộ',140],['Sửa mái nhà cổ',-120],['Mùa sen Hồ Tây',180],['Phí gửi xe',-40]],
    bonus: 'Hội làng', fee: 'Vé tàu điện', bonusAt:18, feeAt:9, eventAt:[4,6,12]
  }
};
const faces = ['cat','fox','panda','frog'];
const colors = ['#ffbe56','#52e2d0','#fc87bd','#a6a1ff'];
const key = 'doodly.city.v1';
let game;
let onlineRoom = null;
let timer;
let saved;
try {
  saved = JSON.parse(localStorage.getItem(key));
  if (saved?.version!==1 || !cities[saved?.city] || !saved.players?.length || saved.tiles?.length !== 24) saved = null;
} catch { saved = null; }

function portrait(i) {
  return '<img class="avatar" alt="" src="/avatars/'+faces[i]+'.webp" style="--player:'+colors[i]+'">';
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
    input.maxLength = 16;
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
  const special = {0:'Xuất phát', [city.bonusAt]:city.bonus, [city.feeAt]:city.fee};
  for (const i of city.eventAt) special[i]='Cơ hội';
  let n = 0;
  return Array.from({length:24},(_,i) => {
    if (special[i]) return {name:special[i]};
    const price = 100 + 20 * Math.floor(n/2);
    return {name:city.places[n++], price, owner:null, shops:0};
  });
}
function player() {return game.players[game.turn];}
function land() {return game.tiles[player().pos];}
function rent(tile) {return tile.price * (1+tile.shops) / 4;}
function assets(i) {
  return game.tiles.filter(t=>t.owner===i).reduce((sum,t)=>sum+t.price*(1+t.shops/2),game.players[i].cash);
}
function record(message) {
  game.message = message;
  game.log.unshift(player().name+' · '+message);
  game.log.length = Math.min(game.log.length, 8);
}
function pay(amount, owner) {
  const p = player();
  if(owner !== undefined) game.players[owner].cash += Math.min(p.cash,amount);
  p.cash -= amount;
  if(p.cash < 0) {
    p.cash=0;
    p.out=true;
    for(const t of game.tiles) {
      if(t.owner===game.turn) {t.owner=null; t.shops=0;}
    }
    record(game.message+' · Phá sản!');
  }
}
function arrive() {
  const p=player(), t=land(), city=cities[game.city];
  game.phase='end';
  if (t.price) {
    if (t.owner===null || t.owner===game.turn) {
      if(t.shops<2 && p.cash>=cost()) game.phase='offer';
      record(t.name+' · '+(t.shops===2?'Đã xây đủ 2 cửa hàng':game.phase==='offer'?'Thuê '+rent(t)+' xu':'Không đủ xu đầu tư'));
    } else {
      record(t.name+' · Trả '+rent(t)+' xu cho '+game.players[t.owner].name);
      pay(rent(t),t.owner);
    }
  } else if (p.pos===0) {
    record('Xuất phát · Đã nhận 240 xu');
  } else {
    const [title,amount] = p.pos===city.bonusAt ? [city.bonus,120] : p.pos===city.feeAt ? [city.fee,-80] :
      city.events[Math.floor(Math.random()*city.events.length)];
    record(title+' · '+(amount>0?'+':'')+amount+' xu');
    pay(-amount);
  }
  if(game.players.filter(p=>!p.out).length===1) game.phase='over';
  render();
}
function roll() {
  game.die=1+Math.floor(Math.random()*6);
  game.steps=game.die;
  game.phase='move';
  game.message='Đang di chuyển…';
  render();
}
function move() {
  const p=player();
  p.pos=(p.pos+1)%24;
  if(!p.pos) {
    p.cash+=240;
    record('Qua Xuất phát · +240 xu');
  }
  if(--game.steps===0) arrive();
  else render();
}
function cost() {return land().price/(land().owner===null?1:2);}
function invest() {
  const t=land(), price=cost();
  if(t.owner===null) t.owner=game.turn;
  else t.shops++;
  player().cash-=price;
  record((t.shops?'Xây cửa hàng tại ':'Mua ')+t.name+' · −'+price+' xu');
  game.phase='end';
  render();
}
function next() {
  do {
    game.turn=(game.turn+1)%game.players.length;
    if(!game.turn && ++game.round>game.limit) {
      game.round=game.limit;
      game.phase='over';
      render();
      return;
    }
  } while(player().out);
  game.phase='roll';
  game.die=0;
  game.message='Đến lượt tung xúc xắc';
  render();
}
function describe(t,i) {
  if(!t.price) {
    if(i===0) return 'Qua hoặc dừng tại đây nhận 240 xu.';
    if(i===cities[game.city].bonusAt) return 'Nhận 120 xu.';
    if(i===cities[game.city].feeAt) return 'Trả 80 xu.';
    return 'Bốc một sự kiện bất ngờ của '+cities[game.city].name+'.';
  }
  const owner=t.owner===null?'Đất trống':game.players[t.owner].name+' · '+t.shops+' cửa hàng';
  return owner+'. Giá '+t.price+' xu. Thuê '+rent(t)+' xu. Mỗi cửa hàng '+t.price/2+' xu.';
}
function drawBoard() {
  document.querySelectorAll('.tile').forEach(t=>t.remove());
  game.tiles.forEach((t,i)=>{
    const tile=element('button','','tile'+(t.price?'':' special'));
    tile.style.gridColumn = i<=6?i+1:i<=12?7:i<=18?19-i:1;
    tile.style.gridRow = i<=6?1:i<=12?i-5:i<=18?7:25-i;
    if(t.owner!=null) tile.style.setProperty('--owner',colors[t.owner]);
    tile.classList.toggle('here',player().pos===i);
    let label='?';
    if(t.price) label=t.owner===null ? t.price : '◆'.repeat(t.shops)+' '+rent(t);
    else if(i===0) label='→';
    else if(i===cities[game.city].bonusAt) label='+120';
    else if(i===cities[game.city].feeAt) label='−80';
    tile.append(element('span',t.name),element('small',label));
    const tokens=element('div','','tokens');
    game.players.forEach((p,n)=>{
      if(!p.out && p.pos===i) tokens.insertAdjacentHTML('beforeend',portrait(n));
    });
    tile.append(tokens);
    tile.onclick=()=>{
      $('detail').querySelector('h2').textContent=t.name;
      $('detail').querySelector('p').textContent=describe(t,i);
      $('detail').showModal();
    };
    $('board').append(tile);
  });
}
function action(label, fn, primary=true) {
  const button=element('button',label,primary?'primary':'');
  button.onclick=fn;
  $('action').append(button);
}
function controls() {
  const p=player(), box=$('action');
  box.replaceChildren();
  if(game.phase==='over') {
    const scores=game.players.map((p,i)=>p.out?-1:assets(i));
    const best=Math.max(...scores);
    const winners=game.players.filter((p,i)=>scores[i]===best);
    box.append(element('h3',winners.map(p=>p.name).join(' & ')+' thắng!'),element('p',best+' xu tài sản'));
    action(onlineRoom?'Về sảnh':'Chơi lại',onlineRoom?exitOnline:setup);
    return;
  }
  box.append(element('h3',(game.die?'⚀⚁⚂⚃⚄⚅'[game.die-1]+' '+game.die+' · ':'')+p.name),element('p',game.message));
  if(onlineRoom) {
    onlineControls();
    return;
  }
  if(game.phase==='move') timer=setTimeout(move,150);
  else if(p.bot) {
    const choose=game.phase==='offer' && p.cash>=cost()+100;
    timer=setTimeout(game.phase==='roll'?roll:choose?invest:next,850);
  } else if(game.phase==='roll') action('Tung xúc xắc',roll);
  else if(game.phase==='offer') {
    action((land().owner===null?'Mua đất':'Xây quán')+' · '+cost(),invest);
    action('Bỏ qua',next,false);
  } else action('Hết lượt',next);
}
function render() {
  clearTimeout(timer);
  $('round').textContent='Lượt '+game.round+'/'+game.limit;
  drawBoard();
  $('players').replaceChildren();
  game.players.forEach((p,i)=>{
    const row=element('div','','player'+(i===game.turn && game.phase!=='over'?' active':''));
    row.style.setProperty('--color',colors[i]);
    row.innerHTML=portrait(i);
    const info=element('div','');
    info.append(element('b',p.name),element('small',p.out?'Phá sản':p.cash+' xu · Tổng '+assets(i)));
    row.append(info);
    $('players').append(row);
  });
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
  $('setup').hidden=true;
  $('play').hidden=false;
  $('cityName').textContent=cities[game.city].name;
  $('view').dataset.city=game.city;
  drawCity($('view'));
  window.scrollTo(0,0);
  render();
}
function setup() {
  clearTimeout(timer);
  $('play').hidden=true;
  $('setup').hidden=false;
  $('resume').hidden=!saved;
  if(saved) $('resume').textContent='Tiếp tục · '+cities[saved.city].name+' · Lượt '+saved.round;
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
    return {name:bot?'Máy '+i:input.value.trim()||input.placeholder,bot,cash:1000,pos:0,out:false};
  });
  if(new Set(players.map(p=>p.name.toLowerCase())).size!==players.length) {
    $('notice').textContent='Hãy chọn tên khác nhau cho từng người.';
    return;
  }
  if(saved && !confirm('Bắt đầu ván mới sẽ thay ván đã lưu. Tiếp tục?')) return;
  game={version:1,city,players,tiles:makeTiles(cities[city]),turn:0,round:1,limit:Number($('limit').value),phase:'roll',die:0,log:[],message:'Tung xúc xắc để bắt đầu'};
  $('notice').textContent='';
  openBoard();
};
$('resume').onclick=()=>{game=saved;openBoard();};
$('help').onclick=()=>$('rules').showModal();
$('back').onclick=()=>onlineRoom?exitOnline():setup;
seats();
setup();
