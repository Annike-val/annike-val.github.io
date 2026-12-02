(() => {
  "use strict";

  const canvas = document.querySelector("canvas[data-type-stream]");
  const ctx = canvas?.getContext("2d");
  const biography = document.querySelector("[data-biography]");
  const overlay = document.querySelector(".type-lettering");
  if (!ctx || !overlay || !biography?.textContent.trim()) return;

  const moon = document.querySelector("[data-moon]");
  const words = biography.textContent.trim().split(/\s+/);
  const letters = words.map(word => Array.from(word));
  const serif = '"Instrument Serif", Baskerville, Georgia, serif';
  const bookSerif = 'Baskerville, Georgia, serif';
  const W = 1000, H = 1120, TAU = 2 * Math.PI;
  const samples = 200;
  const cadence = 1.75;
  const glyphSize = 64;
  const characters = [...new Set(letters.flat())];
  const characterIndex = new Map(characters.map((char, i) => [char, i]));
  const glyphSheet = document.createElement("canvas");
  const sprites = [];
  function paintGlyphSheet() {
    const cell = 96;
    glyphSheet.width = characters.length * cell;
    glyphSheet.height = 8 * cell;
    const ink = glyphSheet.getContext("2d");
    ink.textAlign = "center";
    ink.textBaseline = "middle";
    // Each row holds a font, weight of ink and window/background colour.
    for (let row = 0; row < 8; row++) {
      const fine = row & 2;
      ink.font = (row & 1 ? "italic " : "") + glyphSize + "px " + (fine ? bookSerif : serif);
      ink.fillStyle = row & 4 ? (fine ? "#dce4dc" : "#fff6da") : (fine ? "#31483c" : "#122b20");
      sprites[row] = characters.map((char, i) => {
        const x = (i + .5) * cell, y = (row + .5) * cell;
        ink.fillText(char, x, y);
        const m = ink.measureText(char);
        const left = -Math.ceil(m.actualBoundingBoxLeft) - 2;
        const top = -Math.ceil(m.actualBoundingBoxAscent) - 2;
        return { x: x + left, y: y + top, left, top,
          w: Math.ceil(m.actualBoundingBoxRight) + 2 - left,
          h: Math.ceil(m.actualBoundingBoxDescent) + 2 - top };
      });
    }
  }
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const wrap = i => (i % words.length + words.length) % words.length;

  function smooth(a, b, x) {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  let routes = [], masks = [], glyphs = [];
  let active = false, visible = true, raf = 0, previous = 0, time = 0;
  let width = 0, height = 0, typeScale = 1;
  let cursor = 0, emission = 0;

  function readRoutes() {
    const found = [];
    for (const path of overlay.querySelectorAll("path[data-glyph-route]")) {
      const length = path.getTotalLength();
      if (!length) continue;
      const points = new Float32Array((samples + 1) * 2);
      for (let i = 0; i <= samples; i++) {
        const p = path.getPointAtLength(i * length / samples);
        points[i*2] = p.x;
        points[i*2 + 1] = p.y;
      }
      found.push({ points, period: [8.2, 9.4, 7.8, 10.1][found.length % 4],
        pageStart: Number(path.dataset.paperStart || .43), pageEnd: Number(path.dataset.paperEnd || .76) });
    }
    const changedCount = found.length !== routes.length;
    routes = found;
    if (changedCount) seedGlyphs();
  }

  function seedGlyphs() {
    let state = 273;
    function rand() {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    }
    glyphs = [];
    routes.forEach((route, lane) => {
      const count = [42, 34, 40, 31][lane % 4];
      const gaps = Array.from({length: count}, (_,i) => .7 + rand()*.9 + (i%5 === 1 ? 2 : 0));
      const span = gaps.reduce((a,b) => a + b, 0);
      let phase = [.012,.041,.07,.103][lane % 4];
      gaps.forEach((gap,i) => {
        glyphs.push({ lane, phase: phase % 1, cycle: 0, source: wrap(i + 7*lane),
          char: Math.floor(rand()*251), wave: rand()*TAU, lean: rand()-.5, weight: rand(),
          italic: rand() < .36, fine: rand() < .13, light: null });
        phase += gap / span;
      });
    });
  }

  function readMasks() {
    const boxes = [];
    const rootMatrix = overlay.getScreenCTM()?.inverse();
    for (const node of overlay.querySelectorAll("text")) {
      try {
        const bounds = node.getBBox();
        if (!bounds.width || !bounds.height) continue;
        const local = rootMatrix?.multiply(node.getScreenCTM());
        const corners = [[bounds.x,bounds.y], [bounds.x+bounds.width,bounds.y],
          [bounds.x,bounds.y+bounds.height], [bounds.x+bounds.width,bounds.y+bounds.height]];
        const points = corners.map(([x,y]) => local ? {x:local.a*x+local.c*y+local.e, y:local.b*x+local.d*y+local.f} : {x,y});
        boxes.push({ l: Math.min(...points.map(p=>p.x)), r: Math.max(...points.map(p=>p.x)),
          t: Math.min(...points.map(p=>p.y)), b: Math.max(...points.map(p=>p.y)) });
      } catch { /* A detached or temporarily unmeasurable line can be measured on resize. */ }
    }
    masks = boxes;
  }

  // The window has sloping top and bottom edges in the stage coordinate system.
  function onWindow(x,y) {
    const t = (x - 414) / 479;
    return t >= 0 && t <= 1 && y >= 94 - 79*t && y <= 410 - 97*t;
  }

  function clearance(x,y,r) {
    let opacity = 1;
    for (const box of masks) {
      const dx = Math.max(box.l - x, x - box.r, 0);
      const dy = Math.max(box.t - y, y - box.b, 0);
      opacity = Math.min(opacity,smooth(r*.55+2,r*.55+14,Math.hypot(dx,dy)));
    }
    return opacity;
  }

  function motionEnabled() {
    const setting = document.documentElement.dataset.motion;
    return setting ? setting === "on" : !reduce.matches;
  }
  function canMove() { return active && visible && !document.hidden && motionEnabled() && routes.length; }

  function cue(index) {
    if (index === cursor) return;
    cursor = index;
    for (const p of glyphs) {
      const u = (p.phase + time / routes[p.lane].period) % 1;
      if (u < .14) p.source = wrap(index + Math.floor(u * 12));
    }
  }

  function draw() {
    if (!width || !height) return;
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,width,height);
    ctx.setTransform(width/W,0,0,height/H,0,0);


    const swing = Math.sin(time*1.03);
    const moonX = 19*swing, moonY = 9*Math.sin(time*1.48);
    moon?.setAttribute("transform", `translate(${moonX} ${moonY}) rotate(${13*swing} 550 183)`);

    for (const p of glyphs) {
      const route = routes[p.lane];
      const flight = p.phase + time/route.period, cycle = Math.floor(flight), u = flight - cycle;
      if (cycle !== p.cycle) {
        p.cycle = cycle;
        p.source = emission % 2 ? wrap(cursor + p.lane) : wrap(Math.floor(emission / 2));
        emission++;
        p.light = null;
      }
      // The pause at birth and gradual acceleration echo the curl of each spline.
      const arc = u - .027*Math.sin(TAU*u);
      const position = Math.min(samples-.0001,arc*samples);
      const i = Math.floor(position)*2, mix = position - Math.floor(position), pts = route.points;
      const dx = pts[i+2]-pts[i], dy = pts[i+3]-pts[i+1], length = Math.hypot(dx,dy) || 1;
      const tx = dx/length, ty = dy/length;
      const lift = smooth(.015,.17,u), scatter = (3 + u*17 + 8*Math.sin(u*12+time*1.4)**2)*lift;
      const flutter = Math.sin(u*21+time*1.3+p.wave)*scatter + p.lean*scatter*.65
        + 18*Math.sin(u*16-time*1.7)*lift;
      const tether = 1 - smooth(0,.22,u);
      const x = pts[i]+mix*dx - ty*flutter + tether*moonX;
      const y = pts[i+1]+mix*dy + tx*flutter + tether*moonY;
      const onPage = smooth(route.pageStart-.06,route.pageStart+.055,u) * (1-smooth(route.pageEnd-.03,route.pageEnd+.08,u));
      const size = (14 + 15*u + 15*p.weight + 9*Math.sin(3*u)**2) * typeScale;
      const opacity = smooth(.008,.043,u)*(1-smooth(.91,.998,u)) * (.78+.21*p.weight)
        * clearance(x,y,size) * (p.lane === 3 ? .83 : 1);
      if (opacity < .035) continue;
      p.light = onWindow(x,y);
      const airAngle = .67*Math.sin(u*13+time*1.08+p.wave) + p.lean*.40;
      const baseline = Math.max(-.32,Math.min(.32,Math.atan(ty/(Math.abs(tx)<.03 ? .03 : tx))))*.65;
      const angle = airAngle*(1-onPage) + baseline*onPage + p.lean*.30*smooth(.77,.92,u);
      const token = letters[p.source];
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(angle);
      ctx.transform(1,0,-.20*onPage,1-.27*onPage,0,0);
      ctx.globalAlpha = opacity;
      const row = Number(p.italic) + 2 * Number(p.fine) + 4 * Number(p.light);
      const sprite = sprites[row][characterIndex.get(token[p.char % token.length])];
      const scale = size / glyphSize;
      ctx.drawImage(glyphSheet, sprite.x, sprite.y, sprite.w, sprite.h,
        sprite.left * scale, sprite.top * scale, sprite.w * scale, sprite.h * scale);
      ctx.restore();
    }
  }

  function measure() {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, Math.round(box.width*dpr));
    height = Math.max(1, Math.round(box.height*dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    typeScale = Math.max(1,Math.min(1.47,(W/box.width)**.41));
    readMasks();
    draw();
  }

  function tick(now) {
    raf = 0;
    if (!canMove()) { previous = 0; return; }
    time += previous ? Math.min(.08,(now-previous)/1000) : 0;
    previous = now;
    cue(wrap(Math.floor(time/cadence)));
    draw();
    raf = requestAnimationFrame(tick);
  }

  function sync() {
    if (!canMove()) {
      cancelAnimationFrame(raf);
      raf = previous = 0;
      draw();
    } else if (!raf) {
      previous = 0;
      raf = requestAnimationFrame(tick);
    }
  }

  window.typeStream = {
    setActive(on) { active = Boolean(on); sync(); }
  };
  paintGlyphSheet();
  readRoutes();
  measure();
  if ("ResizeObserver" in window) new ResizeObserver(measure).observe(canvas);
  else window.addEventListener("resize", measure);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => { visible=entry.isIntersecting; sync(); }).observe(canvas);
  }
  document.addEventListener("visibilitychange", sync);
  reduce.addEventListener("change", sync);
  document.fonts?.ready.then(() => {
    paintGlyphSheet();
    measure();
  });
})();
