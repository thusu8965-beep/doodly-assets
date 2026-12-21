export function painter(canvas){
 const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,preserveDrawingBuffer:true})
 const ctx=gl?null:canvas.getContext('2d')
 let program,texture,shapes=[],onload=0,dirty=false,cache=new Map(),clock=0
 const mask=document.createElement('canvas'),pixel=mask.getContext('2d',{willReadFrequently:true});mask.width=mask.height=1
 if(gl){
  program=gl.createProgram()
  for(const [kind,src] of [[gl.VERTEX_SHADER,`#version 300 es
   uniform vec4 quad;
   uniform vec2 rot;
   out vec2 uv;
   void main(){
   vec2 p=vec2(gl_VertexID%2,gl_VertexID/2);
   uv=vec2(p.x,1.-p.y);
   vec2 z=(p-.5)*quad.zw;
   gl_Position=vec4((quad.xy+mat2(rot.x,rot.y,-rot.y,rot.x)*z)/vec2(480,270),0,1);
   }`],[gl.FRAGMENT_SHADER,`#version 300 es
   precision mediump float;
   uniform sampler2D image0;
   uniform vec4 color;
   in vec2 uv;
   out vec4 frag;
   void main(){frag=texture(image0,uv)*color;}`]]){
    const sh=gl.createShader(kind);gl.shaderSource(sh,src);gl.compileShader(sh)
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh))
    gl.attachShader(program,sh)
   }
   gl.linkProgram(program);gl.useProgram(program)
   gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)
   gl.clearColor(.12,.12,.12,1)
   for(const k of ['quad','rot','color'])gl[k+'Loc']=gl.getUniformLocation(program,k)
 }
 const blank=document.createElement('canvas');blank.width=blank.height=1;const white=blank.getContext('2d');white.fillStyle='#fff';white.fillRect(0,0,1,1)
 function request(){
  if(!dirty){dirty=true;requestAnimationFrame(draw)}
 }
 function asset(i){
  let item=cache.get(i)
  if(!item){
   item={};cache.set(i,item)
   const ready=im=>{
    if(cache.get(i)!==item)return
    item.image=im
    if(gl){
     item.tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,item.tex)
     gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im)
     gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
     gl.generateMipmap(gl.TEXTURE_2D)
    }
    request()
   }
   if(!i)ready(blank)
   else{const im=new Image();im.onload=()=>ready(im);im.src='media/'+i+'.webp'}
  }
  item.time=clock;return item
 }
 const motions=new Map()
 function motion({seat,i,x,y,X,Y,remote,settled}){
  if(!i)motions.delete(seat)
  else{
   const old=motions.get(seat)
   const dx=X-x,dy=Y-y
   const smooth=remote&&!settled&&old?.i===i&&performance.now()-old.at<110
   motions.set(seat,{i,dx:smooth?old.dx:dx,dy:smooth?old.dy:dy,tx:dx,ty:dy,at:performance.now()})
  }
  request()
 }
 function draw(now){
  dirty=false
  for(const m of motions.values()){
   const f=Math.min(1,Math.max(0,now-m.at)/16)
   if(m.dx!==m.tx||m.dy!==m.ty){
    m.dx+=(m.tx-m.dx)*f;m.dy+=(m.ty-m.dy)*f
    if(f<1)request()
   }
  }
  clock++
  if(gl){gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT)}
  else{ctx.fillStyle='#222';ctx.fillRect(0,0,canvas.width,canvas.height)}
  for(let [id,img,x,y,w,h,a,alpha,target,exact,draggable,r,g,b] of shapes){
   if(draggable)for(const m of motions.values())if(m.i===target){x+=m.dx;y+=m.dy;break}
   if(!alpha){if(target&&img&&exact)asset(img);continue}
   const q=asset(img)
   if(!q.image)continue
   if(id===479)window.treeXY=[x,y]
   if(gl){
    gl.uniform4f(gl.quadLoc,x,y,w,h);gl.uniform2f(gl.rotLoc,Math.cos(a),Math.sin(a));gl.uniform4f(gl.colorLoc,r,g,b,alpha/255)
    gl.bindTexture(gl.TEXTURE_2D,q.tex);gl.drawArrays(gl.TRIANGLE_STRIP,0,4)
   }else{
    ctx.save();ctx.scale(canvas.width/960,canvas.height/540);ctx.translate(x+480,270-y);ctx.rotate(-a);ctx.scale(Math.sign(w),Math.sign(h));ctx.globalAlpha=alpha/255
    if(!img){ctx.fillStyle='rgb('+[r,g,b].map(n=>n*255).join(',')+')';ctx.fillRect(-w/2,-h/2,w,h)}
    else ctx.drawImage(q.image,-Math.abs(w)/2,-Math.abs(h)/2,Math.abs(w),Math.abs(h))
    ctx.restore()
   }
  }
  if(cache.size>54)for(const [id,q] of cache)if(clock-q.time>2){if(gl&&q.tex)gl.deleteTexture(q.tex);cache.delete(id)}
 }
 function hit(x,y){
  for(let k=shapes.length-1;k>=0;k--){
   const [id,img,X,Y,w,h,a,alpha,i,exact,draggable]=shapes[k]
   if(!i)continue
   let u=((x-X)*Math.cos(a)+(y-Y)*Math.sin(a))/w+.5,v=.5-((y-Y)*Math.cos(a)-(x-X)*Math.sin(a))/h
   if(!(u>=0&&v>=0&&u<=1&&v<=1))continue
   if(exact&&img){
    const im=asset(img).image
    if(!im)return {i:0}
    if(im){pixel.clearRect(0,0,1,1);pixel.drawImage(im,Math.floor(u*im.width),Math.floor(v*im.height),1,1,0,0,1,1);if(pixel.getImageData(0,0,1,1).data[3]<15)continue}
   }
   return {i,draggable}
  }
  return {i:0}
 }
 canvas.addEventListener('webglcontextlost',e=>e.preventDefault())
 canvas.addEventListener('webglcontextrestored',()=>location.reload())
 return {warm:asset,motion,hit,set:s=>{shapes=s;request()},gl:!!gl}
}
