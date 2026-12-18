'use strict';
// Signed cash is positive when paid by the proposer. Each side must give value.
function settlement(t){return t.price*11/20;}
function marketActor(){return game.market?.actor??game.turn;}
function tradeOK(m){
  const from=m.sender??game.turn,to=m.actor,give=listLots(m.give),take=listLots(m.take);
  const ok=(ids,seat)=>new Set(ids).size===ids.length&&ids.every(i=>Number.isInteger(i)&&game.tiles[i]?.owner===seat&&!game.tiles[i].pledged);
  return Number.isInteger(to)&&to!==from&&game.players[to]&&!game.players[to].out&&
    Number.isInteger(m.cash)&&m.cash<=game.players[from].cash&&-m.cash<=game.players[to].cash&&
    ok(give,from)&&ok(take,to)&&(give.length>0||m.cash>0)&&(take.length>0||m.cash<0);
}
function marketAction(op,args={}){
  if(onlineRoom)return sendAction(op,args);
  const m=game.market,p=player(),seat=game.turn;
  if(['build','sell'].includes(op)){
    const t=game.tiles[args.lot],up=op==='build';
    if(!['roll','end'].includes(game.phase)||!t||t.owner!==seat||t.pledged||t.group===8||
        (up?(!capacity(t)||p.cash<t.price/2):!t.shops))return;
    t.shops+=up?1:-1;
    p.cash+=up?-t.price/2:t.price/4;
    record(lotLabel(t)+' · '+(up?'−'+t.price/2:'+'+t.price/4)+' xu');
  }else if(op==='auction'&&game.phase==='offer'&&land().owner===null){
    game.market={actor:seat,high:0,leader:null,passed:[],lot:p.pos};
    game.phase='auction';
    record('Mở đấu giá · '+land().name);
  }else if(game.phase==='auction'&&['bid','pass'].includes(op)){
    const who=game.players[m.actor];
    if(op==='bid'){
      if(!Number.isInteger(args.bid)||args.bid<m.high+10||args.bid>who.cash)return;
      m.high=args.bid;m.leader=m.actor;
    }else m.passed.push(m.actor);
    const n=game.players.length;
    let nextSeat=null;
    for(let offset=1;offset<=n;offset++){
      const i=(m.actor+offset)%n;
      if(!game.players[i].out&&i!==m.leader&&!m.passed.includes(i)){nextSeat=i;break;}
    }
    if(nextSeat===null){
      if(m.leader!==null){
        const winner=game.players[m.leader];
        winner.cash-=m.high;
        game.tiles[m.lot].owner=m.leader;
        record(winner.name+' trúng đấu giá '+land().name+' · '+m.high+' xu');
      }else record('Không có người mua');
      game.phase='end';delete game.market;
    }else m.actor=nextSeat;
  }else if(['roll','end','offer'].includes(game.phase)&&['pledge','redeem'].includes(op)){
    const t=game.tiles[args.lot];
    if(!t||t.shops||t.owner!==seat||!!t.pledged!==(op==='redeem'))return;
    const delta=t.pledged?-settlement(t):t.price/2;
    if(p.cash+delta<0)return;
    t.pledged=!t.pledged;p.cash+=delta;
    record((t.pledged?'Thế chấp ':'Chuộc ')+t.name+' · '+(delta>0?'+':'')+delta+' xu');
    if(game.phase==='offer'&&t===land())game.phase='end';
  }else if(op==='propose'&&['roll','end'].includes(game.phase)&&tradeOK(args)){
    game.market={...args,sender:seat,rounds:0,resume:game.phase};
    game.phase='trade';record('Đề nghị giao dịch với '+game.players[args.actor].name);
  }else if(op==='counter'&&game.phase==='trade'&&m.rounds<4&&tradeOK({...args,sender:m.actor})){
    game.market={...args,sender:m.actor,actor:m.sender,resume:m.resume,rounds:m.rounds+1};record('Đã trả giá');
  }else if(game.phase==='trade'&&['accept','reject','cancel'].includes(op)){
    if(op==='accept'){
      if(!tradeOK(m))return;
      for(const i of listLots(m.give))game.tiles[i].owner=m.actor;
      for(const i of listLots(m.take))game.tiles[i].owner=m.sender??seat;
      game.players[m.sender??seat].cash-=m.cash;game.players[m.actor].cash+=m.cash;
    }
    record(op==='accept'?'Đã giao dịch với '+game.players[m.actor].name:'Đã đóng đề nghị');
    game.phase=m.resume;delete game.market;
  }else return;
  render();
}
function marketBot(){
  const m=game.market;
  if(!m)return;
  if(game.phase==='auction'){
    const cap=Math.min(game.players[m.actor].cash-60,Math.floor(game.tiles[m.lot].price*(game.skill==='easy'?.5:game.skill==='hard'&&botPriority(game.tiles[m.lot],m.actor)?1.5:1)));
    if(cap<m.high+10)return marketAction('pass');
    return marketAction('bid',{bid:Math.min(cap,m.high+30)});
  }
  const value=ids=>listLots(ids).reduce((sum,i)=>sum+lotValue(i),0);
  marketAction(value(m.give)+m.cash>=value(m.take)+(game.skill==='hard'?20:game.skill==='easy'?-40:0)?'accept':'reject');
}

function lotLabel(t){
  return t.name+(t.shops===5?' · Khách sạn':t.shops?' · '+t.shops+' nhà':'');
}
function marketButton(label,fn,primary=false){
  const b=element('button',label,primary?'primary':'');
  b.type='button';b.onclick=fn;return b;
}
function myLots(seat,freeOnly=false){
  return game.tiles.map((t,i)=>({t,i})).filter(({t})=>t.owner===seat&&(!freeOnly||!t.pledged));
}
function marketSubmit(op,args={}){
  $('marketDialog').close();
  marketAction(op,args);
}
function marketDialog(title){
  const body=$('marketBody');
  body.replaceChildren();
  $('marketTitle').textContent=title;
  if(!$('marketDialog').open)$('marketDialog').showModal();
  return body;
}
function bank(){
  const body=marketDialog('Ngân hàng');
  const seat=onlineRoom?.me??game.turn;
  const lots=myLots(seat);
  const debt=lots.reduce((v,{t})=>v+(t.pledged?settlement(t):0),0);
  body.append(element('h3',game.players[seat].name+' · '+game.players[seat].cash+' xu'),element('p','Cần '+debt+' xu để chuộc tất cả. Ô thế chấp không thu tiền thuê, không được xây hoặc chuyển nhượng.'));
  if(!lots.length)body.append(element('p','Bạn chưa sở hữu ô nào.'));
  for(const {t,i} of lots){
    const row=element('div','','bankRow');
    const detail=element('div','');
    detail.append(element('b',lotLabel(t)),element('small',t.pledged?'Đang thế chấp':'Giá '+t.price+' · Thuê '+rent(t)));
    const btn=marketButton(t.pledged?'Chuộc −'+settlement(t):'Thế chấp +'+t.price/2,()=>{
      const op=t.pledged?'redeem':'pledge';
      body.replaceChildren(element('h3',t.name),element('p',t.pledged?'Trả '+settlement(t)+' xu để chuộc tài sản và thu tiền thuê trở lại.':'Nhận '+t.price/2+' xu. Bạn cần '+settlement(t)+' xu để chuộc lại tài sản.'),
        marketButton('Xác nhận',()=>marketSubmit(op,{lot:i}),true),marketButton('Quay lại',bank));
    });
    if(t.shops)btn.textContent='Cần bán nhà';
    btn.disabled=t.shops>0||t.pledged&&game.players[seat].cash<settlement(t);
    row.append(detail,btn);body.append(row);
  }
}
function chooseTrade(counter=false){
  const prev=counter?game.market:null,seat=prev?prev.actor:game.turn;
  const body=marketDialog(prev?'Trả giá lại':'Mua bán & trao đổi');
  const partner=element('select','');partner.id='partner';
  game.players.forEach((p,i)=>{if(i!==seat&&!p.out)partner.add(new Option(p.name+(p.bot?' · Máy':''),i));});
  if(prev){partner.value=prev.sender;partner.disabled=true;}
  const form=element('div','','tradeForm');
  body.append(element('small','Đối tác'),partner,form);
  function build(){
    const actor=Number(partner.value);
    form.replaceChildren();
    const assets=[seat,actor].map((i,k)=>{
      const field=element('fieldset','','lotsList');
      field.append(element('legend',game.players[i].name+' giao · '+game.players[i].cash+' xu'));
      for(const {t,i:pos} of myLots(i,true)){
        const line=element('label',''),box=element('input','');box.type='checkbox';box.value=pos;
        box.checked=!!prev&&listLots(k?prev.give:prev.take).includes(pos);
        line.append(box,document.createTextNode(lotLabel(t)+' · '+lotValue(pos)));field.append(line);
      }
      form.append(field);return field;
    });
    const payer=element('select','');payer.id='payer';
    for(const i of [seat,actor])payer.add(new Option(game.players[i].name+' trả',i));
    if(prev&&prev.cash>0)payer.value=actor;
    const cash=element('input','');cash.type='number';cash.id='tradeCash';cash.min=0;cash.value=Math.abs(prev?.cash||0);
    const row=element('div','','bankRow');row.append(payer,cash);
    const summary=element('p','');
    function values(){
      const [give,take]=assets.map(f=>Array.from(f.querySelectorAll('input:checked'),b=>Number(b.value)));
      return {sender:seat,actor,give,take,cash:Number(cash.value)*(Number(payer.value)===seat?1:-1)};
    }
    const send=marketButton(prev?'Gửi giá mới':'Gửi đề nghị',()=>marketSubmit(prev?'counter':'propose',values()),true);
    function refresh(){
      send.disabled=!tradeOK(values())||!cash.checkValidity()||cash.value==='';
      summary.textContent=send.disabled?'Mỗi bên cần giao đất hoặc xu trong khả năng thanh toán.':tradeText(values());
    }
    form.append(row,summary,send);form.oninput=refresh;refresh();
  }
  partner.onchange=build;build();
}
function tradeText(m){
  const part=(i,lots,cash)=>game.players[i].name+' giao '+[...listLots(lots).map(j=>lotLabel(game.tiles[j])),cash>0?cash+' xu':''].filter(Boolean).join(' + ');
  return part(m.sender??game.turn,m.give,m.cash)+'\n'+part(m.actor,m.take,-m.cash);
}
function showDeal(){
  const m=game.market,person=game.players[m.actor];
  const body=marketDialog(game.phase==='auction'?'Đấu giá · '+game.tiles[m.lot].name:'Xác nhận trao đổi');
  body.append(element('h3',person.name+' · '+person.cash+' xu'));
  const mine=onlineRoom?onlineRoom.me===m.actor:!person.bot;
  if(game.phase==='auction'){
    body.append(element('p',m.leader===null?'Giá gốc '+game.tiles[m.lot].price+' xu · Mở giá từ 10 xu':game.players[m.leader].name+' đang dẫn với '+m.high+' xu'));
    body.append(element('small','Tăng tối thiểu 10 xu. Bỏ cuộc sẽ không được trả giá lại trong phiên này.'));
    if(mine){
      const amount=element('input','');amount.id='bidAmount';amount.type='number';amount.min=m.high+10;amount.max=person.cash;amount.value=m.high+10;
      amount.setAttribute('aria-label','Giá đấu');
      const bid=marketButton('Trả giá',()=>marketSubmit('bid',{bid:Number(amount.value)}),true);
      bid.id='bid';
      amount.oninput=()=>bid.disabled=!amount.checkValidity()||!amount.value;
      const row=element('div','','bankRow');
      row.append(amount,...[10,50,100].map(n=>marketButton('+'+n,()=>{amount.value=m.high+n;amount.oninput();})));
      body.append(row,bid,marketButton('Bỏ cuộc',()=>marketSubmit('pass')));
      amount.oninput();
    }
  }else{
    body.append(element('p',tradeText(m),'terms'),element('small','Đất và công trình trên đó sẽ đổi chủ ngay khi chấp nhận.'));
    if(mine&&m.rounds<4)body.append(marketButton('Trả giá lại',()=>chooseTrade(true)));
    if(mine)body.append(marketButton('Chấp nhận',()=>marketSubmit('accept'),true),marketButton('Từ chối',()=>marketSubmit('reject')));
    else if(onlineRoom?.me===(m.sender??game.turn))body.append(marketButton('Rút đề nghị',()=>marketSubmit('cancel')));
  }
  if(!mine)body.append(element('p','Đang chờ '+person.name+'…'));
  if(onlineRoom?.expired)body.append(marketButton('Xử lý quá giờ',()=>marketSubmit('skip')));
}
function marketControls(){
  const sender=onlineRoom?.me??marketActor();
  $('chatTitle').textContent='Chat · '+game.players[sender].name;
  $('chatText').disabled=game.phase==='over'||(!onlineRoom&&game.players[sender].bot);
  $('chatText').placeholder=game.phase==='over'?'Ván đã kết thúc':$('chatText').disabled?'Đang chờ máy…':'Nhắn trong ván…';
  const mine=onlineRoom?onlineRoom.me===game.turn:!player().bot;
  $('bank').disabled=!mine||!['roll','end','offer'].includes(game.phase);
  $('trade').disabled=!mine||!['roll','end'].includes(game.phase);
  $('buildings').disabled=$('trade').disabled;
  if(!game.market){
    if($('marketDialog').open&&$('marketDialog').dataset.live)$('marketDialog').close();
    delete $('marketDialog').dataset.live;
    return false;
  }
  const m=game.market,who=game.players[m.actor];
  $('action').append(element('h3',who.name),element('p',game.phase==='auction'?'Đấu giá · '+game.tiles[m.lot].name:'Chờ xác nhận giao dịch'));
  action('Xem phiên',showDeal);
  if(!onlineRoom&&who.bot){
    $('marketDialog').close();
    timer=setTimeout(marketBot,1150);
  }else if(!$('marketDialog').open){
    $('marketDialog').dataset.live='yes';
    showDeal();
  }
  return true;
}
function offerControls(){
  const empty=land().owner===null;
  const label=empty?(land().group===8?'Mua tuyến':'Mua đất'):land().shops===4?'Lên khách sạn':'Xây nhà';
  action(label+' · '+cost(),onlineRoom?()=>sendAction('buy'):invest);
  $('action').lastChild.disabled=player().cash<cost();
  $('action').lastChild.dataset.unaffordable=String(player().cash<cost());
  if(empty&&player().cash<cost())action('Bỏ qua',onlineRoom?()=>sendAction('decline'):next,false);
  action(empty?'Đấu giá':'Bỏ qua',empty?()=>marketAction('auction'):onlineRoom?()=>sendAction('next'):next,false);
}
$('bank').onclick=bank;
$('trade').onclick=()=>chooseTrade();
$('sideToggle').onclick=()=>{
  const open=$('play').classList.toggle('showPanel');
  $('sideToggle').setAttribute('aria-expanded',String(open));
};
$('panelClose').onclick=()=>$('sideToggle').click();
