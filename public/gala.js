'use strict';
// Vector postcard artwork for the four existing card outcomes.
window.cityPostcard=function(kind){
  const paths=[];
  function line(d,c,w=3){paths.push('<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>');}
  function shape(d,c){paths.push('<path d="'+d+'" fill="'+c+'"/>');}
  function rect(x,y,w,h,c,r=0){paths.push('<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'"/>');}
  function dot(x,y,r,c){paths.push('<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>');}
  const gold='#ffcd52',cream='#fff4cd',navy='#17214a',red='#f55d56',sea='#48daca';
  const loss=kind===1||kind===3;
  paths.push('<svg viewBox="0 0 300 170" aria-hidden="true"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="'+(loss?'#483066':'#163472')+'"/><stop offset="1" stop-color="'+(loss?'#fc7758':'#2bb4c9')+'"/></linearGradient></defs>');
  rect(0,0,300,170,'url(#sky)');
  dot(221,51,34,loss?'#ffbc85':'#fff6b1');
  for(let j=0;j<28;j++){
    const x=(j*103+15)%300,y=(j*53+7)%98;
    if(j%4)dot(x,y,1.1,cream);
    else line('M'+x+' '+y+'v6m-3 -3h6',gold,1.5);
  }
  for(let j=0;j<16;j++){
    const h=18+j*37%61,x=j*20;
    rect(x,135-h,19,h,'#26365f');
    for(let k=0;k<h-7;k+=9)rect(x+4,139-h+k,6,3,k%2?sea:gold);
  }
  rect(0,133,300,37,'#10203d');
  for(let j=0;j<16;j++)rect(j*19,138+j*13%27,10+j%6,2,j%3?'#327495':gold);
  if(kind===0){
    shape('M82 76L150 50L217 75V130L150 160L82 132Z','#d57330');
    shape('M82 76L150 50L217 75L150 105Z','#ffdb76');
    shape('M82 76L150 105V160L82 132Z','#ffab37');
    shape('M106 66L122 60L189 88V143L175 149V94Z',red);
    shape('M190 64L174 58L107 87V143L121 149V94Z','#fc4a58');
    line('M150 79C75 66 132 12 150 77C173 10 225 67 150 79',red,10);
    for(const [x,y] of [[56,87],[233,98],[197,30],[85,38]]){
      dot(x,y,16,'#d37b12');dot(x,y-2,15,gold);dot(x,y-2,10,'#ffa51d');line('M'+x+' '+(y-8)+'v12m-4 -6h8',cream,3);
    }
  } else if(kind===1){
    rect(70,69,157,78,'#ffc778',4);
    rect(80,85,69,54,navy);rect(88,93,53,38,'#42a9c9');
    line('M92 123l25 -26m-8 31l25 -26',cream);
    rect(162,85,48,62,navy);rect(171,93,30,54,'#bb533d');dot(194,121,3,gold);
    for(let j=0;j<8;j++){
      const x=76+j*18.5,d=55+j*23;
      shape('M'+x+' 42h18.7L'+(d+23)+' 76h-23Z',j%2?cream:red);
      rect(d,73,23,11,j%2?'#fddc9b':'#da4244',5);
    }
    line('M224 151L196 45M247 151L219 45M201 64h23M206 84h23M212 105h23M217 125h23',gold,5);
    for(let j=0;j<10;j++)line('M'+(j*32)+' 12l-6 14',cream,1);
  } else if(kind===2){
    line('M98 149l52 -74 49 74',cream,7);
    for(let j=0;j<12;j++){
      const a=j*Math.PI/6,x=150+60*Math.cos(a),y=77+60*Math.sin(a);
      line('M150 77L'+x+' '+y,gold,2);
      line('M'+x+' '+y+'L'+(150+60*Math.cos(a+.524))+' '+(77+60*Math.sin(a+.524)),cream,3);
      rect(x-10,y-7,20,18,[red,gold,sea][j%3],5);rect(x-6,y-4,12,6,navy,2);
    }
    dot(150,77,15,red);dot(150,77,9,gold);
    for(const x of [45,254]){
      rect(x-25,119,50,30,cream);shape('M'+(x-34)+' 121l34 -34 34 34Z',red);
      rect(x-9,129,18,20,navy);line('M'+x+' 87V69l16 5 -16 4',gold,3);
    }
  }else{
    rect(67,54,114,73,'#ffa641',6);rect(76,61,96,57,'#ffcc64',3);
    for(let j=0;j<6;j++)rect(85+j*14,67,4,45,'#e99937',2);
    shape('M180 76h40l25 30v23h-65Z',red);shape('M188 83h28l16 20h-44Z',navy);
    rect(64,122,191,11,cream,4);
    for(const x of [103,214]){dot(x,132,19,navy);dot(x,132,10,cream);dot(x,132,6,'#586586');}
    line('M33 74h24M16 92h36M38 109h21',cream);
    for(const x of [104,158,202])dot(x,35,6,gold);
  }
  return paths.join('')+'</svg>';
};

// Fireworks are drawn behind the board and stop when the page is hidden.
window.festivalFireworks=(()=>{
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  canvas.id='fireworks';canvas.setAttribute('aria-hidden','true');
  document.body.prepend(canvas);
  const quiet=matchMedia('(prefers-reduced-motion: reduce)');
  const colors=['#fcd06c','#78f9ef','#ff88c8','#ad99ff'];
  let shots=[],frame=0,last=0,next=0;
  function resize(){
    canvas.width=innerWidth;canvas.height=innerHeight;
  }
  resize();addEventListener('resize',resize);
  function burst(x,y,radius){
    if(quiet.matches||document.hidden)return;
    const color=colors[Math.floor(Math.random()*4)];
    shots.push({x,y,radius,color,start:performance.now()});
  }
  function tick(now){
    frame=requestAnimationFrame(tick);
    if(document.hidden||now-last<40||quiet.matches)return;
    last=now;ctx.clearRect(0,0,canvas.width,canvas.height);
    if(now>next){
      burst((Math.random()>.5?.07:.93)*innerWidth,innerHeight*(.13+Math.random()*.5),Math.min(145,innerWidth*.11));
      next=now+2500;
    }
    shots=shots.filter(s=>now-s.start<1650);
    ctx.globalCompositeOperation='lighter';
    for(const s of shots){
      const t=Math.min(1,Math.max(0,(now-s.start)/1650));
      const length=s.radius*(1-(1-t)**3);
      ctx.globalAlpha=.9*(1-t)**1.35;
      for(let j=0;j<54;j++){
        const angle=j*2.4,d=length*(.48+.52*(j%7)/6);
        const x=Math.cos(angle)*d,y=Math.sin(angle)*d,fall=65*t*t;
        ctx.strokeStyle=j%3?s.color:'#ffe2ab';ctx.lineWidth=j%2?1.7:1;
        ctx.beginPath();ctx.moveTo(s.x+x*.72,s.y+y*.72+fall*.9);ctx.lineTo(s.x+x,s.y+y+fall);ctx.stroke();
        ctx.fillStyle=s.color;ctx.fillRect(s.x+x,s.y+y+fall,2,2);
      }
    }
    ctx.globalAlpha=1;
  }
  function refresh(){
    cancelAnimationFrame(frame);
    ctx.clearRect(0,0,canvas.width,canvas.height);
    if(!quiet.matches&&!document.hidden)frame=requestAnimationFrame(tick);
  }
  document.addEventListener('visibilitychange',refresh);
  quiet.addEventListener('change',refresh);refresh();
  return ()=>{for(let i=0;i<4;i++)setTimeout(()=>burst((i%2?.9:.1)*innerWidth,innerHeight*(.2+i*.12),170),i*220);};
})();

window.cityCeremony=(()=>{
  let celebrated;
  return function show(force=false){
    if(!force&&celebrated===game)return;
    if($('chanceDialog').open){
      const ended=game;
      $('chanceDialog').addEventListener('close',()=>{if(game===ended&&!$('play').hidden)show();},{once:true});
      return;
    }
    celebrated=game;
    const rows=game.players.map((p,i)=>({name:p.name,i,total:teamScore(i)})).sort((a,b)=>b.total-a.total);
    $('awardTitle').textContent='✦  NHÀ VÔ ĐỊCH  ·  '+cities[game.city].name.toUpperCase()+'  ✦';
    $('winnerName').textContent=rows.filter(p=>p.total===rows[0].total).map(p=>p.name).join(' & ');
    $('scores').replaceChildren(...rows.map(p=>{
      const row=element('div','','scoreLine');
      row.innerHTML=portrait(p.i);
      row.append(element('b',p.name),element('span',p.total<0?'Đã bị loại':p.total.toLocaleString('vi-VN')+' xu'));
      return row;
    }));
    $('returnInfo').hidden=!onlineRoom;
    $('again').textContent=onlineRoom?'Về phòng chờ':'Chơi lại';
    $('again').onclick=()=>onlineRoom?sendAction('rematch'):setup();
    $('quitRoom').hidden=!onlineRoom;
    $('quitRoom').onclick=()=>exitOnline();
    tourFinale(rows);
    $('ceremony').showModal();
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      for(let i=0;i<55;i++){
        const confetti=element('i','','confetti');
        confetti.style.left=(i*37%100)+'%';
        confetti.style.background=['#76e8cc','#ffcc67','#ff8fbf','#b997fe'][i%4];
        $('ceremony').append(confetti);
        confetti.animate([{transform:'translateY(-22px) rotate(0)'},{transform:'translateY(640px) rotate(720deg) rotateX(480deg)',opacity:.1}],{duration:1850+(i%9)*130,delay:i%13*75}).onfinish=()=>confetti.remove();
      }
    }
  };
})();
