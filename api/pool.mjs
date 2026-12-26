import {create,simulate,seat} from '../public/bia/match.mjs'
const url='https://rvwbzoskijbjzibrxucr.supabase.co/rest/v1/rpc/pool_club_v2'
const apikey='sb_publishable_ESJMPRwgeslty0a_-GIA6w_QsxGhwey'
export default async function pool(req,res){
 res.setHeader('Cache-Control','no-store')
 if(req.method!=='POST')return res.status(405).end()
 const received=Date.now()
 const engine=process.env.DOODLY_POOL_ENGINE
 if(!engine)return res.status(503).json({error:'Máy chủ bi-a chưa sẵn sàng'})
 try{
  const {op,mode,size,code,action,rev}=req.body||{}
  const token=req.headers['x-pool']
  if(typeof token!=='string'||!/^[0-9a-f]{48}$/.test(token))throw Error('Sai phiên')
  const headers={apikey,'Content-Type':'application/json'}
  if(req.headers.authorization)headers.Authorization=req.headers.authorization
  async function rpc(fields){
   const r=await fetch(url,{method:'POST',headers,cache:'no-store',body:JSON.stringify({a:{...fields,token}}),signal:AbortSignal.timeout(7500)})
   const data=await r.json()
   if(!r.ok)throw Error(data.code==='P0001'?data.message:'Không thể đồng bộ phòng')
   return data
  }
  let result
  if(op==='create'&&typeof mode==='string'){
   result=await rpc({op,engine,g:create(mode,size)})
  }else if(['shot','again'].includes(op)&&typeof code==='string'&&/^\d{6}$/.test(code)){
   const state=await rpc({op:'state',code,after:-1})
   const g=state.g
   if(op==='again'){
    if(state.me!==0||g.winner===null)throw Error('Chỉ chủ phòng được mở ván tiếp')
    result=await rpc({op,engine,code,rev:state.rev,g:create(g.mode,g.size)})
   }else{
    if(state.rev!==rev||state.players.length!==g.size||state.me!==seat(g))throw Error('Chưa đến lượt bạn')
    const {angle,power,side,follow,x,y,call}=action||{}
    const input={angle,power,side,follow,call,...(g.place?{x,y}:{})}
    const outcome=simulate(g,input)
    result=await rpc({op,engine,code,rev,started:received,g:outcome.g,action:input,duration:260+Math.floor(outcome.ticks*1000/240)})
   }
  }else throw Error('Thao tác không hợp lệ')
  return res.status(200).json(result)
 }catch(e){
  const message=/^[A-ZÀ-Ỹ][^\n]{0,95}$/u.test(e.message)&&!e.message.includes('fetch')?e.message:'Không thể kết nối máy chủ'
  return res.status(400).json({error:message})
 }
}
