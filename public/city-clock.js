'use strict';

function roomPreferences(host){
  return {
    initialCash:Number($(host?'hostCash':'startCash').value),
    limit:Number($(host?'hostRounds':'limit').value),
    seconds:Number($(host?'hostTime':'startTime').value)
  };
}
function preferencesChanged(){
  const prefs=roomPreferences(true);
  return prefs.initialCash!==(game.initialCash??1500)||prefs.limit!==game.limit||prefs.seconds!==(game.seconds??90);
}
let editingRoom;
function drawPreferences(){
  const host=onlineRoom.me===0;
  $('hostPrefs').hidden=!host;
  $('hostRounds').parentNode.hidden=['classic','rush'].includes(game.mode);
  $('addBot').hidden=!host||game.players.length>=4;
  if(!host){editingRoom=null;return;}
  const key=onlineRoom.code+'-'+(game.matchId||0);
  if(editingRoom!==key||!$('hostPrefs').dataset.dirty||!preferencesChanged()){
    $('hostCash').value=game.initialCash??1500;
    $('hostRounds').value=game.limit;
    $('hostTime').value=game.seconds??90;
    $('prefInfo').textContent=$('hostPrefs').dataset.dirty&&editingRoom===key?'Đã lưu':'';
    delete $('hostPrefs').dataset.dirty;
    editingRoom=key;
  }
}
$('hostPrefs').oninput=()=>{
  $('hostPrefs').dataset.dirty='yes';
  $('prefInfo').textContent=preferencesChanged()?'Chưa lưu':'';
};
$('hostPrefs').onsubmit=e=>{
  e.preventDefault();
  sendAction('configure',roomPreferences(true));
};
$('addBot').onclick=()=>sendAction('add_bot');

window.turnClockUI=(()=>{
  const clocks=document.querySelectorAll('.turnClock');
  let offset=0,retryAt=0;
  function align(now){offset=now-Date.now();}
  function refresh(){
    if(!onlineRoom){
      const now=Date.now(),span=(game.seconds??90)*1000;
      game.deadline??=now+span;
      if(game.market){
        game.remaining??=Math.max(0,game.deadline-now);
        if(game.clockSeat!==game.market.actor){
          game.clockSeat=game.market.actor;
          game.deadline=now+span;
        }
      }else if(game.remaining!==undefined){
        game.deadline=now+game.remaining;
        delete game.remaining;delete game.clockSeat;
      }
    }
    paint();
  }
  function paint(){
    const left=Math.max(0,Math.ceil((game.deadline-Date.now()-(onlineRoom?offset:0))/1000));
    const text=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0');
    for(const clock of clocks){
      clock.hidden=game.phase==='over'||!game.deadline;
      if(clock.textContent!==text)clock.textContent=text;
      clock.classList.toggle('urgent',left<=10);
    }
    return left;
  }
  function timeout(){
    clearTimeout(timer);
    for(const modal of document.querySelectorAll('dialog[open]'))modal.close();
    if(game.phase==='debt'){settleDebt('liquidate');return;}
    if(game.market)return marketAction(game.phase==='auction'?'pass':'reject');
    const who=game.turn;
    if(game.phase==='draw'){
      drawChance();
      if(game.phase==='debt')settleDebt('liquidate');
      if(game.phase==='over'||who!==game.turn)return;
      $('chanceDialog').close();
    }
    game.doubles=0;
    record('Hết giờ · Tự động bỏ lượt');
    next();
  }
  setInterval(()=>{
    if(!game||$('play').hidden||game.phase==='over'||!game.deadline)return;
    const end=game.mode==='rush'?Math.max(0,Math.ceil((game.until-Date.now()-(onlineRoom?offset:0))/1000)):null;
    if(end!==null)$('rushTime').textContent='⏱ '+Math.floor(end/60)+':'+String(end%60).padStart(2,'0');
    if((paint()>0&&end!==0)||game.phase==='move')return;
    if(!onlineRoom&&end===0){
      for(const d of document.querySelectorAll('dialog[open]'))d.close();
      game.phase='over';delete game.market;render();return;
    }
    if(!onlineRoom)return timeout();
    if(!busy&&Date.now()>=retryAt){
      retryAt=Date.now()+900;
      sendAction('sync');
    }
  },180);
  return {align,refresh};
})();
