import {engine} from './engine.mjs'
export function create(world,saved,emit,random){
 let changed=true,previous='',game
 const anim={},fx=[]
 game=engine(world,()=>changed=true,(i,x,stop)=>{if(x)fx.push([i,x.audio,x.volume,x.pitch,stop,x.loop])},saved,undefined,random)
 const {N,events,active}=game
 const has=(i,t)=>events.has(i+'/'+t)
 const selectable=i=>N[i].button||N[i].slider||['OnPointerClick','OnDrag','OnPointerDown','OnButtonClick','OnPointerUp'].some(t=>has(i,t))
 const ids=new Set(Object.keys(N).map(Number).filter(selectable))
 function isUnder(i,p){for(;i;i=N[i].parent)if(i===p)return true;return false}
 const round=x=>Math.round(x*100)/100
 function frame(force=false){
  if(!force&&!changed&&!fx.length&&(!active.has(3377)||Math.floor(game.time*12)===anim.clock))return
  anim.clock=Math.floor(game.time*12)
  changed=false
  const shapes=[]
  const blocked=active.has(263)||active.has(3625)||active.has(2120)
  const allowed=new Set()
  function draw(i,x,y,sx,sy,rotation,hit){
   const a=N[i];if(!a.on||i===3574)return
   let {px,py,w,h,color}=a
   let X=a.x,Y=a.y,[S,T]=a.scale,A=color?.[3]??0
   let m=anim[i],t=a.tween
   if(t&&(!m||m.t!==t)){
    m=anim[i]={t,old:m?.value??(t.type==='DOFade'?1-A:t.type==='DOScale'?1:Y)}
   }
   if(m&&m.t){
    const f=Math.min(1,(game.time-t.at)/Math.max(.001,t.duration||.001))
    if(f<1){
     changed=true
     const mix=v=>m.old+(v-m.old)*f*(2-f)
     if(t.type==='DOFade')A=m.value=mix(A)
     else if(t.type==='DOScale')S=T=m.value=mix(S)
     else Y=m.value=mix(Y)
    }else m.value=t.type==='DOFade'?A:t.type==='DOScale'?S:Y
   }
   const c=Math.cos(rotation),s=Math.sin(rotation)
   x+=X*sx*c-Y*sy*s;y+=X*sx*s+Y*sy*c;sx*=S;sy*=T;rotation+=a.angle*Math.PI/180
   if(ids.has(i))hit=i
   if(a.img!==undefined&&w&&h&&sx&&sy){
    const rw=w*sx,rh=h*sy,dx=(.5-px)*rw,dy=(.5-py)*rh
    const panel=active.has(1548)&&!isUnder(i,1548)
    const target=blocked||panel||(isUnder(i,408)&&(!active.has(737)||N[1855].color[3]>.08))||(active.has(2448)&&isUnder(i,408))?0:a.ray&&hit?hit:0

    if(target)allowed.add(target)
    if(A>.002||target||a.ray&&a.n.startsWith('NoTuch')){
     if(i===3377)A=.3+.26*Math.sin(game.time*.8)
     const alpha=Math.round(Math.max(0,Math.min(1,A))*255)
     shapes.push([i,a.img,round(x+dx*Math.cos(rotation)-dy*Math.sin(rotation)),round(y+dx*Math.sin(rotation)+dy*Math.cos(rotation)),round(rw),round(rh),round(rotation*100)/100,alpha,target,!!a.alpha,has(target,'OnDrag'),...color.slice(0,3).map(round)])
    }
   }
   for(const j of a.kids)draw(j,x,y,sx,sy,rotation,hit)
  }
  draw(485,0,0,1,1,0,0)
  accessible=allowed
  const key=JSON.stringify(shapes)+blocked
  if(force||key!==previous||fx.length){
   previous=key
   emit({blocked,shapes,fx:fx.splice(0),saved:game.saved,pass:N[737].vars.InputPass,finished:game.saved.EndRoom,keys:N[737].on,score:game.saved.Flowers||0})
  }
  return shapes
 }
 let owner=null,accessible=new Set()
 function action(who,{i,event,x,y}){
  if(!ids.has(i)||!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>500||Math.abs(y)>300)return
  const fire=e=>game.input(i,e,x,y)
  if(event==='down'&&active.has(i)&&accessible.has(i)){
   if(owner&&owner.id!==who&&owner.until>Date.now())return
   owner={id:who,i,until:Date.now()+3500}
   fire('OnPointerDown')
  }else if(event==='drag'&&owner?.id===who&&owner.i===i){
   owner.until=Date.now()+3500;fire('OnDrag')
  }else if((event==='up'||event==='cancel')&&owner?.id===who&&owner.i===i){
   owner=null;fire('OnPointerUp')
   if(event==='up'){fire('OnPointerClick');fire('OnButtonClick')}
  }else if(event==='over'||event==='out')fire(event==='over'?'OnPointerEnter':'OnPointerExit')
  frame()
 }
 function tick(dt){
  if(owner&&owner.until<Date.now()){game.input(owner.i,'OnPointerUp');owner=null}
  game.tick(dt);frame()
 }
 return {game,frame,tick,action}
}
