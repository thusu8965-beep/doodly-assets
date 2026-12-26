import * as T from './three.mjs'
export function club(scene,texture,mat,shadow){
 const brass=mat(0xc18d49,{metalness:.75,roughness:.27}),oak=mat(0x321c1b),night=mat(0x11151f)
 const leather=mat(0x591923,{roughness:.38}),porcelain=mat(0xfde2bb),ink=mat(0x111119)
 const lit=color=>new T.MeshBasicMaterial({color})
 const gold=lit(0xffdc95),warm=lit(0xffb458),blue=lit(0x5ae8eb)
 const sky=texture(2048,700,(c,w,h)=>{
  const g=c.createLinearGradient(0,0,0,h)
  g.addColorStop(0,'#030c1b');g.addColorStop(.57,'#183656');g.addColorStop(.95,'#e97b57')
  c.fillStyle=g;c.fillRect(0,0,w,h)
  for(let layer=0;layer<3;layer++)for(let x=0;x<w;){
   const y=120+layer*95+Math.random()*250,d=28+Math.random()*100
   c.fillStyle=['#233553','#11243b','#0b1323'][layer];c.fillRect(x,y,d,h-y)
   c.fillRect(x+d*.4,y-17,d*.35,18)
   for(let k=x+4;k<x+d-6;k+=9)for(let j=y+8;j<h;j+=12)if(Math.random()<.44){
    c.fillStyle=['#6d93b1','#ffd092','#6392bf','#506c8e','#f6aa77'][Math.floor(Math.random()*5)];c.fillRect(k,j,5,6)
   }
   if(Math.random()<.4){c.fillStyle='#fb5658';c.fillRect(x+d/2,y-20,3,3)}
   x+=d+3
  }
 })
 const glow=texture(128,128,c=>{
  let g=c.createRadialGradient(64,64,0,64,64,64)
  g.addColorStop(0,'#ffde9dcc');g.addColorStop(.18,'#fc9b474a');g.addColorStop(1,'#e36e2100')
  c.fillStyle=g;c.fillRect(0,0,128,128)
 })
 const logo=texture(1024,384,(c,w,h)=>{
  c.textAlign='center';c.shadowBlur=23;c.shadowColor='#ff9730';c.fillStyle='#ffeca8'
  c.font='bold italic 152px Georgia';c.fillText('Doodly',512,202)
  c.font='bold 36px Arial';c.fillText('◆    B I L L I A R D S    C L U B    ◆',512,290)
 })
 const walls=[],people=[]
 const chairs=[mat(0x154553),mat(0x5e3244),mat(0x303444),mat(0x9d6b41)]
 for(let i=0;i<4;i++){
  const wall=new T.Group();scene.add(wall);wall.rotation.y=i*Math.PI/2;walls.push(wall)
  const z=i%2?-10.9:-8.6
  const obj=(geo,m,x,y,z,parent=wall)=>{
   const o=new T.Mesh(geo,m);o.position.set(x,y,z);parent.add(o);return o
  }
  const block=(w,h,d,m,x,y,z,r=0)=>obj(r?new T.RoundedBoxGeometry(w,h,d,2,r):new T.BoxGeometry(w,h,d),m,x,y,z)
  function bulb(x,y,d,scale){
   const o=new T.Sprite(new T.SpriteMaterial({map:glow,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
   o.position.set(x,y,d);o.scale.setScalar(scale);wall.add(o)
  }
  function rod(x,d,lo,hi,r,m){return obj(new T.CylinderGeometry(r,r,hi-lo,16),m,x,(lo+hi)/2,d)}
  block(22,12,.2,night,0,3,z-.15)
  obj(new T.PlaneGeometry(21,6),lit(0xffffff),0,2.3,z).material.map=sky
  block(22,1.9,.3,oak,0,-1.83,z+.1)
  block(22,.055,.09,warm,0,-.82,z+.27)
  block(22,.1,.19,brass,0,-.92,z+.25)
  for(let j=-5;j<=5;j++){
   block(.095,6.5,.18,night,j*2,.95,z+.06)
   block(.029,6.5,.03,brass,j*2+.05,.95,z+.16)
  }
  if(i%2===0){
   block(5.4,5,.28,oak,0,1.1,z+.23)
   for(let x=-2.6;x<=2.6;x+=.17)block(.06,5,.08,night,x,1.1,z+.4)
   for(let x of [-2.68,2.68])block(.035,5,.05,warm,x,1.1,z+.44)
   obj(new T.PlaneGeometry(5.2,1.95),new T.MeshBasicMaterial({map:logo,transparent:true}),0,-.06,z+.47)
  }
  for(const side of [-1,1]){
   const x=side*(i%2?4.4:5.35),d=z+1.35
   block(5.45,.55,1.48,oak,x,-2.43,d,.1)
   block(5.55,.095,1.52,brass,x,-2.56,d,.04)
   block(5.65,.46,1.64,leather,x,-2.02,d,.18)
   for(let j=-8;j<=8;j++)block(.327,1.66,.42,leather,x+j*.32,-1.43,d-.68,.13)
   block(5.4,.09,.46,brass,x,-.6,d-.68,.04)
   const lamp=x+side*2.15
   rod(lamp,d+.2,-2.7,.49,.04,brass)
   obj(new T.CylinderGeometry(.31,.52,.64,32),gold,lamp,.62,d+.2)
   rod(lamp,d+.2,.26,.32,.53,brass);bulb(lamp,.44,d+.26,3.7)
   const light=new T.PointLight(0xff9135,9,5,2);light.position.set(lamp,.3,d+.8);wall.add(light)
   const tx=x+side*.25
   rod(tx,d+1.45,-2.72,-1.31,.086,brass)
   rod(tx,d+1.45,-1.47,-1.39,.72,brass);rod(tx,d+1.45,-1.39,-1.28,.72,oak)
   rod(tx,d+1.45,-1.28,-1.05,.094,warm);bulb(tx,-1.12,d+1.45,1.26)
   for(let k of [-1,1]){
    const px=x+k*1.05
    const person=new T.Group();wall.add(person);people.push(person)
    person.position.set(px,-1.83,d+.04);person.rotation.y=-side*.43
    const skin=mat([0xad674a,0xe3a681,0xb57250,0xf2b991][(i+side+1+(k+1)/2)%4])
    const shirt=chairs[(i+(side+1)+(k+1)/2)%4]
    function oval(a,b,c,X,Y,Z,m,r=0){
     const o=obj(new T.SphereGeometry(1,16,12),m,X,Y,Z,person)
     o.scale.set(a,b,c);o.rotation.z=r;return o
    }
    oval(.45,.69,.3,0,.62,0,shirt)
    oval(.17,.26,.16,0,1.24,0,skin)
    oval(.292,.39,.3,0,1.56,.035,skin)
    oval(.315,.29,.327,0,1.73,-.032,ink)
    if(k===side)oval(.33,.45,.24,0,1.47,-.17,ink)
    oval(.066,.084,.075,0,1.54,.317,skin)
    for(let j of [-1,1]){
     oval(.038,.025,.019,j*.113,1.6,.312,ink)
     oval(.13,.43,.144,j*.405,.77,.08,shirt,j*.25)
     oval(.11,.33,.119,j*.34,.44,.34,shirt,-j*.67).rotation.x=-1.08
     oval(.102,.103,.15,j*.226,.38,.61,skin)
     oval(.205,.185,.55,j*.215,.05,.48,ink)
     oval(.169,.57,.17,j*.22,-.38,.88,ink)
    }
   }
  }
  if(i%2){
   block(3.7,4,.22,oak,0,.6,z+.3)
   for(let k=-4;k<=4;k++){
    rod(k*.35,z+.5,-1.72,1.63,.042,k%2?brass:porcelain)
    rod(k*.35,z+.5,1.61,1.68,.046,blue)
   }
   for(let h of [-.9,1.2])block(3.6,.09,.25,brass,0,h,z+.57)
  }
 }
 const fixtures=new T.Group();scene.add(fixtures)
 for(let x of [-3,0,3]){
  for(const [h,top,bottom,y,m] of [[3,.025,.025,4.35,brass],[.36,.19,.89,2.8,brass],[.14,.9,.9,2.56,night],[.04,.88,.88,2.48,gold]]){
   const o=new T.Mesh(new T.CylinderGeometry(top,bottom,h,40),m);o.position.set(x,y,0);fixtures.add(o)
  }
 }
 return (a,low,audience)=>{
  walls.forEach((w,i)=>w.visible=Math.cos(a-i*Math.PI/2)>-.23)
  people.forEach(o=>o.visible=audience)
  fixtures.position.y=1.04
  fixtures.visible=low&&Math.abs(Math.sin(a))<.62
 }
}
