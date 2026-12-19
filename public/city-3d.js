'use strict';
window.cityView=(()=>{
  const T=window.CityThree, host=$('scene'), dock=$('dock'), middle=document.querySelector('.middle');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let renderer,scene,camera,sun,sky,night=true,active=false,flat=false,top=false,zoomed=false;
  let flyStart=0;
  let elevation=.76,pitch=.76,heading=0,angle=0,dx=0,dz=0,raf,last=0,city,cache='',sound,muted=true;
  let tiles=[],pawns=[],buildings=[],lights=[],geometry,materials,positions=[],marker;
  const model=(i)=>[i<=10?i-5:i<=20?5:i<=30?25-i:-5,i<=10?-5:i<=20?i-15:i<=30?5:35-i];
  function mesh(parent,shape,color,x,y,z,w,h,d,glow=false) {
    const key=color+':'+glow;
    const mat=materials[key]??=glow?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color,roughness:.85});
    const obj=new T.Mesh(geometry[shape],mat);
    obj.castShadow=!glow&&h>.08;obj.receiveShadow=!glow;
    obj.scale.set(w,h,d);obj.position.set(x,y,z);parent.add(obj);
    return obj;
  }
  const box=(parent,...args)=>mesh(parent,'box',...args);
  function group(x,y,z,parent=scene) {
    const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g;
  }
  function tower(x,z,height,width,color,roof) {
    const block=group(x,0,z);
    box(block,color,0,height/2,0,width,height,width);
    box(block,roof,0,height+.035,0,width+.055,.07,width+.055);
    const steps=Math.max(1,Math.floor(height/.21));
    for(let k=0;k<steps;k++) {
      lights.push(box(block,'#416985',0,.13+k*.21,0,width+.009,.073,width+.009,true));
    }
    if(height>.75) box(block,'#edf5ff',0,height+.1,0,width*.5,.13,width*.5);
    return block;
  }
  let dancers=[],stars=[],sea,festival;
  // Soft pools of colour on the water and halos attached to individual lamps.
  function illuminate(){
    festival=new T.Group();
    scene.add(festival);
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d'),g=ctx.createRadialGradient(64,64,0,64,64,64);
    for(const [p,c] of [[0,'#ffffffff'],[.13,'#ffffffba'],[.37,'#ffffff4d'],[1,'#ffffff00']])g.addColorStop(p,c);
    ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
    const texture=new T.CanvasTexture(canvas),mats=new Map();
    function halo(parent,x,y,z,c,w,h=w){
      if(!mats.has(c))mats.set(c,new T.SpriteMaterial({map:texture,color:c,blending:2,depthWrite:false,transparent:true}));
      const sprite=new T.Sprite(mats.get(c));
      sprite.position.set(x,y,z);sprite.scale.set(w,h,1);parent.add(sprite);
      return sprite;
    }
    function neon(x,y,z,w,h,d,c){
      return mesh(festival,'box',c,x,y,z,w,h,d,true);
    }
    for(const sign of [-1,1]){
      for(const edge of [4.46,5.64]){
        const c=edge<5?'#65eaff':'#ffd376';
        neon(edge*sign,.015,0,.035,.055,2*edge,c);
        neon(0,.015,edge*sign,edge*2,.055,.035,c);
      }
      neon(5.786*sign,-.39,0,.03,.04,11.5,'#ab76ff');
      neon(0,-.39,5.786*sign,11.5,.04,.03,'#ab76ff');
      for(let j=-5;j<=5;j++){
        mesh(festival,'ball','#ffde8d',j,.064,5.64*sign,.043,.044,.043,true);
        mesh(festival,'ball','#ffde8d',5.64*sign,.064,j,.043,.044,.043,true);
      }
    }
    if(tourMaps[city]){
      for(let i=-4;i<=4;i++)halo(festival,i,.2,4.22,i%2?'#ef7fc5':'#57dbff',.52);
    }else if(city==='sg'){
      const cx=-2.18;
      for(let j=-2;j<=2;j++){
        const height=3.15-Math.abs(j)*.63,x=cx+j*.298,c=['#b487ff','#40dfff','#ffb65a','#40dfff','#b487ff'][j+2];
        neon(x,height/2+.14,-.632,.035,height,.021,c);
        neon(x,height+.18,-.96,.29,.055,.66,c);
        halo(festival,x,height+.2,-.96,c,.83);
      }
      halo(festival,cx,3.92,-.96,'#ff4690',1.3);
      for(let j=-11;j<=11;j++){
        const x=j*.3;
        const color=j%2?'#ff9557':'#ffe286';
        neon(x,.51,1.58-x*.15,.071,.063,.055,color);
        if(j%3===0)halo(festival,x,.5,1.58-x*.15,color,.55);
      }
      for(const x of [-1.42,1.42]){
        halo(festival,x,1.64,1.25-x*.15,'#ff9428',1.18);
        neon(x,.95,1.6-x*.15,.035,1.31,.041,'#ffbd54');
      }
      halo(festival,2.51,1.51,-.57,'#ff5365',1.22);
      for(let j=0;j<36;j++){
        const a=j*Math.PI/18;
        const lamp=halo(festival,2.51+1.09*Math.cos(a),1.51+1.14*Math.sin(a),-.66+.25*Math.cos(a),['#ff428b','#ffe369','#1defff'][j%3],.34);
        dancers.push(t=>lamp.scale.setScalar(.33+.16*Math.sin(t*.005+j)));
      }
      for(const z of [-3.14,-1.65,2.32,3.72])halo(festival,0,.12,z,'#20ceff',1.1,.35);
      halo(festival,2.85,.41,2.48,'#42e9ff',1.48);
    }else{
      for(let j=-10;j<=10;j+=2){
        const x=j*.217;
        const h=.49+.46*(1-(j/10)**2);
        halo(festival,1.05+x,h,-1.5+x*.34,'#ff7134',.92);
        halo(festival,1.05+x,.09,-1.04+x*.34,'#ff702d',.34,1.16);
      }
      for(let k=0;k<3;k++){
        const w=1.49-k*.33;
        neon(-.66,.69+k*.54,.64,w+.29,.035,w*.74+.3,'#ffb736');
        halo(festival,-.66,.4+k*.54,.66+w*.38,'#ff9b41',1.51,.66);
      }
      halo(festival,-.66,2.35,.64,'#ffb438',1.15);
      for(const sign of [-1,1])for(let j=0;j<8;j++)
        halo(festival,sign*3.17,1,-2.95+j*.8,j%2?'#ff548f':'#ac4dff',1.16);
    }
    for(let i=0;i<22;i++){
      const x=Math.sin(2.24*i)*(city==='hn'?1.37:.55),z=(i*3.409%7.6)-3.8;
      const streak=neon(x,.022,z,.12+i%4*.065,.009,.026,i%3?'#63deff':'#ffbb74');
      dancers.push(t=>streak.scale.x=.19+.14*Math.sin(i+t*.003));
    }
  }
  function cityscape(){
    dancers=[];stars=[];
    const hn=city==='hn', pi=Math.PI;
    host.dataset.city=city;
    let seed=hn?364:99;
    const rand=()=> (seed=seed*16807%2147483647)/2147483647;
    const disc=(c,x,y,z,r,h,d=r)=>mesh(scene,'cyl',c,x,y,z,r,h,d);
    const orb=(c,x,y,z,r,h=r,d=r)=>mesh(scene,'ball',c,x,y,z,r,h,d);
    const glow=(p,c,x,y,z,r)=>mesh(p,'ball',c,x,y,z,r,r,r,true);
    const ring=(p,c,x,y,z,w)=>mesh(p,'ring',c,x,y,z,w,w,w);
    const rounded=(p,c,...args)=>mesh(p,'round',c,...args);
    box(scene,'#202048',0,-.51,0,11.54,.58,11.54);
    box(scene,'#ffba54',0,-.34,0,11.55,.09,11.55);
    box(scene,'#32305e',0,-.22,0,11.54,.22,11.54);
    const water=document.createElement('canvas');water.width=water.height=1024;
    const c=water.getContext('2d');
    const depth=c.createRadialGradient(520,530,50,512,512,650);
    depth.addColorStop(0,hn?'#118c9d':'#1081ce');
    depth.addColorStop(.68,hn?'#31cfbf':'#16bbdc');depth.addColorStop(1,'#a0f8dc');
    c.fillStyle=depth;c.fillRect(0,0,1024,1024);
    for(let i=0;i<1300;i++){
      c.fillStyle=i%2?'#ffffff55':'#1645ab25';
      c.beginPath();c.ellipse(rand()*1024,rand()*1024,rand()*13+2,rand()*2+.5,0,0,pi*2);c.fill();
    }
    const tex=new T.CanvasTexture(water);tex.colorSpace=T.SRGBColorSpace;
    sea=new T.Mesh(new T.PlaneGeometry(9.04,9.04),new T.MeshStandardMaterial({map:tex,roughness:.67}));
    sea.receiveShadow=true;sea.rotation.x=-pi/2;scene.add(sea);
    function island(x,z,r,d,green='#97d862'){
      disc('#9cfff0',x,.005,z,r+.15,.015,d+.15);
      disc('#ffdb91',x,.034,z,r+.08,.067,d+.08);
      disc(green,x,.095,z,r,.105,d);
    }
    function blossom(x,z,size){
      box(scene,'#915445',x,.35,z,.09,.48,.09);
      for(let i=0;i<5;i++){
        const a=i*2*pi/5;
        orb(['#fb7a98','#ffb2c3','#ff96bb','#ffccca','#fa8db6'][i],x+Math.cos(a)*size*.52,.54+rand()*.18,z+Math.sin(a)*size*.47,size*.72,size*.72);
      }
    }
    function palm(x,z,h){
      const stem=group(x,.12,z);stem.rotation.z=rand()*.3-.15;
      box(stem,'#bc7843',0,h/2,0,.068,h,.068);
      for(let j=0;j<6;j++){
        const leaf=group(0,h,0,stem);leaf.rotation.y=pi*j/3;
        mesh(leaf,'ball',j%2?'#119060':'#5ec952',.18,.01,0,.26,.055,.084).rotation.z=j%2?.32:-.28;
      }
      glow(stem,'#ffbc28',.05,h-.05,.06,.071);
    }
    function house(x,z,h,wall,roof){
      const g=group(x,.14,z);
      rounded(g,wall,0,h/2,0,.66,h,.63);
      for(const s of [-1,1]){
        box(g,roof,s*.2,h+.085,0,.47,.082,.8).rotation.z=-s*.51;
        box(g,'#fff4bc',s*.37,h-.02,0,.055,.06,.8);
        for(let j=.21;j<h;j+=.31) lights.push(box(g,'#416985',s*.145,j,.317,.125,.17,.02,true));
      }
      box(g,'#ffdb84',0,h+.21,0,.045,.04,.83);
      g.rotation.y=(rand()-.5)*.38;
      return g;
    }
    function ferry(x,z,shade,scale,sign){
      const boat=group(x,.105,z);
      boat.scale.setScalar(scale);
      mesh(boat,'ball',shade,0,0,0,.21,.125,.46);
      rounded(boat,'#fff5db',0,.104,0,.33,.13,.68);
      box(boat,'#224b67',0,.22,-.04,.27,.16,.34);
      rounded(boat,shade,0,.32,-.04,.32,.06,.42);
      for(let i=0;i<3;i++)mesh(boat,'ball','#bdffff',0,-.07,sign*(-.46-i*.12),.14-i*.036,.019,.11,true);
      dancers.push(t=>{boat.position.z=z+Math.sin(t*.00039)*1.15*sign;boat.rotation.y=Math.cos(t*.00039)*.12;boat.position.y=.11+.018*Math.sin(t*.004);});
    }
    if(tourMaps[city]){
      const amber='#ffb52e',blue='#286899',red='#e74e40';
      if(city==='dn'){
        for(const side of [-1,1]){
          island(2.83*side,0,1.45,3.65);
          for(let i=-2;i<=2;i++){
            tower(3*side,i*1.05,1.1+rand()*1.6,.57,i%2?blue:'#82caff',amber);
            palm(2*side,i*.88,.65);
          }
        }
        box(scene,blue,0,.35,0,5,.2,.75);
        for(let i=-2;i<=2;i++)box(scene,amber,i,.19,0,.15,.4,.58);
        for(let i=0;i<37;i++){
          const x=i*.106-2,y=.6+.73*Math.sin(i*pi/12)**2;
          orb(i%2?amber:'#ffdb4f',x,y,-.21,.135);
          mesh(scene,'roof',red,x,y+.14,-.21,.074,.17,.074);
        }
        orb(amber,2,.91,-.21,.37,.26,.22);
        orb('#422444',2.12,1,.01,.058);
        for(let i=0;i<8;i++){
          const flame=glow(scene,i%2?amber:red,2.34,.85,-.21,.14);
          dancers.push(t=>{const u=(t*.002+i/8)%1;flame.visible=t%6500<1700;flame.position.x=2.3+u*1.13;flame.position.y=.85+u*u*.37;flame.scale.setScalar(.18*(1-u));});
        }
        ferry(-.81,2.4,red,.8,1);
      }else if(city==='dl'){
        for(let i=0;i<25;i++){
          const a=i*2*pi/25,x=3.05*Math.cos(a),z=2.83*Math.sin(a);
          island(x,z,.98,.93,'#77b975');
          if(i%6===0){house(x,z,.6,'#ffe9be',red);continue;}
          const h=.73+rand()*.98;
          box(scene,'#82473f',x,.38,z,.13,.65,.13);
          for(let j=0;j<3;j++)mesh(scene,'roof',['#105b59','#22896c','#5fbb72'][j],x,.36+h*(.27+j*.23),z,.48-j*.08,h*.66,.48-j*.08);
          blossom(x*.78,z*.78,.36);
        }
        island(-.7,-.47,.85,.8);
        mesh(scene,'roof','#abed58',-.7,.78,-.47,.74,1.45,.74).rotation.y=.78;
        ferry(.82,1.01,'#f4a4c9',.66,1);
      }else if(city==='ha'){
        for(const s of [-1,1]){
          island(0,s*2.43,4,1.52,'#df9653');
          for(let i=-3;i<=3;i++)house(i,s*2.3,.5+rand()*.59,'#ffbf32',i%2?'#70284b':'#963431');
          for(let i=0;i<24;i++){
            const x=i*.26-3,y=1.42+.28*Math.cos(i*.8);
            const lamp=mesh(scene,'ball',[red,'#ffb322','#ff66af'][i%3],x,y,s*1.41,.104,.157,.104,true);
            dancers.push(t=>lamp.position.y=y+.065*Math.sin(i+t*.002));
          }
          ferry(s*1.9,0,red,.79,s);
        }
        box(scene,'#ab4636',0,.3,0,1.1,.24,3.6);
        for(let i=-2;i<=2;i++)house(0,i*.72,.55,'#ffdb87','#4d3748');
      }else if(city==='pq'){
        for(const s of [-1,1]){
          island(s*2.7,0,1.45,2.45);
          for(let i=0;i<7;i++)palm(s*(2+rand()*1.4),rand()*3.24-1.62,1.1);
          tower(s*2.7,0,2,.43,blue,amber);
          for(let j=0;j<3;j++)house(s*(j+.65),2.68,.44,'#efd7af',red);
        }
        box(scene,'#293658',0,2,0,5.4,.034,.034);
        for(let i=0;i<5;i++){
          const cabin=group(0,1.66,0);
          box(cabin,i%2?amber:red,0,0,0,.46,.44,.35);
          box(cabin,blue,0,.05,0,.47,.21,.36);
          box(cabin,blue,0,.26,0,.042,.2,.042);
          dancers.push(t=>cabin.position.x=(t*.00051+i*1.04)%5.2-2.6);
        }
        ferry(.6,-2.06,red,.87,-1);
      }else{
        for(let i=0;i<30;i++){
          const z=i*.226-3.34,x=1.52*Math.sin(z*.98+pi);
          island(x,z,.72+.46*Math.abs(z)/3,.74,i%2?'#8bcc56':'#72c769');
          if(i%5===0)house(x,z,.63,'#fff4cc',red);
          else if(i%3===0)palm(x,z,.77);
          else if(i%4===0)blossom(x,z,.45);
        }
        for(let i=0;i<3;i++){
          const train=group(0,.32,0);
          box(train,i?blue:red,0,0,0,.25,.27,.4);
          box(train,'#fff1a2',0,.04,0,.27,.1,.31,true);
          dancers.push(t=>{const z=(t*.00067+i*.46)%6.5-3.25;train.position.z=z;train.position.x=1.52*Math.sin(z*.98+pi)+.5;train.rotation.y=Math.atan(-1.49*Math.cos(z*.98));});
        }
        ferry(2.55,1.23,red,.82,1);
      }
    }else if(!hn){
      island(-2.28,-1.74,2.13,2.02);
      island(-3.09,.35,1.27,2.02);
      island(2.87,1.19,1.46,2.81);
      island(2.43,-2.54,1.91,1.48);
      island(-2.55,3.16,1.61,1.02);
      for(const x of [-2.83,3.12]){
        const path=rounded(scene,'#ffe398',x,.149,.42,.39,.018,3.48);
        path.rotation.y=x<0?-.18:.12;
      }
      disc('#ffebae',2.86,.15,2.47,.71,.04);
      disc('#37cbdc',2.86,.18,2.47,.56,.045);
      disc('#eeffff',2.86,.23,2.47,.19,.14);
      for(let i=0;i<8;i++){
        const a=i*pi/4;
        orb('#d8feff',2.86+.24*Math.cos(a),.29,2.47+.24*Math.sin(a),.06,.13);
      }
      for(let i=0;i<13;i++){
        const a=i*.48;
        orb(i%2?'#10a679':'#6bc642',-2.31+1.38*Math.cos(a),.23,-1.63+1.45*Math.sin(a),.19,.13);
      }
      // Waterfront skyline with stepped glass towers.
      for(const [x,z,h,w] of [[-3.48,-1.85,1.28,.58],[-2.68,-2.19,1.71,.68],[-1.5,-2.5,1,.63],[-.94,-1.5,1.83,.51],[-3.6,-.62,.8,.7]]){
        tower(x,z,h,w,'#8cdfef','#e5fffe').position.y=.16;
      }
      const core=group(-2.18,.14,-.96);
      for(let j=-2;j<=2;j++){
        const height=3.15-Math.abs(j)*.63;
        const x=j*.298;
        rounded(core,j%2?'#48b6e0':'#266ca8',x,height/2,0,.31,height,.62);
        for(const side of [-1,1])box(core,'#baefff',x+.11,height/2,side*.316,.032,height,.024);
        for(let k=0;k<height-.12;k+=.25)box(core,'#86daf0',x,k,.003,.313,.027,.64);
        box(core,'#fff8d9',x,height,0,.31,.057,.66);
      }
      box(core,'#fff5d6',0,3.43,0,.044,.66,.05);glow(core,'#ff6738',0,3.78,0,.077);
      for(let i=0;i<4;i++)house(-3.54+i*.72,3.24,.44+i%2*.23,['#fff0c2','#ff987a','#61bac9','#ffd458'][i],'#e24b32');
      for(let i=0;i<3;i++)house(1.67+i*.8,-2.98,.72+i*.12,'#ffdea2',i%2?'#3364a2':'#ff6342');
      for(const [x,z] of [[-3.78,1.1],[-2.75,1.9],[-3.82,3.45],[-.59,-.87],[3.92,1.2],[2,3],[2.85,3.37],[1.52,-2.28],[3.68,-2.6]])palm(x,z,.64+rand()*.4);
      // Cable-stayed bridge and circulating traffic.
      const bridge=group(0,.29,1.25);bridge.rotation.y=.15;
      box(bridge,'#ffe5b4',0,0,0,7.2,.21,.78);
      box(bridge,'#485678',0,.112,0,7.18,.029,.63);
      for(let i=-8;i<=8;i++)box(bridge,'#ffc456',i*.4,.131,0,.18,.015,.034);
      for(const s of [-1,1]){
        for(const side of [-1,1]){
          const x=s*1.43,z=side*.34;
          box(bridge,'#ffefe2',x,.53,z,.12,1.62,.105);
          glow(bridge,'#ffad21',x,1.36,z,.077);
          for(let j=-3;j<=3;j++)if(j){
            const span=j*.43;
            box(bridge,'#ffeec0',x+span/2,.691,z,.024,Math.hypot(1.07,span),.023).rotation.z=Math.atan2(span,1.07);
          }
        }
        for(let k=0;k<3;k++){
          const car=group(0,.21,s*.16,bridge);
          rounded(car,['#ff4b34','#ffca38','#40ebe9'][k],0,0,0,.35,.14,.16);
          box(car,'#244376',0,.075,0,.18,.084,.15);
          dancers.push(t=>car.position.x=s*((t*.00125+k*2.27)%6.8-3.4));
        }
      }
      // Rotating observation wheel. Cabins stay upright under gravity.
      const park=group(2.51,.15,-.76);park.rotation.y=-.22;
      const wheel=group(0,1.36,0,park);
      disc('#fac267',2.51,.12,-.76,1.38,.18,1.04);
      for(const s of [-1,1])box(park,'#ec5834',s*.32,.62,.08,.13,1.54,.14).rotation.z=s*.47;
      ring(wheel,'#fb4041',0,0,0,1.14);ring(wheel,'#ffcf61',0,0,0,.98);
      for(let i=0;i<12;i++){
        const a=pi*i/6;
        const spoke=group(0,0,0,wheel);spoke.rotation.z=a;
        box(spoke,'#fff0cd',0,.53,0,.03,1.06,.035);
        const cabin=group(0,1.13,0,spoke);
        rounded(cabin,['#fd4847','#fbc734','#2cd7da','#fc69a1'][i%4],0,0,0,.26,.27,.27);
        box(cabin,'#fff6d2',0,.021,0,.23,.103,.278);
        dancers.push(t=>cabin.rotation.z=-a-t*.00022);
      }
      glow(wheel,'#ffbf21',0,0,.16,.25);dancers.push(t=>wheel.rotation.z=t*.00022);
      ferry(.28,-2.37,'#ff5245',1.14,1);ferry(.37,2.96,'#ffd131',.77,-1);
    }else{
      // Old quarter, flowering lakeside and the island tower.
      island(-3.41,0,.99,4.27);island(3.49,-.08,.91,4.11);
      island(.12,-3.61,3.62,.76);island(-.66,.64,1.2,.89);
      for(let j=0;j<7;j++){
        house(-3.3,-2.72+j*.89,.48+rand()*.68,j%2?'#ffd66f':'#ffebb5',j%3?'#bd4032':'#305768');
        house(-2.63+j*.88,-3.59,.52+rand()*.45,'#ffcf76',j%2?'#973a31':'#ce562f');
      }
      for(let i=0;i<11;i++){
        const z=i*.65-3.34;
        blossom(3.27+rand()*.49,z,.33+rand()*.21);
        if(i%2===0)blossom(-2.81,z,.33);
      }
      for(let k=0;k<3;k++){
        const w=1.49-k*.33,y=.15+k*.54;
        box(scene,'#ffda91',-.66,y+.21,.64,w,.46,w*.74);
        for(let i=-1;i<=1;i++){
          box(scene,'#75363a',-.66+i*w*.29,y+.18,.64,.16,.31,w*.75);
          box(scene,'#75363a',-.66,y+.18,.64+i*w*.2,w+.02,.31,.135);
        }
        box(scene,'#853538',-.66,y+.46,.64,w+.22,.13,w*.74+.22);
        box(scene,'#ffb54d',-.66,y+.54,.64,w+.25,.04,w*.74+.25);
        for(const s of [-1,1])for(const r of [-1,1])box(scene,'#af3232',-.66+s*(w/2+.098),y+.565,.64+r*w*.39,.19,.065,.12).rotation.z=s*.65;
      }
      mesh(scene,'roof','#c13829',-.66,2.04,.64,.79,.53,.79).rotation.y=pi/4;
      glow(scene,'#ffbe34',-.66,2.36,.64,.095);
      const bridge=group(1.05,.19,-1.5);bridge.rotation.y=-.33;
      for(let i=-10;i<=10;i++){
        const y=.46*(1-(i/10)**2);
        box(bridge,'#e03d25',i*.23,y,0,.245,.12,.63);
        for(const side of [-1,1]){
          box(bridge,'#e52c23',i*.23,y+.21,side*.3,.245,.052,.067).rotation.z=-i*.04;
          if(i%2===0){
            box(bridge,'#b72324',i*.23,y/2,side*.3,.069,y+.6,.068);
            glow(bridge,'#ffcf42',i*.23,y+.318,side*.3,.061);
          }
        }
      }
      island(-1.54,-2.32,.85,.68);
      house(-1.61,-2.28,.79,'#ffd39a','#b12827').scale.setScalar(1.44);
      for(let i=0;i<44;i++){
        const x=(i%2?1:-1)*(1.68+rand()*.9),z=rand()*3.18+.71;
        disc('#52b449',x,.032,z,.135,.032,.094);
        if(i%3===0)for(let j=0;j<5;j++)orb('#ff95bf',x+.051*Math.cos(j*1.26),.105,z+.051*Math.sin(j*1.26),.053,.08);
      }
      for(let i=0;i<10;i++){
        const lamp=group(0,0,0),x=rand()*4.7-2.35,z=rand()*5.9-2.95;
        mesh(lamp,'ball',i%2?'#ff7339':'#ffbd36',0,0,0,.092,.14,.092,true);
        box(lamp,'#c73628',0,-.136,0,.075,.042,.075);
        dancers.push(t=>lamp.position.set(x+.26*Math.sin(t*.00051+i),1.13+.53*Math.sin(t*.00083+i*2),z));
      }
      ferry(.48,2.88,'#e44827',.93,1);
    }
    if(settings.quality!=='low'){
      const shower=group(0,0,0);
      for(let i=0;i<90;i++){
        const drop=box(shower,'#a6ddff',rand()*9-4.5,0,rand()*9-4.5,.009,.145,.009,true);
        drop.rotation.z=-.21;
        dancers.push(t=>{if(shower.visible)drop.position.y=4-(t*.005+i*.53)%4;});
      }
      dancers.push(t=>shower.visible=!reduced&&(settings.weather==='rain'||settings.weather==='auto'&&t%72000>57000));
      box(scene,'#354568',0,.17,4.01,8.48,.09,.56);
      for(let i=0;i<9;i++){
        const g=group(0,.23,i<3?3.91:4.18),color=['#ff5a66','#81eedd','#ffca4d'][i%3];
        if(i<3){
          box(g,color,0,.085,0,.43,.12,.21);box(g,'#cdefff',0,.18,0,.23,.1,.19);
          for(const x of [-1,1])for(const z of [-1,1])mesh(g,'ball','#151c34',.14*x,.058,.1*z,.055,.055,.034);
        }else{
          box(g,color,0,.166,0,.092,.12,.067);mesh(g,'ball','#ffd4ac',0,.27,0,.06,.06,.06);
          for(const s of [-1,1]){
            const foot=box(g,'#192641',0,.059,s*.027,.041,.12,.04);
            dancers.push(t=>foot.rotation.z=s*.57*Math.sin(i+t*.014));
          }
        }
        dancers.push(t=>g.position.x=((t*(i<3?.0011:.00035)+i*2.73)%8-4)*(i<3?1:-1));
      }
    }
    for(let i=0;i<24;i++){
      const a=rand()*6.28,r=1+rand()*3.16;
      const p=glow(scene,hn?'#ffb6c6':'#fffddd',Math.cos(a)*r,.27,Math.sin(a)*r,.036);
      dancers.push(t=>{p.position.y=.19+((t*.00041+i*.31)%1.8);p.scale.setScalar(.025+.019*Math.sin(i+t*.003));});
    }
    for(let i=0;i<4;i++){
      const token=group(0,.6,0);
      mesh(token,'star','#ffb600',0,0,0,.27,.27,.27,true);
      mesh(token,'star','#fff8a8',0,0,.052,.18,.18,.18,true);
      stars.push(token);
    }
  }
  function paintTile(t,i){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
    const ctx=canvas.getContext('2d');
    const special={0:'➜',10:'Thăm',20:'★',30:'↰ 10',7:'−100',27:'−100'};
    const dark=night&&!starAt(i)&&i%10!==0;
    ctx.fillStyle=dark?(t.price?(t.group===8?'#25445d':'#212745'):'#392761'):starAt(i)?'#ffde76':t.group===8?'#bee4f9':t.price?'#fff5db':i%10?'#d5edff':'#ffcd64';
    ctx.fillRect(0,0,256,256);
    ctx.fillStyle=i===30?'#c42d50':i===10?'#536582':fortuneAt(i)?'#008777':starAt(i)?'#cd6518':districts[t.group]||'#295779';ctx.fillRect(0,0,256,52);
    ctx.textAlign='center';ctx.fillStyle='white';ctx.font='bold 38px Arial';
    ctx.fillText((starAt(i)?'★ ':'')+String(i).padStart(2,'0')+(t.shops===5?' · KS':t.shops?' · '+t.shops+'N':''),128,40,235);
    ctx.strokeStyle=dark?'#a3c3ff78':'#ffffff95';ctx.lineWidth=7;ctx.strokeRect(4,4,248,248);
    ctx.fillStyle=dark?'#fff9e9':'#0d1c39';ctx.font='bold 42px Arial';
    const compact=host.clientWidth<520&&!zoomed;
    const words=t.name.split(' '),split=t.name.length>8;
    if(compact)ctx.font='bold 67px Arial';
    ctx.fillText(compact?words.map(w=>w[0]).join(''):split?words.slice(0,-1).join(' '):t.name,128,!compact&&split?105:132,238);
    if(split&&!compact) ctx.fillText(words.at(-1),128,153,235);
    ctx.font=compact?'bold 70px Arial':'bold 52px Arial';ctx.fillStyle=dark?'#ffdc78':'#833d24';
    ctx.fillText(t.pledged?'TC':t.price?(t.owner===null?t.price:rent(t)):(special[i]||(fortuneAt(i)?'✦':'?')),128,221,210);
    if(t.owner!=null){
      ctx.fillStyle=colors[t.owner];ctx.fillRect(0,228,256,28);
      ctx.fillRect(0,0,256,54);
      ctx.fillStyle='#111533';ctx.font='900 46px Arial';
      ctx.fillText((starAt(i)?'★ ':'')+'P'+(t.owner+1)+' · '+(t.pledged?'TC':t.shops===5?'KS':t.shops?t.shops+'N':String(i).padStart(2,'0')),128,44,246);
      ctx.fillStyle=districts[t.group]||'#25445d';ctx.fillRect(0,54,256,10);
    }
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
    const label=tiles[i].label;
    label.material.map?.dispose();label.material.map=map;label.material.needsUpdate=true;
  }
  let focus,fx=0,fz=0,push=0,levels=[],dayAt=0,manualLight=false,manualUntil=0;
  function react(i,text){
    const g=pawns[i];
    if(!active||!g||!['😍','😂','😱','👏','😡','💸'].includes(text))return;
    if(!g.userData.reaction){
      const c=document.createElement('canvas');c.width=c.height=128;
      const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
      const sprite=new T.Sprite(new T.SpriteMaterial({map:tex,depthTest:false}));
      sprite.renderOrder=20;sprite.scale.setScalar(.86);g.add(sprite);
      g.userData.reaction={sprite,tex,c};
    }
    const r=g.userData.reaction,ctx=r.c.getContext('2d');
    ctx.clearRect(0,0,128,128);ctx.font='94px sans-serif';ctx.textAlign='center';ctx.fillText(text,64,101);
    r.tex.needsUpdate=true;r.at=performance.now();
  }
  function build(){
    levels=[];focus=null;fx=fz=push=0;dayAt=performance.now();
    renderer.shadowMap.enabled=settings.quality!=='low';
    renderer.setPixelRatio(Math.min(({low:.8,balanced:1.25,high:2})[settings.quality]||1.25,devicePixelRatio));
    if(scene){
      sun.shadow.dispose();
      scene.traverse(o=>{o.material?.map?.dispose();o.material?.dispose();o.geometry?.dispose();});
    }
    scene=new T.Scene();camera=new T.OrthographicCamera(-6,6,6,-6,.1,90);
    geometry={box:new T.BoxGeometry(),cyl:new T.CylinderGeometry(1,1,1,20),ball:new T.SphereGeometry(1,10,8),roof:new T.ConeGeometry(1,1,4)};
    const star=new T.Shape();
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5+Math.PI/2,r=i%2?.54:1;
      star[i?'lineTo':'moveTo'](r*Math.cos(a),r*Math.sin(a));
    }
    star.closePath();
    geometry.star=new T.ExtrudeGeometry(star,{depth:.13,bevelThickness:.065,bevelSize:.045,bevelSegments:1});
    geometry.round=new T.RoundedBoxGeometry(1,1,1,2,.12);
    geometry.ring=new T.TorusGeometry(1,.047,7,44);
    materials={};lights=[];tiles=[];pawns=[];positions=[];buildings=[];cache='';
    const prison=group(5,.16,-5.63);
    box(prison,'#223453',0,.29,0,.83,.55,.18);
    for(let k=-3;k<=3;k++)box(prison,'#ccd9ea',k*.116,.3,0,.033,.5,.22);
    box(prison,'#f5544b',0,.59,0,.91,.06,.27,true);
    box(prison,'#ffce4f',0,.29,0,.17,.14,.26,true);
    sky=new T.HemisphereLight('#fffbf2','#9c9dbb',1.95);scene.add(sky);
    sun=new T.DirectionalLight('#ffefd2',2.1);sun.position.set(-5,10,4);scene.add(sun);
    sun.castShadow=true;
    Object.assign(sun.shadow.camera,{left:-8,right:8,top:8,bottom:-8,near:.1,far:30});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.018;
    sun.shadow.bias=-.0003;
    cityscape();
    illuminate();
    for(let i=0;i<40;i++){
      const [x,z]=model(i);
      const base=mesh(scene,'round','#9174bc',x,.022,z,.98,.294,.98);
      const label=new T.Mesh(new T.PlaneGeometry(.938,.938),new T.MeshBasicMaterial());
      label.position.set(x,.17,z);label.rotation.x=-Math.PI/2;scene.add(label);
      label.userData.index=i;tiles.push({base,label});
    }

    marker=box(scene,'#ffc432',0,.07,0,1.02,.18,1.02,true);
    lighting();
  }
  function lighting(){
    if(!sun)return;
    festival.visible=night;
    sun.intensity=night?1.13:1.96;sky.intensity=night?1.32:1.74;
    sky.color.set(night?'#9698ff':'#fffbf2');
    for(const l of lights) l.material.color.set(night?'#ffe594':'#416985');
    if(tiles.length===40)game.tiles.forEach(paintTile);
    sea.material.color.set(night?'#5781ec':'#ffffff');
    host.classList.toggle('night',night);
    $('sun').textContent=night?'Ban ngày':'Ban đêm';
  }
  function beep(freq){
    if(!sound||muted)return;
    const o=sound.createOscillator(),g=sound.createGain();
    o.type='sine';o.frequency.value=freq;g.gain.value=.065;
    g.gain.exponentialRampToValueAtTime(.0001,sound.currentTime+.22);
    o.connect(g);g.connect(sound.destination);o.start();o.stop(sound.currentTime+.23);
  }
  function toss(die,second,steps){
    flyStart=-2000;
    beep(520);
    if(reduced)return;
    const pair=document.createElement('div');
    pair.className='dicePair';
    for(const result of [die,second]){
      const die=document.createElement('div');
      const rotations=['','rotateY(90deg)','rotateX(90deg)','rotateX(-90deg)','rotateY(-90deg)','rotateY(180deg)'];
      const values=[1,2,3,4,5,6];
      const index=result-1;
      [values[0],values[index]]=[result,1];
      if(index>0&&index<5)[values[5],values[5-index]]=[7-result,6];
      values.forEach((v,i)=>{
        const face=element('span','','dieFace');
        for(const place of ['','5','19','159','1379','13579','134679'][v]){
          const pip=element('i','');
          pip.style.gridArea=Math.ceil(Number(place)/3)+' / '+((Number(place)-1)%3+1);
          face.append(pip);
        }
        face.style.transform=rotations[i]+' translateZ(var(--half))';
        die.append(face);
      });
      pair.append(die);
    }
    const total=element('b',steps===0?(player().jail?'Chưa đổ đôi':'Ba đôi liên tiếp'):die===second?'Đổ đôi  ✦  '+(die+second)+' ô':(die+second)+' ô','diceTotal');
    pair.append(total);
    (active?host:middle).append(pair);
    setTimeout(()=>pair.remove(),1450);
  }
  function cheer(winner){
    if(reduced)return;
    if(winner)window.festivalFireworks();
    for(let i=0;i<(winner?54:23);i++){
      const spark=element('span',i%4?'✦':'★','spark');
      spark.style.color=['#ffe45b','#fff8e2','#ff7686','#62fff1'][i%4];
      host.append(spark);
      const a=2.4*i,d=75+i%9*16;
      const x=Math.cos(a)*d,y=Math.sin(a)*d;
      spark.animate([
        {transform:'scale(.1)',opacity:0},
        {transform:'translate('+x+'px,'+y+'px) scale(1.25)',opacity:1,offset:.45},
        {transform:'translate('+x*1.3+'px,'+(y+125)+'px) rotate(160deg)',opacity:0}
      ],{duration:900+i%5*85,easing:'ease-out'}).onfinish=()=>spark.remove();
    }
    [660,880,1100].forEach((hz,i)=>setTimeout(()=>{if(active)beep(hz);},i*90));
  }
  let previousPhase;
  function update(){
    if(previousPhase!==game.phase) {
      if(game.phase==='auction'&&game.market){
        const [x,z]=model(game.market.lot);focus={x,z,until:performance.now()+1750};beep(660);
      }
      if(game.phase==='over') cheer(true);
      else if((previousPhase==='move'||previousPhase==='roll')&&starAt(player().pos)&&['offer','end'].includes(game.phase))cheer(false);
    }
    previousPhase=game.phase;
    const key=game.round+'|'+game.tiles.map(t=>[t.owner,t.shops,t.pledged].join(':')).join('|');
    if(cache!==key){
      for(const o of buildings)scene.remove(o);
      buildings=[];
      game.tiles.forEach((t,i)=>{
        if(starAt(i)){
          const [sx,sz]=model(i);
          stars[Math.floor(i/10)].position.set(sx*1.14,.45,sz*1.14);
        }
        paintTile(t,i);
        const grew=levels[i]!=null&&levels[i]<t.shops;
        levels[i]=t.shops||0;
        if(t.owner==null)return;
        const [x,z]=model(i);
        const side=Math.floor(i/10),angle=side*Math.PI/2;
        const g=group(x+Math.sin(angle)*.63,.15,z-Math.cos(angle)*.63);
        g.rotation.y=-angle;
        buildings.push(g);
        if(grew){g.userData.born=performance.now();focus={x,z,until:g.userData.born+1300};beep(t.shops===5?990:760);}
        const trim=colors[t.owner];
        // Screen-facing owner badges remain legible as the camera turns.
        const badgeKey='badge'+t.owner;
        if(!materials[badgeKey]){
          const canvas=document.createElement('canvas');
          canvas.width=144;canvas.height=84;
          const ctx=canvas.getContext('2d');
          ctx.fillStyle='#161531';ctx.fillRect(0,0,144,84);
          ctx.fillStyle=trim;ctx.fillRect(5,5,134,74);
          ctx.fillStyle='#161531';ctx.font='900 68px Arial';ctx.textAlign='center';
          ctx.fillText('P'+(t.owner+1),72,67);
          const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
          materials[badgeKey]=new T.SpriteMaterial({map,depthTest:false});
        }
        const badge=new T.Sprite(materials[badgeKey]);
        badge.scale.set(.56,.33,1);
        badge.position.set(0,t.shops===5?1.32:.78,-.49);
        badge.renderOrder=12;g.add(badge);
        box(g,'#152038',0,.025,-.32,.055,.045,.38);
        box(g,trim,0,badge.position.y/2,-.49,.032,badge.position.y,.032,true);
        const count=t.shops;
        box(g,trim,0,.035,0,count ? .93 : .46,.07,count ? .38 : .16,true);
        if(!count)return;
        if(count===5){
          // Art deco hotel with lit terraces, canopy, penthouse and a rooftop H.
          box(g,({dn:'#00669c',dl:'#284e46',ha:'#c45517',pq:'#0a8a84',vn:'#b73138'})[city]||'#6c234b',0,.39,0,.65,.72,.31);
          for(let floor=0;floor<4;floor++){
            const y=.22+floor*.14;
            box(g,trim,0,y+.065,0,.71,.032,.35);
            for(let col=-2;col<=2;col++)box(g,'#fff4af',col*.12,y,0,.064,.062,.322,true);
          }
          box(g,'#ffbd45',0,.16,0,.34,.04,.48,true);
          box(g,'#372653',0,.81,0,.41,.17,.26);
          for(const x of [-.064,.064])box(g,'#ffeb83',x,.85,0,.038,.17,.28,true);
          box(g,'#ffeb83',0,.85,0,.15,.034,.28,true);
          box(g,trim,0,.969,0,.46,.046,.3);
          for(const x of [-.07,.07])box(g,'#ffef94',x,1,0,.035,.025,.19,true);
          box(g,'#ffef94',0,1,0,.15,.025,.038,true);
        }else{
          const w=Math.min(.36,.88/count);
          for(let k=0;k<count;k++){
            const home=group((k-(count-1)/2)*w,0,0,g);
            box(home,({dn:'#92dcf8',dl:'#ffc6cb',ha:'#ffb527',pq:'#a1fff0',vn:'#ffe890'})[city]||'#fff0c6',0,.18,0,w*.86,.23,.26);
            mesh(home,'roof',trim,0,.37,0,w*.71,.18,.23).rotation.y=Math.PI/4;
            box(home,'#73374d',-w*.16,.14,0,w*.18,.15,.27);
            box(home,'#ffd355',w*.17,.21,0,w*.22,.07,.28,true);
            box(home,'#a75640',w*.24,.38,-.065,w*.12,.15,.05);
          }
        }
      });
      if(cache && cache.split('|')[0]===String(game.round))beep(880);
      renderer.shadowMap.needsUpdate=true;
      cache=key;
    }
    game.players.forEach((p,i)=>{
      if(!pawns[i]){
        const g=group(0,0,0);pawns.push(g);
        mesh(g,'cyl',colors[i],0,.06,0,.2,.12,.2,true);
        mesh(g,'ball',colors[i],0,.24,0,.165,.18,.165);
        const badge=document.createElement('canvas');badge.width=badge.height=128;
        const ctx=badge.getContext('2d');
        ctx.beginPath();ctx.arc(64,64,63,0,2*Math.PI);ctx.fillStyle=colors[i];ctx.fill();
        ctx.beginPath();ctx.arc(64,64,54,0,2*Math.PI);ctx.clip();ctx.fillStyle='#252442';ctx.fill();
        const tex=new T.CanvasTexture(badge),img=new Image();
        img.onload=()=>{ctx.drawImage(img,9,9,110,110);tex.needsUpdate=true;};
        img.src='/avatars/'+avatarFile(i)+'.webp';
        tex.colorSpace=T.SRGBColorSpace;
        const face=new T.Sprite(new T.SpriteMaterial({map:tex,depthTest:false}));
        g.traverse(o=>{o.castShadow=false;});
        face.renderOrder=10;face.position.y=.5;face.scale.setScalar(.53);g.add(face);
      }
      const g=pawns[i];
      if(p.out&&!g.userData.outAt){g.userData.outAt=performance.now();beep(126);}
      if(!p.out)g.userData.outAt=0;
      if((p.perk>=20||onlineRoom?.me===i&&career?.earned>=20)&&!g.userData.crown){
        g.userData.crown=mesh(g,'star','#ffe254',0,.93,0,.16,.16,.16,true);
      }
      const stacked=game.players.filter(q=>!q.out&&q.pos===p.pos).length>1;
      const [x,z]=model(p.pos);
      if(positions[i]!==undefined&&positions[i]!==p.pos){
        g.userData.jump=performance.now();
        g.userData.startX=g.position.x;g.userData.startZ=g.position.z;
        focus={x,z,until:performance.now()+990};
        beep(330+p.pos*7);
      }
      positions[i]=p.pos;
      const destX=x+(stacked?(i%2-.5)*.48:0),destZ=z+(stacked?(Math.floor(i/2)-.5)*.48:0);
      g.userData.x=destX;g.userData.z=destZ;
      if(reduced||!g.userData.jump)g.position.set(destX,.19,destZ);
    });
    const [x,z]=model(player().pos);
    if(zoomed && (marker.position.x!==x||marker.position.z!==z)){dx=x*.55;dz=z*.55;}
    marker.position.set(x,.07,z);
  }
  let chatHeight=0;
  new ResizeObserver(()=>{chatHeight=$('roomChat').offsetHeight;}).observe($('roomChat'));
  function resize(){
    if(!active||!host.clientWidth)return;
    renderer.setSize(host.clientWidth,host.clientHeight,false);
  }
  function frame(time){
    if(!active)return;
    raf=requestAnimationFrame(frame);
    if(time-last<(reduced?80:settings.quality==='low'?45:game.phase==='move'?14:32)||document.hidden)return;
    last=time;
    if(!manualLight&&!reduced&&time-dayAt>45000){night=!night;lighting();dayAt=time;}
    const tracking=settings.cinema==='on'&&!drag&&!zoomed&&!top&&!reduced&&time>manualUntil&&time<focus?.until;
    push+=((tracking?1:0)-push)*.13;
    fx+=((tracking?focus.x*.43:0)-fx)*.14;fz+=((tracking?focus.z*.43:0)-fz)*.14;
    for(const g of buildings)if(g.userData.born){
      const t=Math.min(1,(time-g.userData.born)/650);
      g.scale.y=reduced||t>=1?1:1-Math.cos(t*8)*Math.exp(-5*t);
      if(t>=1)delete g.userData.born;
    }
    for(const g of pawns){
      const u=g.userData,r=u.reaction;
      if(r){
        const t=(time-r.at)/2100;r.sprite.visible=t<1;r.sprite.position.y=1.18+(reduced?0:t*.69);
      }
      if(u.crown)u.crown.rotation.y=angle;
      const scale=u.outAt?(reduced?0:Math.max(0,1-(time-u.outAt)/720)):1;
      g.scale.setScalar(scale);g.visible=scale>0;
    }
    angle+=reduced?(heading-angle):(heading-angle)*.22;
    const fly=reduced||top||zoomed||game.phase!=='roll'?0:Math.max(0,1-(time-flyStart)/1450)**3;
    const viewAngle=angle+.38*fly;
    const sin=Math.sin(viewAngle),cos=Math.cos(viewAngle),a=top?1.54:(pitch+=(elevation-pitch)*(reduced?1:.24))-.25*fly;
    const ratio=host.clientWidth/Math.max(1,host.clientHeight);
    const half=(Math.abs(cos)+Math.abs(sin))*6.32/(zoomed?1.65:1)/(1+fly*.5+push*.47);
    const compact=matchMedia('(min-width:600px) and (max-width:980px) and (max-height:560px)').matches;
    const height=host.clientHeight,upper=compact?48:host.clientWidth<760?174:host.clientWidth<=980?122:94;
    const lower=compact?6:dock.offsetHeight+25;
    const rail=host.clientWidth>=981?Math.min(300,host.clientWidth*.22)+24:0;
    const chatSpace=rail||compact?0:chatHeight;
    const h=half*Math.max(height/Math.max(1,host.clientWidth-rail),(Math.sin(a)+.066)*height/Math.max(height*.4,height-upper-lower-chatSpace));
    const offset=h*(upper-lower-chatSpace)/height;
    camera.left=-h*ratio+h*rail/height;camera.right=h*ratio+h*rail/height;camera.top=h+offset;camera.bottom=-h+offset;
    camera.position.set(dx+fx+sin*Math.cos(a)*24,Math.sin(a)*24,dz+fz+cos*Math.cos(a)*24);
    camera.lookAt(dx+fx,0,dz+fz);camera.updateProjectionMatrix();
    for(const {label} of tiles)label.rotation.z=Math.round(angle/(Math.PI/2))*Math.PI/2;
    stars.forEach((star,i)=>{
      star.rotation.set(-a,angle,0,'YXZ');
      star.position.y=.33+(reduced?0:.086*Math.sin(i+time*.003));
    });
    for(const dance of dancers)dance(reduced?0:time);
    if(!reduced){
      pawns.forEach((g,i)=>{
        const u=g.userData;
        const progress=Math.max(0,Math.min(1,(time-(u.jump||-500))/295));
        const t=progress*progress*(3-2*progress);
        g.position.x=(u.startX??u.x)*(1-t)+u.x*t;
        g.position.z=(u.startZ??u.z)*(1-t)+u.z*t;
        g.position.y=.19+.32*Math.sin(Math.PI*progress)+(game.turn===i?.04*Math.sin(time*.006):0);
      });
    }
    renderer.render(scene,camera);
  }
  function stop(){host.querySelectorAll('.dicePair,.cashDelta').forEach(n=>n.remove());active=false;cancelAnimationFrame(raf);}
  function display(){
    stop();
    $('frame').hidden=!flat;$('world').hidden=flat;
    for(const id of ['spinLeft','spinRight','tilt','sun','audioBtn'])$(id).hidden=flat;
    $('mode3d').textContent=flat?'Bản 3D':'Bản 2D';
    (flat?middle:$('world')).append(document.querySelector('.modeBadge'));
    (flat?middle:dock).append($('nowAt'),$('action'));
    $('zoom').textContent='Phóng to';zoomed=false;dx=dz=0;
    $('frame').classList.remove('big');
    if(flat)return;
    active=true;resize();update();raf=requestAnimationFrame(frame);
  }
  function open(){
    if(!renderer){
      try{
        renderer=new T.WebGLRenderer({alpha:true,antialias:true});
        renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.type=T.PCFSoftShadowMap;
        renderer.setPixelRatio(Math.min(1.6,devicePixelRatio));host.append(renderer.domElement);
        new ResizeObserver(resize).observe(host);
      }catch{
        flat=true;$('tools3d').hidden=true;display();return;
      }
    }
    previousPhase=game.phase;city=game.city;heading=angle=.135;elevation=pitch=host.clientWidth<760?1.13:.76;
    build();flyStart=performance.now();display();
  }
  let drag;
  host.onpointerdown=e=>{manualUntil=performance.now()+5200;$('orbitHint').hidden=true;flyStart=-2000;host.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,angle:heading,elevation,dx,dz};};
  host.onpointermove=e=>{
    if(!drag)return;
    const x=(e.clientX-drag.x)/host.clientWidth,y=(e.clientY-drag.y)/host.clientHeight;
    if(zoomed){
      const clamp=n=>Math.max(-3,Math.min(3,n));
      dx=clamp(drag.dx-8*(x*Math.cos(angle)+y*Math.sin(angle)));
      dz=clamp(drag.dz-8*(y*Math.cos(angle)-x*Math.sin(angle)));
    }else {
      heading=drag.angle-x*2*Math.PI;
      elevation=Math.max(.43,Math.min(1.46,drag.elevation+y*1.65));
    }
  };
  host.onpointercancel=()=>drag=null;
  host.onpointerup=e=>{
    if(!drag)return;
    const tap=Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6;
    drag=null;
    if(!tap)return;
    const r=host.getBoundingClientRect(),ray=new T.Raycaster();
    ray.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),camera);
    const hit=ray.intersectObjects(tiles.map(o=>o.label))[0];
    if(hit)$('board').querySelectorAll('.tile')[hit.object.userData.index].click();
  };
  $('mode3d').onclick=()=>{flat=!flat;display();};
  $('spinLeft').onclick=()=>heading-=Math.PI/2;
  $('spinRight').onclick=()=>heading+=Math.PI/2;
  $('tilt').onclick=()=>{top=!top;heading=top?0:.135;$('tilt').textContent=top?'Góc nghiêng':'Nhìn từ trên';};
  $('sun').onclick=()=>{manualLight=true;night=!night;lighting();};
  $('audioBtn').onclick=()=>{
    sound??=new AudioContext();sound.resume();muted=!muted;
    $('audioBtn').textContent=muted?'Bật âm':'Tắt âm';beep(700);
  };
  return {react,open,stop,toss,beep,sync(){if(active)update();},zoom(){
    if(!active)return false;
    zoomed=!zoomed;dx=dz=0;$('zoom').textContent=zoomed?'Thu nhỏ':'Phóng to';
    game.tiles.forEach(paintTile);
    if(zoomed){dx=marker.position.x*.53;dz=marker.position.z*.53;}
    return true;
  }};
})();
