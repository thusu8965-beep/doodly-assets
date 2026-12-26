import {R,X,Y,pockets,rails} from './physics.mjs'
import * as T from './three.mjs'
import {club} from './club.mjs'
export const colors=['#fffbed','#ffc319','#1755de','#e42731','#723497','#ff6b13','#058151','#a42034','#0a0c14']
function texture(w,h,draw){
 const c=document.createElement('canvas');c.width=w;c.height=h
 draw(c.getContext('2d'),w,h)
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 return map
}
function surface(c,w,h,floor){
 c.fillStyle=floor?'#22232b':'#087863';c.fillRect(0,0,w,h)
 if(floor){
  c.save();c.translate(w/2,h/2);c.rotate(.53)
  for(let j=-38;j<38;j++)for(let i=-5;i<5;i++){
   c.fillStyle='hsl(219 16% '+(10+Math.random()*6)+'%)'
   c.fillRect(i*360+(j%2)*180,j*44,358,43)
  }c.restore()
 }else{
  const grad=c.createRadialGradient(w/2,h/2,0,w/2,h/2,w*.55)
  grad.addColorStop(0,'#189879');grad.addColorStop(.75,'#087360');grad.addColorStop(1,'#034138')
  c.fillStyle=grad;c.fillRect(0,0,w,h)
  c.strokeStyle='#d0fff845';c.lineWidth=2;c.beginPath();c.moveTo(w*(.5-2.5/10.42),0);c.lineTo(w*(.5-2.5/10.42),h);c.stroke()
  c.beginPath();c.arc(w*(.5+2.5/10.42),h/2,5,0,Math.PI*2);c.fillStyle="#effff9be";c.fill()
  c.textAlign='center';c.fillStyle='#d0fff830';c.font='italic bold 85px Georgia';c.fillText('Doodly',w/2,h/2+8)
  c.font='bold 24px Arial';c.fillText('B I L L I A R D S   C L U B',w/2,h/2+54)
 }
 const img=c.getImageData(0,0,w,h)
 for(let i=0;i<img.data.length;i+=4){
  const n=(Math.random()-.5)*(floor?9:21)
  for(let k=0;k<3;k++)img.data[i+k]+=n
 }c.putImageData(img,0,0)
}
export function view(host){
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(40,1,.1,90)
 const renderer=new T.WebGLRenderer({antialias:true,alpha:false})
 renderer.setPixelRatio(Math.min(1.65,devicePixelRatio));host.append(renderer.domElement)
 const pmrem=new T.PMREMGenerator(renderer)
 scene.environment=pmrem.fromScene(new T.RoomEnvironment(),.05).texture
 scene.environmentIntensity=.34;pmrem.dispose()
 const light=new T.DirectionalLight(0xfff5dd,1.8);light.position.set(-3,9,4)
 const rim=new T.DirectionalLight(0xc2ecff,.74);rim.position.set(2,4,-6)
 scene.add(light,rim,new T.HemisphereLight(0xffffff,0x637889,.86))
 const mat=(color,opts={})=>new T.MeshStandardMaterial({color,roughness:.42,...opts})
 function mesh(geo,m,x,y,z,parent=scene){
  const o=new T.Mesh(geo,m);parent.add(o);o.position.set(x,y,z);return o
 }
 function box(w,h,d,x,y,z,m,r=.04){
  return mesh(new T.RoundedBoxGeometry(w,h,d,2,r),m,x,y,z)
 }
 function flat(w,h,x,y,z,map){
  const o=mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}),x,y,z)
  o.rotation.x=-Math.PI/2;return o
 }
 flat(32,32,0,-2.77,0,texture(2048,2048,(...a)=>surface(...a,true)))
 const shadow=texture(128,128,c=>{
  const g=c.createRadialGradient(64,64,12,64,64,64);g.addColorStop(0,'#000c');g.addColorStop(1,'#0000')
  c.fillStyle=g;c.fillRect(0,0,128,128)
 })
 flat(19,13,0,-2.73,0,shadow)
 const room=club(scene,texture,mat,shadow)
 const lightPool=new T.PointLight(0xffeccb,11,7,2);lightPool.position.set(0,3,0);scene.add(lightPool)
 const gold=mat(0xeab363,{metalness:.42,roughness:.27}),dark=mat(0x191621),black=new T.MeshBasicMaterial({color:0x030507})
 const wood=mat(0xffffff,{map:texture(1024,128,(c,w,h)=>{
  c.fillStyle='#582818';c.fillRect(0,0,w,h)
  for(let i=0;i<270;i++){
   c.strokeStyle=Math.random()<.5?'#210e0a42':'#d47e401f';c.beginPath()
   const y=Math.random()*h;c.moveTo(0,y);c.bezierCurveTo(400,y-12,660,y+13,w,y);c.stroke()
  }
 })})
 const green=mat(0x06604f)
 for(let x of [-4.35,4.35])for(let z of [-1.95,1.95]){
  box(.72,2.28,.72,x,-1.67,z,wood,.12)
  for(let h of [-2.61,-1.24,-1.1])box(.76,.085,.76,x,h,z,gold)
  flat(2,2,x,-2.7,z,shadow)
 }
 box(10.95,.68,5.95,0,-.51,0,dark,.22)
 box(10.82,.045,5.82,0,-.822,0,gold);box(11,.055,6,0,-.36,0,gold)
 box(11.12,.34,6.12,0,-.18,0,wood,.16)
 const felt=flat(10.42,5.48,0,.001,0,texture(2048,1024,surface))
 // All rail pieces and the cloth share the same six circular openings.
 // Trim in world space, so moving the camera cannot expose overlapping layers.
 const openPockets={value:true}
 const corner=pockets[5],middle=pockets[3]
 for(const material of [wood,gold,felt.material]){
  material.onBeforeCompile=shader=>{
   shader.uniforms.openPockets=openPockets
   shader.vertexShader='varying vec3 tablePoint;\n'+shader.vertexShader.replace(
    '#include <project_vertex>',
    '#include <project_vertex>\ntablePoint=(modelMatrix*vec4(transformed,1.0)).xyz;')
   shader.fragmentShader='varying vec3 tablePoint;\nuniform bool openPockets;\n'+shader.fragmentShader.replace(
    '#include <clipping_planes_fragment>',`
     #include <clipping_planes_fragment>
     if(openPockets && tablePoint.y > -0.17){
      vec2 d=abs(tablePoint.xz);
      vec2 a=d-vec2(${corner.x.toFixed(7)},${corner.y.toFixed(7)});
      vec2 b=d-vec2(0.,${middle.y.toFixed(7)});
      if(dot(a,a)<${(corner.radius**2).toFixed(8)}||dot(b,b)<${(middle.radius**2).toFixed(8)}) discard;
     }`)
  }
 }
 const cushions=new T.Group();scene.add(cushions)
 // Each rubber rail is a prism with the exact same two bevels as the collision model.
 for(const points of rails){
  const geo=new T.BoxGeometry(1,1,1)
  const pos=geo.attributes.position
  const [a,b,,d]=points
  const reverse=(b[0]-a[0])*(d[1]-a[1])<(b[1]-a[1])*(d[0]-a[0])
  for(let i=0;i<pos.count;i++){
   const right=(pos.getX(i)>0)!==reverse
   const [x,z]=points[pos.getZ(i)>0?(right?2:3):(right?1:0)]
   pos.setXYZ(i,x,pos.getY(i)>0?2*R*.635:-.012,z)
  }
  geo.computeVertexNormals()
  mesh(geo,green,0,0,0,cushions)
 }
 const closed=new T.Group();scene.add(closed)
 const holes=new T.Group();scene.add(holes)
 for(const k of [-1,1]){
  closed.add(box(.18,.16,5.08,k*5.09,.056,0,green))
  closed.add(box(10,.16,.18,0,.056,k*2.59,green))
 }
 for(const s of [-1,1]){
  box(.45,.26,5.27,s*5.33,.035,0,wood,.07)

  box(.026,.015,5.16,s*5.51,.158,0,gold)
  for(const k of [-1,1]){
   box(4.88,.26,.44,2.68*k,.035,s*2.84,wood,.06)

   box(4.76,.015,.024,2.68*k,.159,s*3.01,gold)
   box(.65,.26,.65,k*5.22,.031,s*2.72,gold,.125)
  }
  box(.59,.24,.44,0,.03,s*2.83,gold,.07)
  for(let i=-3;i<=3;i++){
   if(i)box(.076,.015,.076,i*1.25,.167,s*2.815,gold).rotation.y=.785
   if(Math.abs(i)<2)box(.076,.015,.076,s*5.325,.167,i*1.25,gold).rotation.y=.785
  }
 }
 const liner=new T.MeshBasicMaterial({color:0x090b11,side:T.DoubleSide})
 for(const p of pockets){
  const {x,y:z,radius:bore}=p
  // Recessed cup, with a raised leather lip only on the outside of the bed.
  mesh(new T.CylinderGeometry(bore+.004,bore+.004,.018,64),black,x,-.13,z,holes)
  mesh(new T.CylinderGeometry(bore-.003,bore-.003,.13,64,1,true),liner,x,-.064,z,holes)
  const sweep=x?Math.PI*1.22:Math.PI*.97
  const start=Math.atan2(x,z)-sweep/2
  mesh(new T.CylinderGeometry(bore-.003,bore-.003,.16,64,1,true,start,sweep),liner,x,.079,z,holes)
  const rim=mesh(new T.TorusGeometry(bore+.009,.021,12,64,sweep),dark,x,.152,z,holes)
  rim.rotation.order='YXZ';rim.rotation.x=-Math.PI/2;rim.rotation.y=start-Math.PI/2
 }
 const spheres=Array.from({length:16},(_,n)=>{
  const map=texture(512,256,(c,w,h)=>{
   c.fillStyle=colors[n>8?n-8:n];c.fillRect(0,0,w,h)
   if(!n)return
   c.fillStyle='#fff9e8'
   if(n>8){c.fillRect(0,0,w,78);c.fillRect(0,178,w,78)}
   for(let x of [128,384]){
    c.fillStyle='#fff9e8';c.beginPath();c.arc(x,128,43,0,7);c.fill()
    c.fillStyle='#15141a';c.textAlign='center';c.font='bold 58px Arial';c.fillText(n,x,148)
   }
  })
  const o=mesh(new T.SphereGeometry(R,32,24),mat(0xffffff,{map,roughness:.18}),0,R,0)
  if(n===1||n===3){
   const blank=mat(n===1?0xffcb19:0xeb242e,{roughness:.18})
   o.userData={blank,normal:o.material}
  }
  o.rotation.x=-.56
  return {o,s:flat(.47,.47,0,.007,0,shadow)}
 })
 const chalk=mat(0x399cc4)
 for(let j of [0,1]){
  box(.16,.135,.16,-3.34+j*.2,.238,-2.81,j?dark:chalk,.016).rotation.y=j*.4
  box(.144,.023,.144,-3.34+j*.2,.312,-2.81,chalk,.01).rotation.y=j*.4
 }
 const shaftMat=mat(0xffdb98)
 const cue=new T.Group();scene.add(cue)
 function shaft(a,b,length,x,m){
  mesh(new T.CylinderGeometry(a,b,length,24),m,x,0,0,cue).rotation.z=-Math.PI/2
 }
 shaft(.028,.055,2.3,-1.15,shaftMat);shaft(.03,.03,.065,.016,mat(0x4186a8))
 shaft(.055,.07,1.55,-3.075,dark)
 for(let x of [-2.35,-2.44,-3.7])shaft(.072,.072,.05,x,gold)
 const white=new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.85})
 const dots=Array.from({length:72},()=>mesh(new T.SphereGeometry(.018,8,6),white,0,0,0))
 const ring=mesh(new T.TorusGeometry(R,.013,8,36),white,0,0,0);ring.rotation.x=Math.PI/2
 const trail=Array.from({length:14},(_,i)=>mesh(new T.SphereGeometry(.064*(1-i/16),8,6),new T.MeshBasicMaterial({transparent:true,opacity:.64-i*.04}),0,0,0))
 let yaw=0,camera=innerWidth>900&&innerHeight>=590?2:0,audience=true,lastFelt='green',fx='plain'
 function style(e){
  shaftMat.color.set({ash:0xffdb98,jade:0x33efba,royal:0xc293ff}[e.cue])
  fx=e.fx
  if(lastFelt!==e.felt){
   const c=felt.material.map.image,ctx=c.getContext('2d')
   ctx.save();ctx.filter='hue-rotate('+({blue:53,green:0,red:190}[e.felt])+'deg)';surface(ctx,c.width,c.height);ctx.restore()
   felt.material.map.needsUpdate=true
   green.color.set({blue:0x12466b,green:0x06604f,red:0x781935}[e.felt]);lastFelt=e.felt
  }
 }
 function fit(){
  const w=innerWidth,h=innerHeight,portrait=w<=560,short=h<510
  renderer.setSize(w,h)
  const a=yaw+(portrait?Math.PI/2:0),pitch=camera===1?1.5706:camera===2 ? .455 : portrait ? .95 : .73
  const top=short?81:portrait?149:w<=810?117:140,btm=short?55:portrait?142:100
  const distance=camera===1?100:camera===2?17.8:18
  cam.position.set(distance*Math.cos(pitch)*Math.sin(a),distance*Math.sin(pitch),distance*Math.cos(pitch)*Math.cos(a))
  cam.lookAt(0,0,0);cam.aspect=w/h;cam.fov=45;cam.clearViewOffset();cam.near=camera===1?65:1;cam.far=180;cam.updateProjectionMatrix();cam.updateMatrixWorld()
  let mx=0,lo=0,hi=0
  for(let x of [-5.64,5.64])for(let y of [-.15,.22])for(let z of [-3.13,3.13]){
   const v=new T.Vector3(x,y,z).project(cam)
   mx=Math.max(mx,Math.abs(v.x));lo=Math.min(lo,v.y);hi=Math.max(hi,v.y)
  }
  const factor=Math.max(mx*1.07,(hi-lo)*h*.51/Math.max(92,h-top-btm))
  cam.fov=Math.atan(Math.tan(Math.PI/8)*factor)*360/Math.PI
  cam.setViewOffset(w,h,0,(btm-top)/2+(hi+lo)*h/(4*factor),w,h)
  cam.updateProjectionMatrix();cam.updateMatrixWorld()
  room(a,camera===2,audience)
 }
 fit();window.addEventListener('resize',fit)
 function point(e){
  const ray=new T.Raycaster();ray.setFromCamera(new T.Vector2(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2),cam)
  const {origin:o,direction:d}=ray.ray,t=(R-o.y)/d.y
  return {x:o.x+d.x*t,y:o.z+d.z*t}
 }
 const axis=new T.Vector3()
 function roll(balls,turn,dt){
  for(const b of balls){
   if(b.out)continue
   const speed=Math.hypot(b.rx,b.ry,b.spin)
   if(!speed)continue
   const index=balls.length===3&&turn&&b.n<2?1-b.n:b.n
   axis.set(b.ry,-b.spin,-b.rx).normalize()
   spheres[index].o.rotateOnWorldAxis(axis,speed*dt/R)
  }
 }
 function draw(balls,angle,visible,pull,turn=0,side=0,follow=0){
  const carom=balls.length===3
  openPockets.value=holes.visible=cushions.visible=!carom;closed.visible=carom
  for(const {o,s} of spheres)o.visible=s.visible=false
  const cb=balls[0]
  trail.forEach((p,i)=>{
   p.visible=fx!=='plain'&&!cb.out&&Math.hypot(cb.v,cb.w)>1
   if(!p.visible)return
   p.material.color.set(fx==='ice'?0x6bdfff:0xffd058)
   p.position.set(cb.x-cb.v*.011*(i+1),R,cb.y-cb.w*.011*(i+1))
   if(Math.abs(p.position.x)>X||Math.abs(p.position.z)>Y)p.visible=false
  })
  for(const b of balls){
   const {o,s}=spheres[carom&&turn&&b.n<2?1-b.n:b.n];if(o.userData.blank)o.material=carom?o.userData.blank:o.userData.normal
   s.visible=!b.out
   o.visible=!b.out||!!b.drop
   if(!o.visible)continue
   o.position.set(b.x,R-.34*(b.drop?.t||0)**2,b.y)
   s.position.set(b.x+.025,.007,b.y+.03)
  }
  cue.visible=ring.visible=visible
  const c=balls[0],x=Math.cos(angle),y=Math.sin(angle)
  const offset=.061*side
  cue.position.set(c.x-x*pull-y*offset,R+.061*follow,c.y-y*pull+x*offset)
  cue.rotation.y=-angle;cue.rotation.z=-.087
  let l=10
  if(visible){
   l=Math.min((X-R-Math.sign(x)*c.x)/Math.abs(x),(Y-R-Math.sign(y)*c.y)/Math.abs(y))
   for(const b of balls.slice(1)){
    if(b.out)continue
    const dx=b.x-c.x,dy=b.y-c.y,t=dx*x+dy*y,h=dx*y-dy*x
    if(t>0&&Math.abs(h)<2*R)l=Math.min(l,t-Math.sqrt(4*R*R-h*h))
   }
   ring.position.set(c.x+l*x,R,c.y+l*y)
  }
  dots.forEach((o,i)=>{let t=.2+i*.14;o.visible=visible&&t<l-R;o.position.set(c.x+t*x,R,c.y+t*y)})
  renderer.render(scene,cam)
 }
 return {draw,roll,point,style,rotate(n){yaw+=n*Math.PI/8;fit()},toggle(){camera=[2,0,1][camera];fit();return camera},crowd(){audience=!audience;fit();return audience}}
}
