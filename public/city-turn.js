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
      status.textContent=die+' + '+second+' = '+(die+second)+(steps?' ô':' · Ba đôi liên tiếp');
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
      status.textContent=steps?'Kẹt xe · Về trạm nghỉ':'Ba đôi liên tiếp · Về trạm nghỉ';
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
  const stories=[
    ['📦','Một cửa hàng đặt mua cả lô hàng của bạn. Thu tiền lời!'],
    ['🛠️','Mưa lớn làm hỏng biển hiệu. Trả chi phí sửa cửa hàng.'],
    ['🎡','Gian hàng của bạn đông khách nhất hội chợ. Nhận tiền thưởng!'],
    ['🚚','Xe giao hàng phải đi đường vòng. Thanh toán phụ phí.']
  ];
  let lastId=null,autoClose,flipTimer,page=0;
  function reset(){
    clearTimeout(autoClose);clearTimeout(flipTimer);
    dialog.close();lastId=game?.cards?.[0]?.id??null;page=0;
  }
  function show(entry,flip=false){
    clearTimeout(autoClose);clearTimeout(flipTimer);
    const [name,amount]=events[entry.kind];
    const [,story]=stories[entry.kind];
    $('cardLabel').textContent=game.players[entry.seat].name+' · Vòng '+entry.round+' · Ô '+entry.pos;
    $('cardCity').textContent='CƠ HỘI  ✦  '+cities[game.city].name.toUpperCase();
    $('cardTitle').textContent=name;$('cardStory').textContent=story;
    $('cardArt').innerHTML=window.cityPostcard(entry.kind);
    $('cardAmount').textContent=(amount>0?'+':'−')+Math.abs(amount)+' xu';
    deck.classList.toggle('loss',amount<0);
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
    $('cardLabel').textContent=player().name+' · Ô Cơ hội';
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
