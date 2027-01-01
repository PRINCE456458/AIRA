import React, { useEffect, useRef, useState } from "react";
import {createRoot} from "react-dom/client";
import "./styles/fonts.css";
import "./styles/theme.css";

const MEDIA = "/static/cinematic/media/";
const links = [
 {label:"Home",href:"/"},
 {label:"Features",href:"/features"},
 {label:"How it works",href:"/how-it-works"},
 {label:"Pricing",href:"/pricing"},
 {label:"Download",href:"/download"}
];

function Landscape({paused}:{paused:boolean}) {
 const video=useRef<HTMLVideoElement>(null);
 const scene=useRef<HTMLDivElement>(null);
 useEffect(()=>{
   const v=video.current,layer=scene.current;
   if(!v||!layer)return;
   const media=v, el=layer, preference=window.matchMedia("(prefers-reduced-motion: reduce)");
   let raf=0,restart:number|undefined,disposed=false,restarting=false,epoch=0;
   const fade=.5;
   const setMode=(mode:"video"|"fallback"|"static")=>{el.dataset.motion=mode};
   function halt(){cancelAnimationFrame(raf);raf=0;if(restart!==undefined){window.clearTimeout(restart);restart=undefined}epoch++;media.pause()}
   function tick(){
     raf=0;
     if(disposed||paused||preference.matches||document.hidden||el.dataset.motion!=="video")return;
     const d=media.duration,t=media.currentTime;
     const opacity=Number.isFinite(d)&&d>0&&!restarting?Math.max(0,Math.min(1,t/fade,(d-t)/fade)):0;
     media.style.opacity=String(opacity);
     raf=requestAnimationFrame(tick);
   }
   function start(){
     halt();restarting=false;
     if(disposed||paused||preference.matches){media.style.opacity="0";setMode("static");return}
     if(document.hidden){media.style.opacity="0";setMode("static");return}
     setMode("fallback");media.style.opacity="0";media.muted=true;media.defaultMuted=true;
     const attempt=epoch;
     try {
       const playback=media.play();
       Promise.resolve(playback).then(()=>{
         if(disposed||attempt!==epoch||document.hidden)return;
         setMode("video");tick();
       }).catch(()=>{if(!disposed&&attempt===epoch){setMode("fallback");media.style.opacity="0"}});
     } catch {setMode("fallback")}
   }
   function ended(){
     if(disposed||paused||preference.matches||document.hidden)return;
     restarting=true;media.style.opacity="0";
     restart=window.setTimeout(()=>{
       restart=undefined;
       if(disposed||document.hidden)return;
       try{media.currentTime=0}catch{setMode("fallback");return}
       start();
     },100);
   }
   function error(){halt();media.style.opacity="0";setMode(paused||preference.matches?"static":"fallback")}
   const visibility=()=>{if(document.hidden){halt();setMode("static");media.style.opacity="0"}else start()};
   const pageHide=()=>{halt();setMode("static")};
   const pageShow=()=>start();
   media.addEventListener("ended",ended);media.addEventListener("error",error);
   document.addEventListener("visibilitychange",visibility);
   preference.addEventListener("change",start);window.addEventListener("pagehide",pageHide);window.addEventListener("pageshow",pageShow);
   start();
   return ()=>{disposed=true;halt();media.removeEventListener("ended",ended);media.removeEventListener("error",error);
     document.removeEventListener("visibilitychange",visibility);preference.removeEventListener("change",start);
     window.removeEventListener("pagehide",pageHide);window.removeEventListener("pageshow",pageShow)};
 },[paused]);
 return <div ref={scene} id="landscape" className="landscape" data-motion="static" aria-hidden="true">
   <div className="landscape-poster" />
   <video ref={video} id="bg" className="landscape-video" muted playsInline autoPlay preload="auto" poster={MEDIA+"valley.webp"} disablePictureInPicture>
      <source src={MEDIA+"valley.webm"} type="video/webm"/>
      <source src={MEDIA+"valley.mp4"} type="video/mp4"/>
   </video>
 </div>;
}

function App(){
 const [menu,setMenu]=useState(false);
 const [reduced,setReduced]=useState(()=>window.matchMedia("(prefers-reduced-motion: reduce)").matches);
 const [paused,setPaused]=useState(false);
 useEffect(()=>{
   const pref=window.matchMedia("(prefers-reduced-motion: reduce)");
   const onChange=(e:MediaQueryListEvent)=>setReduced(e.matches);
   pref.addEventListener("change",onChange);return ()=>pref.removeEventListener("change",onChange);
 },[]);
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(e.key==="Escape")setMenu(false)};window.addEventListener("keydown",onKey);return ()=>window.removeEventListener("keydown",onKey)},[]);
 return <main className="relative min-h-screen w-full overflow-hidden bg-white text-black flex flex-col" id="main">
   <a href="#hero" className="skip">Skip to content</a>
   <Landscape paused={paused||reduced}/>
   <div className="hero-gradient" aria-hidden="true"/>
   <header className="relative z-10">
     <nav className="nav-bar mx-auto flex max-w-7xl justify-between items-center gap-4 px-8 py-6" aria-label="Primary navigation">
       <a href="/" className="logo" aria-label="AIRA home">AIRA<span className="brand-dot" aria-hidden="true">.</span></a>
       <ul className="nav-menu hidden md:flex gap-8 items-center">
        {links.map((link,i)=><li key={link.href}><a className={i===0?"nav-active":""} href={link.href}>{link.label}</a></li>)}
       </ul>
       <div className="flex items-center gap-2">
         <a className="cta small" href="/chat">Open AIRA</a>
         <button className="menu-toggle md:hidden" type="button" aria-label={menu?"Close navigation":"Open navigation"} aria-controls="mobile-navigation" aria-expanded={menu} onClick={()=>setMenu(!menu)}>{menu?<span aria-hidden="true">×</span>:<svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><path d="M4 8h16M4 16h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>}</button>
       </div>
     </nav>
     <nav id="mobile-navigation" hidden={!menu} className="mobile-navigation md:hidden" aria-label="Mobile navigation">
       {links.map(link=><a href={link.href} key={link.href} onClick={()=>setMenu(false)}>{link.label}</a>)}
       <a href="/login">Sign in</a>
     </nav>
   </header>
   <section className="hero relative z-10 flex flex-col items-center justify-center text-center px-6" id="hero">
     <h1 className="fade-rise">Beyond <em>questions,</em> discover <em>possibility.</em></h1>
     <p className="hero-desc fade-rise-delay">One calm workspace for curious minds, ambitious makers and everyday life. Think, learn, research and create with AIRA.</p>
     <a href="/chat" className="cta large fade-rise-delay-2">Begin your journey</a>
   </section>
   <footer className="hero-footer relative z-10 mt-auto flex flex-wrap items-center justify-between max-w-7xl mx-auto w-full px-8">
     <div className="footer-links">
       <a href="/features">All features</a><a href="/privacy">Privacy</a><a href="/login">Sign in</a>
       <details><summary>More</summary><div className="footer-menu"><a href="/chat#/dot">Voice</a><a href="/research">Research</a><a href="/canvas">Canvas</a><a href="/mobile">Mobile</a><a href="/feedback">Feedback</a><a href="/faq">FAQ</a><a href="/coming-soon">AIRA 2.0 — Coming Soon</a><a href="/experience/motion-lab">Motion Lab</a><a href="/classic">Classic</a><a href="/experience/bowl">Bowl</a></div></details>
     </div>
     <button type="button" className="motion-control" aria-pressed={paused||reduced} disabled={reduced} onClick={()=>setPaused(!paused)}>{reduced?"Reduced motion":paused?"Resume motion":"Pause motion"}</button>
   </footer>
 </main>
}
createRoot(document.getElementById("root")!).render(<App/>);
