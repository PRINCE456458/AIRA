// Use the local Flask preview and compare against the same page without phone enhancements.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const origin=process.env.DAY_ORIGIN;
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(origin));
(async()=>{
  const binary=process.env.AIRA_CHROME?{args:[],executablePath:()=>process.env.AIRA_CHROME}:(await import(require.resolve("@sparticuz/chromium"))).default;
  const b=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args.filter(a=>!["--disable-web-security","--allow-running-insecure-content"].includes(a)).filter(a=>a!=="--single-process").concat("--disable-accelerated-2d-canvas")});
  const before={},errors=[];
  try {
    for(const dir of ["base","mobile"]){
      const p=await b.newPage({serviceWorkers:"block",reducedMotion:"reduce"});
      p.setDefaultTimeout(15000);
      p.on("pageerror",e=>errors.push(e.message));
      await p.route("**/*",async r=>{
        const u=new URL(r.request().url());
        if(u.origin!==origin)return r.abort();
        if(dir==="base"&&["/static/home-phone.css","/static/landing-page.js"].includes(u.pathname)){
          const response=await r.fetch();
          return r.fulfill({response,body:(await response.text()).split("/* Phone layout */")[0].split("// Keep the original navigation")[0]});
        }
        return r.continue();
      });
for(const [width,height] of [[1440,900],[1024,768],[760,800],[384,745],[320,568],[350,690],[360,640],[375,667],[390,844],[430,932],[540,720],[759,900],[667,375]]){
if(dir==='base'&&width<760)continue;
await p.setViewportSize({width,height});await p.goto(origin+'/classic');
const box=()=>p.evaluate(()=>Object.fromEntries(['.site-nav','.logo','.nav-actions','.phone-menu','#hero','.story','#intro','#launch','.coming-soon-hero','.rail','.rail>a','.controls','#motion','#cosmos','h1'].map(s=>{const a=document.querySelector(s)?.getBoundingClientRect();return [s,a&&[a.x,a.y,a.right,a.bottom].map(Math.round)]})));
if(width>=760){let data=JSON.stringify(await box());if(dir==='base')before[width]=data;else assert.equal(data,before[width]);continue}
await p.locator('.phone-menu').click();assert.equal(await p.locator('#phone-links a:visible').count(),8);await p.keyboard.press('Escape');assert(await p.locator('#phone-links').isHidden());
for(let i=0;i<4;i++){
let a=await box(),s=a['.story'],r=a['.rail'],h=a['#hero'];
assert.equal(a['.site-nav'][3],62);
if(a['.logo'][2]>a['.nav-actions'][0]||a['.phone-menu'][2]>width||a['.rail>a'][2]>a['.controls'][0]||a['.controls'][2]>a['#motion'][0]||s[3]>r[1]||s[1]<h[1]+.38*(h[3]-h[1])||r[3]>h[3]||a.h1[2]>width)throw Error(JSON.stringify({width,i,a}))
assert.equal(await p.locator('#position').innerText(),'0'+(i+1)+' / 04');
await p.locator('#next').dispatchEvent('click')
}
const labels=await p.locator('#motion').evaluate(button=>{
  button.click();
  const running=button.innerText;
  button.click();
  return [running,button.innerText];
});
assert.deepEqual(labels,['Pause motion','Play motion']);
console.log('HOME SCREEN',width,height);
}
await p.close()
    }
    assert.deepEqual(errors,[]);
    console.log("HOME PASS desktop geometry, mobile menu, four scenes, controls");
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
