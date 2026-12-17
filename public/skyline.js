// Draw the two city postcards in a common 1000 × 480 coordinate system.
function drawCity(canvas) {
  const ctx = canvas.getContext('2d');
  const hanoi = canvas.dataset.city === 'hn';
  const gradient = ctx.createLinearGradient(0, 0, 0, 395);
  gradient.addColorStop(0, hanoi ? '#469cbc' : '#f07968');
  gradient.addColorStop(1, hanoi ? '#ffe494' : '#ffdc87');
  function rect(x, y, w, h, fill) {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
  }
  function circle(x, y, r, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  function shape(points, color) {
    ctx.beginPath();
    for (const [x,y] of points) ctx.lineTo(x,y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
  rect(0,0,1000,480,gradient);
  circle(684,162,106,'#fff2bd');
  for (const [x,y] of [[100,124],[405,75],[815,156]]) {
    for (let i=0;i<4;i++) circle(x+i*36,y,20+(i%3)*9,'#fff5cf99');
    rect(x-18,y,155,17,'#fff5cf99');
  }
  for (let i=0;i<25;i++) {
    const height = 54 + i*137%102;
    rect(i*42,374-height,40,height,hanoi?'#658e91':'#be7275');
  }
  if (hanoi) {
    for(let i=0;i<22;i++) circle(i*50,345,40+i*37%28,'#216e67');
    for(let floor=0;floor<3;floor++) {
      const w=202-floor*43, x=500-w/2, y=291-floor*70;
      rect(x,y,w,74,'#f1ca88');
      for(let i=0;i<3;i++) {
        const cx=x+w*(i+.5)/3;
        circle(cx,y+35,13,'#553951');
        rect(cx-13,y+35,26,32,'#553951');
      }
      shape([[x-24,y-21],[x+6,y-13],[x+32,y-37],[x+w-32,y-37],[x+w-6,y-13],[x+w+24,y-21],[x+w,y+5],[x,y+5]],'#713950');
      rect(x-6,y+4,w+12,7,'#ad5037');
    }
    circle(500,100,12,'#964d42');
    for (let i=0;i<9;i++) {
      rect(650+i*42,340,6,65,'#703244');
      rect(650+i*42,309,6,36,'#a63237');
    }
    rect(650,314,350,7,'#f06444');
    rect(650,338,350,12,'#bf4142');
  } else {
    for (const [x,y,w] of [[88,199,92],[206,125,77],[304,220,57],[408,163,77],[521,80,84],[615,233,85],[747,204,74],[850,152,88]]) {
      rect(x,y,w,385-y,'#39476c');
      rect(x+w*.7,y,w*.3,385-y,'#273353');
      if(x===521){
        rect(x+16,y-28,45,34,'#304366');
        rect(x+36,12,6,62,'#304366');
      }
      for(let j=y+9;j<354;j+=18) rect(x+8,j,w*.53,6,j%3?'#ffcb75':'#8cbcca');
    }
    shape([[159,365],[161,300],[300,252],[449,300],[450,365]],'#f7ac58');
    rect(244,233,116,132,'#ffdb8d');
    shape([[234,235],[302,191],[370,235]],'#ac424e');
    circle(302,268,25,'#fffae5');
    rect(299,250,5,20,'#473357');
    rect(299,268,16,5,'#473357');
    for(let i=0;i<7;i++) rect(185+i*37,320,20,46,'#663858');
  }
  rect(0,366,1000,114,hanoi?'#247f87':'#3f598b');
  for(let i=0;i<57;i++) rect(i*233%990,373+(i*37)%97,22+i%6*10,5,i%3?'#ffffff44':'#ffe293');
  shape([[195,418],[340,418],[314,444],[220,444]],'#252245');
  rect(224,399,83,19,'#ffb765');
  rect(233,404,58,9,'#fff6cf');
}
document.querySelectorAll('canvas[data-city]').forEach(drawCity);
