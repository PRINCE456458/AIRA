"""Run python tests/mobile.py with Playwright and Chromium installed."""
import os,sys,tempfile,threading,logging
from pathlib import Path
from playwright.sync_api import sync_playwright
from werkzeug.serving import make_server
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
tmp=tempfile.TemporaryDirectory()
os.environ.update(DB_PATH=tmp.name+'/test.db',PASSWORD_LOGIN='1',TURSO_DATABASE_URL='',TURSO_AUTH_TOKEN='')
import app
from unittest.mock import patch
app.ensure_db()
logging.getLogger("werkzeug").disabled=True
server=make_server('127.0.0.1',0,app.app,threaded=True)
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}'
errors=[]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or os.getenv('CHROMIUM_PATH'),args=['--no-sandbox'])
 for width in [375,390]:
  page=browser.new_page(viewport=dict(width=width,height=812))
  page.route("https://**", lambda route: route.abort())
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.add_init_script("""new PerformanceObserver(list=>{for(const e of list.getEntries()){
   let n=e.element;if(!n)continue;window.paint=[n.id||n.className||n.tagName];
   for(;n;n=n.parentElement)if(getComputedStyle(n).animationName!=='none')paint.push(n.tagName)
  }}).observe({type:'largest-contentful-paint',buffered:true})""")
  def check(path):
   page.goto('about:blank')
   response=page.goto(url+path)
   assert response.status in (200,401,403),path
   for _ in range(25):
    if page.evaluate("!!window.paint"): break
    page.wait_for_timeout(80)
   page.wait_for_timeout(155)
   bad=page.evaluate("""()=>[document.documentElement,document.body,...document.querySelectorAll('main,.main,.view:not([hidden]),.page,.bottom,.topbar,dialog[open]')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+0).map(e=>[e.id||e.className||e.tagName,e.scrollWidth-e.clientWidth])""")
   paint=page.evaluate('window.paint')
   print(width,path,paint,bad,errors[-1:] if errors else [])
   if bad or not paint or len(paint)>1: errors.append((width,path,bad,paint))
  for path in ['/', '/login','/privacy','/status','/admin','/welcome']+['/'+slug for slug in app.PUBLIC_PAGES]:check(path)
  for slug in app.TOOL_ROUTES:check('/'+slug)
  r=page.request.post(url+'/api/signup',data=dict(email=f'user{width}@example.org',password='testOnly-123'))
  assert r.ok,r.text()
  for slug in ['chat','docs','tasks','settings','library','memory','projects']: check('/'+slug)
  page.goto(url+'/chat')
  page.locator('#docFileInput').wait_for(state='attached')
  for _ in range(30):
   if page.evaluate('!!window.AiraApp?.state.user'): break
   page.wait_for_timeout(100)
  assert page.evaluate('!!window.AiraApp?.state.user')
  with page.expect_response(lambda r:r.url.endswith('/api/docs') and r.request.method=='POST',timeout=5000) as upload:
   page.locator('#docFileInput').set_input_files(dict(name='note.txt',mimeType='text/plain',buffer=b'Aira test document. '*15))
  assert upload.value.ok,upload.value.text()
  page.evaluate("""() => {
    window.beforeNodes = ['homeHello','recentList','capList'].map(id => document.getElementById(id).firstChild);
    document.dispatchEvent(new Event('aira:update'))
  }""")
  assert page.evaluate("['homeHello','recentList','capList'].every((id,i)=>document.getElementById(id).firstChild===beforeNodes[i])")
  page.close()
 browser.close()
server.shutdown()
print(errors[:15])
assert not errors

