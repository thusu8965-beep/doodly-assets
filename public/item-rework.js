'use strict';
/* Doodly 3.4 review. Presentation only: no wallet or scoring changes. */
window.DoodlyItemArt=(()=>{
 const root=new URL('art/rework/',document.currentScript.src).href;
 const rows={
 correct_stars:['rare','Mưa sao','correct','shower',15,1550],correct_burst:['rare','Bùng sáng','correct','rings',3,1250],correct_bloom:['epic','Hoa nở','correct','petals',12,1850],correct_ink:['epic','Mực bung','correct','splash',12,1700],
 wrong_cloud:['rare','Mây nhỏ','wrong','puff',5,1350],wrong_bounce:['rare','Nảy nhẹ','wrong','bounce',3,1250],wrong_rain:['rare','Mưa buồn','wrong','rain',14,1600],wrong_glitch:['epic','Nhiễu màu','wrong','glitch',8,1450],
 win_confetti:['rare','Lễ hội','win','confetti',26,1900],win_crown:['epic','Vương miện','win','royal',12,2000],win_ribbon:['epic','Dải lụa','win','ribbon',10,2000],win_firework:['legendary','Pháo hoa','win','firework',28,2400],
 lose_spark:['rare','Thử lại nhé','lose','embers',10,1550],lose_comet:['rare','Sao băng','lose','comet',3,1650],lose_feather:['rare','Lông vũ','lose','feather',8,1800],lose_moon:['epic','Ánh trăng','lose','orbit',9,1900]};
 const hues={rare:'#72dcff',epic:'#c7a0ff',legendary:'#ffd477',mythic:'#ff9bc2'};
 const extra={letter:'rare',topic:'rare',bundle_letter:'rare',bundle_topic:'rare',bundle_artist:'epic',chat_mint:'rare',pen_star:'epic',emote_party:'rare',entry_pop:'epic',sound_chime:'rare',title_artist:'epic',coins:'legendary',frame_gilded_quill:'legendary',frame_solar_palette:'legendary',frame_crimson_myth:'mythic'};
 extra.skin8='rare';extra.skin10='rare';
 const assets=new Set(["correct_stars", "correct_burst", "correct_bloom", "correct_ink", "wrong_cloud", "wrong_bounce", "wrong_rain", "wrong_glitch", "win_confetti", "win_crown", "win_ribbon", "win_firework", "lose_spark", "lose_comet", "lose_feather", "lose_moon", "letter", "topic", "bundle_letter", "bundle_topic", "bundle_artist", "chat_mint", "pen_star", "emote_party", "entry_pop", "sound_chime", "title_artist", "coins", "skin8", "skin10", "frame_gilded_quill", "frame_solar_palette", "frame_crimson_myth", "basic_correct", "basic_wrong", "basic_win", "basic_lose", "particle_star", "particle_gem"]);
 const valid=id=>typeof id==='string'&&assets.has(id);
 const url=id=>valid(id)?(window.DOODLY_PREVIEW_ASSETS?.[id+'.png']||root+id+'.png?v=3.4.1'):null;
 const rarity=id=>Object.hasOwn(rows,id)?rows[id][0]:Object.hasOwn(extra,id)?extra[id]:undefined;
 const image=(id,cls='collection-illustration')=>{const src=url(id);if(!src)return null;const im=document.createElement('img');im.className=cls;im.src=src;im.alt='';im.decoding='async';im.draggable=false;return im;};
 const descriptions={correct_stars:'Sao vàng rơi theo đường cong',correct_burst:'Ba vòng năng lượng lan ra',correct_bloom:'Cánh hoa xoay và nở quanh tâm',correct_ink:'Vệt mực cầu vồng lan ra',wrong_cloud:'Mây nhỏ tản nhẹ',wrong_bounce:'Sao choáng bật lên rồi rơi',wrong_rain:'Giọt mưa rơi thẳng',wrong_glitch:'Nét rối xoay theo nhịp nhiễu',win_confetti:'Giấy màu bay từ hai phía',win_crown:'Vương miện hạ xuống, đá quý xoay',win_ribbon:'Hai dải lụa cuộn qua sân',win_firework:'Hai đợt pháo hoa nở nhiều tầng',lose_spark:'Tinh thể sáng tan dần',lose_comet:'Sao băng lướt chéo',lose_feather:'Lông vũ chao chậm',lose_moon:'Vòng xoáy tím dịu dần'};
 const labels={correct:'Đúng rồi!',wrong:'Chưa đúng, thử lại nhé!',win:'Chiến thắng!',lose:'Thua rồi — thử lại nhé!'};
 const basic={correct:'correct_burst',wrong:'wrong_bounce',win:'win_confetti',lose:'lose_spark'};
 let timer=0;
 const el=(tag,cls)=>{const n=document.createElement(tag);n.className=cls;return n;};
 const tr=(x,y,s=1,r=0)=>`translate(${x}px,${y}px) scale(${s}) rotate(${r}deg)`;
 function motion(type,i,n,spread){const a=2*Math.PI*i/n, x=Math.cos(a)*spread,y=Math.sin(a)*spread*.65,sg=i%2?1:-1,k=((i*73)%97)/97;let start,mid,end;
  switch(type){
   case 'shower':start=tr(x,-spread,.35);mid=tr(x+sg*20,-30,1,30);end=tr(x+sg*40,spread,.5,130);break;
   case 'rings':start=tr(0,0,.15);mid=tr(0,0,1.5);end=tr(0,0,3.5);break;
   case 'petals':start=tr(x*.16,y*.16,.15);mid=tr(x*.65,y*.65,1.1,sg*75);end=tr(x,y+40,.45,sg*220);break;
   case 'splash':start=tr(0,0,.12);mid=tr(x*.8,y*.8,1.3,sg*30);end=tr(x*1.12,y*1.12,.2,sg*70);break;
   case 'puff':start=tr(x*.1,20,.35);mid=tr(x*.55,-45,1);end=tr(x,-75,1.5);break;
   case 'bounce':start=tr(x*.3,30,.3);mid=tr(x*.55,-90,1.2,sg*14);end=tr(x*.8,40,.65,sg*25);break;
   case 'rain':start=tr((k-.5)*spread*2,-spread,.65);mid=tr((k-.5)*spread*2+8,0,.85);end=tr((k-.5)*spread*2+16,spread,.5);break;
   case 'glitch':start=tr(x*.5,y*.4,.3);mid=tr(x,y*.5,1,sg*8);end=tr(x*.8,-y*.3,.3,sg*35);break;
   case 'confetti':start=tr(sg*spread*.8,spread*.3,.3);mid=tr(x*.65,-spread*.7,1,sg*150);end=tr(x,spread*.9,.7,sg*440);break;
   case 'royal':start=tr(0,-60,.2);mid=tr(x*.7,y*.7,.95,sg*45);end=tr(x,y,.5,sg*120);break;
   case 'ribbon':start=tr(-sg*spread,sg*40,.3,-sg*50);mid=tr(0,-sg*90,1,sg*20);end=tr(sg*spread,sg*55,.45,sg*100);break;
   case 'firework':{const cx=sg*spread*.45,cy=-spread*.25;start=tr(cx,spread*.45,.1);mid=tr(cx,cy,.6);end=tr(cx+x*.7,cy+y,.1,sg*90);break;}
   case 'embers':start=tr(x*.5,65,.5);mid=tr(x*.7,-30,.9);end=tr(x,-spread*.65,.1);break;
   case 'comet':start=tr(-spread,-spread*.7+i*45,.4,-25);mid=tr(0,i*25,.9,-25);end=tr(spread,spread*.55+i*35,.3,-25);break;
   case 'feather':start=tr(x*.65,-spread*.6,.7,-sg*35);mid=tr(x*.8+sg*35,0,1,sg*35);end=tr(x,spread*.7,.55,-sg*50);break;
   case 'orbit':start=tr(x*.45,y*.45,.4);mid=tr(-y,x*.6,1,sg*45);end=tr(-x,-y,.45,sg*180);break;
   default:start=tr(0,0,.1);mid=tr(x*.5,y*.5);end=tr(x,y,.2);
  }return [{transform:start,opacity:0},{transform:mid,opacity:1,offset:.42},{transform:end,opacity:0}];}
 function play(layer,id,label){if(!layer||!valid(id))return false;const base=id.startsWith('basic_'),slot=base?id.slice(6):rows[id]?.[2];const actual=base?basic[slot]:id,row=rows[actual];if(!row)return false;
  clearTimeout(timer);const [tier,, ,type,count,duration]=row;layer.className='effect-layer doodly-rework-fx';layer.dataset.fx=actual;layer.dataset.rarity=tier;layer.style.setProperty('--item-glow',hues[tier]);layer.hidden=false;layer.replaceChildren();
  const stage=el('div','rw-fx-stage');stage.setAttribute('aria-hidden','true');const halo=el('div','rw-fx-halo');const core=image(base?id:actual,'rw-fx-core');stage.append(halo,core);const caption=el('div','rw-fx-caption');caption.textContent=label||labels[slot];caption.dataset.slot=slot;layer.append(stage,caption);
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||window.DoodlyMotion?.enabled()===false||!core.animate;const time=base?1200:duration;
  if(!reduced){const spread=Math.min(210,Math.max(85,innerWidth*.30));core.animate([{transform:'translateY(12px) scale(.55)',opacity:0},{transform:'translateY(-5px) scale(1.08)',opacity:1,offset:.22},{transform:'translateY(-5px) scale(1)',opacity:1,offset:.77},{transform:'translateY(-18px) scale(.8)',opacity:0}],{duration:time,fill:'both'});halo.animate([{transform:'scale(.45)',opacity:0},{transform:'scale(1)',opacity:.65,offset:.25},{transform:'scale(1.35)',opacity:0}],{duration:time,fill:'both'});
   for(let i=0,n=base?0:Math.min(9,count);i<n;i++){const p=el('span','rw-particle rw-'+type);p.classList.add('rw-art-particle');const sprite=type==='royal'?'particle_gem':type==='shower'||type==='firework'?'particle_star':actual;p.append(image(sprite,'rw-particle-img'));stage.append(p);const delay=type==='firework'?(i%2)*220+(i%7)*20:Math.min(210,(i%7)*30);p.animate(motion(type,i,n,spread),{duration:Math.max(600,time-delay-120),delay,fill:'both',easing:type==='glitch'?'steps(5,end)':'cubic-bezier(.2,.65,.4,1)'});}
  }
  timer=setTimeout(()=>{layer.hidden=true;layer.replaceChildren();},time);return true;
 }
 return {rarity,descriptions,url,image,play,cancel:()=>clearTimeout(timer)};
})();
