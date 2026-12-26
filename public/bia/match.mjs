import {foot,launch,rack,targets,resolve,step,free,dist,plan,R} from './physics.mjs'
export const modes={'8':'8 bóng','9':'9 bóng','10':'10 bóng',carom:'Carom'}
export function create(mode='8',size=2){
 if(!Object.hasOwn(modes,mode)||![2,4].includes(size))throw Error('Sai thể thức')
 return {mode,size,balls:rack(mode),groups:[0,0],points:[0,0],turn:0,order:[0,1],seq:0,place:false,winner:null,note:'Khai cuộc'}
}
export const seat=g=>g.order[g.turn]
export function legal(g){
 const live=g.balls.slice(1).filter(b=>!b.out)
 if(g.mode==='carom')return live
 if(g.mode==='8')return targets(g.balls,g.groups[g.turn])
 return live.sort((a,b)=>a.n-b.n).slice(0,1)
}
export function auto(g){
 if(g.mode!=='carom')return plan(g.balls,g.groups[g.turn],legal(g))
 const [c,a,b]=g.balls
 const base=Math.atan2(b.y-c.y,b.x-c.x)
 for(const k of [.45,-.45,.88,-.88,0,.65,-.65,.25,-.25]){
  for(const ball of [a,b]){
   const angle=Math.atan2(ball.y-c.y,ball.x-c.x)+Math.asin(k*2*R/Math.max(2*R,dist(c,ball)))
   const option={angle,power:72}
   const next=simulate(g,option).g
   if(next.points[g.turn]>g.points[g.turn])return option
  }
 }
 return {angle:base+.09,power:75}
}
function spot(balls,n){
 const b=balls.find(o=>o.n===n)
 for(let i=0;i<40;i++){
  const x=foot-(i%28)*.248,y=i<28?0:.31
  if(balls.every(o=>o===b||o.out||dist(o,{x,y})>2*R)){
   Object.assign(b,{x,y,out:false});return
  }
 }
}
export function begin(g,a){
 if(g.winner!==null||!a)throw Error('Ván đã kết thúc')
 const {angle,power,side=0,follow=0,call=0}=a
 if(![angle,power,side,follow].every(Number.isFinite)||Math.abs(angle)>1e4||power<4||power>100||Math.hypot(side,follow)>1.001||!Number.isInteger(call)||call<0||call>5)throw Error('Cú đánh không hợp lệ')
 const c=g.balls[0]
 if(g.place){
  if(!Number.isFinite(a.x)||!Number.isFinite(a.y)||!free(g.balls,a.x,a.y))throw Error('Hãy đặt lại bi trắng')
  c.x=a.x;c.y=a.y
 }
 launch(c,angle,power,side,follow)
 return {mode:g.mode,side,follow,call,legal:legal(g).map(o=>o.n),first:0,contacts:new Set(),pots:[],rail:false}
}
export function settle(g,s){
 let again=false,foul='',win
 const t=g.turn
 if(g.mode==='carom'){
  again=s.contacts.size===2
  if(again&&++g.points[t]>=5)win=true
 }else if(g.mode==='8'){
  const result=resolve(s,g.groups[t])
  ;({again,foul,win}=result)
  if(result.next){g.groups[t]=result.next;g.groups[1-t]=3-result.next}
 }else{
  const final=Number(g.mode)
  foul=s.pots.includes(0)?'Rơi bi trắng':s.first!==s.legal[0]?'Chạm sai bi':!s.rail&&!s.pots.length?'Thiếu chạm băng':''
  again=!foul&&s.pots.length>0
  if(s.pots.includes(final)){
   if(!foul&&(final===9||(s.legal[0]===10&&s.hole===s.call)))win=true
   else {spot(g.balls,final);again=false}
  }
 }
 g.seq++
 if(win!==undefined){g.winner=win?t:1-t;g.note=win?'Thắng ván':'Lỗi bi số 8';return g}
 if(g.size===4)g.order[t]=(g.order[t]+2)%4
 if(!again){
  g.turn=1-t
  if(g.mode==='carom'){
   const [a,b]=g.balls
   ;[a.x,b.x]=[b.x,a.x];[a.y,b.y]=[b.y,a.y]
  }
 }
 g.place=!!foul
 if(foul)spot(g.balls,0)
 g.note=foul||(again?'Đánh tiếp':'Đổi lượt')
 return g
}
export function simulate(state,action){
 const g=structuredClone(state),s=begin(g,action)
 let ticks=0
 while(step(g.balls,s))if(++ticks>4800)throw Error('Cú đánh quá dài')
 return {g:settle(g,s),ticks}
}
export const catalog=[
 ['cue','ash','Tần bì',0,'#ffdb98'],['cue','jade','Ngọc bích',120,'#33efba'],['cue','royal','Hoàng gia',240,'#c293ff'],
 ['felt','green','Lục bảo',0,'#15967b'],['felt','blue','Đại dương',150,'#269ee9'],['felt','red','Bordeaux',200,'#ca3e58'],
 ['fx','plain','Nguyên bản',0,'#888'],['fx','gold','Sao băng',90,'#ffd058'],['fx','ice','Băng lam',130,'#6bdfff']
]
