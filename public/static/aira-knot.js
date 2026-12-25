// AIRA: a perspective-projected trefoil tube. No external models or GPU context.
(() => {
  const host = document.querySelector('#airaKnot');
  if (!host) return;
  const canvas = host.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx || !window.IntersectionObserver || !window.ResizeObserver) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const compact = matchMedia('(max-width: 700px)');
  const tau = Math.PI * 2;
  const play = host.querySelector('button');
  let paused = motion.matches, visible = false, asleep = false, raf = 0;
  let last = 0, phase = 0, yaw = 0, tilt = 0, drag = null, size = 0;
  const path = Array.from({length: 640}, (_, i) => {
    const t = tau * i / 640;
    return [Math.sin(t) + 2*Math.sin(2*t), Math.cos(t) - 2*Math.cos(2*t), -1.08*Math.sin(3*t)];
  });
  const palette = [
    ['#fcffef','#b2e0c8','#518e75','#194c42','#83b49a'],
    ['#fffde7','#f4daa4','#c99959','#774a23','#dfa66c'],
    ['#ffffff','#d9efe7','#8fbfbb','#355e65','#c0e2da']
  ];
  // Cache lit cross-sections so each frame only projects and depth-sorts the path.
  const brushes = palette.map(colors => {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 96;
    const g = tile.getContext('2d');
    const fill = g.createRadialGradient(32,22,2,48,48,48);
    [0,.23,.54,.88,1].forEach((n,i) => fill.addColorStop(n,colors[i]));
    g.fillStyle = fill; g.beginPath(); g.arc(48,48,48,0,tau); g.fill();
    return tile;
  });
  function render() {
    if (!size) return;
    const dark = document.documentElement.dataset.theme === 'dark';
    ctx.setTransform(size/240,0,0,size/240,size/2,size/2);
    ctx.clearRect(-120,-120,240,240);
    const a = yaw + .42*Math.sin(phase*.72), b = tilt + .22*Math.cos(phase*.83);
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    const spin = phase*.26 + .28, cs = Math.cos(spin), ss = Math.sin(spin);
    const points = [];
    function project(x,y,z,r,material) {
      const u = x*ca + z*sa, v = z*ca - x*sa;
      const h = y*cb - v*sb, depth = y*sb + v*cb;
      const k = 28/(1-depth/14);
      points.push({x:(u*cs-h*ss)*k,y:(u*ss+h*cs)*k,z:depth,r:r*k,material});
    }
    ctx.lineWidth = .7;
    ctx.strokeStyle = dark ? '#bce9cc70' : '#42624f55';
    for (const [angle,ratio] of [[-.52,.48],[.88,.66]]) {
      ctx.beginPath(); ctx.ellipse(0,0,108,108*ratio,angle,0,tau); ctx.stroke();
      const t = phase*.65 + angle*5;
      const x = Math.cos(t)*108, y = Math.sin(t)*108*ratio;
      ctx.drawImage(brushes[1], x*Math.cos(angle)-y*Math.sin(angle)-4,y*Math.cos(angle)+x*Math.sin(angle)-4,8,8);
    }
    for (let i=0;i<path.length;i+=compact.matches ? 2 : 1) {
      const [x,y,z] = path[i];
      project(x,y,z,.46,0);
      project(x*1.13,y*1.13,z*1.13+.32,.09,1);
    }
    project(0,0,0,.55,2);
    points.sort((a,b) => a.z-b.z);
    for (const p of points) ctx.drawImage(brushes[p.material],p.x-p.r,p.y-p.r,2*p.r,2*p.r);
  }
  function frame(now) {
    raf = 0;
    if (!visible || document.hidden || asleep || paused || drag) return;
    if (!last || now-last >= (compact.matches ? 40 : 32)) {
      if (last) phase += Math.min(80,now-last)/1000;
      last = now; render();
    }
    raf = requestAnimationFrame(frame);
  }
  function sync() {
    cancelAnimationFrame(raf); raf = 0; last = 0;
    if (!visible || document.hidden || asleep) return;
    const width = canvas.getBoundingClientRect().width;
    if (!width) return;
    const n = Math.round(width*Math.min(2,devicePixelRatio || 1));
    if (n !== size) canvas.width = canvas.height = size = n;
    render();
    host.classList.add('ready');
    if (!paused && !drag) raf = requestAnimationFrame(frame);
  }
  function setPaused(value) {
    paused = value;
    play.textContent = paused ? '▶' : 'Ⅱ';
    play.title = paused ? 'Play animation' : 'Pause animation';
    play.setAttribute('aria-label',play.title);
    sync();
  }
  play.addEventListener('click',()=>setPaused(!paused));
  motion.addEventListener('change',()=>setPaused(motion.matches));
  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    drag = {id:e.pointerId,x:e.clientX,y:e.clientY,yaw,tilt};
    sync();
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    yaw = drag.yaw + (e.clientX-drag.x)*.02;
    tilt = drag.tilt + (e.clientY-drag.y)*.02;
    render();
  });
  canvas.addEventListener('lostpointercapture',()=>{ drag=null; sync(); });
  canvas.addEventListener('keydown',e=>{
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    yaw += e.key==='ArrowLeft' ? -.2 : e.key==='ArrowRight' ? .2 : 0;
    tilt += e.key==='ArrowUp' ? -.2 : e.key==='ArrowDown' ? .2 : 0;
    render();
  });
  setPaused(paused);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting; sync();}).observe(host);
  new ResizeObserver(sync).observe(canvas);
  new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('pagehide',()=>{asleep=true;sync();});
  window.addEventListener('pageshow',()=>{asleep=false;sync();});
})();
