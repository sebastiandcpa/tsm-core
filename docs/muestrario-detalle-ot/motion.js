/* Movimiento de la demostración: visible por petición del usuario y opcional. */
window.OT_MOTION=(()=>{
  const jobs=new Set();
  const ease=t=>1-Math.pow(1-t,4);
  function tween(node,duration,paint,done){
    const started=performance.now();let frame;
    const job={cancel(){cancelAnimationFrame(frame);jobs.delete(job);done?.()}};jobs.add(job);
    function tick(now){if(!node.isConnected){job.cancel();return}const t=Math.min((now-started)/duration,1);paint(ease(t),t);if(t<1)frame=requestAnimationFrame(tick);else{jobs.delete(job);done?.()}}
    frame=requestAnimationFrame(tick);return job;
  }
  function clear(){jobs.forEach(j=>j.cancel());jobs.clear()}
  function enter(root,letter,enabled){
    clear();if(!enabled||!root)return;
    const section=root.querySelector('.section-design')||root;
    const nodes=[...section.querySelectorAll(':scope > *, .reader > *, .route-line > button, .record-card, .team-portraits > .person')].filter(n=>n.getBoundingClientRect().top<innerHeight+100).slice(0,18);
    nodes.forEach((node,i)=>{const delay=Math.min(i*24,160),distance=letter==='B'?32:letter==='D'?20:16;
      tween(node,500+delay,(p,raw)=>{const q=ease(Math.max(0,(raw*(500+delay)-delay)/500));node.style.opacity=String(.65+.35*q);node.style.transform=letter==='B'?`translateX(${(i%2?-1:1)*distance*(1-q)}px)`:letter==='C'?`translateY(${10*(1-q)}px) scale(${.975+.025*q})`:`translateY(${distance*(1-q)}px)`},()=>{node.style.removeProperty('opacity');node.style.removeProperty('transform')});
    });
    section.querySelectorAll('.meter>span').forEach(node=>tween(node,760,p=>node.style.transform=`scaleX(${.08+.92*p})`,()=>node.style.removeProperty('transform')));
    const surfaces=[...section.querySelectorAll('.lit-surface,.reader,.document-paper')].slice(0,3);surfaces.forEach(node=>{const beam=document.createElement('i');beam.className='interaction-light';beam.setAttribute('aria-hidden','true');node.append(beam);tween(beam,1100,(p,t)=>{beam.style.transform=`translateX(${-120+400*p}%) rotate(18deg)`;beam.style.opacity=String(Math.sin(Math.PI*t)*.8)},()=>beam.remove())});
    const ink=document.querySelector('#demo-dock .motion-progress');if(ink)tween(ink,1100,p=>ink.style.transform=`scaleX(${p})`,()=>ink.style.transform='scaleX(0)');
  }
  function fold(details){
    const existing=details._motion;if(existing)existing.cancel();
    let content=details.querySelector(':scope>.fold-body');
    if(!content){content=document.createElement('div');content.className='fold-body';[...details.children].filter(n=>n.tagName!=='SUMMARY').forEach(n=>content.append(n));details.append(content)}
    const close=details.open;if(!close)details.open=true;
    const full=content.scrollHeight,start=close?content.getBoundingClientRect().height:0,end=close?0:full;
    content.style.height=start+'px';content.style.overflow='hidden';
    details._motion=tween(content,300,p=>{content.style.height=(start+(end-start)*p)+'px';content.style.opacity=String(close?1-.3*p:.7+.3*p)},()=>{if(close)details.open=false;content.style.removeProperty('height');content.style.removeProperty('overflow');content.style.removeProperty('opacity');details._motion=null});
  }
  document.addEventListener('click',e=>{const summary=e.target.closest('summary');if(!summary||document.documentElement.dataset.motion==='off')return;e.preventDefault();fold(summary.parentElement)},true);
  return {enter,clear};
})();
