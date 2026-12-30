(() => {
  "use strict";
  async function api(op,data){
    const response=await fetch("/api/security/"+op,{method:data?"POST":"GET",credentials:"same-origin",
      headers:{"Content-Type":"application/json"},body:data?JSON.stringify(data):undefined});
    const d=await response.json();
    if(!response.ok)throw new Error(d.error||"Sign in again and retry.");
    return d;
  }
  const bytes=v=>Uint8Array.from(atob(v.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
  const encoded=v=>btoa(String.fromCharCode(...new Uint8Array(v))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  async function key(enroll){
    if(!window.PublicKeyCredential)throw new Error("Use a device with passkey support.");
    const options=await api(enroll?"enroll":"challenge",{});
    const challenge=options.challenge;
    options.challenge=bytes(challenge);
    if(options.user)options.user.id=bytes(options.user.id);
    for(const item of options.allowCredentials||options.excludeCredentials||[])item.id=bytes(item.id);
    const cred=await navigator.credentials[enroll?"create":"get"]({publicKey:options});
    const response={};
    for(const k of ["clientDataJSON","attestationObject","authenticatorData","signature","userHandle"]){
      if(cred.response[k])response[k]=encoded(cred.response[k]);
    }
    return api(enroll?"register":"verify",{challenge,credential:{id:cred.id,type:cred.type,rawId:encoded(cred.rawId),response}});
  }
  function second(){
    const dlg=document.createElement("dialog");
    const title=document.createElement("h2");title.textContent="Verify your sign-in";
    const note=document.createElement("p");note.role="status";
    const input=document.createElement("input");input.placeholder="One-time recovery code";input.autocomplete="off";input.type="password";
    const action=(label,fn)=>{
      const b=document.createElement("button");b.type="button";b.textContent=label;b.className="primary";
      b.onclick=async()=>{b.disabled=true;try{await fn();location.assign(window.AiraAuthReturn?.consume()||"/chat");}catch(err){note.textContent=err.message;b.disabled=false;}};
      return b;
    };
    const cancel=document.createElement("button");cancel.textContent="Cancel";
    cancel.onclick=()=>dlg.close();
    dlg.append(title,action("Verify passkey",()=>key(false)),document.createElement("hr"),input,action("Use code",()=>api("recover",{code:input.value.trim()})),note,cancel);
    dlg.onclose=()=>{dlg.remove();fetch("/api/logout",{method:"POST",credentials:"same-origin"}).catch(()=>{});};
    document.body.append(dlg);dlg.showModal();
  }
  function controls(parent){
    const {el,button}=window.AiraKit;
    const box=el("div","personal"),list=el("div"),note=el("p");note.role="status";
    const keys=el("div");
    const act=(label,fn)=>button(label,"ghost",async e=>{
      const b=e.currentTarget;b.disabled=true;
      try{note.textContent="";await fn();await refresh();}
      catch(err){note.textContent=err.message;}
      finally{b.disabled=false;}
    });
    async function refresh(){
      const data=await api("devices");
      list.replaceChildren(el("p","",data.passkeys.length+" passkeys · "+data.sessions.length+" active sessions"));
      for(const [i,k] of data.passkeys.entries()){
        list.append(act("Remove passkey "+(i+1),async()=>{
          if(confirm("Remove this passkey? Removing the last one disables this second step."))await api("remove",{id:k.id});
        }));
      }
      for(const s of data.sessions){
        const line=el("p","muted small",(s.current?"This session":"Other session")+" · Expires "+new Date(s.expires*1000).toLocaleString());
        if(!s.current)line.append(act("Revoke",()=>api("devices",{id:s.id})));
        list.append(line);
      }
    }
    box.append(el("h4","","Passkey verification"),el("p","muted small","Sign in within the last five minutes to enrol. New sign-ins will require your passkey after password, phone or Google. Adding a key signs out other devices and replaces all recovery codes."),
      act("Add passkey",async()=>{
        if(!confirm("Enable passkey verification and replace recovery codes?"))return;
        const result=await key(true);
        keys.replaceChildren(el("b","","Save these one-time recovery codes privately now. They expire in one year."),...result.codes.map(v=>el("p","recovery",v)),
          button("I saved my codes","ghost",()=>keys.replaceChildren()));
      }),note,keys,list);
    parent.append(box);
    refresh().catch(err=>note.textContent=err.message);
  }
  window.AiraShield={second,controls};
  if(location.pathname==="/login"&&new URLSearchParams(location.search).get("second")==="1")second();
})();
