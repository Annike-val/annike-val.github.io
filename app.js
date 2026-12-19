(() => {
  const root = document.documentElement, header = document.querySelector('.site-header');
  const toggle = document.querySelector('.motion-toggle');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let saved = null;
  try { saved = localStorage.getItem('dongli-motion'); } catch {}
  function sync() {
    const active = saved ? saved === 'on' : !reduce.matches;
    root.dataset.motion = active ? 'on' : 'off';
    toggle.title = active ? 'Pause animations' : 'Play animations';
    toggle.setAttribute('aria-label',toggle.title);
    toggle.hidden = false;
  }
  sync();
  toggle.onclick = () => {
    saved = root.dataset.motion === 'on' ? 'off' : 'on';
    try { localStorage.setItem('dongli-motion',saved); } catch {}
    sync();
  };
  reduce.addEventListener('change',()=>{saved = null;sync()});
  const links = [...header.querySelectorAll('nav a')];
  const sections = links.map(a=>document.querySelector(a.hash));
  const clock = document.querySelector('.local-time time');
  const time = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  function tick(){ clock.textContent = time.format(new Date()); }
  tick();setInterval(tick,1000);
  function update() {
    header.classList.toggle('solid',window.scrollY>14);
    const active = sections.findLastIndex(el=>el.getBoundingClientRect().top <= Math.max(120,innerHeight*.31));
    links.forEach((a,i)=>{ if (i===active) a.setAttribute('aria-current','location');else a.removeAttribute('aria-current'); });
  }
  addEventListener('scroll',update,{passive:true});addEventListener('resize',update);update();
})();
const portraitView = document.querySelector('.portrait-zoom');
document.querySelector('.photo-frame').onclick = () => portraitView.showModal();
portraitView.onclick = e => {
  if(e.target===portraitView || e.target.tagName==='IMG')portraitView.close();
};
