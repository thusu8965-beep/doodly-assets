'use strict';
// A miniature city in oblique projection. Fixed seed keeps blocks stable across turns.
function drawAtlas(view,city) {
  const hn=city==='hn';
  let seed=hn?52:28;
  function rand(){seed=seed*16807%2147483647;return seed/2147483647;}
  let art='';
  function path(d,fill,stroke='none',width=0) {
    art+='<path d="'+d+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+width+'"/>';
  }
  function oval(x,y,w,h,c) {
    art+='<ellipse cx="'+x+'" cy="'+y+'" rx="'+w+'" ry="'+h+'" fill="'+c+'"/>';
  }
  function box(x,y,w,h,c,side,roof) {
    const d=w*.36;
    path('M'+x+' '+y+'l'+w+' '+d+'v-'+h+'l-'+w+' -'+d+'Z',c);
    path('M'+x+' '+y+'l-'+w+' '+d+'v-'+h+'l'+w+' -'+d+'Z',side);
    path('M'+x+' '+(y-h)+'l-'+w+' '+d+' '+w+' '+d+' '+w+' -'+d+'Z',roof);
  }
  function tree(x,y) {
    oval(x+4,y,10,3,'#438a7780');
    path('M'+x+' '+y+'v-11','none','#7a6542',3);
    oval(x,y-13,8,11,'#248f69');
    oval(x-2,y-16,6,8,rand()>.5?'#86d658':'#64ca84');
  }
  const river=hn?'M-60 355 Q210 465 290 277 T550 150 T889 -20':'M-10 32 C240 335 362 42 506 235 S824 318 874 187';
  for(const [w,c] of [[113,'#fff1bd'],[100,'#61c5c5'],[92,'#45b9d4']]) path(river,'none',c,w);
  art+='<path d="'+river+'" stroke="#b8f8eb" stroke-width="3" stroke-linecap="round" stroke-dasharray="14 38 7 22" fill="none"><animate attributeName="stroke-dashoffset" from="81" to="0" dur="8s" repeatCount="indefinite"/></path>';
  if(hn) {
    oval(407,190,125,72,'#62cbd1');
    oval(407,188,116,65,'#45b9d4');
  }
  for(const [x,y,angle] of hn?[[302,260,22],[631,118,60]]:[[166,162,110],[658,328,85]]) {
    art+='<g transform="translate('+x+' '+y+') rotate('+angle+')">';
    path('M-96 0H96','none','#297a92',22);
    path('M-96 -3H96','none',hn?'#da6043':'#fffbe5',18);
    path('M-96 -3H96','none','#f3c878',3);
    art+='</g>';
  }
  const blocks=hn?[[44,86],[172,110],[275,65],[104,226],[205,229],[540,55],[732,220],[619,266],[521,341],[740,355],[377,378]]:
    [[152,41],[320,87],[481,82],[602,160],[747,115],[47,225],[172,298],[310,261],[411,368],[80,401],[765,418]];
  for(const [x,y] of blocks) {
    path('M'+x+' '+(y-39)+'l105 39 -105 39 -105 -39Z','#a0da8d','#fff0c9',7);
    for(let j=-1;j<=1;j++) {
      const a=x+j*46,b=y+(j===0?14:-2);
      const h=hn?16+rand()*24:18+rand()*65;
      const roof=['#ff8654','#f4be56','#fff2c4','#81b2cb'][Math.floor(rand()*4)];
      box(a,b,20,h,'#fff1cc','#d39680',roof);
      for(let floor=6;floor<h-4;floor+=9) {
        path('M'+(a+3)+' '+(b-floor+2)+'l13 4','none','#6b949d',4);
      }
      tree(a+20,b+12);
    }
  }
  if(hn) {
    oval(404,197,45,14,'#7aca81');
    for(let i=0;i<3;i++) {
      const w=32-i*7, y=190-i*26;
      box(404,y,w,24,'#fff1c0','#be9174','#efb859');
      for(let j=-1;j<=1;j++) oval(404+j*w*.57,y-6+Math.abs(j)*4,4,8,'#745c52');
      box(404,y-24,w+5,5,'#964b45','#743f41','#d46c40');
    }
    path('M380 112L404 90L428 112Z','#aa5144');
  } else {
    for(let i=0;i<4;i++) {
      box(369,316-i*43,36-i*6,44,'#86c9e2','#46619b','#dbffff');
      for(let j=0;j<5;j++) path('M369 '+(311-i*43-j*8)+'l'+(36-i*6)+' '+(13-i*2),'none','#edfafa',2);
    }
    path('M369 149V101','none','#fcffff',4);
    box(369,150,9,22,'#e3f6ff','#5b83be','#fff');
  }
  art+='<g><animateMotion dur="34s" repeatCount="indefinite" rotate="auto" path="'+river+'"/><path d="M-18 -7H8L22 0L8 7H-18Z" fill="#fff7df"/><rect x="-11" y="-5" width="16" height="10" rx="3" fill="#ff774b"/></g>';
  const labels=hn?[[141,146,'Ba Đình'],[405,238,'Hồ Gươm'],[649,306,'Phố cổ']]:[[150,341,'Chợ Lớn'],[370,362,'Bến Nghé'],[651,197,'Thủ Thiêm']];
  for(const [x,y,title] of labels) {
    art+='<g transform="translate('+x+' '+y+')"><rect x="-62" y="-16" width="124" height="32" rx="16" fill="#1b2548"/><text text-anchor="middle" y="6" font-size="17" font-weight="700" fill="white">'+title+'</text></g>';
  }
  view.innerHTML='<svg viewBox="0 0 800 420" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Minh họa '+cities[city].name+'"><rect width="800" height="420" fill="'+(hn?'#b1df9b':'#c2e7a3')+'"/>'+art+'</svg>';
  if(matchMedia('(prefers-reduced-motion: reduce)').matches) view.firstChild.pauseAnimations();
}
