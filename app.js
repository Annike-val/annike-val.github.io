(() => {
  const root = document.documentElement;
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const motionButton = document.querySelector('.motion-toggle');
  const scene = document.querySelector('.word-scene');
  const lettering = document.querySelector('.type-lettering');
  const stream = window.typeStream;
  const paper = lettering?.querySelector('.typed-lines');
  const lines = paper ? Array.from(paper.querySelectorAll('text')) : [];
  const cursor = paper?.querySelector('.typing-cursor');
  const characters = lines.map(line => Array.from(line.textContent));
  let glyphs, cursorPositions, typingTimer;
  let typingRunning = false;
  let savedMotion = null;
  try { savedMotion = localStorage.getItem('dongli-motion'); } catch {}
  let motion = savedMotion === 'on' || (savedMotion !== 'off' && !preference.matches);
  let sceneVisible = !('IntersectionObserver' in window);
  let fontsReady = !document.fonts;


  const keyAction = lettering?.querySelector('[data-key-action]');
  const keyTravel = lettering?.querySelector('[data-key-travel]');
  const keyClip = lettering?.querySelector('[data-key-clip]');
  const keyWell = lettering?.querySelector('[data-key-well]');
  const hammer = lettering?.querySelector('[data-hammer]');
  const arm = lettering?.querySelector('[data-hammer-arm]');
  const highlight = lettering?.querySelector('[data-hammer-light]');
  const slug = lettering?.querySelector('[data-type-slug]');
  const keys = new Map();
  // Centres on the 780-unit photographic keyboard, including its slight perspective.
  for (const [row, xs, y] of [
    ['qwertyuiop', [167,220,273,325,376,426,478,526,576,627], 521],
    ['asdfghjkl', [178,230,282,334,386,438,492,546,597], 570],
    ['zxcvbnm', [196,247,302,357,409,463,518], 618]
  ]) {
    [...row].forEach((letter,i) => keys.set(letter, [xs[i], y+i*1.45, 42, 24]));
  }
  keys.set(' ', [370,676,447,23]);
  let strokeFrame = 0;

  function restMechanism() {
    cancelAnimationFrame(strokeFrame);
    strokeFrame = 0;
    keyAction?.setAttribute('visibility','hidden');
    hammer?.setAttribute('visibility','hidden');
  }

  function hitKey(character, print, release) {
    const key = keys.get(character.toLowerCase());
    if (!key || !keyAction) { print(); release(); return; }
    const [x,y,w,h] = key;
    const space = character === ' ';
    for (const surface of [keyClip,keyWell]) {
      surface.setAttribute('x',x-w/2);
      surface.setAttribute('y',y-h/2);
      surface.setAttribute('width',w);
      surface.setAttribute('height',h);
      surface.setAttribute('rx',space ? 7 : w/2);
      surface.setAttribute('ry',space ? 5 : h/2);
    }
    keyAction.setAttribute('visibility','visible');
    hammer.setAttribute('visibility',space ? 'hidden' : 'visible');
    const pivot = 420 + (x-390)*.24;
    const began = performance.now();
    let printed = false;
    function stroke(now) {
      const t = Math.min(1,(now-began)/186);
      const lift = t < .42 ? Math.sin(t/.42*Math.PI/2) : Math.cos((t-.42)/.58*Math.PI/2);
      keyTravel.setAttribute('transform','translate(0 '+(15*lift)+')');
      if (!space) {
        const endX = pivot + (423-pivot)*lift;
        const endY = 399 - 116*lift;
        const path = 'M'+pivot+' 415 L'+endX+' '+endY;
        arm.setAttribute('d',path);
        highlight.setAttribute('d',path);
        slug.setAttribute('transform','translate('+endX+' '+endY+') rotate('+((1-lift)*(x-390)*.11)+')');
      }
      if (!printed && t >= .42) { printed = true; print(); }
      if (t < 1) strokeFrame = requestAnimationFrame(stroke);
      else { restMechanism(); release(); }
    }
    stroke(began);
  }

  function prepareType() {
    // Cache advances while the font is ready, avoiding SVG layout reads mid-stroke.
    const measure = document.createElement('canvas').getContext('2d');
    cursorPositions = lines.map((line, index) => {
      measure.font = getComputedStyle(line).font;
      const offsets = characters[index].map((_, count) =>
        measure.measureText(characters[index].slice(0, count + 1).join('')).width);
      const total = offsets[offsets.length - 1] || 1;
      const length = line.hasAttribute('textLength') ? Number(line.getAttribute('textLength')) : total;
      return [0, ...offsets.map(offset => offset * length / total)];
    });
    glyphs = lines.map((line, index) => {
      const spans = characters[index].map(character => {
        const span = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
        span.textContent = character;
        return span;
      });
      line.replaceChildren(...spans);
      return spans;
    });
  }

  function placeCursor(row, count) {
    if (!cursor) return;
    const line = lines[row];
    const x = Number(line.getAttribute('x')) + cursorPositions[row][count];
    cursor.setAttribute('x', x + 2);
    cursor.setAttribute('y', Number(line.getAttribute('y')) + 4);
  }

  function syncInk(active) {
    if (!lines.length) return;
    if (!active || !sceneVisible || !fontsReady) {
      typingRunning = false;
      clearTimeout(typingTimer);
      restMechanism();
      typingTimer = undefined;
      if (glyphs) for (const row of glyphs) for (const letter of row) letter.removeAttribute('opacity');
      cursor?.setAttribute('opacity', '0');
      return;
    }
    if (typingRunning) return;
    if (!glyphs) prepareType();
    typingRunning = true;

    function newSheet() {
      for (const row of glyphs) for (const letter of row) letter.setAttribute('opacity', '0');
      let row = 0, count = 0;
      placeCursor(row, count);
      cursor?.setAttribute('opacity', '1');
      function strike() {
        hitKey(characters[row][count], () => {
          glyphs[row][count].removeAttribute('opacity');
          count++;
          placeCursor(row, count);
        }, () => {
          if (count < glyphs[row].length) {
            typingTimer = setTimeout(strike, 18);
          } else if (row + 1 < lines.length) {
            typingTimer = setTimeout(() => {
              row++; count = 0;
              placeCursor(row, count);
              typingTimer = setTimeout(strike, 180);
            }, 350);
          } else {
            cursor?.setAttribute('opacity', '0');
            typingTimer = setTimeout(newSheet, 2350);
          }
        });
      }
      typingTimer = setTimeout(strike, 280);
    }
    newSheet();
  }

  function sync() {
    const active = motion && !document.hidden;
    syncInk(active);
    stream?.setActive(active && sceneVisible);
  }

  function applyMotion() {
    root.dataset.motion = motion ? 'on' : 'off';
    const label = motion ? 'Pause animations' : 'Play animations';
    motionButton.setAttribute('aria-label', label);
    motionButton.title = label;
    motionButton.dataset.paused = String(!motion);
    sync();
  }

  motionButton.hidden = false;
  motionButton.addEventListener('click', () => {
    motion = !motion;
    savedMotion = motion ? 'on' : 'off';
    try { localStorage.setItem('dongli-motion', savedMotion); } catch {}
    applyMotion();
  });
  preference.addEventListener('change', () => {
    if (savedMotion === 'on' || savedMotion === 'off') return;
    motion = !preference.matches;
    applyMotion();
  });
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target === scene) sceneVisible = entry.isIntersecting;
      }
      sync();
    }, { rootMargin: '120px 0px' });
    observer.observe(scene);
  }
  document.fonts?.ready.then(() => { fontsReady = true; sync(); });
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pagehide', () => {
    syncInk(false);
    stream?.setActive(false);
  });
  window.addEventListener('pageshow', sync);
  applyMotion();
})();
