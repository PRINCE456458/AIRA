(() => {
  "use strict";
  const tools=new Set("home chat projects write image voice files builder codelab repair research docs datastudio planner agents life calendar opportunities tasks reminders expenses library memory team cloudsync offline toolbox vision hologram knowledge simulab digitaltwin guardian sentinel settings backup pro help dot plugins maps apps gpts canvas study shopping personalization knowledge-hub create activity".split(" "));
  const key="aira_auth_return";
  function safe(value){
    if(["/spaces","/tracker","/chat"].includes(value))return value;
    if(typeof value!=="string")return null;
    const m=value.match(/^\/chat#\/([a-z-]+)(?:\/([a-f0-9]{16}))?$/);
    if(!m)return null;
    if(!tools.has(m[1])||(m[2]&&m[1]!=="projects"))return null;
    return value;
  }
  function current(){return safe(location.pathname+location.hash)||safe("/chat"+location.hash)||"/chat#/home"}
  function clear(){try{sessionStorage.removeItem(key)}catch(_){}}
  function remember(v){v=safe(v);if(v)try{sessionStorage.setItem(key,v)}catch(_){}else clear();return v}
  function peek(){try{return safe(sessionStorage.getItem(key))}catch(_){return null}}
  function consume(){const v=peek();clear();return v}
  function loginHref(){return "/login?next="+encodeURIComponent(current())}
  window.AiraAuthReturn={safe,current,remember,peek,consume,clear,loginHref};
})();
