// Interpreter for the declarative event and state graphs in the supplied scene.
// No Unity binaries or dynamically evaluated code run on the client.
export function engine(world,render,play,initial={},trace=()=>{},random=Math.random){
const {G,macros,scene}=world,N=structuredClone(world.nodes)
const saved=Object.assign(structuredClone(world.saved),initial),active=new Set(), machines=new Map(), starts=new Set()
let mouse={x:0,y:0},held=false,time=0,delay=[],step=1/60,budget=0,dead=false
const dirty=new Set(),changed=(id)=>dirty.add(+id)
const visible=i=>!!N[i]?.on&&(!N[i].parent||visible(N[i].parent))
function layout(id,parent){
 const x=N[id], p=parent||{w:0,h:0,px:.5,py:.5}
 let [ax,ay,w,h,l,b,r,t,px,py]=x.rect||[0,0,0,0,.5,.5,.5,.5,.5,.5]
 if(id==1891||id==2901)parent=null
 w+=(r-l)*p.w;h+=(t-b)*p.h
 Object.assign(x,{x:ax+(l+(r-l)*px-p.px)*p.w,y:ay+(b+(t-b)*py-p.py)*p.h,w,h,px,py,id:+id})
 for(const j of x.kids)layout(j,x)
}
for(const [id,x] of Object.entries(N))if(!x.parent)layout(+id)
function pos(i){
 let x=0,y=0,sx=1,sy=1
 for(let a=N[i];a;a=N[a.parent]){
  x=x*a.scale[0]+a.x;y=y*a.scale[1]+a.y;sx*=a.scale[0];sy*=a.scale[1]
 }
 return {x,y,sx,sy}
}
function schedule(f,sec=0,owner){
 delay.push({at:time+Math.max(step*.5,Number(sec)||0),f,owner})
}
function flush(){
 if(dirty.size){const ids=[...dirty];dirty.clear();render(ids,N,saved)}
}
function activate(id,on){
 const x=N[id];if(!x||!!x.on===!!on)return
 trace('set',id,x.n,on)
 x.on=!!on;changed(id)
 if(!x.parent||active.has(x.parent))toggle(id,on)
}
function toggle(id,on){
 if(!N[id]||active.has(id)===!!on)return
 const a=N[id]
 if(on){
  active.add(id)
  for(const m of machines.get(id)||[])if(m.g.states)m.in=new Set(m.g.states.filter(s=>s[1]).map(s=>s[0]))
  for(const j of a.kids)if(N[j].on)toggle(j,true)
  if(!active.has(id))return
  fire(id,'OnEnable')
  fire(id,'OnEnterState')
  if(!starts.has(id)){starts.add(id);schedule(()=>fire(id,'Start'),0,id)}
 }else{
  active.delete(id)
  for(const j of a.kids)if(active.has(j))toggle(j,false)
  fire(id,'OnDisable')
  delay=delay.filter(q=>q.owner!==id)
 }
}
function attach(g,id,m,s,d){
 if(!g)return
 const f={id,m,s,d,g,list:[],vars:{...g.vars},memory:{}}
 for(const [k,u] of Object.entries(g.nodes))if(u.c?.trigger){
  f.list.push([k,u])
  const target=u.d.target??id
  const key=target+'/'+u.t+(u.t==='CustomEvent'?'/'+u.d.name:'')
  if(!events.has(key))events.set(key,[])
  events.get(key).push([f,k])
 }
 for(const j of g.mac)attach(macros[j],id,m,s,d)
}
const events=new Map()
for(const a of Object.values(N)){
 let ms=[]
 for(const k of a.scripts){
  const g=G[k],m={g,id:a.id,k,in:new Set()};ms.push(m)
  if(g.states){
   for(const [s,,_,h] of g.states)attach(h,a.id,m,s)
   for(const [s,d,h] of g.trans)attach(h,a.id,m,s,d)
  }else attach(g,a.id,m)
 }
 if(ms.length)machines.set(a.id,ms)
}
function fire(target,type,payload,only){
 const list=events.get(target+'/'+type+(type==='CustomEvent'?'/'+payload:''))||[]
 const pending=list.filter(([f])=>(!only||only(f))&&(!f.s||f.m.in.has(f.s))&&(active.has(f.id)||type==='OnDisable'))
 if(type==='CustomEvent')trace(type,target,payload,pending.length)
 for(const [f,k] of pending)run(f,f.g.nodes[k].c.trigger,{[k]:payload})
}
function transition(f){
 let m=f.m
 if(!m.in.has(f.s))return
 trace('transition',m.k,f.s,f.d)
 for(const [s,,any] of m.g.states)if(!any&&(s===f.s||m.g.states.some(t=>t[0]===f.s&&t[2])))m.in.delete(s)
 m.in.add(f.d)
 fire(f.id,'OnEnterState',null,o=>o.m===m&&o.s===f.d)
}
function combine(a,b,fn){
 if(typeof a!=='object'||a===null)return fn(a,b)
 const ret={}
 for(const k of ['x','y','z'])if(k in a)ret[k]=fn(a[k],b?.[k]??b)
 return ret
}
function run(f,link,cache){
 const {g,id,m}=f
 function input(u,key){
  const e=u.v?.[key];return e?read(e[0],e[1]):u.d[key]
 }
 function read(k,port){
  if(port==='currentItem'||port==='currentIndex')return cache[k]?.[port]
  if(port==='targetOutput')return input(g.nodes[k],'target')??id
  if(Object.hasOwn(cache,k))return cache[k]
  return perform(k,g.nodes[k],false)
 }
 function perform(k,u,control){
  if(++budget>48000)throw Error('Event limit '+m.k)
  const v=n=>input(u,n),obj=v('target')??id,x=N[obj],a=()=>v('a'),b=()=>v('b')
  switch(u.t){
   case 'Literal':return u.l
   case 'This':return id
   case 'GetVariable':case 'SetVariable':{
    let vars=u.k==='Saved'?saved:u.k==='Scene'?N[scene].vars:u.k==='Graph'?f.vars:N[v('object')??id]?.vars
    if(!vars)return null
    if(control){vars[v('name')]=v('input');trace('var',v('name'),vars[v('name')]);if(u.k==='Saved')changed(id)}
    return vars[v('name')]
   }
   case 'GetMember':switch(u.m){
    case 'activeSelf':return !!x?.on
    case 'activeInHierarchy':return active.has(obj)
    case 'mousePosition':return mouse
    case 'deltaTime':return step
    case 'position':return pos(obj)
    case 'sprite':return -x?.img
    case 'isPlaying':return x?.playing>time
    case 'bounds':{if(obj===2364||obj===2944)return {min:{x:-437,y:-222},max:{x:obj===2364?173:437,y:222}};const p=pos(obj);return {min:{x:p.x-x.w*p.sx/2,y:p.y-x.h*p.sy/2},max:{x:p.x+x.w*p.sx/2,y:p.y+x.h*p.sy/2}}}
    case 'currentResolution':return {width:960,height:540}
    case 'Length':return obj?.length||0
    case 'fullScreen':return false
    default:return (typeof obj==='object'?obj?.[u.m]:x?.[u.m])??0
   }
   case 'SetMember':{
    const val=v('input');if(!x||val==null)return val
    switch(u.m){
     case 'localScale':x.scale=[val.x,val.y];break
     case 'color':x.color=[val.r,val.g,val.b,val.a];break
     case 'localPosition':x.x=val.x;x.y=val.y;break
     case 'position':{const p=pos(x.parent);x.x=(val.x-p.x)/p.sx;x.y=(val.y-p.y)/p.sy;break}
     case 'pivot':x.px=val.x;x.py=val.y;break
     case 'localRotation':x.angle=val.angle??val.z;break
     case 'sprite':x.img=Math.abs(val);break
     default:x[u.m]=val
    }
    changed(obj);return val
   }
   case 'Equal':return a()===b()
   case 'GreaterOrEqual':return a()>=b()
   case 'LessOrEqual':return a()<=b()
   case 'And':return a()&&b()
   case 'Or':return a()||b()
   case 'ScalarMultiply':return a()*b()
   case 'Vector2Sum':case 'GenericSum':case 'ScalarSum':return combine(v('0'),v('1'),(i,j)=>i+j)
   case 'ScalarSubtract':case 'GenericSubtract':case 'Vector3Subtract':return combine(v('minuend'),v('subtrahend'),(i,j)=>i-j)
   case 'Vector2Maximum':return combine(v("0"),v("1"),Math.max)
   case 'Vector2Minimum':return combine(v("0"),v("1"),Math.min)
   case 'ListContainsItem':return v('list')?.includes(v('item'))
   case 'AddListItem':return v('listInput')?.push(v('item'))
   case 'ClearList':{let l=v('listInput')||v('list');if(l)l.length=0;return l}
   case 'ScalarMoveTowards':return v('current')+Math.sign(v('target')-v('current'))*Math.min(v('maxDelta'),Math.abs(v('target')-v('current')))
   case 'TriggerCustomEvent':return fire(obj,'CustomEvent',v('name'))
   case 'TriggerStateTransition':return transition(f)
   case 'SaveVariables':changed(id);return
   case 'InvokeMember':{
    const args=u.a.map(n=>v('%'+n)),[A,B,C]=args
    switch(u.m){
     case 'SetActive':return activate(obj,A)
     case 'Play':if(x?.audio){x.playing=time+1;play(obj,x)}return
     case 'Stop':if(x){x.playing=0;play(obj,x,true)}return
     case 'Range':return A+random()*(B-A)
     case 'Rotate':if(x){x.angle+=C||0;changed(obj)}return
     case '.ctor':if(u.a[0]==='r')return {r:A,g:B,b:C,a:args[3]};return {x:A,y:B,z:C||0}
     case 'Euler':return {angle:C??A?.z??0}
     case 'GetMouseButton':return held
     case 'ScreenToWorldPoint':return mouse
     case 'FindGameObjectsWithTag':return Array.from(active).filter(i=>N[i].tag===20000+['','Yuudoutou','Yuudoutou2','Yuudoutou3','Yuudoutou4','Yuudoutoulast'].indexOf(A))
     case 'DOFade':case 'DOScale':case 'DOLocalMoveY':case 'DOAnchorPosY':
      if(!x)return
      x.tween={type:u.m,end:A,duration:B,at:time};changed(obj)
      if(u.m==='DOFade'&&x.color)x.color[3]=A
      else if(u.m==='DOScale')x.scale=[A.x??A,A.y??A]
      else x.y=A
      return obj
     case 'SetTrigger':if(x){x.flash=time;changed(obj)}return
     case 'Distance':return Math.hypot(A.x-B.x,A.y-B.y)
     case 'Log10':return Math.log10(A)
     case 'Concat':return args.join('')
     case 'Format':return A.replace(/\{(\d+).*?\}/g,(_,i)=>args[+i+1])
     case 'ToString':return String(obj)
     case 'Substring':return String(obj).slice(A,B===undefined?undefined:A+B)
     case 'LoadScene':play('restart');return
     default:return obj
    }
   }
  }
 }
 while(link&&!dead){
  const [k,port]=link,u=g.nodes[k],v=n=>input(u,n)
  let next='exit'
  if(++budget>48000)throw Error('Flow limit '+m.k)
  switch(u.t){
   case 'If':next=v('condition')?'ifTrue':'ifFalse';break
   case 'NullCheck':next=v('input')==null?'ifNull':'ifNotNull';break
   case 'Once':if(f.memory[k])return;f.memory[k]=1;next='once';break
   case 'Cooldown':if(f.memory[k]>time)return;f.memory[k]=time+v('duration');next='exitReady';break
   case 'WaitForNextFrameUnit':case 'WaitForSecondsUnit':
    return schedule(()=>run(f,u.c?.exit,cache),v('seconds'),id)
   case 'WaitUntilUnit':if(!v('condition'))return schedule(()=>run(f,[k,port],cache),0,id);break
   case 'While':for(let i=0;i<256&&v('condition');i++)run(f,u.c?.body,cache);break
   case 'ForEach':case 'For':{
    const list=v('collection')
    for(let i=v('firstIndex')??0;i<(list?.length??v('lastIndex'))&&i<4096;i+=v('step')||1){
     cache[k]={currentItem:list?.[i],currentIndex:i}
     run(f,u.c?.body,cache)
    }
    break
   }
   default:cache[k]=perform(k,u,true);if(port==='assign')next='assigned'
  }
  link=u.c?.[next]
 }
}
const updates=[...events.keys()].filter(k=>k.endsWith('/Update')).map(k=>parseInt(k))
function tick(dt=1/60){
 budget=0;step=Math.max(.001,Math.min(.1,dt));time+=step
 const due=delay.filter(q=>q.at<=time);delay=delay.filter(q=>q.at>time)
 for(const q of due)if(!q.owner||active.has(q.owner))q.f()
 for(const i of updates)if(active.has(i))fire(i,'Update')
 flush()
}
function input(i,e,x,y){
 budget=0
 if(x!=null)mouse={x,y,z:0}
 if(e==='OnPointerDown')held=true
 if(e==='OnPointerUp')held=false
 if(active.has(i))fire(i,e)
 flush()
}
for(const x of Object.values(N))if(!x.parent&&x.on)toggle(x.id,true)
return {N,active,events,machines,activate,input,tick,saved,pos,get time(){return time},stop(){dead=true}}
}
