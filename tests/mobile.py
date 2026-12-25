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
 browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--no-sandbox'])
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
   page.goto(url+path)
   for _ in range(40):
    if page.evaluate("!!window.paint"): break
    page.wait_for_timeout(75)
   page.wait_for_timeout(130)
   assert not page.locator('#aira-route-fatal,.aira-module-error-detail').count(),path
   bad=page.evaluate("""()=>[document.documentElement,document.body,...document.querySelectorAll('.main,.view:not([hidden]),.chat,.page,dialog[open],.bottom,.topbar')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth).map(e=>[e.id||e.className||e.tagName,e.scrollWidth-e.clientWidth])""")
   if bad: errors.append((width,path,bad))
   paint=page.evaluate('window.paint')
   print(width,path,paint)
   if not paint or len(paint)>1: errors.append((path,paint))
  check('/')
  paths=page.locator('.nav-item[data-view]').evaluate_all('a=>a.map(n=>"/"+n.hash)')
  assert len(paths)==22,paths
  for path in paths: check(path)
  page.locator("#sideBtn").click(timeout=2000)
  assert page.locator('#sidebar').is_visible()
  page.locator('.nav-item[data-view="chat"]').click(timeout=2000)
  page.route("**/api/chat",lambda r:r.fulfill(status=200,body="Aira test reply"))
  page.locator('#input').fill('Test',timeout=2000)
  page.locator('#send').click(timeout=2000)
  page.get_by_text("Aira test reply", exact=True).first.wait_for(timeout=3000)
  for path in ['/privacy' ,'/status','/admin']:check(path)
  r=page.request.post(url+'/api/signup',data=dict(email=f'user{width}@example.org',password='testOnly-123'))
  assert r.ok,r.text()
  for path in paths:check(path)
  page.goto(url+'/#/docs')
  page.locator('input[type=file][accept*="pdf"]').first.set_input_files(dict(name='note.txt',mimeType='text/plain',buffer=b'Aira test document. '*15),timeout=2500)
  page.get_by_text('Uploaded and read.').first.wait_for(timeout=2500)
  page.evaluate("""() => {
    window.beforeNodes = ['homeHello','recentList','recentEmpty'].map(id => document.getElementById(id).firstChild);
    document.dispatchEvent(new Event('aira:update'))
  }""")
  assert page.evaluate("['homeHello','recentList','recentEmpty'].every((id,i)=>document.getElementById(id).firstChild===beforeNodes[i])")
  for dialog in page.locator("dialog").all():
   assert dialog.evaluate("d=>{ d.showModal(); const fits=d.scrollWidth<=d.clientWidth; d.close(); return fits }")
  requests=[]
  page.on("request",lambda req: requests.append(req.url))
  tasks=page.locator('.nav-item[data-view="tasks"]')
  with page.expect_response(url+'/api/tasks',timeout=3000):
   tasks.evaluate("a=>a.dispatchEvent(new FocusEvent('focusin',{bubbles:true}))")
  tasks.evaluate("a=>a.click()")
  page.wait_for_timeout(200)
  assert requests.count(url+'/api/tasks')==1
  check('/admin')
  row=(1,'today','Idea',4,'x'*350,'',1,'','a@example.org','Guest','')
  with patch.object(app,'admin_gate',return_value=None), patch.object(app,'search_feedback',return_value=[row]):
   check('/admin')
   assert page.locator('td').count()==6
  page.close()
 browser.close()
server.shutdown()
print(errors[:10])
assert not errors
