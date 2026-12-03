'use strict';
(()=>{
 const root=document.documentElement,button=document.getElementById('motionBtn'),mq=matchMedia('(prefers-reduced-motion: reduce)'),key='doodly-motion-v1';
 let pref='auto';try{pref=localStorage.getItem(key)||'auto';}catch{}
 const enabled=()=>pref!=='off'&&!mq.matches;
 const running=new Set(),animations=new WeakMap();let lastReward=0;
 function apply(){root.dataset.motion=enabled()?'on':'off';if(button){button.setAttribute('aria-pressed',String(enabled()));button.setAttribute('aria-label',enabled()?'Tắt animation giao diện':'Bật animation giao diện');button.title=enabled()?'Animation: Bật':'Animation: Tắt';button.textContent=enabled()?'✦':'◇';}if(!enabled())for(const a of [...running])a.cancel();}
 if(button)button.addEventListener('click',()=>{pref=pref==='off'?'auto':'off';try{localStorage.setItem(key,pref);}catch{}apply();});mq.addEventListener?.('change',apply);apply();
 function play(el,frames,opts={}){if(!enabled()||!el?.isConnected||el.closest('[hidden]')||!el.animate||document.hidden)return;try{animations.get(el)?.cancel();const a=el.animate(frames,{duration:280,easing:'cubic-bezier(.2,.75,.25,1)',...opts});animations.set(el,a);running.add(a);a.finished.then(()=>running.delete(a),()=>running.delete(a));return a;}catch{}}
 const arrive=(el,delay=0)=>play(el,[{opacity:.55,translate:'0 8px'},{opacity:1,translate:'0 0'}],{delay});
 function entrance(el){if(!el||el.hidden)return;
 const id=el.id;let selector='';
 if(id==='home')selector='.rpg-character,.rpg-center,.rpg-tools';
 else if(id==='authPage')selector='.auth-card';
 else if(id==='game')selector='.room-heading,.waiting-head,.players-panel,.chat-panel';
 else if(id==='profilePage')selector='.subpage-head,.profile-hero,.profile-account,.profile-history';
 else if(id==='battlePassPage')selector='.bp-nav,.cp-hero,.cp-tabs,.cp-panel';
 else if(id==='waitingRoom')selector='.waiting-head,.waiting-main,.waiting-details';
 else if(id==='rpgSetup'||id==='rpgHero')selector=':scope > header,:scope > h1,:scope > form,:scope > .art-card';
 else if(el.tagName==='DIALOG'||el.classList.contains('rpg-drawer')){play(el,[{opacity:.6},{opacity:1}],{duration:200});return;}
 else selector=':scope > .subpage-head,:scope > .panel,:scope > .artist-collection-banner,:scope > .shop-tabs,:scope > .library-layout';
 const nodes=[...el.querySelectorAll(selector)].filter(n=>!n.closest('[hidden]')).slice(0,8);if(nodes.length)nodes.forEach((n,i)=>arrive(n,Math.min(i*35,105)));else if(!['game','battlePassPage'].includes(id))play(el,[{opacity:.65},{opacity:1}]);
 }
 const ids=['authPage','home','game','profilePage','shopPage','libraryPage','battlePassPage','waitingRoom','rpgHero','rpgSetup','catStickerDialog','toast','wordStrip','partyCountdown'];
 const watched=[...ids.map(id=>document.getElementById(id)).filter(Boolean),...document.querySelectorAll('dialog,[data-shop-page]')];const shown=new WeakMap();
 const visible=el=>el.tagName==='DIALOG'?el.open:!el.hidden;
 const ob=new MutationObserver(records=>{for(const el of new Set(records.map(r=>r.target))){const yes=visible(el);if(yes&&!shown.get(el))entrance(el);shown.set(el,yes);}});
 for(const el of watched){shown.set(el,visible(el));ob.observe(el,{attributes:true,attributeFilter:['hidden','open']});}
 if(document.getElementById('authPage')&&!document.getElementById('authPage').hidden)entrance(document.getElementById('authPage'));
 const overlay=document.getElementById('boardOverlay');if(overlay){let phase=overlay.dataset.phase;new MutationObserver(()=>{const next=overlay.dataset.phase;if(next===phase)return;phase=next;if(!['drawing','reveal'].includes(next))requestAnimationFrame(()=>{if(overlay.dataset.phase===next&&!overlay.classList.contains('empty'))play(overlay,[{opacity:.65},{opacity:1}],{duration:240});});}).observe(overlay,{attributes:true,attributeFilter:['data-phase']});}
 const list=document.getElementById('waitingPlayers');if(list){let known=new Set();new MutationObserver(()=>{const players=[...list.querySelectorAll('[data-player-id]')],now=new Set(players.map(x=>x.dataset.playerId));for(const x of players)if(!known.has(x.dataset.playerId))arrive(x);known=now;}).observe(list,{childList:true});}
 const bp=document.getElementById('bpBody');if(bp){let scheduled=false;new MutationObserver(()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;const panel=bp.querySelector('.cp-panel');if(panel)play(panel,[{opacity:.78},{opacity:1}],{duration:160});});}).observe(bp,{childList:true});}
 document.addEventListener('click',e=>{const el=e.target.closest?.('button');if(!el||el.disabled||el.closest('#tools,.canvas-stage,#guessForm,#chatForm')||!enabled())return;play(el,[{scale:1},{scale:.965,offset:.45},{scale:1}],{duration:170});},true);
 function reward(el,tone='gold'){if(!enabled()||!el?.isConnected||el.closest('[hidden]')||document.hidden)return;play(el,[{opacity:.65,scale:.98},{opacity:1,scale:1.025,offset:.6},{opacity:1,scale:1}],{duration:440});const now=Date.now();if(now-lastReward<700)return;lastReward=now;const r=el.getBoundingClientRect();if(!r.width||!r.height)return;const layer=document.createElement('div');layer.className='dm-particles';layer.setAttribute('aria-hidden','true');document.body.append(layer);for(let i=0;i<12;i++){const dot=document.createElement('span');dot.textContent=i%3===0?'✦':'●';dot.style.color=tone==='mint'?(i%2?'#98efbd':'#d5ffb3'):(i%2?'#ffd179':'#fff0bd');dot.style.left=Math.max(10,Math.min(innerWidth-10,r.left+r.width/2))+'px';dot.style.top=Math.max(10,Math.min(innerHeight-10,r.top+r.height/2))+'px';layer.append(dot);const angle=i*Math.PI/6;try{dot.animate([{opacity:1,transform:'translate(-50%,-50%) scale(.6)'},{opacity:0,transform:'translate(calc(-50% + '+Math.cos(angle)*65+'px),calc(-50% + '+Math.sin(angle)*55+'px)) scale(1.1)'}],{duration:650,easing:'ease-out',fill:'forwards'});}catch{}}setTimeout(()=>layer.remove(),750);}
 window.DoodlyMotion={reward,enabled};
})();
