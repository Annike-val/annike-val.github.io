import * as T from './vendor/three.mjs';

const tau = 2 * Math.PI;
const clamp = T.MathUtils.clamp;

// Loft an outer hull and the recessed cockpit from elliptical cross sections.
// Each section gives the height, half-length, half-beam and fore/aft offset.
function shell(sections) {
  const vertices = [], indices = [], count = 48;
  sections.forEach(([y, a, b, x], row) => {
    for (let i = 0; i < count; i++) {
      const theta = tau * i / count;
      vertices.push(x + a * Math.cos(theta), y, b * Math.sin(theta));
      if (!row) continue;
      const j = (row - 1) * count + i, k = (row - 1) * count + (i + 1) % count;
      indices.push(j, j + count, k, k, j + count, k + count);
    }
  });
  const mesh = new T.BufferGeometry();
  mesh.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

function boatModel() {
  const boat = new T.Group();
  const paint = (color, shine = 0x45413b) =>
    new T.MeshPhongMaterial({color, specular: shine, shininess: 45});
  const yellow = paint(0xffce20), wing = paint(0xffbc15), orange = paint(0xff681b);
  const cream = paint(0xfff1c6), blush = paint(0xff8b60), seat = paint(0x1a9991);
  const dark = paint(0x2a170d, 0x080809), white = new T.MeshBasicMaterial({color: 0xffffff});
  const sphere = new T.SphereGeometry(1, 36, 26);
  function part(geometry, material, x = 0, y = 0, z = 0) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    boat.add(mesh);
    return mesh;
  }
  function oval(material, x, y, z, a, b, c) {
    const mesh = part(sphere, material, x, y, z);
    mesh.scale.set(a, b, c);
    return mesh;
  }

  // One continuous, plump yellow hull surrounds the little mint seat.
  part(shell([[-.045,1.04,.79,-.065],[.03,1.17,.90,-.065],[.15,1.25,.99,-.075],
              [.32,1.29,1.03,-.08],[.50,1.26,1.00,-.09],[.64,1.18,.93,-.10],
              [.76,1.06,.82,-.12],[.84,.90,.70,-.21],[.865,.74,.62,-.30],
              [.84,.57,.52,-.43]]),yellow);
  part(shell([[.84,.57,.52,-.43],[.805,.53,.48,-.43],[.66,.48,.43,-.43]]),cream);
  oval(seat,-.43,.645,0,.50,.083,.46);
  oval(yellow,-1.22,.57,0,.35,.21,.29).rotation.z = -.67;
  // Big round head, tiny bill and a single curved wing on each side.
  oval(yellow,.63,1.37,0,.825,.815,.85);
  oval(orange,1.445,1.275,0,.36,.151,.375).rotation.z = .035;
  for (const side of [-1,1]) {
    oval(dark,1.303,1.496,.479*side,.111,.125,.111);
    oval(white,1.363,1.571,.522*side,.033,.033,.033);
    const cheek=oval(blush,1.188,1.292,.625*side,.047,.078,.143);
    cheek.rotation.y=-side*.78;
    oval(wing,-.16,.484,.95*side,.503,.247,.16).rotation.z = -.26;
  }
  return boat;
}

// A small orthographic view travels with the actual pointer. Steering and
// bobbing only rotate the model, so the cursor never lags behind a click.
export function createDuck() {
  const renderer = new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
  const canvas = renderer.domElement;
  canvas.id = 'duck-boat';
  canvas.setAttribute('aria-hidden','true');
  canvas.hidden = true;
  renderer.setSize(336,336,false);
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-2.1,2.1,2.67,-1.53,.1,20);
  const sun = new T.DirectionalLight(0xfff1d9,2.05);
  sun.position.set(-3,7,4);
  const backlight = new T.DirectionalLight(0xffffee,1.25);
  backlight.position.set(3,3,-5);
  scene.add(sun,backlight,new T.HemisphereLight(0xfffbf2,0x94bab0,1.45));
  const pivot = new T.Group(), boat = boatModel();
  pivot.add(boat);
  scene.add(pivot);
  // Soft contact shadow and a broken waterline under the bow.
  const contact = new T.Mesh(new T.PlaneGeometry(4,3.16),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{speed:{value:0},phase:{value:0}},
    vertexShader:`varying vec2 p;
      void main(){p = (uv-.5)*vec2(3.13,3.17);
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p;
      uniform float speed, phase;
      void main(){
        float r=length(p);
        float theta=atan(p.y,p.x);
        float shade=.61*(1.-smoothstep(.77,1.39,r));
        float d=r-.99-.028*sin(theta*7.+phase)-.024*sin(theta*13.-phase);
        float line=(1.-smoothstep(.014,.083,abs(d)))*(.4+.6*speed);
        line*=smoothstep(-.95,.8,p.x+.33*sin(10.*theta+phase));
        gl_FragColor=vec4(mix(vec3(.01,.18,.16),vec3(.9,1.,.96),line),max(shade,line));
      }`
  }));
  contact.rotation.x = -Math.PI/2;
  contact.position.set(-.08,-.034,0);
  pivot.add(contact);
  document.body.append(canvas);

  const root = document.documentElement;
  let last=0, idle=0, yaw=.76, course=.76, speed=0, nod=0, phase=0;
  let x=0, y=0, size=0, elevation=0, lastX, lastY, lastWake=0;
  function hide() {
    if (canvas.hidden) return;
    canvas.hidden=true;
    root.classList.remove('duck-cursor');
    last=lastWake=speed=nod=idle=0;
  }
  canvas.addEventListener('webglcontextlost',hide);
  function frame(now, moving, wake) {
    if (canvas.hidden) return;
    const dt=last ? clamp((now-last)/1000,.001,.06) : 1/60;
    last=now;
    const dx=x-lastX, dy=y-lastY, distance=Math.hypot(dx,dy);
    if (distance>1.2) {
      idle=0;
      course=Math.atan2(dy/Math.sin(elevation),dx);
      lastX=x;lastY=y;
    }
    // After coasting, face the viewer from whichever side is closer.
    idle+=dt;
    const resting=moving && idle>.72;
    const aim=resting ? (Math.cos(course)>0 ? .79 : Math.PI-.79) : course;
    const turn=Math.atan2(Math.sin(aim-yaw),Math.cos(aim-yaw));
    if (moving) {
      phase+=dt;
      speed+=(Math.min(1,distance/dt/700)-speed)*(1-Math.exp(-dt*12));
      yaw+=turn*(1-Math.exp(-dt*(resting?3.4:16)));
      nod*=Math.exp(-dt*6.5);
      if (distance>1.2 && now-lastWake>36) {
        // Displace two strips of water aft. Projection is the same as the camera.
        const c=Math.cos(yaw),s=Math.sin(yaw),unit=size/4.2;
        for(const side of [-1,1]) {
          wake(x-unit*(.9*c+side*.72*s), y+unit*(side*.72*c-.9*s)*Math.sin(elevation),speed);
        }
        lastWake=now;
      }
    } else {yaw=course;speed=nod=0;}
    pivot.rotation.y=-yaw;
    boat.rotation.x=.038*Math.sin(2.83*phase)+clamp(turn*.14,-.19,.19)*speed;
    boat.rotation.z=.036*Math.sin(2.05*phase)+.054*speed-.22*nod;
    boat.position.y=.028*Math.sin(3.32*phase)-.065*nod;
    contact.material.uniforms.speed.value=speed;
    contact.material.uniforms.phase.value=phase*2;
    renderer.render(scene,camera);
  }
  function move(px,py,depth,down,moving) {
    if(renderer.getContext().isContextLost())return;
    x=px; y=py;
    const nextSize=Math.round(clamp(innerWidth*.14,146,194)*(.67+.33*depth));
    if(size!==nextSize) {
      size=nextSize;
      canvas.style.width=size+'px';
    }
    const angle=.31+depth*.26;
    if(elevation!==angle){
      elevation=angle;
      camera.position.set(0,8*Math.sin(angle),8*Math.cos(angle));
      camera.lookAt(0,0,0);
    }
    canvas.style.transform='translate3d('+(x-.5*size)+'px,'+(y-2.67/4.2*size)+'px,0)';
    const entering=canvas.hidden;
    if(entering) {
      lastX=x;lastY=y;
      yaw=course=.76;
      canvas.hidden=false;
    }
    if(entering || !moving)frame(performance.now(),false);
    if(down && moving)nod=1;
    if(entering)root.classList.add('duck-cursor');
  }
  return {move,hide,frame};
}
