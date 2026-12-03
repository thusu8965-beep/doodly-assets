'use strict';
(() => {
const W=960,H=600,DEFAULT='#302747',COLORS=['#000000','#302747','#666666','#b9b9b9','#ffffff','#9f263f','#ef5788','#f44336','#f58d39','#f7c94d','#fff19b','#8bc34a','#4da77a','#16683e','#24b8b8','#359dc5','#2855bd','#7652ee','#c078e8','#a27250','#643c28'];
const SHAPES=new Set(['line','rect','ellipse']);
const KEYS={b:'round',p:'pencil',m:'marker',e:'eraser',l:'line',r:'rect',o:'ellipse',g:'fill',i:'picker'};
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
function blank(ctx){ctx.fillStyle='#ffffff';ctx.fillRect(0,0,W,H);}
function flood(ctx,x,y,color){
 const image=ctx.getImageData(0,0,W,H),d=image.data,start=clamp(Math.floor(y*H),0,H-1)*W+clamp(Math.floor(x*W),0,W-1),i=start*4;
 const target=[d[i],d[i+1],d[i+2],d[i+3]],n=parseInt(color.slice(1),16),r=n>>16,g=(n>>8)&255,b=n&255;
 if(target[0]===r&&target[1]===g&&target[2]===b&&target[3]===255)return;
 const queue=new Int32Array(W*H);let head=0,tail=0;
 function visit(p){const j=p*4;if(d[j]!==target[0]||d[j+1]!==target[1]||d[j+2]!==target[2]||d[j+3]!==target[3])return;d[j]=r;d[j+1]=g;d[j+2]=b;d[j+3]=255;queue[tail++]=p;}
 visit(start);while(head<tail){const p=queue[head++],col=p%W;if(col>0)visit(p-1);if(col<W-1)visit(p+1);if(p>=W)visit(p-W);if(p<W*(H-1))visit(p+W);}ctx.putImageData(image,0,0);
}
function paint(ctx,s){
 const kind=s.kind||'round';if(kind==='fill'){flood(ctx,s.x,s.y,s.c);return;}
 const ax=s.a*W,ay=s.b*H,x=s.x*W,y=s.y*H;ctx.save();ctx.strokeStyle=ctx.fillStyle=s.c;ctx.lineWidth=s.w;ctx.lineCap=kind==='marker'?'square':'round';ctx.lineJoin=kind==='marker'?'bevel':'round';if(kind==='pencil')ctx.globalAlpha=.55;
 ctx.beginPath();if(kind==='rect'&&ax!==x&&ay!==y){ctx.rect(ax,ay,x-ax,y-ay);ctx.stroke();}else if(kind==='ellipse'&&ax!==x&&ay!==y){ctx.ellipse((ax+x)/2,(ay+y)/2,Math.abs(x-ax)/2,Math.abs(y-ay)/2,0,0,Math.PI*2);ctx.stroke();}else if(ax===x&&ay===y){if(kind==='marker')ctx.fillRect(x-s.w/2,y-s.w/2,s.w,s.w);else{ctx.arc(x,y,s.w/2,0,Math.PI*2);ctx.fill();}}else{ctx.moveTo(ax,ay);ctx.lineTo(x,y);ctx.stroke();}ctx.restore();
}
function create({act,toast}){
 const $=id=>document.getElementById(id),canvas=$('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true}),overlay=$('shapePreview'),previewCtx=overlay.getContext('2d'),cursorEl=$('brushCursor');
 const SNAP_LIMIT=20, MAX_QUEUE=1200;
 let state=null,mode='round',color=DEFAULT,background='#ffffff',size=6,active=null,preview=null,hover=null,seen=0,session=0;
 let strokes=[],redo=[],remote=[],ops=[],running=false,recovering=false,lastDrawAt=0,queuedSegments=0,remoteRedo=false;
 const snapshots=new Map();
 const canDraw=()=>!!state&&state.phase==='drawing'&&state.drawer===state.me;
 const enabled=()=>canDraw()&&!recovering;
 const focus=()=>canvas.focus({preventScroll:true});
 const copy=()=>{const c=document.createElement('canvas');c.width=W;c.height=H;c.getContext('2d').drawImage(canvas,0,0);return c;};
 function remember(id){if(snapshots.has(id))snapshots.delete(id);snapshots.set(id,copy());while(snapshots.size>SNAP_LIMIT)snapshots.delete(snapshots.keys().next().value);}
 function drawAll(){blank(ctx);for(const stroke of strokes)for(const line of stroke.segments)paint(ctx,line);}
 function clearPreview(){preview=null;previewCtx.clearRect(0,0,W,H);}
 function showPreview(s){preview=s;previewCtx.clearRect(0,0,W,H);paint(previewCtx,s);}
 function updateCursor(){if(!hover||!enabled()){cursorEl.hidden=true;return;}const r=canvas.getBoundingClientRect(),wrap=canvas.parentElement.getBoundingClientRect(),w=(['fill','picker'].includes(mode)?14:Math.max(3,size*r.width/W));cursorEl.style.left=`${hover.clientX-wrap.left}px`;cursorEl.style.top=`${hover.clientY-wrap.top}px`;cursorEl.style.width=cursorEl.style.height=`${w}px`;cursorEl.hidden=false;}
 function controls(){const allowed=enabled();if(state?.challenge==='one_color'){color='#242238';if(mode==='eraser'||mode==='picker')mode='round';}if(state?.challenge==='lines')mode='line';if(state?.challenge==='no_eraser'&&(mode==='eraser'||color==='#ffffff')){mode='round';color='#302747';}canvas.classList.toggle('drawing',allowed);$('tools').classList.toggle('inactive',!canDraw());for(const n of $('tools').querySelectorAll('button,input'))n.disabled=!allowed;$('shortcutBtn').disabled=false;$('undoBtn').disabled=!allowed||!strokes.length;$('redoBtn').disabled=!allowed||!(redo.length||(!ops.length&&!running&&remoteRedo));$('brushSize').value=`${size} px`;for(const b of $('drawModes').querySelectorAll('button')){b.classList.toggle('active',b.dataset.tool===mode);b.setAttribute('aria-pressed',String(b.dataset.tool===mode));}for(const b of $('colors').children){const selected=b.dataset.color===color&&mode!=='eraser';b.classList.toggle('active',selected);b.setAttribute('aria-pressed',String(selected));}$('customColor').value=color;if(allowed&&state?.challenge){if(state.challenge==='one_color'){$('customColor').disabled=true;for(const b of $('colors').children)b.disabled=true;for(const b of $('drawModes').querySelectorAll('[data-tool=eraser],[data-tool=picker]'))b.disabled=true;}if(state.challenge==='lines')for(const b of $('drawModes').querySelectorAll('button'))b.disabled=b.dataset.tool!=='line';if(state.challenge==='no_eraser'){$('clearBtn').disabled=$('undoBtn').disabled=$('redoBtn').disabled=true;for(const b of $('drawModes').querySelectorAll('[data-tool=eraser]'))b.disabled=true;for(const b of $('colors').children)if(b.dataset.color==='#ffffff')b.disabled=true;}}updateCursor();}
 function end(cancelShape=false){if(!active)return;const a=active;active=null;if(preview&&!cancelShape)append(preview,a.id);clearPreview();if(canvas.hasPointerCapture(a.pointer))canvas.releasePointerCapture(a.pointer);controls();}
 function reset(){session++;end(true);state=null;ops=[];running=false;recovering=false;queuedSegments=0;seen=0;hover=null;strokes=[];redo=[];remote=[];remoteRedo=false;snapshots.clear();blank(ctx);clearPreview();controls();}
 function addRemote(e){const id=e.data.stroke||'legacy:'+e.id;let group=remote[remote.length-1];if(!group||group.id!==id){group={id,segments:[]};remote.push(group);}group.segments.push(...e.data.segments);}
 function rebase(reuse=false){const next=remote.map(g=>({id:g.id,segments:[...g.segments]}));redo=[];if(!reuse){strokes=next;snapshots.clear();drawAll();return;}let prefix=0;while(prefix<strokes.length&&prefix<next.length&&strokes[prefix].id===next[prefix].id&&strokes[prefix].segments.length===next[prefix].segments.length)prefix++;const old=strokes[prefix],snap=old&&snapshots.get(old.id);if(prefix<strokes.length){if(snap)ctx.drawImage(snap,0,0);else{blank(ctx);for(let i=0;i<prefix;i++)for(const line of next[i].segments)paint(ctx,line);}for(const group of strokes.slice(prefix))snapshots.delete(group.id);}for(const group of next.slice(prefix)){remember(group.id);for(const line of group.segments)paint(ctx,line);}strokes=next;}
 function guestAppend(events){for(const e of events){const id=e.data.stroke||'legacy:'+e.id;let g=strokes[strokes.length-1];if(!g||g.id!==id){remember(id);g={id,segments:[]};strokes.push(g);}g.segments.push(...e.data.segments);for(const line of e.data.segments)paint(ctx,line);}}
 function sync(s,resetKey,action,payload){const previous=state,was=canDraw(),turnChanged=!previous||previous.turn!==s.turn||previous.code!==s.code;state=s;const mine=canDraw(),full=resetKey||recovering==='error'&&action==='poll'&&payload?.cursor===0;if(full){remote=[];seen=0;}let changed=full,foreign=false;const incoming=[];for(const e of s.events||[]){if(e.id<=seen)continue;addRemote(e);incoming.push(e);seen=Math.max(seen,e.id);changed=true;if(!full&&mine&&!(action==='draw'&&payload?.stroke===e.data.stroke)&&!strokes.some(g=>g.id===(e.data.stroke||'legacy:'+e.id))&&!redo.some(g=>g.id===e.data.stroke))foreign=true;}
  remoteRedo=!!s.can_redo;
  if(turnChanged||was!==mine){session++;end(true);ops=[];queuedSegments=0;running=false;recovering=false;rebase();}
  else if(recovering==='error'&&action==='poll'&&payload?.cursor===0){rebase();recovering=false;}
  else if(mine){const ownHistory=['undo','redo','clear'].includes(action);if(ownHistory&&recovering==='redo'){rebase();recovering=false;}else if((full&&!ownHistory)||foreign){session++;end(true);ops=[];queuedSegments=0;running=false;recovering=false;rebase();}}
  else if(full)rebase(true);else if(changed)guestAppend(incoming);
  controls();
 }
 function ack(){} // The local canvas is already painted; the RPC acknowledges transport only.
 function setMode(m){if(active)end(true);mode=m;controls();}
 function setColor(c){color=c.toLowerCase();if(mode==='eraser'||mode==='picker')mode='round';controls();}
 function setSize(n){size=clamp(Number(n),1,40);$('brush').value=size;controls();}
 function position(e){const r=canvas.getBoundingClientRect();return{x:clamp((e.clientX-r.left)/r.width,0,1),y:clamp((e.clientY-r.top)/r.height,0,1)};}
 function segment(a,p,style){return{a:a.x,b:a.y,x:p.x,y:p.y,c:style.color,w:style.size,kind:style.kind};}
 function append(s,id){if(queuedSegments>=MAX_QUEUE){toast('Kết nối chậm, hãy thử lại sau.');return false;}let g=strokes[strokes.length-1];if(!g||g.id!==id){remember(id);g={id,segments:[]};strokes.push(g);for(const x of redo)snapshots.delete(x.id);redo=[];remoteRedo=false;}g.segments.push(s);let op=ops[ops.length-1];if(!op||op.action!=='draw'||op.id!==id||op.sent||op.segments.length>=100){op={action:'draw',id,segments:[]};ops.push(op);}op.segments.push(s);queuedSegments++;paint(ctx,s);return true;}
 function newId(){return crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(18)),v=>v.toString(16).padStart(2,'0')).join('');}
 for(const c of COLORS){const b=document.createElement('button');b.type='button';b.className='color';b.dataset.color=c;b.style.background=c;b.title=c;b.setAttribute('aria-label','Màu '+c);b.addEventListener('click',()=>{setColor(c);focus();});$('colors').append(b);}
 $('drawModes').addEventListener('click',e=>{const b=e.target.closest('[data-tool]');if(b){setMode(b.dataset.tool);focus();}});$('customColor').addEventListener('input',e=>setColor(e.target.value));$('brush').addEventListener('input',e=>setSize(e.target.value));$('sizeDown').onclick=()=>{setSize(size-1);focus();};$('sizeUp').onclick=()=>{setSize(size+1);focus();};$('shortcutBtn').onclick=()=>$('shortcutDialog').showModal();
 // Capture Shift+wheel only on the drawing surface, never on the page itself.
 canvas.addEventListener('wheel',e=>{
  if(!enabled()||!e.shiftKey||e.ctrlKey||e.metaKey||e.altKey||e.defaultPrevented||document.querySelector('dialog[open]'))return;
  const focused=document.activeElement;
  if(focused?.matches('textarea,select,input:not([type=range]),[contenteditable]:not([contenteditable="false"])')||focused?.closest('[contenteditable]:not([contenteditable="false"])'))return;
  // Browsers may convert Shift+vertical wheel movement into horizontal deltaX.
  const delta=e.deltaY||e.deltaX;
  if(!delta||!e.cancelable)return;
  e.preventDefault();e.stopPropagation();
  if(active)return; // Keep the current stroke's width stable until pointerup.
  hover=e;setSize(size+(delta<0?1:-1));
 },{passive:false});
 canvas.addEventListener('pointerdown',e=>{if(!enabled()||e.button!==0||active)return;e.preventDefault();focus();const p=position(e);if(mode==='picker'){const d=ctx.getImageData(clamp(Math.floor(p.x*W),0,W-1),clamp(Math.floor(p.y*H),0,H-1),1,1).data;setColor('#'+Array.from(d.slice(0,3),v=>v.toString(16).padStart(2,'0')).join(''));return;}
 const style={kind:mode==='eraser'?'round':mode,color:mode==='eraser'?'#ffffff':color,size};const id=newId();if(mode==='fill'){const s=segment(p,p,style);append(s,id);controls();return;}active={id,pointer:e.pointerId,start:p,last:p,style};canvas.setPointerCapture(e.pointerId);if(!SHAPES.has(mode)){const s=segment(p,p,style);append(s,id);}controls();});
 canvas.addEventListener('pointermove',e=>{hover=e;updateCursor();if(!active||e.pointerId!==active.pointer||!enabled())return;e.preventDefault();const p=position(e),a=active;if(SHAPES.has(a.style.kind)){showPreview(segment(a.start,p,a.style));return;}if(Math.abs(p.x-a.last.x)+Math.abs(p.y-a.last.y)<.0015)return;const s=segment(a.last,p,a.style);if(append(s,a.id))a.last=p;});
 canvas.addEventListener('pointerenter',e=>{hover=e;updateCursor();});canvas.addEventListener('pointerleave',()=>{hover=null;updateCursor();});canvas.addEventListener('pointerup',e=>{if(active?.pointer!==e.pointerId)return;if(SHAPES.has(active.style.kind))preview=segment(active.start,position(e),active.style);end();});for(const name of ['pointercancel','lostpointercapture'])canvas.addEventListener(name,e=>{if(active?.pointer===e.pointerId)end(true);});window.addEventListener('blur',()=>{hover=null;end(true);updateCursor();});
 // Ordered transport; edits are projected on the local canvas before any network request.
 async function pump(){if(running||!canDraw()||!ops.length)return;const op=ops[0];if(op.action==='draw'&&performance.now()-lastDrawAt<100)return;running=true;op.sent=true;const g=session,turn=state.turn,epoch=state.epoch;try{if(op.action==='draw'){await act('draw',{segments:op.segments,stroke:op.id,turn,epoch},true);lastDrawAt=performance.now();}else await act(op.action,{turn,epoch},true);if(g!==session)return;ops.shift();if(op.action==='draw')queuedSegments-=op.segments.length;}
  catch(e){if(g!==session)return;ops=[];queuedSegments=0;end(true);recovering='error';controls();toast('Mất đồng bộ. Đang khôi phục tranh.');try{await act('poll',{cursor:0,paint_turn:null,paint_epoch:null},true);}catch{toast('Chưa kết nối được. Tranh sẽ đồng bộ khi có mạng.');}}
  finally{if(g===session){running=false;controls();}}
 }
 setInterval(pump,45);
 function history(action){if(!enabled()||state?.challenge==='no_eraser')return;if(action==='clear'&&!confirm('Xóa toàn bộ bảng? Không thể hoàn tác.'))return;end(true);
  if(action==='undo'){const g=strokes.pop();if(!g)return;redo.push(g);const snap=snapshots.get(g.id);if(snap)ctx.drawImage(snap,0,0);else drawAll();}
  else if(action==='redo'){const g=redo.pop();if(g){remember(g.id);strokes.push(g);for(const line of g.segments)paint(ctx,line);}else if(!ops.length&&!running&&remoteRedo){recovering='redo';}else return;}
  else{strokes=[];redo=[];snapshots.clear();blank(ctx);}
  ops.push({action});controls();focus();pump();
 }
 $('undoBtn').onclick=()=>history('undo');$('redoBtn').onclick=()=>history('redo');$('clearBtn').onclick=()=>history('clear');
 document.addEventListener('keydown',e=>{if(!canDraw()||e.isComposing||e.defaultPrevented||document.querySelector('dialog[open]'))return;const target=e.target;if(target instanceof Element&&target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])'))return;const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;let fn;if(mod&&!e.altKey&&key==='z')fn=()=>history(e.shiftKey?'redo':'undo');else if(mod&&!e.altKey&&!e.shiftKey&&key==='y')fn=()=>history('redo');else if(!mod&&!e.altKey){if(KEYS[key]&&!e.shiftKey)fn=()=>setMode(KEYS[key]);else if(e.code==='BracketLeft'||key==='[')fn=()=>setSize(size-1);else if(e.code==='BracketRight'||key===']')fn=()=>setSize(size+1);else if(key==='d')fn=()=>{background='#ffffff';setColor('#000000');};else if(key==='x')fn=()=>{const old=color;setColor(background);background=old;};else if(key==='escape'&&active)fn=()=>end(true);}if(fn){e.preventDefault();e.stopPropagation();if(enabled()&&(!e.repeat||key==='['||key===']'||e.code.startsWith('Bracket')))fn();}},true);
 reset();return{sync,reset,ack,hasWork:()=>running||ops.length>0,needsSnapshot:()=>recovering==='error'};
}
window.DoodlyDrawing={create,paint};
})();
