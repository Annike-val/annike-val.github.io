import * as T from './vendor/three.mjs';
import { RoomEnvironment } from './vendor/room.mjs';

const ring=document.querySelector('.lifebuoy'),zone=ring.parentElement;
const stops=[...document.querySelectorAll('.stops button')];
const root=document.documentElement;
const moving=()=>root.dataset.motion!=='off';
let station;
function select(i) {
  stops.forEach((b,k)=>b.setAttribute('aria-pressed',String(k===i)));
  station?.(i);
}
stops.forEach((b,i)=>{
  b.onclick=()=>select(i);
  b.onkeydown=e=>{
    if(!['ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();
    const j=(i+(e.key==='ArrowUp'?-1:1)+stops.length)%stops.length;
    stops[j].focus({preventScroll:true});select(j);
  };
});
const pi=Math.PI;
function build(){
 const gl=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
 ring.prepend(gl.domElement);
 gl.setPixelRatio(Math.min(2,devicePixelRatio));
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1.76,1.76,1.76,-1.76,.1,16);
 camera.position.z=6;
 const pm=new T.PMREMGenerator(gl),room=new RoomEnvironment();
 scene.environment=pm.fromScene(room,.025).texture;scene.environmentIntensity=.62;
 room.dispose();pm.dispose();
 const sun=new T.DirectionalLight(0xfff1df,2.1);sun.position.set(-3,5,7);
 const bounce=new T.DirectionalLight(0x86e8d7,1.65);bounce.position.set(4,-3,-5);
 scene.add(sun,bounce,new T.HemisphereLight(0xf8ffff,0x86c9c2,.82));
 const buoy=new T.Group();scene.add(buoy);
 const enamel=new T.MeshPhysicalMaterial({color:0xdb4b21,roughness:.4,clearcoat:.24,clearcoatRoughness:.35});
 const pinstripe=new T.MeshStandardMaterial({color:0xbe431d,roughness:.55});
 const stripe=new T.MeshStandardMaterial({color:0xf5f2dd,roughness:.48});
 const cord=new T.MeshStandardMaterial({color:0xf5edd8,roughness:.7});
 function piece(geo,m){
   const o=new T.Mesh(geo,m);buoy.add(o);return o;
 }
 piece(new T.TorusGeometry(1,.333,64,144),enamel);
 piece(new T.TorusGeometry(1.33,.014,8,144),pinstripe);
 piece(new T.TorusGeometry(.673,.014,8,144),pinstripe);
 function arc(phase,span,r,m) {
   const part=piece(new T.TorusGeometry(1,r,52,32,span),m);
   part.rotation.z=phase-span/2;
 }
 // Four taped eyes and a twisted three-strand grab line, curved between eyes.
 for(let j=0;j<4;j++){
   const a=pi*j/2;
   arc(a,.386,.345,stripe);
   for(const k of [-1,1]){
     arc(a+k*.184,.009,.349,cord);
     arc(a+k*.232,.022,.335,stripe);
     const loop=piece(new T.TorusGeometry(.073,.024,12,24),stripe);
     loop.position.set(1.355*Math.cos(a+k*.12),1.355*Math.sin(a+k*.12),.065);
     loop.rotation.z=a+k*.12;loop.rotateX(pi/2);
   }
 }
 for(let j=0;j<3;j++){
   const points=[];
   for(let i=0;i<720;i++){
     const a=i*2*pi/720,twist=2*pi*j/3+90*a;
     const r=1.348+.182*Math.pow(Math.sin(2*a),2)+.018*Math.cos(twist);
     points.push(new T.Vector3(r*Math.cos(a),r*Math.sin(a),.065+.018*Math.sin(twist)));
   }
   piece(new T.TubeGeometry(new T.CatmullRomCurve3(points,true),720,.021,7,true),cord);
 }
 ring.hidden=false;
 let w,h,d,x,y,vx=0,vy=0,spin=.13,turn=.52,phase=0,goal=null,drag=null,raf=0,last=0,visible=false,trail=0;
 const clamp=(v,a,b)=>Math.min(Math.max(a,v),Math.max(a,b));
 function ripple(force=1){
   const r=ring.getBoundingClientRect(),speed=Math.hypot(vx,vy)||1;
   for(const k of [-1,1]){
     const angle= Math.atan2(vy,vx)+k*1.25;
     window.dispatchEvent(new CustomEvent('buoy-wave',{detail:{x:r.left+d*(.5+.34*Math.cos(angle)),y:r.top+d*(.5+.34*Math.sin(angle)),force}}));
   }
 }
 function request(){if(!raf&&visible&&!document.hidden)raf=requestAnimationFrame(draw)}
 function update(){
   const a=zone.clientWidth,b=zone.clientHeight;
   x=w?x*a/w:a*.52;y=h?y*b/h:b*.46;
   w=a;h=b;d=ring.offsetWidth;
   gl.setSize(d,d,false);request();
 }
 function paint(){
   ring.style.transform='translate3d('+(x-d*.5)+'px,'+(y-d*.5)+'px,0)';
   buoy.rotation.set(.13+Math.sin(phase*1.24)*.078+clamp(vy*.00012,-.16,.16),.08*Math.cos(phase*1.54)-clamp(vx*.00012,-.16,.16),turn);
   gl.render(scene,camera);
 }
 function draw(now){
   raf=0;if(!visible||document.hidden)return;
   const dt=Math.min(.044,(now-last)/1000);last=now;
   if(moving()){
     phase+=dt;
     if(!drag){
       if(goal){
         vx+=(goal.x-x)*dt*23;vy+=(goal.y-y)*dt*23;
         if(Math.hypot(goal.x-x,goal.y-y)<1&&Math.hypot(vx,vy)<8)goal=null;
       } else {
         vx+=dt*8*Math.sin(phase*.89);vy+=dt*7*Math.cos(phase*1.16);
       }
       const dragFactor=Math.exp(-(goal?7:1.62)*dt);
       vx*=dragFactor;vy*=dragFactor;x+=vx*dt;y+=vy*dt;
     }
     spin=spin*Math.exp(-1.37*dt);
     turn+=dt*(spin+.052*Math.sin(phase*.54));
   }else{vx=vy=spin=0;goal=null}
   const r=.43*d;
   let collision=false;
   if(x<r||x>w-r){vx*=-.66;collision=true;}
   if(y<r||y>h-r){vy*=-.66;collision=true;}
   x=clamp(x,r,w-r);y=clamp(y,r,h-r);
   paint();
   if(now-trail>76&&Math.hypot(vx,vy)>25){
     ripple(collision?1.55:Math.min(1,Math.hypot(vx,vy)/280));trail=now;
   }
   if(moving())request();
 }
 station=i=>{
   const r=.44*d;
   const vertical=h>w*.64;
   const progress=i/(stops.length-1);
   goal={x:vertical?w*(.42+.17*Math.sin(i*1.93)):r+(w-2*r)*progress,y:vertical?r+(h-2*r)*progress:h*.5};
   if(!moving()){x=goal.x;y=goal.y;goal=null;}
   spin+=.56;request();
 };
 ring.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0)return;
   ring.setPointerCapture(e.pointerId);goal=null;
   drag={x:e.clientX,y:e.clientY,time:e.timeStamp,distance:0};
   vx=vy=0;
 };
 ring.onpointermove=e=>{
   if(!drag||!e.isPrimary)return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y,dt=Math.max(.008,(e.timeStamp-drag.time)*.001);
   x+=dx;y+=dy;
   vx=clamp(.36*vx+.64*dx/dt,-1450,1450);vy=clamp(.36*vy+.64*dy/dt,-1450,1450);
   spin=clamp(vx/360,-3.1,3.1);
   drag={x:e.clientX,y:e.clientY,time:e.timeStamp,distance:drag.distance+Math.hypot(dx,dy)};
   request();
 };
 function twirl(){if(moving()){spin=4.6;ripple(1.6)}else{turn+=pi/6}request()}
 ring.onpointerup=e=>{
   if(!drag)return;
   if(e.timeStamp-drag.time>96)vx=vy=0;
   if(drag.distance<5)twirl();
   drag=null;request();
 };
 ring.onlostpointercapture=()=>drag=null;
 ring.onclick=e=>{if(e.detail===0)twirl()};
 ring.onkeydown=e=>{
   const dir={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
   if(!dir)return;
   e.preventDefault();goal=null;
   if(moving()){vx+=dir[0]*360;vy+=dir[1]*360}else{x+=dir[0]*40;y+=dir[1]*40}
   request();
 };
 new ResizeObserver(update).observe(zone);
 new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;request()}).observe(zone);
 new MutationObserver(request).observe(root,{attributes:true,attributeFilter:['data-motion']});
 document.addEventListener('visibilitychange',request);
 update();
}
if(document.createElement('canvas').getContext('webgl2'))build();
