(() => {
  "use strict";
  const root = document.documentElement;
  let lastHeight = 0;
  const updateViewport = () => {
    const viewport = window.visualViewport;
    const height = Math.round(viewport && viewport.height ? viewport.height : window.innerHeight);
    if (!height || Math.abs(height - lastHeight) < 1) return;
    lastHeight = height;
    root.style.setProperty("--aira-viewport-height", height + "px");
  };
  updateViewport();
  window.addEventListener("resize", updateViewport, { passive: true });
  window.addEventListener("orientationchange", updateViewport, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", updateViewport, { passive: true });
    window.visualViewport.addEventListener("scroll", updateViewport, { passive: true });
  }
})();
