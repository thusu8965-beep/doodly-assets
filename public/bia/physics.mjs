// WPA 9 ft pool table. One world unit = 10 inches. Mouths are measured
// between nose tips, not across the circular cutout in the slate.
export const X=5,Y=2.5,R=.1125,foot=X/2
export const cornerMouth=.45,sideMouth=.50,cornerSetback=cornerMouth/Math.SQRT2
export const cornerShelf=.13,sideShelf=.018
const depth=.19
const bevel=depth/Math.tan(38*Math.PI/180),flare=depth*Math.tan(14*Math.PI/180)
export const rails=[]
for(const s of [-1,1]){
 const end=Y-cornerSetback
 rails.push([[s*X,-end],[s*X,end],[s*(X+depth),end+bevel],[s*(X+depth),-end-bevel]])
 for(const k of [-1,1]){
  const a=sideMouth/2,b=X-cornerSetback
  rails.push([[k*a,s*Y],[k*b,s*Y],[k*(b+bevel),s*(Y+depth)],[k*(a-flare),s*(Y+depth)]])
 }
}
export const pockets=[-1,0,1].flatMap(u=>[-1,1].map(v=>{
 const radius=u ? .195 : .205
 const offset=u?(cornerShelf+radius-cornerMouth/2)/Math.SQRT2:sideShelf+radius
 return {x:u*(X+offset),y:v*(Y+offset),radius}
}))
const segments=rails.flatMap(([a,b,c,d])=>[[a,b],[b,c],[a,d]]).map(([[x,y],[u,v]])=>{
 const dx=u-x,dy=v-y
 return {x,y,dx,dy,inv:1/(dx*dx+dy*dy)}
})
export const group=n=>n===8||!n?0:n<8?1:2
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
export function rack(mode='8'){
 const balls=[{n:0,x:-2.5,y:0}]
 if(mode==='carom')return [[0,-2.5,0],[1,-2.5,1.1],[3,2.5,0]].map(([n,x,y])=>({n,x,y,v:0,w:0,out:false}))
 const order=mode==='9'?[1,2,3,4,9,5,6,7,8]:mode==='10'?[1,2,3,4,10,5,6,7,8,9]:[1,10,3,6,8,14,11,2,13,4,7,12,5,9,15]
 for(let i=0;order.length;i++){
  const width=mode==='9'&&i>2?5-i:i+1
  for(let j=0;j<width;j++)balls.push({n:order.shift(),x:foot+i*R*Math.sqrt(3)*1.0001,y:(j-(width-1)/2)*R*2.0002})
 }
 return balls.map(b=>({...b,v:0,w:0,out:false}))
}
// Distances in table units (diameter 0.225), time in seconds.
// rx/ry are the velocity of pure rolling R*omega projected on the cloth.
// spin is the signed tangential speed about the vertical axis.
export const DT=1/240
const SLIDE=7.65,ROLL=.70,SPIN_LOSS=1.25
const clamp=(v,k)=>Math.min(k,Math.max(-k,v))
const quiet=()=>{}
export function launch(b,angle,power,side,follow){
 const p=power/100
 const speed=(11*p+9*p*p)*(1-.095*(side*side+follow*follow))
 b.v=Math.cos(angle)*speed;b.w=Math.sin(angle)*speed
 b.rx=1.29*follow*b.v;b.ry=1.29*follow*b.w
 b.spin=-1.29*side*speed
}
function cloth(b,h){
 const dx=b.v-b.rx,dy=b.w-b.ry,slip=Math.hypot(dx,dy)
 // I=2mR²/5. Friction changes surface speed 2.5x faster than centre speed.
 if(slip>1e-8){
  const duration=Math.min(h,slip/(3.5*SLIDE))
  const dv=SLIDE*duration/slip
  b.v-=dx*dv;b.w-=dy*dv
  b.rx+=2.5*dx*dv;b.ry+=2.5*dy*dv
  h-=duration
 }
 if(h>0){
  const speed=Math.hypot(b.v,b.w)
  const k=speed?Math.max(0,1-h*(ROLL/speed+.026)):0
  b.rx=b.v*=k;b.ry=b.w*=k
 }
}
function cushion(b,nx,ny,depth,s,sound){
 b.x-=nx*depth;b.y-=ny*depth
 const vn=b.v*nx+b.w*ny
 if(vn<=0)return
 const e=.88-.085*Math.min(1,vn/12)
 const j=(1+e)*vn
 const drag=clamp((-b.v*ny+b.w*nx+b.spin)/3.5,.15*j)
 b.v+=-j*nx+drag*ny;b.w+=-j*ny-drag*nx;b.spin-=2.5*drag
 // Contact is slightly above the equator.
 b.rx-=.24*j*nx;b.ry-=.24*j*ny
 if(s.first)s.rail=true
 if(vn>.10)sound('rail',vn)
}
function boundaries(b,s,sound){
 const ax=Math.abs(b.x),ay=Math.abs(b.y)
 if(s.mode==='carom'){
  if(ax>X-R)cushion(b,Math.sign(b.x),0,ax-X+R,s,sound)
  if(ay>Y-R)cushion(b,0,Math.sign(b.y),ay-Y+R,s,sound)
  return
 }
 // The cloth continues beyond each mouth. Contact with a facing can
 // send the ball back onto the bed before its centre crosses the shelf.
 if(ax<X-R&&ay<Y-R&&!(ax>X-.25&&ay>Y-.25))return
 const hole=(ax<X/2?2:b.x>0?4:0)+(b.y>0?1:0)
 const p=pockets[hole]
 for(const edge of segments){
  const {x,y,dx,dy,inv}=edge
  const t=Math.min(1,Math.max(0,((b.x-x)*dx+(b.y-y)*dy)*inv))
  const ux=x+t*dx-b.x,uy=y+t*dy-b.y,d2=ux*ux+uy*uy
  if(d2>=R*R||d2<1e-16)continue
  const d=Math.sqrt(d2)
  cushion(b,ux/d,uy/d,R-d,s,sound)
 }
 if((b.x-p.x)**2+(b.y-p.y)**2>p.radius*p.radius)return
 if(b.n===10)s.hole=hole
 b.drop={x:b.x,y:b.y,px:p.x,py:p.y,t:0}
 b.v=b.w=b.rx=b.ry=b.spin=0;b.out=true
 s.pots.push(b.n);sound('pot',1)
}
function pair(a,b,i,s,sound){
 let dx=b.x-a.x,dy=b.y-a.y
 if(Math.abs(dx)>=2*R||Math.abs(dy)>=2*R)return
 const d2=dx*dx+dy*dy
 if(d2>=4*R*R||d2<1e-16)return
 const vx=a.v-b.v,vy=a.w-b.w
 // Recover the line of centres at first contact, including thin cuts.
 const v2=vx*vx+vy*vy,proj=vx*dx+vy*dy
 if(proj>0&&v2>1e-9){
  const back=Math.min(DT,(4*R*R-d2)/(proj+Math.sqrt(proj*proj+v2*(4*R*R-d2))))
  dx+=vx*back;dy+=vy*back
 }
 const d=Math.hypot(dx,dy),nx=dx/d,ny=dy/d
 const overlap=Math.max(0,2*R-((b.x-a.x)*nx+(b.y-a.y)*ny))*.5
 a.x-=nx*overlap;a.y-=ny*overlap;b.x+=nx*overlap;b.y+=ny*overlap
 const vn=vx*nx+vy*ny
 if(vn<=1e-8)return
 if(!i){s.contacts?.add(b.n);if(!s.first)s.first=b.n}
 const normal=vn*(.984-.012*Math.min(1,vn/15))
 const slip=-vx*ny+vy*nx+a.spin+b.spin
 const friction=clamp(slip/7,normal*(.018+.035/(1+Math.abs(slip))))
 const jx=normal*nx-friction*ny,jy=normal*ny+friction*nx
 a.v-=jx;a.w-=jy;b.v+=jx;b.w+=jy
 a.spin-=2.5*friction;b.spin-=2.5*friction
 sound('hit',normal)
}
export function step(balls,s,sound=quiet){
 let max=0
 for(const b of balls){
  if(b.drop){
   const f=Math.min(1,b.drop.t+=DT/.185)
   b.x=b.drop.x+(b.drop.px-b.drop.x)*f
   b.y=b.drop.y+(b.drop.py-b.drop.y)*f
   if(f===1)delete b.drop
  }
  if(b.out)continue
  b.rx??=0;b.ry??=0;b.spin??=0
  b.spin-=clamp(b.spin,SPIN_LOSS*DT)
  max=Math.max(max,Math.abs(b.v),Math.abs(b.w))
 }
 const count=Math.max(1,Math.ceil(max*DT/.023)),h=DT/count
 for(let k=0;k<count;k++){
  for(const b of balls){
   if(b.out)continue
   b.x+=b.v*h;b.y+=b.w*h
   cloth(b,h)
   boundaries(b,s,sound)
  }
  for(let i=0;i<balls.length;i++){
   const a=balls[i];if(a.out)continue
   for(let j=i+1;j<balls.length;j++){
    const b=balls[j];if(!b.out)pair(a,b,i,s,sound)
   }
  }
 }
 const moving=balls.some(b=>b.drop||(!b.out&&(b.v||b.w||b.rx||b.ry)))
 if(!moving)for(const b of balls)b.spin=0
 return moving
}
export function targets(balls,g){
 const choices=balls.filter(b=>!b.out&&group(b.n)&&(!g||group(b.n)===g))
 return choices.length?choices:balls.filter(b=>b.n===8&&!b.out)
}
export function resolve(s,g){
 const foul=s.pots.includes(0)?'Bi trắng xuống lỗ':!s.legal.includes(s.first)?'Chạm sai bi hoặc trượt':!s.rail&&!s.pots.length?'Chưa có bi chạm băng':''
 if(s.pots.includes(8))return {win:!foul&&s.legal.includes(8),foul}
 const next=g||(!foul&&group(s.pots.find(group)))||0
 return {foul,next,again:!foul&&s.pots.some(n=>group(n)===next)}
}
export function free(balls,x,y){
 return Math.abs(x)<=X-R&&Math.abs(y)<=Y-R&&!pockets.some(p=>dist(p,{x,y})<.3)&&balls.slice(1).every(b=>b.out||dist(b,{x,y})>2*R)
}
export function plan(balls,g,options=targets(balls,g)){
 const c=balls[0]
 function clear(a,b,n){
  const dx=b.x-a.x,dy=b.y-a.y
  return balls.every(o=>{
   if(!o.n||o.out||o.n===n)return true
   const t=Math.max(0,Math.min(1,((o.x-a.x)*dx+(o.y-a.y)*dy)/(dx*dx+dy*dy)))
   return dist(o,{x:a.x+t*dx,y:a.y+t*dy})>2*R
  })
 }
 let best=-Infinity,aim
 for(const b of options)for(const p of pockets){
  const d=dist(b,p),x=(p.x-b.x)/d,y=(p.y-b.y)/d
  const a={x:b.x-2*R*x,y:b.y-2*R*y},l=dist(c,a)
  const cosine=((a.x-c.x)*x+(a.y-c.y)*y)/l
  const score=cosine*6-l*.3-d*.4+(clear(c,a,b.n)?10:0)+(clear(b,p,b.n)?4:0)
  if(score>best){best=score;aim={angle:Math.atan2(a.y-c.y,a.x-c.x),power:Math.min(88,24+4.2*(l+d)+8*(1-cosine)),call:pockets.indexOf(p)}}
 }
 return aim
}
