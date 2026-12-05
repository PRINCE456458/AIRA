(() => {
  "use strict";
  const endpoint = "/api/autoheal/report";
  const seen = new Set();
  let lastSent = 0;
  function clean(value, max) {
    return String(value || "").replace(/https?:\/\/[^\s)]+/g, "[url]").replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, "[email]").slice(0, max);
  }
  function report(kind, message, stack) {
    const now = Date.now();
    const safeMessage = clean(message || kind, 500);
    const key = kind + "|" + safeMessage;
    if (seen.has(key) || now - lastSent < 1500 || seen.size > 60) return;
    seen.add(key); lastSent = now;
    const payload = {kind, message:safeMessage, stack:clean(stack, 1400), page:location.pathname.slice(0, 120)};
    try {
      fetch(endpoint,{method:"POST",credentials:"same-origin",cache:"no-store",keepalive:true,headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)}).catch(()=>{});
    } catch (_) {}
  }
  window.addEventListener("error", event => {
    if (event.target && event.target !== window) {
      const target=event.target, src=target.src||target.href||"";
      report("resource_error","A page resource failed to load: "+clean(src,220),"");
      return;
    }
    report("browser_error",event.message||"Uncaught browser error",event.error&&event.error.stack||"");
  },true);
  window.addEventListener("unhandledrejection", event => {
    const reason=event.reason;
    report("promise_rejection",reason&&reason.message||String(reason||"Unhandled promise rejection"),reason&&reason.stack||"");
  });
  window.addEventListener("securitypolicyviolation", event => {
    report("csp_violation","Browser blocked a resource by Content Security Policy ("+clean(event.violatedDirective,80)+")",clean(event.blockedURI,180));
  });
})();