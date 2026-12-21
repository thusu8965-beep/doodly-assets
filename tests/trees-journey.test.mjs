import fs from 'node:fs'
import assert from 'node:assert/strict'
import {create} from '../public/her-trees/scene.mjs'
let room=create(JSON.parse(fs.readFileSync('public/her-trees/world.json')),{},()=>{})
let {game}=room
let {N,active,tick}=game
const go=(n=120)=>{while(n--)tick()}
let missed=new Set(),covered=new Set(),actions=0
function input(i,e,x,y){
 if(e==='OnButtonClick'){
  actions++
  const shapes=room.frame(true)
  const a=shapes.find(s=>s[8]===i)
  if(!a)missed.add(i)
  else{
   const [,,cx,cy]=a
   const occluder=shapes.findLast(([id,img,X,Y,w,h,r,alpha,j])=>j&&Math.abs(cx-X)<Math.abs(w/2)&&Math.abs(cy-Y)<Math.abs(h/2))
   if(occluder&&occluder[8]!==i)covered.add(i+'>'+occluder[8])
  }
 }
 if(e==='OnButtonClick'){
   room.action(0,{i,event:'down',x:0,y:0})
   room.action(0,{i,event:'up',x:0,y:0})
 }else if(i===2174||i===479||i===905)game.input(i,e,x,y)
}
function click(i){input(i,'OnPointerDown');input(i,'OnPointerUp');input(i,'OnButtonClick');go()}
go(6)
click(56);go(450);for(let i of [461,1318,1551,3701]){click(i);go(250)};let p=game.pos(2174);input(2174,'OnPointerDown',p.x,p.y);input(2174,'OnDrag',-340,160);go(10);input(2174,'OnPointerUp',-340,160);go(210);for(const i of [1039,3461,2844,1901])click(i);go(360);click(2677);go(160);click(1476);go(280);click(3557);go(290);const status=()=>console.log([...active].filter(i=>(N[i].button||game.events.has(i+'/OnDrag'))&&i!==2643&&!/^Key[A-I]$/.test(N[i].n)&&i!==1901).map(i=>[i,N[i].n]),N[737].vars.Answer,N[1094].vars.Idousaki,game.machines.get(737)[0].in);const solve=()=>{for(let k of N[737].vars.Answer){input([2844,3499,3047,3461,1819,3017,462,1039,732][k.charCodeAt(0)-65],'OnButtonClick');go(18)}click(1901);go(260)};solve();click(157);go(240);const btn=()=>[...active].filter(i=>N[i].button&&i!==2643&&!/^Key[A-I]$/.test(N[i].n)&&i!==1901)
function act(i){if(!active.has(i))throw Error('inactive '+i);click(i,0);go(220)}
function puzz(i){act(i);solve();go(410);let back=btn().find(j=>/modoru/i.test(N[j].n));if(back)act(back)}
act(1835);puzz(2309);act(1399);puzz(2962);act(3168);puzz(212);act(738);puzz(2856);act(2532);puzz(4116);act(515);input(905,'OnPointerDown',-190,220);input(905,'OnDrag',0,-100);input(905,'OnPointerUp',0,-100);go(100);act(2943);act(1622);act(3769);act(392);act(2243);act(3991);act(1079);function sweep(){for(const j of btn())if(/deru|akibutton|openbutton|getbutton/i.test(N[j].n)&&active.has(j))act(j);console.log(btn().map(i=>i+N[i].n).join(' '))}function group(){let hit=new Set();for(let z=0;z<38;z++){
 let j=btn().find(i=>!hit.has(i)&&/deru|akibutton|openbutton|getbutton/i.test(N[i].n));if(j){hit.add(j);act(j);continue}
 let k=btn().find(i=>/idoubuttonkey/i.test(N[i].n));if(!k)break
 puzz(k===207?4105:k);
 if(active.has(k))break
}
}group();act(427);act(2425);act(876);puzz(3332);act(1403);group();act(2155);group();act(2306);puzz(2834);act(2480);act(3007);act(392);act(1241);act(1646);group();act(3664);act(2425);act(876);act(1403);act(818);puzz(3856);act(2809);act(2695);group();act(734);act(2480);act(3007);act(2113);input(479,'OnPointerDown',340,0);input(479,'OnDrag',-210,20);input(479,'OnPointerUp',-210,20);go(220);solve();go(460);for(const i of [370,1745,277,2127,726,1976])act(i);go(3500);act(2453);go(3400)
console.log(actions,'actions',game.saved.Flowers,'puzzles',game.saved.EndRoom,'end',missed,covered)
assert.equal(missed.size+covered.size,0)
assert.equal(game.saved.Flowers,43)
assert.ok(game.saved.EndRoom)
