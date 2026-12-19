(() => {
 const root=document.getElementById('papers');
 const tabs=[...root.querySelectorAll('[role=tab]')],panels=[...root.querySelectorAll('article')];
 const figure=root.querySelector('.figures'),zoom=root.querySelector('.zoom');
 const browse=root.querySelector('.browse');
 let active=0;
 function pick(n,focus=false){
   active=(n+tabs.length)%tabs.length;
   tabs.forEach((btn,i)=>{
     btn.setAttribute('aria-selected',i===active);
     btn.tabIndex=i===active?0:-1;
     panels[i].hidden=i!==active;
   });
   if(focus)tabs[active].focus({preventScroll:true});
 }
 tabs.forEach((btn,i)=>{
   btn.onclick=()=>pick(i);
   panels[i].querySelector('.figure').onclick=()=>{
     const img=panels[i].querySelector('img').cloneNode();
     img.loading='eager';
     zoom.querySelector('div').replaceChildren(img);
     zoom.showModal();
   };
 });
 zoom.onclick=e=>{if(e.target===zoom||e.target.tagName==='IMG')zoom.close()};
 browse.hidden=false;
 browse.children[0].onclick=()=>pick(active-1);
 browse.children[1].onclick=()=>pick(active+1);
 root.querySelector('.paper-index').onkeydown=e=>{
   const next={ArrowUp:active-1,ArrowDown:active+1,ArrowLeft:active-1,ArrowRight:active+1,Home:0,End:tabs.length-1}[e.key];
   if(next!==undefined){e.preventDefault();pick(next,true)}
 };
 let x,until=0;
 figure.onpointerdown=e=>{x=e.clientX};
 figure.onpointerup=e=>{
   if(x===null||Math.abs(e.clientX-x)<45)return;
   pick(active+(e.clientX<x?1:-1));until=performance.now()+350;
 };
 figure.onpointercancel=()=>x=null;
 figure.addEventListener('click',e=>{if(performance.now()<until){e.stopPropagation();e.preventDefault()}},true);
 pick(0);
})();
