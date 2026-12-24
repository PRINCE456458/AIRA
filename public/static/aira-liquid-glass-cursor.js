(() => {
  "use strict";
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = window.matchMedia("(pointer: coarse)").matches || !window.matchMedia("(hover: hover)").matches;
  if (reduce || coarse || !window.matchMedia("(min-width: 1px)").matches) return;

  const supportsSvgFilter = CSS.supports("filter", "url(#aira-liquid-displace)");
  const lens = document.createElement("div");
  lens.id = "aira-liquid-lens";
  lens.setAttribute("aria-hidden", "true");
  lens.innerHTML = `
    <svg width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute">
      <filter id="aira-liquid-displace" x="-8%" y="-8%" width="116%" height="116%" color-interpolation-filters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency=".012 .016" numOctaves="2" seed="7" result="noise"/>
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="14" xChannelSelector="R" yChannelSelector="G"/>
      </filter>
    </svg>
    <div class="aira-liquid-lens__scene"><div class="aira-liquid-lens__mirror"></div></div>
    <div class="aira-liquid-lens__rim"></div>`;
  if (!supportsSvgFilter) lens.classList.add("is-fallback");
  document.body.appendChild(lens);

  const scene = lens.querySelector(".aira-liquid-lens__scene");
  let mirror = lens.querySelector(".aira-liquid-lens__mirror");
  const displacement = lens.querySelector("#aira-liquid-displace feDisplacementMap");
  const style = getComputedStyle(document.documentElement);
  const zoom = parseFloat(style.getPropertyValue("--aira-lens-zoom")) || 1.14;
  const distortion = parseFloat(style.getPropertyValue("--aira-lens-distortion")) || 14;
  if (displacement) displacement.setAttribute("scale", String(distortion));

  let tx = -300, ty = -300, x = tx, y = ty, raf = 0, visible = false, refreshTimer = 0;
  const follow = 0.19; // Higher = tighter tracking; lower = more cursor lag.

  function syncFormState(source, copy) {
    const originals = source.querySelectorAll("input,textarea,select");
    const copies = copy.querySelectorAll("input,textarea,select");
    originals.forEach((node, i) => {
      const target = copies[i];
      if (!target) return;
      if (node instanceof HTMLInputElement) {
        target.value = node.value;
        target.checked = node.checked;
      } else if (node instanceof HTMLTextAreaElement) {
        target.value = node.value;
        target.textContent = node.value;
      } else if (node instanceof HTMLSelectElement) {
        target.value = node.value;
        Array.from(target.options).forEach((option, index) => {
          option.selected = node.options[index]?.selected || false;
        });
      }
    });
  }

  function rebuildMirror() {
    if (lens.classList.contains("is-fallback")) return;
    const copy = document.body.cloneNode(true);
    copy.querySelectorAll("script,noscript,iframe,object,embed,#aira-liquid-lens").forEach(node => node.remove());
    copy.classList.add("aira-liquid-lens__mirror");
    copy.removeAttribute("aria-busy");
    copy.style.setProperty("position","absolute","important");
    copy.style.setProperty("left",(-window.scrollX)+"px","important");
    copy.style.setProperty("top",(-window.scrollY)+"px","important");
    copy.style.setProperty("width",Math.max(document.documentElement.scrollWidth,window.innerWidth)+"px","important");
    copy.style.setProperty("min-height",Math.max(document.documentElement.scrollHeight,window.innerHeight)+"px","important");
    copy.style.setProperty("max-width","none","important");
    copy.querySelectorAll("*").forEach(node => {
      node.style.setProperty("animation","none","important");
      node.style.setProperty("transition","none","important");
      node.style.setProperty("caret-color","transparent","important");
    });
    syncFormState(document.body, copy);
    document.querySelectorAll("canvas").forEach((canvas, index) => {
      const target = copy.querySelectorAll("canvas")[index];
      if (!target) return;
      try {
        const replacement = document.createElement("canvas");
        replacement.width = canvas.width;
        replacement.height = canvas.height;
        replacement.className = canvas.className;
        replacement.style.cssText = canvas.style.cssText;
        replacement.getContext("2d").drawImage(canvas,0,0);
        target.replaceWith(replacement);
      } catch (_) {}
    });
    mirror.replaceWith(copy);
    mirror = copy;
    lens.style.setProperty("--aira-mirror-width",Math.max(document.documentElement.scrollWidth,window.innerWidth)+"px");
    lens.style.setProperty("--aira-mirror-height",Math.max(document.documentElement.scrollHeight,window.innerHeight)+"px");
  }

  function place() {
    x += (tx-x)*follow;
    y += (ty-y)*follow;
    lens.style.setProperty("--aira-liquid-lens-x",x+"px");
    lens.style.setProperty("--aira-liquid-lens-y",y+"px");
    lens.style.setProperty("--aira-lens-x",x+"px");
    lens.style.setProperty("--aira-lens-y",y+"px");
    scene.style.transformOrigin=x+"px "+y+"px";
    const copy = lens.querySelector(".aira-liquid-lens__mirror");
    if (copy) {
      copy.style.setProperty("left",(-window.scrollX)+"px","important");
      copy.style.setProperty("top",(-window.scrollY)+"px","important");
    }
    if (Math.abs(tx-x)+Math.abs(ty-y)>.12) raf=requestAnimationFrame(place);
    else raf=0;
  }

  window.addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse") return;
    tx=event.clientX; ty=event.clientY;
    if (!visible) {
      visible=true; x=tx; y=ty;
      lens.classList.add("is-visible");
      rebuildMirror();
    }
    if (!raf) raf=requestAnimationFrame(place);
  }, {passive:true});
  document.addEventListener("pointerleave", () => {
    visible=false; lens.classList.remove("is-visible");
  });
  window.addEventListener("scroll", () => {
    if (visible && !raf) raf=requestAnimationFrame(place);
  }, {passive:true});
  window.addEventListener("resize", () => { if (visible) rebuildMirror(); }, {passive:true});

  const observer = new MutationObserver(records => {
    if (!visible || lens.classList.contains("is-fallback") || !records.some(record => !lens.contains(record.target))) return;
    clearTimeout(refreshTimer);
    refreshTimer=setTimeout(rebuildMirror,220);
  });
  observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["class","style","hidden","aria-expanded","value"]});
})();