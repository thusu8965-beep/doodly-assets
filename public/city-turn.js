'use strict';
const lowMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

// Only animate a copy. Cash, ownership and saved positions change on resolution.
async function animateJourney(motion){
  const original=game;
  const {seat,die,second,steps}=motion;
  const controlsToLock=[$('buildings'),$('bank'),$('trade'),$('back'),$('mode3d'),$('cardHistory'),$('zoom')];
  const disabled=controlsToLock.map(button=>button.disabled);
  controlsToLock.forEach(button=>button.disabled=true);
  const box=$('action');
  const status=element('p','');
  game={...original,players:original.players.map(p=>({...p})),turn:seat,phase:'move',die,second};
  const p=player();
  p.pos=motion.from;
  box.replaceChildren(element('h3',p.name),status);
  try{
    if(die){
      status.textContent='Đang tung xúc xắc…';
      window.cityView.toss(die,second,steps);
      await pause(lowMotion?100:920);
      status.textContent=die+' + '+second+' = '+(die+second)+(steps?' ô':p.jail?' · Chưa đổ đôi':' · Ba đôi liên tiếp');
      await pause(lowMotion?500:640);
    }
    for(let n=1;n<=steps;n++){
      const token=()=>document.querySelectorAll('.tile')[p.pos]?.querySelectorAll('.tokens img');
      const index=game.players.slice(0,seat).filter(q=>!q.out&&q.pos===p.pos).length;
      const oldRect=$('frame').hidden?null:token()?.[index]?.getBoundingClientRect();
      p.pos=(p.pos+1)%40;
      drawBoard();
      if(oldRect&&!lowMotion){
        const dest=game.players.slice(0,seat).filter(q=>!q.out&&q.pos===p.pos).length;
        const avatar=token()?.[dest];
        if(avatar){
          const r=avatar.getBoundingClientRect(),x=oldRect.left-r.left,y=oldRect.top-r.top;
          avatar.animate([{transform:'translate('+x+'px,'+y+'px)'},{transform:'translate('+x/2+'px,'+(y/2-10)+'px) scale(1.18)'},{transform:'none'}],{duration:295,easing:'ease-in-out'});
        }
      }
      window.cityView.sync();
      status.textContent=(die?'Di chuyển':'Vé đi thẳng')+' · '+n+'/'+steps+' ô';
      await pause(lowMotion?125:350);
    }
    if(p.pos===30||!steps){
      status.textContent=steps?'Vào tù · Về ô 10':p.jail?'Không đổ đôi · Chưa thể đi':'Ba đôi liên tiếp · Vào tù';
      await pause(550);
    }
  }finally{
    if(!onlineRoom&&game.chat)original.chat=game.chat;
    game=original;
    controlsToLock.forEach((button,i)=>button.disabled=disabled[i]);
  }
}
async function playLocalMotion(){
  const motion={seat:game.turn,from:player().pos,die:game.die,second:game.second,steps:game.steps};
  try {await animateJourney(motion);}
  finally {
    // Resolve each step exactly once, including salary on crossing the start.
    while(game.phase==='move')move();
  }
}

window.chanceUI=(()=>{
  const dialog=$('chanceDialog'), deck=$('deck'),take=$('takeCard'),close=$('closeCard');
  function theme(fortune){
    dialog.classList.toggle('fortune',fortune);
    deck.querySelector('.cardBack b').textContent=fortune?'KHÍ VẬN':'CƠ HỘI';
    deck.querySelector('.cardBack strong').textContent=fortune?'✦':'?';
  }
  let lastId=null,autoClose,flipTimer,page=0;
  function reset(){
    clearTimeout(autoClose);clearTimeout(flipTimer);
    dialog.close();lastId=game?.cards?.[0]?.id??null;page=0;
  }
  function show(entry,flip=false){
    clearTimeout(autoClose);clearTimeout(flipTimer);
    const [name,base,story,icon]=events[entry.kind];
    const amount=entry.amount??base,fortune=entry.kind>=10;
    theme(fortune);
    $('cardLabel').textContent=game.players[entry.seat].name+' · Vòng '+entry.round+' · Ô '+entry.pos;
    $('cardCity').textContent=(fortune?'KHÍ VẬN':'CƠ HỘI')+'  ✦  '+cities[game.city].name.toUpperCase();
    $('cardTitle').textContent=name;
    $('cardStory').textContent=entry.to!=null?'Quà tân gia gửi tới '+game.players[entry.to].name+'.':story;
    const art=$('cardArt');
    if(entry.kind<4)art.innerHTML=window.cityPostcard(entry.kind);
    else art.replaceChildren(element('div',icon,'seal'));
    const special={4:'Vào tù',5:'+1 thẻ ra tù',6:'+2 vé',15:'+1 thẻ ra tù',16:'+1 vé'};
    $('cardAmount').textContent=special[entry.kind]??((amount>0?'+':'')+amount+' xu'+(entry.kind===9?' · +1 vé':''));
    deck.classList.toggle('loss',amount<0||entry.kind===4);
    $('flip').setAttribute('aria-hidden','false');
    take.hidden=true;close.hidden=false;close.textContent='Đóng';
    $('cardNav').hidden=game.cards.length<2;
    $('older').disabled=page===game.cards.length-1;
    $('newer').disabled=page===0;
    if(!dialog.open)dialog.showModal();
    deck.classList.remove('stack');
    deck.classList.toggle('shown',!flip);
    if(flip){
      void deck.offsetWidth;
      window.cityView.beep(460);
      flipTimer=setTimeout(()=>{
        deck.classList.add('shown');
        window.cityView.beep(amount>0?920:280);
        if(amount>0)window.festivalFireworks();
      },lowMotion?0:150);
    }
  }
  function prompt(){
    clearTimeout(autoClose);clearTimeout(flipTimer);
    theme(fortuneAt(player().pos));
    $('cardLabel').textContent=player().name+' · Ô '+land().name;
    deck.className='stack';
    $('flip').setAttribute('aria-hidden','true');
    take.hidden=!!player().bot;take.disabled=false;
    close.hidden=false;close.textContent='Về bàn cờ';
    $('cardNav').hidden=true;
    if(!dialog.open)dialog.showModal();
  }
  function sync(){
    const recent=game.cards?.[0];
    $('cardHistory').hidden=!recent;
    if(game.phase==='draw' && (!onlineRoom||onlineRoom.me===game.turn)){
      if(recent)lastId=recent.id;
      prompt();
      return;
    }
    if(recent&&recent.id!==lastId){
      lastId=recent.id;page=0;
      if(onlineRoom&&game.motion?.id>recent.id)return;
      show(recent,true);
      if(game.players[recent.seat].bot || (onlineRoom&&recent.seat!==onlineRoom.me)){
        autoClose=setTimeout(()=>dialog.close(),3900);
      }
    }else if(deck.classList.contains('stack'))dialog.close();
  }
  take.onclick=async()=>{
    take.disabled=true;
    try{await drawChance();}
    finally{
      take.disabled=false;
      if(game.phase==='draw'&&onlineRoom&&!$('network').hidden) dialog.close();
    }
  };
  $('cardHistory').onclick=()=>{page=0;show(game.cards[0]);};
  $('older').onclick=()=>show(game.cards[++page]);
  $('newer').onclick=()=>show(game.cards[--page]);
  close.onclick=()=>dialog.close();
  dialog.onclose=()=>{clearTimeout(autoClose);clearTimeout(flipTimer);};
  return {sync,reset};
})();

// A payment receipt preserves gross rent even after a salary or forced sale.
window.cashFlow=(()=>{
  let previous=[],receipt;
  const clear=()=>document.querySelectorAll('.cashFlight').forEach(n=>n.remove());
  function reset(){clear();previous=game.players.map(p=>p.cash);receipt=game.payment?.id;}
  function sync(){
    const diff=game.players.map((p,i)=>p.cash-previous[i]);
    previous=game.players.map(p=>p.cash);
    const pay=game.payment?.id!==receipt?game.payment:null;
    receipt=game.payment?.id;
    const loss=diff.findIndex(n=>n<0),gain=diff.findIndex(n=>n>0);
    if(!pay?.amount&&loss<0&&gain<0)return;
    const from=pay?.amount?pay.from:loss,to=pay?.amount?pay.to:gain;
    const amount=pay?.amount||(loss>=0?-diff[loss]:diff[gain]);
    clear();
    const card=$('chanceDialog').open;
    const parent=card?$('chanceDialog'):document.body;
    const w=innerWidth,h=innerHeight;
    function anchor(i){
      const r=$('balances').children[i]?.getBoundingClientRect();
      if(!card&&r?.width)return [r.left+r.width/2,r.top+r.height/2];
      return [i<0?w*.5:w*(.22+.56*i/(game.players.length-1)),i<0?h*.46:h*.21];
    }
    const [x,y]=anchor(from),[u,v]=anchor(to);
    const name=i=>i<0?'Ngân hàng':game.players[i].name;
    const tag=element('strong',name(from)+' → '+name(to)+' · '+amount+' xu','cashFlight cashNotice');
    tag.classList.toggle('debit',to<0);
    parent.append(tag);
    const wait=card?450:0;
    tag.animate([{opacity:0,transform:'translate(-50%,12px)'},{opacity:1,offset:.16},{opacity:1,offset:.82},{opacity:0,transform:'translate(-50%,-8px)'}],
      {duration:2100,delay:wait,fill:'both'}).onfinish=()=>tag.remove();
    if(lowMotion)return;
    for(let i=0;i<8;i++){
      const coin=element('i','₫','cashFlight flyingCoin');
      parent.append(coin);
      const frame=(a,b,k)=>({transform:'translate('+a+'px,'+b+'px) rotateY('+k+'deg)'});
      const bend=(i%3+1)*14;
      coin.animate([{...frame(x,y,0),opacity:0},{opacity:1,offset:.12},
        frame((x+u)/2+(x===u?bend:0),(y+v)/2-bend,360),
        {opacity:1,offset:.88},{...frame(u,v,720),opacity:0}],
        {duration:880,delay:wait+i*80,easing:'ease-in-out',fill:'both'}).onfinish=()=>coin.remove();
    }
  }
  return {sync,reset};
})();
