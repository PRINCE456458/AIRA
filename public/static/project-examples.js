window.AiraExamples={
  "game": [
    {
      "path": "index.html",
      "content": "<!doctype html><html lang=\"en\"><head><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Orbit Run</title><link rel=\"stylesheet\" href=\"style.css\"></head><body>\n<canvas tabindex=\"0\" aria-label=\"Dodge the coral meteors\"></canvas><header>ORBIT RUN <b>0000</b></header>\n<section><small>01 / ASTEROID FIELD</small><h1>Orbit Run</h1><p>Drag or use ← → to dodge the meteors.</p><button>Launch ↗</button></section>\n<script src=\"game.js\"></script></body></html>"
    },
    {
      "path": "style.css",
      "content": "*{box-sizing:border-box}body{margin:0;color:#fff;font:15px system-ui;background:radial-gradient(ellipse at 50% 115%,#226576,#102442 40%,#050a16 85%);overflow:hidden}canvas{display:block;width:100vw;height:100dvh;touch-action:none}header{position:absolute;inset:22px 5% auto;display:flex;justify-content:space-between;letter-spacing:.16em;font-size:12px}small,b{color:#7afadd;letter-spacing:.16em}section{position:absolute;top:45%;left:50%;transform:translate(-50%,-50%);width:95%;text-align:center}h1{font-size:clamp(38px,11vw,92px);letter-spacing:-.07em;line-height:1;margin:12px}p{color:#cee1f4}button{background:#89ffdf;color:#092433;border:0;border-radius:32px;padding:14px 30px;font-weight:700;cursor:pointer}"
    },
    {
      "path": "game.js",
      "content": "const c=document.querySelector('canvas'),g=c.getContext('2d'),box=document.querySelector('section');\nlet w,h,x,target,live=false,time=0,rocks=[],last=0,next=0,keys={};\nfunction resize(){\n w=innerWidth;h=innerHeight;\n const d=Math.min(devicePixelRatio,2);\n c.width=w*d;c.height=h*d;g.setTransform(d,0,0,d,0,0);\n x=target=w/2\n}\nresize();onresize=resize;\ndocument.querySelector('button').onclick=()=>{\n live=true;rocks=[];time=next=0;x=target=w/2;box.hidden=true;c.focus()\n};\nonkeydown=e=>keys[e.key]=true;onkeyup=e=>keys[e.key]=false;onblur=()=>keys={};\nc.onpointerdown=c.onpointermove=e=>{target=e.clientX};\nfunction dot(x,y,r,color){\n g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()\n}\nfunction draw(now){\n const dt=Math.min(.04,(now-last)/1000);last=now;\n g.clearRect(0,0,w,h);\n for(let i=1;i<140;i++)dot(i*271.3%w,(i*93+now*(i%4+1)*.018)%h,.4+i%3*.36,'#bceaffaa');\n const y=h-48;\n if(live){\n time+=dt;next-=dt;\n if(next<=0){rocks.push({x:Math.random()*w,y:-20,r:9+Math.random()*11});next=Math.max(.18,.56-time*.009)}\n target+=((keys.ArrowRight?1:0)-(keys.ArrowLeft?1:0))*dt*420;\n target=Math.max(15,Math.min(w-15,target));x+=(target-x)*Math.min(1,dt*14);\n for(const rock of rocks){\n rock.y+=dt*(150+time*6);\n dot(rock.x,rock.y,rock.r+5,'#ff83602b');dot(rock.x,rock.y,rock.r,'#fe775b');dot(rock.x-3,rock.y-4,rock.r*.55,'#ffb16b');\n if(Math.hypot(rock.x-x,rock.y-y)<rock.r+9){\n live=false;box.hidden=false;box.querySelector('h1').textContent='Score '+Math.floor(time*10);box.querySelector('button').textContent='Fly again'\n }}\n rocks=rocks.filter(r=>r.y<h+25);\n document.querySelector('b').textContent=String(Math.floor(time*10)).padStart(4,'0');\n }\n g.save();g.translate(x,y);dot(0,12,6+Math.sin(now/60)*2,'#4ce7fa');\n g.fillStyle='#c0fff1';g.beginPath();g.moveTo(0,-19);g.lineTo(-15,12);g.lineTo(0,6);g.lineTo(15,12);g.fill();g.restore();\n requestAnimationFrame(draw)\n}\nrequestAnimationFrame(draw)"
    }
  ],
  "site": [
    {
      "path": "index.html",
      "content": "<!doctype html><html lang=\"en\"><head><title>Tide / Studio</title><link rel=\"stylesheet\" href=\"style.css\"></head><body><nav><b>TIDE ◒</b><a href=\"studio.html\">Studio ↗</a></nav><main><div></div><small>DESIGN STUDIO &nbsp; / &nbsp; GOA</small><h1>Made by<br>the coast.</h1><p>Visual identities and digital spaces for independent brands.</p></main></body></html>"
    },
    {
      "path": "studio.html",
      "content": "<!doctype html><html lang=\"en\"><head><title>Tide / Studio</title><link rel=\"stylesheet\" href=\"style.css\"></head><body><nav><b>TIDE ◒</b><a href=\"index.html\">Home ↗</a></nav><main><div></div><small>DESIGN STUDIO &nbsp; / &nbsp; GOA</small><h1>Meet the studio.</h1><p>We are a small team of artists, designers and developers based in Goa.</p></main></body></html>"
    },
    {
      "path": "style.css",
      "content": "body{margin:0;padding:6vw;min-height:100vh;box-sizing:border-box;background:#fff7e6;color:#142e30;font:16px system-ui}nav{display:flex;justify-content:space-between}a{color:inherit}main{position:relative;padding-top:17vh;isolation:isolate}h1{font:normal 13vw/.92 Georgia;letter-spacing:-.07em;margin:3vw 0}main div{position:absolute;z-index:-1;right:0;top:10vh;width:51vw;aspect-ratio:1;border-radius:50%;background:linear-gradient(#ff783b,#ffbb7d 52%,#a4d1c7 52%,#287f80)}small{letter-spacing:.12em}p{max-width:30ch;font-size:18px}@media(max-width:500px){main div{top:6vh;width:64vw}main{padding-top:21vh}h1{font-size:17vw}}"
    }
  ]
};
