// The full-page surface uses measured rays from the two Blender camera rigs.
// The reflection and refraction maps were rendered separately at flat water level.
(() => {
 const pool=document.querySelector('.pool'), hero=document.querySelector('.hero');
 const canvas=pool.querySelector('canvas');
 document.body.prepend(canvas);
 canvas.id='water';canvas.setAttribute('aria-hidden','true');
 const gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:false,antialias:false,powerPreference:'low-power'});
 if (!gl) return;
 const common=`#version 300 es
 precision highp float;
 uniform vec4 frame; // scale in CSS pixels, viewport height, scroll, pool centre
 uniform vec4 lens;  // horizontal focal length, crop X, shift Y, half of plate height
 uniform float clock, endLine;
 uniform sampler2D water;
 uniform vec2 fieldSize;
 vec2 cellAt(vec2 q){return vec2(q.x,(q.y+frame.w/frame.x)*fieldSize.x/fieldSize.y);}
 float eased(float a,float b,float x){return smoothstep(a,b,x);}
 // Project the surface grid using a perspective camera near the arcade.
 // Further down the page it turns overhead, while the pool stays in world space.
 vec3 positionAt(vec2 q){
   float y=q.y-lens.z;
   float depth=1.2*lens.x/max(y,.031);
   float knee=.37*lens.w;
   float z0=1.2*lens.x/knee;
   float d=y-knee;
   float z=d<0.?depth:z0-6.95*d-(z0/knee-6.95)*.065*(1.-exp(-d/.065));
   float span=d<0.?depth/lens.x:mix(z0/lens.x,6.95,1.-exp(-d*5.));
   return vec3((q.x-lens.y)*span,0.,z);
 }
 `;
 const vertex=common+`
 in vec2 grid;
 out vec3 world;
 out vec2 slope;
 void wave(vec2 k,float amp,float speed){
   float phase=dot(k,world.xz)+clock*speed;
   world.y+=amp*sin(phase);
   slope+=amp*k*cos(phase);
 }
 void main(){
   vec2 scr=grid*1.08-.04;
   vec2 q=vec2(scr.x,(scr.y*frame.y+frame.z-frame.w)/frame.x);
   world=positionAt(q);
   slope=vec2(0.);
   wave(vec2(3.4,5.6),.005,1.32);
   wave(vec2(-5.1,4.3),.004,-1.63);
   wave(vec2(10.9,-4.7),.0025,2.15);
   wave(vec2(6.3,14.8),.0019,2.43);
   wave(vec2(-17.,-9.),.0015,2.7);
   world.y+=.034*texture(water,cellAt(q)).r;
   float scale=mix(max(0.,q.y-lens.z)/1.2,.058,eased(.4,.86,q.y/lens.w));
   scr.y-=world.y*scale*frame.x/frame.y;
   gl_Position=vec4(2.*scr.x-1.,1.-2.*scr.y,0.,1.);
 }`;
 const fragment=common+`
 in vec3 world;
 in vec2 slope;
 uniform vec2 viewport;
 uniform vec3 stairs;
 uniform sampler2D glassMap, mirrorMap, maskMap, tiles, stairMap;
 out vec4 color;
 void main(){
   vec2 screen=gl_FragCoord.xy/viewport;
   vec2 q=vec2(screen.x,((1.-screen.y)*frame.y+frame.z-frame.w)/frame.x);
   vec2 uv=vec2(q.x,q.y/lens.w);
   float transition=endLine+.018*sin(6.2*q.x+1.)+.016*cos(3.8*q.x+.8);
   float overhead=eased(transition-.101,transition+.076,q.y);
   if (uv.y<0.) discard;
   float edge=uv.y>1. ? 1. : texture(maskMap,uv).r * eased(.036,.117,q.y-lens.z);
   if(edge<.03) discard;
   // Surface normals include capillary waves shorter than the mesh spacing.
   vec2 p=world.xz;
   float t=clock;
   vec2 wind=vec2(sin(dot(p,vec2(8.,12.))+1.65*t),cos(dot(p,vec2(6.,-14.))+1.3*t));
   vec2 p1=p+.028*wind;
   vec2 fine=vec2(sin(dot(p1,vec2(31.,19.))+2.31*t)+cos(dot(p,vec2(42.,-26.))-2.78*t),
                  sin(dot(p1,vec2(-28.,33.))-2.26*t)+sin(dot(p,vec2(12.,51.))+2.36*t));
   // Finite-difference normals and curvature from the same displaced sheet.
   vec2 uvw=cellAt(q);
   vec2 texel=1./fieldSize;
   float l=texture(water,uvw-vec2(texel.x,0.)).r;
   float r=texture(water,uvw+vec2(texel.x,0.)).r;
   float a=texture(water,uvw-vec2(0.,texel.y)).r;
   float b=texture(water,uvw+vec2(0.,texel.y)).r;
   vec2 heightVelocity=texture(water,uvw).rg;
   float curvature=l+r+a+b-4.*heightVelocity.x;
   vec2 wake=vec2(r-l,a-b);
   wake=.60*wake/(.39+length(wake));
   vec2 n=slope+fine*.016+wake;

   vec3 normal=normalize(vec3(-n.x,1.,-n.y));
   vec3 eye=normalize(mix(vec3(-world.x,1.2-world.y,-world.z),vec3(0.,3.8,0.),overhead));
   float g=clamp(dot(normal,eye),.02,1.);
   float fresnel=.02+.98*pow(1.-g,5.);
   vec2 offset=vec2(n.x+.25*n.y,-n.y+.25*n.x);
   vec2 bend=vec2(.15,.084/lens.w)*offset*eased(.024,.142,q.y-lens.z);
   vec2 refractUV=uv-bend*.75;
   float rim=texture(maskMap,refractUV).r;
   vec3 bottom=texture(glassMap,mix(uv,refractUV,smoothstep(.1,.95,rim))).rgb;
   vec3 mirrored=texture(mirrorMap,uv+bend*vec2(1.6,2.4)).rgb;
   float scatter=clamp(.18+.60*exp(-max(0.,q.y-lens.z)*5.0),0.,.92);
   vec3 result=mix(bottom,mirrored,mix(scatter,fresnel,.55));
   vec2 tiled=vec2(q.x,q.y-endLine)+.092*offset;
   vec3 overheadColor=texture(tiles,tiled).rgb;
   overheadColor=mix(overheadColor,vec3(.91,1.,.95),.105+dot(n,vec2(.56,.46)));
   // The sign of the measured span records which way the pool entry faces.
   // Refract the curved steps more strongly as the water gets deeper.
   vec2 d=q-stairs.xy;
   vec2 entry=stairs.z>0.?d:vec2(d.y,-d.x);
   float span=abs(stairs.z);
   if(entry.x<=.001 && max(abs(entry.x),abs(entry.y))<.51*span){
     float depth=smoothstep(.06,.44,length(entry)/span);
     vec2 ray=offset*(.013+.046*depth);
     vec2 sampleAt=entry+(stairs.z>0.?ray:vec2(ray.y,-ray.x));
     vec4 tile=texture(stairMap,sampleAt/span+.5);
     vec3 stepColor=tile.rgb*vec3(.92,1.04,.98)+.55*(overheadColor.g-.70);
     overheadColor=mix(overheadColor,stepColor,tile.a*(.95-.57*depth));
   }
   result=mix(result,overheadColor,overhead);
   vec3 sun=normalize(vec3(.32,.9,.34));
   float glitter=pow(max(dot(normal,normalize(eye+sun)),0.),265.);
   result+=.19*glitter+.016*wind.x+.008*fine.y;
   // The reflected sky and focused sunlight reveal crossing wave fronts.
   result+=vec3(.78,.96,.94)*(.28*dot(wake,vec2(.61,-.93))+.55*clamp(-curvature,-.23,.39));
   float crest=smoothstep(.09,.59,length(wake)+abs(heightVelocity.y)*.62);
   result=mix(result,vec3(.94,1.,.98),crest*.43);
   float poolLight=exp(-pow(abs(q.y-frame.w/frame.x+.053)/.096,2.));
   result*=1.-.17*poolLight*(.55+.45*pow(abs(2.*q.x-1.),1.6));
   color=vec4(result,edge);
 }`;
 const program=gl.createProgram();
 for (const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
   const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);
   if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)){console.warn(gl.getShaderInfoLog(sh));return;}
   gl.attachShader(program,sh);gl.deleteShader(sh);
 }
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS)){console.warn(gl.getProgramInfoLog(program));return;}
 gl.useProgram(program);
 const U=Object.fromEntries(['frame','lens','viewport','endLine','clock','water','fieldSize','stairs','glassMap','mirrorMap','maskMap','tiles','stairMap'].map(k=>[k,gl.getUniformLocation(program,k)]));
 const N=204,M=200,verts=[],tris=[];
 for(let y=0;y<=M;y++) for(let x=0;x<=N;x++){
   verts.push(x/N,y/M);
   const i=y*(N+1)+x;
   if(x<N&&y<M) tris.push(i,i+1,i+N+1,i+1,i+N+2,i+N+1);
 }
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
 gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(verts),gl.STATIC_DRAW);
 const id=gl.getAttribLocation(program,'grid');
 gl.vertexAttribPointer(id,2,gl.FLOAT,false,0,0);gl.enableVertexAttribArray(id);
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
 gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(tris),gl.STATIC_DRAW);
 const textures=Array.from({length:5},()=>gl.createTexture());
 const mode=matchMedia('(max-width:700px) and (orientation:portrait)');
 let ready=false,serial=0,raf=0,w,h,centre,bottom,clock=0,last=0,dirty=true;
 const root=document.documentElement;
 const moving=()=>root.dataset.motion==='on';
 // Ping-pong shallow wave equation. The grid is anchored to the document,
 // so the same wave can travel between sections even during a long scroll.
 const canSimulate=!!gl.getExtension('EXT_color_buffer_float');
 const sim=gl.createProgram();
 const stepVertex=`#version 300 es
 void main(){
   vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
   gl_Position=vec4(p,0.,1.);
 }`;
 const stepFragment=`#version 300 es
 precision highp float;
 uniform sampler2D state,land;
 uniform vec4 strokes[4];
 uniform vec4 forces[4];

 uniform float waterLine;
 uniform vec2 dimensions;
 out vec2 nextState;
 float H(ivec2 p,float h){
   if(p.x<0||p.y<0||p.x>=int(dimensions.x)||p.y>=int(dimensions.y))return h;
   return mix(texelFetch(state,p,0).r,h,texelFetch(land,p,0).r);
 }
 void main(){
   ivec2 cell=ivec2(gl_FragCoord.xy);
   float y=gl_FragCoord.y/dimensions.x;
   vec2 wall=texelFetch(land,cell,0).rg;
   if(wall.r>.8 || y<waterLine){nextState=vec2(0.);return;}
   vec2 old=texelFetch(state,cell,0).rg;
   float h=old.r;
   float laplacian=H(cell+ivec2(1,0),h)+H(cell+ivec2(-1,0),h)
                   +H(cell+ivec2(0,1),h)+H(cell+ivec2(0,-1),h)-4.*h;
   float v=old.g*.980+.368*laplacian;
   // Each input is a swept segment with a speed-dependent width and pressure.
   for(int i=0;i<4;i++){
     if(forces[i].x==0.)break;
     vec2 a=strokes[i].xy,dir=strokes[i].zw-a;
     float u=clamp(dot(gl_FragCoord.xy-a,dir)/max(.01,dot(dir,dir)),0.,1.);
     vec2 r=gl_FragCoord.xy-a-dir*u;
     float d=dot(r,r)/(forces[i].y*forces[i].y);
     v+=forces[i].x*exp(-d)*(1.-.51*d)*mix(.64,1.,u);
   }
   nextState=vec2(clamp((h+v)*.998,-3.,3.),v);
 }`;
 for(const [type,src] of [[gl.VERTEX_SHADER,stepVertex],[gl.FRAGMENT_SHADER,stepFragment]]){
   const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);
   gl.attachShader(sim,sh);gl.deleteShader(sh);
 }
 gl.linkProgram(sim);
 const S=Object.fromEntries(['state','land','waterLine','dimensions','strokes[0]','forces[0]'].map(k=>[k,gl.getUniformLocation(sim,k)]));
 const field=[gl.createTexture(),gl.createTexture()],coast=gl.createTexture(),fbo=gl.createFramebuffer();
 const shape=document.createElement('canvas'),ctx=shape.getContext('2d',{willReadFrequently:true});
 const pointers=new Map(),impulses=[],deferred=[];
 let cols,rows,front=0,acc=0,activeUntil=-1,shorePixels,enabled=canSimulate&&gl.getProgramParameter(sim,gl.LINK_STATUS);
 const unit=(i,t)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);};
 function setupTexture(tex,i,linear) {
   unit(i,tex);
   for(const d of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,d,gl.CLAMP_TO_EDGE);
   for(const d of [gl.TEXTURE_MAG_FILTER,gl.TEXTURE_MIN_FILTER])gl.texParameteri(gl.TEXTURE_2D,d,linear?gl.LINEAR:gl.NEAREST);
 }
 function rebuildCoast(){
   const width=Math.min(432,Math.max(192,Math.round(w*.355)));
   const height=Math.ceil(document.documentElement.scrollHeight*width/w);
   const landing=document.querySelector('.pool-stairs').getBoundingClientRect();
   gl.uniform3f(U.stairs,(landing.left+landing.width*.5)/w,
     (landing.top+landing.height*.5+scrollY-centre)/w,(w>710 ? 1 : -1)*landing.width/w);
   if(cols===width&&rows===height)return;
   cols=width;rows=height;
   shape.width=cols;shape.height=rows;
   ctx.fillStyle='black';ctx.fillRect(0,0,cols,rows);
   ctx.scale(cols/w,cols/w);
   // Invert the water matte before drawing the land on top. A white
   // difference fill also works on browsers without 2D canvas filters.
   ctx.fillStyle='white';
   if(maskImage){
     const height=w*(mode.matches?1.18:.415);
     ctx.drawImage(maskImage,0,centre,w,height);
     ctx.save();ctx.globalCompositeOperation='difference';
     ctx.fillRect(0,centre,w,height);ctx.restore();
   }
   const fill=(x,y,width,height,radii)=>{
     ctx.beginPath();ctx.roundRect(x,y,width,height,radii);ctx.fill();
   };
   for(const sel of ['.about','.crossing','.gallery']){
     const el=document.querySelector(sel),r=el.getBoundingClientRect();
     const css=getComputedStyle(el,'::before');
     const width=parseFloat(css.width),height=parseFloat(css.height);
     const x=r.x+parseFloat(css.left),y=r.y+scrollY+parseFloat(css.top);
     const radius=['TopLeft','TopRight','BottomRight','BottomLeft'].map(k=>{
       const values=css['border'+k+'Radius'].split(' ');
       const value=(v,d)=>parseFloat(v)*(v.endsWith('%')?d/100:1);
       return {x:value(values[0],width),y:value(values[1]||values[0],height)};
     });
     if([x,y,width,height].every(Number.isFinite))fill(x,y,width,height,radius);
   }
   const foot=document.querySelector('footer').getBoundingClientRect();
   fill(foot.x,scrollY+foot.y,foot.width,foot.height,0);

   shorePixels=ctx.getImageData(0,0,cols,rows).data;
   setupTexture(coast,5,false);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,shape);
   for(const tex of field){
     setupTexture(tex,4,true);
     if(enabled)gl.texImage2D(gl.TEXTURE_2D,0,gl.RG16F,cols,rows,0,gl.RG,gl.HALF_FLOAT,null);
     else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
   }
   gl.uniform1i(U.water,4);gl.uniform2f(U.fieldSize,cols,rows);
   gl.useProgram(sim);gl.uniform1i(S.state,4);gl.uniform1i(S.land,5);
   gl.uniform2f(S.dimensions,cols,rows);
   gl.uniform1f(S.waterLine,centre/w);
   gl.useProgram(program);
   impulses.length=deferred.length=0;pointers.clear();
 }
 function waterAt(x,y){
   if(!shorePixels||x<0||x>=cols||y<centre*cols/w||y>=rows)return false;
   return shorePixels[4*(Math.floor(y)*cols+Math.floor(x))]<130;
 }
 function push(a,b,force,width) {
   impulses.push([a.x,a.y,b.x,b.y,force,width]);
   if(impulses.length>32)impulses.shift();
   activeUntil=clock+4.5;
 }
 function splash(x,y,f=1) {
   if(!waterAt(x,y))return;
   const p={x,y};
   push(p,p,-1.14*f,3.75);
   deferred.push({at:clock+.086,p,f:.79*f,r:2.63});
   for(let i=0;i<15;i++){
     const angle=i*2.4+clock,rad=4+Math.random()*15,at=clock+.215+Math.random()*.34;
     const q={x:x+rad*Math.cos(angle),y:y+rad*Math.sin(angle)};
     if(waterAt(q.x,q.y))deferred.push({at,p:q,f:-.16*f,r:1.45,from:p,start:clock,
       lift:Math.min(70,w*.067)*Math.pow((at-clock)/.55,2),size:2.4+Math.random()*5.4});
   }
 }
 // Use the same shoreline for the pointer, the floating boat and the wave solver.
 let boat,mouse,loadingBoat=false;
 const blocked='header,footer,a,button,dialog,.intro,.local-time,.profile-copy,.stops,.pub-head,.editions';
 function leavePool(){
   mouse=null;
   boat?.hide();
 }
 function followMouse(target,down=false){
   if(!mouse||!ready||document.hidden){boat?.hide();return;}
   const {x,y}=mouse;
   const el=target||document.elementFromPoint(x,y);
   const depth=(y+scrollY-centre)/w-(mode.matches ? .169 : 0);
   if(!el||el.closest(blocked)||depth<.065||!waterAt(x*cols/w,(y+scrollY)*cols/w)){
     boat?.hide();return;
   }
   if(!boat){
     if(!loadingBoat){
       loadingBoat=true;
       import('./duck.js').then(({createDuck})=>{
         boat=createDuck();
         followMouse();
       }).catch(error=>console.warn('Duck boat unavailable',error));
     }
     return;
   }
   boat.move(x,y,Math.min(1,(depth-.065)/.35),down,moving());
 }
 function sternWave(x,y,speed){
   if(!enabled)return;
   const p={x:x*cols/w,y:(y+scrollY)*cols/w};
   if(waterAt(p.x,p.y))push(p,p,.14+speed*.26,2.1+speed*.45);
 }
 function interact(e){
   if(e.pointerType==='mouse'){
     mouse={x:e.clientX,y:e.clientY};
     followMouse(e.target,e.type==='pointerdown');
   }else if(mouse)leavePool();
   if(!ready||!enabled||!moving())return;
   const down=e.type==='pointerdown';
   const p={x:e.clientX*cols/w,y:(e.clientY+scrollY)*cols/w,time:e.timeStamp,pressed:e.buttons!==0};
   const a=pointers.get(e.pointerId);
   pointers.set(e.pointerId,p);
   if(!waterAt(p.x,p.y))return;
   if(down){
     if(!e.target.closest('a,button,nav') && e.pointerType==='mouse')root.classList.add('stirring');
     splash(p.x,p.y);held=clock;return;
   }
   if(!a||p.time-a.time>150||!waterAt(a.x,a.y)) {push(p,p,-.16,2.4);return;}
   const d=Math.hypot(p.x-a.x,p.y-a.y);
   if(d<.15)return;
   const speed=Math.min(1.5,d*4/Math.max(4,p.time-a.time));
   const pressure=(p.pressed ? .23 : .09)+speed*.125;
   push(a,p,-pressure*Math.min(1,d/1.2),1.84+speed*1.25+(p.pressed ? .75 : 0));
 }
 // Small ballistic droplets above the surface. Each lands at the exact
 // time and position of the matching secondary impulse in the solver.
 const sparks=gl.createProgram();
 for(const [type,src] of [[gl.VERTEX_SHADER,`#version 300 es
 layout(location=0) in vec4 bead;
 out float alpha;
 void main(){gl_Position=vec4(bead.xy,0.,1.);gl_PointSize=bead.z;alpha=bead.w;}`],
 [gl.FRAGMENT_SHADER,`#version 300 es
 precision highp float;
 in float alpha;
 out vec4 color;
 void main(){
  vec2 p=2.*gl_PointCoord-1.;
  float r=length(p);
  if(r>1.)discard;
  float shine=exp(-9.*dot(p+vec2(.32,.36),p+vec2(.32,.36)));
  vec3 c=mix(vec3(.09,.47,.43),vec3(.94,1.,1.),.44+.38*p.y+shine+.24*r);
  color=vec4(c,alpha*(1.-smoothstep(.68,1.,r))*(.59+.7*shine));
 }`]]){
   const shader=gl.createShader(type);
   gl.shaderSource(shader,src);gl.compileShader(shader);gl.attachShader(sparks,shader);gl.deleteShader(shader);
 }
 gl.linkProgram(sparks);
 const sparkVAO=gl.createVertexArray(),sparkBuffer=gl.createBuffer();
 gl.bindVertexArray(sparkVAO);gl.bindBuffer(gl.ARRAY_BUFFER,sparkBuffer);
 gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);
 gl.bindVertexArray(null);
 function drawDroplets(){
   if(!enabled||!deferred.length)return;
   const points=[];
   for(const d of deferred){
     if(!d.from)continue;
     const u=(clock-d.start)/(d.at-d.start);
     if(u<0||u>=1)continue;
     const x=d.from.x+(d.p.x-d.from.x)*u;
     const y=d.from.y+(d.p.y-d.from.y)*u;
     const altitude=4.*u*(1.-u)*d.lift;
     points.push(2*x/cols-1,1-2*(y*w/cols-scrollY-altitude)/h,d.size*canvas.width/w,Math.min(1,8*u,16*(1-u)));
   }
   if(!points.length)return;
   gl.useProgram(sparks);
   gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
   gl.bindVertexArray(sparkVAO);gl.bindBuffer(gl.ARRAY_BUFFER,sparkBuffer);
   gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(points),gl.DYNAMIC_DRAW);
   gl.drawArrays(gl.POINTS,0,points.length/4);
   gl.bindVertexArray(null);gl.disable(gl.BLEND);gl.useProgram(program);
 }
 let held=0,maskImage;
 function stepWater(elapsed){
   if(!enabled||!moving()||clock>activeUntil||!cols)return;
   for(const p of pointers.values()){
     if(p.pressed&&clock-held>.28&&waterAt(p.x,p.y)){
       push(p,p,.48,3.35);held=clock;
     }
   }
   for(let i=deferred.length-1;i>=0;i--){
     const a=deferred[i];if(clock<a.at)continue;
     push(a.p,a.p,a.f,a.r);deferred.splice(i,1);
   }
   acc=Math.min(acc+elapsed*92,5);
   if(acc<1)return;
   gl.useProgram(sim);gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
   gl.viewport(0,0,cols,rows);
   while(acc>=1){
     acc--;
     const segs=new Float32Array(16),forces=new Float32Array(16);
     for(let i=0;i<4&&impulses.length;i++){
       const a=impulses.shift();
       segs.set(a.slice(0,4),i*4);forces.set(a.slice(4),i*4);
     }
     gl.uniform4fv(S['strokes[0]'],segs);gl.uniform4fv(S['forces[0]'],forces);
     unit(4,field[front]);front=1-front;
     gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,field[front],0);
     gl.drawArrays(gl.TRIANGLES,0,3);
   }
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);
   gl.useProgram(program);gl.viewport(0,0,canvas.width,canvas.height);
   unit(4,field[front]);
 }
 for(const event of ['pointerup','pointercancel','pointerleave'])addEventListener(event,e=>{pointers.delete(e.pointerId);root.classList.remove('stirring');});
 addEventListener('blur',()=>{pointers.clear();root.classList.remove('stirring');});
 addEventListener('buoy-wave',({detail:{x,y,force}})=>{
   if(!ready||!enabled||!moving())return;
   const p={x:x*cols/w,y:(y+scrollY)*cols/w};
   if(waterAt(p.x,p.y))push(p,p,.22*force,3.5);
 });
 function queue(){
   if(ready&&!document.hidden&&!raf)raf=requestAnimationFrame(render);
 }
 function render(now){
   raf=0;
   if(!ready)return;
   if(moving())queue();
   if(!dirty&&now-last<31)return;
   const delta=last?Math.min(.065,(now-last)/1000):0;
   if(moving())clock+=delta;
   boat?.frame(now,moving(),sternWave);
   stepWater(delta);
   last=now; dirty=false;
   gl.uniform4f(U.frame,w,h,scrollY,centre);
   gl.uniform1f(U.clock,clock);

   gl.clear(gl.COLOR_BUFFER_BIT);
   gl.drawElements(gl.TRIANGLES,tris.length,gl.UNSIGNED_SHORT,0);
   drawDroplets();
 }
 function refresh(){ dirty=true;queue(); }
 function resize(){
   const r=hero.getBoundingClientRect();
   w=r.width;h=innerHeight;centre=r.height/2;
   const dpr=Math.min(devicePixelRatio,1.75,Math.sqrt(2300000/(w*h)));
   canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
   gl.viewport(0,0,canvas.width,canvas.height);
   gl.uniform2f(U.viewport,canvas.width,canvas.height);
   const lens=mode.matches?[31/36,.725,.169,1.18]:[22/36,.78,0,.415];
   gl.uniform4fv(U.lens,lens);
   bottom=Math.min(lens[3]-.08,centre/w);
   gl.uniform1f(U.endLine,bottom);
   if(ready)rebuildCoast();
   followMouse();
   refresh();
 }
 async function load(){
   const ticket=++serial;
   boat?.hide();ready=false;canvas.style.visibility='hidden';root.classList.remove('water-ready');
   const size=mode.matches?'phone':'wide';
   const urls=['glass-','mirror-','mask-'].map(x=>x+size).concat('basin','steps');
   const sources=await Promise.all(urls.map(async x=>{
     const im=new Image();im.src='assets/'+x+'.webp';await im.decode();return im;
   }));
   if(ticket!==serial)return;
   sources.forEach((im,i)=>{
     const slot=i===4?6:i; // Units 4 and 5 hold the simulation and pool boundary.
     unit(slot,textures[i]);
     gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);
     for(const dir of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])
       gl.texParameteri(gl.TEXTURE_2D,dir,i===3?gl.MIRRORED_REPEAT:gl.CLAMP_TO_EDGE);
     gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
     gl.uniform1i(U[['glassMap','mirrorMap','maskMap','tiles','stairMap'][i]],slot);
   });
   maskImage=sources[2];cols=0;ready=true;canvas.style.visibility='';root.classList.add('water-ready');resize();
 }
 function init(){load().catch(()=>{canvas.style.visibility='hidden';});}
 mode.addEventListener('change',init);
 addEventListener('resize',resize);
 addEventListener('scroll',()=>{followMouse();refresh();},{passive:true});
 root.addEventListener('pointerleave',leavePool);
 addEventListener('blur',leavePool);
 addEventListener('pointercancel',leavePool);
 addEventListener('pointerout',e=>{if(!e.relatedTarget)leavePool();});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)leavePool();});
 document.addEventListener('keydown',leavePool);
 document.addEventListener('toggle',()=>followMouse(),true);
 addEventListener('pointerdown',interact,{passive:true});addEventListener('pointermove',interact,{passive:true});
 document.addEventListener('visibilitychange',refresh);
 new MutationObserver(refresh).observe(root,{attributes:true,attributeFilter:['data-motion']});
 canvas.addEventListener('webglcontextlost',()=>{leavePool();ready=false;canvas.style.visibility='hidden';root.classList.remove('water-ready');});
 new ResizeObserver(()=>{if(ready)rebuildCoast()}).observe(document.body);
 init();
})();
