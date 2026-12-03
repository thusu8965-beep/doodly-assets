'use strict';
window.DoodlyCatStickers=(()=>{
const $=id=>document.getElementById(id);
const stickers=['Cười xỉu','Khóc rồi','Tức á!','Sốc quá','Ủa alo?','Yêu nha','Quá đỉnh','Bất lực',"Mèo họa sĩ","Mèo ăn mừng","Mèo bối rối","Mèo ngủ gật","Mèo cổ vũ","Mèo vẽ hỏng"].map((label,i)=>({label,id:i+1,token:'⟦🐾'+String(i+1).padStart(2,'0')+'⟧'}));
let allowed=false,busy=false,api,last=0,room='',owned=new Set();
function find(text){return stickers.find(s=>s.token===text);}
function image(s,cls){const im=document.createElement('img');im.src='/stickers/cat-'+s.id+'.webp?v=3.1.1';im.alt=s.label;im.className=cls;im.width=240;im.height=240;im.decoding='async';im.draggable=false;return im;}
function refresh(){ $('catStickerBtn').disabled=!allowed||busy;for(const b of $('catStickerGrid').children){const id=Number(b.dataset.stickerId);b.hidden=id>8&&!owned.has('sticker'+id);b.disabled=!allowed||busy||b.hidden;} }
function position(){
 const panel=$('catStickerDialog'),button=$('catStickerBtn'),r=button.getBoundingClientRect();
 if(panel.hidden)return;
 if(!r.width||!r.height){close();return;}
 const vv=window.visualViewport,vx=vv?.offsetLeft||0,vy=vv?.offsetTop||0,vw=vv?.width||document.documentElement.clientWidth,vh=vv?.height||window.innerHeight;
 const margin=8,gap=7,right=vx+vw,bottom=vy+vh;
 const width=Math.max(0,Math.min(280,vw-margin*2));
 panel.style.width=width+'px';
 const above=Math.max(0,r.top-vy-margin-gap),below=Math.max(0,bottom-r.bottom-margin-gap);
 const useAbove=above>=Math.min(218,below)||above>=below;
 panel.style.maxHeight=Math.max(40,Math.min(254,useAbove?above:below))+'px';
 const h=panel.getBoundingClientRect().height;
 panel.style.left=Math.max(vx+margin,Math.min(r.right-width,right-margin-width))+'px';
 panel.style.top=Math.max(vy+margin,Math.min(useAbove?r.top-gap-h:r.bottom+gap,bottom-margin-h))+'px';
}
function close(restore=false){const panel=$('catStickerDialog');const wasOpen=!panel.hidden;panel.hidden=true;$('catStickerBtn').setAttribute('aria-expanded','false');if(restore&&wasOpen&&!$('catStickerBtn').disabled)$('catStickerBtn').focus();}
function open(){const panel=$('catStickerDialog');$('catStickerStatus').textContent='';panel.hidden=false;$('catStickerBtn').setAttribute('aria-expanded','true');position();}
function sync(s){owned=new Set(s?.wallet?.owned||[]);const next=s?.code||'';if(next!==room){room=next;last=0;close();}allowed=!!next&&!(s.party_mode==='telephone'&&!['lobby','finished'].includes(s.phase));if(!allowed)close();else if(!$('catStickerDialog').hidden)position();refresh();}
async function send(s){if(!allowed||busy)return;const status=$('catStickerStatus');if(Date.now()-last<2000){status.textContent='Chờ một chút rồi gửi tiếp nhé.';return;}busy=true;refresh();status.textContent='Đang gửi…';try{await api.send(s.token);last=Date.now();status.textContent='';close();}catch(e){status.textContent=e.message||'Chưa gửi được sticker.';}finally{busy=false;refresh();}}
function init(options){api=options;const grid=$('catStickerGrid');for(const s of stickers){const b=document.createElement('button');b.type='button';b.className='cat-sticker-option';b.dataset.stickerId=s.id;b.setAttribute('aria-label','Gửi sticker '+s.label);const label=document.createElement('span');label.textContent=s.label;b.append(image(s,'cat-sticker-thumb'),label);b.onclick=()=>send(s);grid.append(b);}
$('catStickerBtn').onclick=()=>{if(allowed&&!busy){if($('catStickerDialog').hidden)open();else close();}};
 $('catStickerClose').onclick=()=>close(true);
 document.addEventListener('pointerdown',e=>{if(!$('catStickerDialog').hidden&&!$('catStickerDialog').contains(e.target)&&!$('catStickerBtn').contains(e.target))close();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('catStickerDialog').hidden){e.preventDefault();close(true);}});
 window.addEventListener('resize',position);window.addEventListener('scroll',position,true);
 window.visualViewport?.addEventListener('resize',position);window.visualViewport?.addEventListener('scroll',position);
 refresh();}
return {init,find,image,sync,byId:id=>stickers.find(s=>s.id===id)};
})();