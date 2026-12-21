import fs from 'node:fs'
import {engine} from '../public/her-trees/engine.mjs'
const world=JSON.parse(fs.readFileSync('public/her-trees/world.json')),N=world.nodes
const keys=[2844,3499,3047,3461,1819,3017,462,1039,732]
const routes={}
for(const x of Object.values(N))for(const k of x.scripts){
 const units=world.G[k].nodes
 for(const u of Object.values(units||{})){
 if(u.t==='SetVariable'&&u.d.name==='Idousaki'&&u.v?.input&&x.button&&Object.values(units).some(y=>y.d.name==='KeySystemOnOff'))routes[units[u.v.input[0]].l]??=+Object.keys(N).find(i=>N[i]===x)
 }
}
function make(){
 const g=engine(world,()=>{},()=>{})
 const go=(n=150)=>{while(n--)g.tick()}
 const click=(i,t=160)=>{g.input(i,'OnButtonClick');go(t)}
 const solve=()=>{for(const k of g.N[737].vars.Answer)click(keys[k.charCodeAt(0)-65],9);click(1901,360)}
 go(4)
 return {g,go,click,solve}
}
let done=0
for(const group of N[3437].kids)for(const i of N[group].kids){
 const {g,go,click,solve}=make()
 const parent=routes[i]
 if(!parent){console.log('missing',i);continue}
 let path=[]
 for(let j=parent;j;j=N[j].parent)path.unshift(j)
 for(const j of path)g.activate(j,true)
 g.activate(4052,false)
 go(40)
 click(parent,340)
 if(i===2010){g.input(2174,'OnPointerDown',-265,-20);g.input(2174,'OnDrag',0,130);g.input(2174,'OnPointerUp',0,130);go(220)}
 if(i===3668){
  g.input(479,'OnPointerDown',340,0);g.input(479,'OnDrag',0,130);g.input(479,'OnPointerUp',0,130);go(220)
 }
 const before=JSON.stringify(g.saved)
 solve()
 const success=JSON.stringify(g.saved)!==before&&!g.saved.Miss
 if(i===3668)console.log('ending',g.N[3901].on,g.N[1094].vars,g.saved.EndRoom);if(success)done++
 else console.log('pending',i,N[i].n,parent,g.N[1094].vars.Idousaki,g.N[737].on,[...g.machines.get(737)[0].in])
}
console.log(done,'puzzles accepted')
