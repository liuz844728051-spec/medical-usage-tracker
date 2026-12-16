import sys, json, io, csv, threading, http.server, functools, pathlib, contextlib, os, tempfile
from playwright.sync_api import sync_playwright, expect
root=pathlib.Path(sys.argv[1] if len(sys.argv)>1 else '.').resolve()
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(root)))
threading.Thread(target=s.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{s.server_port}'
results=[]
def check(name,test):
 try:test();results.append((name,'PASS',''));print('PASS',name,flush=True)
 except Exception as e:results.append((name,'FAIL',str(e)[:500]));print('FAIL',name,str(e)[:500],flush=True)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
 def gen(viewport=None):
  c=browser.new_context(viewport=viewport or {'width':1440,'height':900},accept_downloads=True)
  c.route('**/*',lambda r: r.continue_() if r.request.url.startswith(url) else r.abort())
  page=c.new_page();page.set_default_timeout(2500)
  page.on('dialog',lambda d: d.accept() if d.type!='prompt' else d.accept('自定义'))
  return c,page
 def page_unlock(page,reload=False):
  page.goto(url)
  page.locator('#lockPassword').fill('ONLY_TEST_NO_REAL_PASSWORD')
  if not reload:page.locator('#lockConfirm').fill('ONLY_TEST_NO_REAL_PASSWORD')
  page.locator('#lockSubmit').click()
  expect(page.locator('#lockScreen')).to_have_count(0)
 def date(page,d):page.locator('#date').fill(d); page.locator('#date').dispatch_event('change')
 def save(page,day,n):
  date(page,day);page.locator('#i_base0').fill(str(n));page.locator('#save').click()
 def state(page):return page.evaluate("JSON.parse(localStorage.getItem('medical_usage_v1'))")
 def import_obj(page,data):page.locator('#import').set_input_files({'name':'synthetic.json','mimeType':'application/json','buffer':json.dumps(data).encode()})
 @contextlib.contextmanager
 def ctx(size=None):
  c,page=gen(size)
  try:yield c,page
  finally:c.close()
 def basic():
  with ctx() as (c,page):
   page_unlock(page);save(page,'2024-02-15',3);save(page,'2024-02-16',4);save(page,'2024-01-01',2)
   page.locator('#month').fill('2024-02');page.locator('#month').dispatch_event('change')
   expect(page.locator('#mid')).to_have_text('3');expect(page.locator('#late')).to_have_text('4');expect(page.locator('#total')).to_have_text('7')
   assert page.locator('#daily a[data-day]').count()==29
   assert page.locator('#summary tbody tr').first.locator('td').last.inner_text()=='9'
   page.locator('a[data-day="2024-02-16"]').click();expect(page.locator('#i_base0')).to_have_value('4')
   page.locator('button[data-id=base0][data-step="1"]').click();expect(page.locator('#total')).to_have_text('8')
   page.reload();expect(page.locator('#lockScreen')).to_be_visible();page.locator('#lockPassword').fill('wrong');page.locator('#lockSubmit').click();expect(page.locator('#lockError')).to_have_text('密码错误')
   page_unlock(page,True);date(page,'2024-02-16');expect(page.locator('#i_base0')).to_have_value('5')
 def custom_backup():
  with ctx() as (c,page):
   page_unlock(page);page.locator('#add').click();date(page,'2024-01-01');item=page.locator('#items input').last;item.fill('7');page.locator('#save').click()
   page.locator('#custom input').fill('新名称');page.get_by_text('重命名',exact=True).click();expect(page.locator('#items label').last).to_have_text('新名称')
   with page.expect_download() as info:page.locator('#json').click()
   dl=info.value; data=json.loads(pathlib.Path(dl.path()).read_text()); assert data['records']['2024-01-01'][data['items'][-1]['id']]==7
   page.locator('#clear').click();assert not state(page)['records'];import_obj(page,data);expect(page.locator('#items input').last).to_have_value('7');page.get_by_text('删除项目',exact=True).click();assert len(state(page)['items'])==11
 def bad_backup():
  with ctx() as (c,page):
   page_unlock(page);save(page,'2024-02-01',5);before=state(page)
   malicious={'items':before['items'],'records':{'2024-02-01':{'base0':'<img src=x onerror="window.syntheticInjection=1">'}}}
   import_obj(page,malicious);page.wait_for_timeout(200)
   assert page.evaluate('window.syntheticInjection||0')==0,'import executed injected html'
   assert state(page)==before,'malformed backup replaced valid existing data'
   for bad in [-1,1.5,1e30,None,"1",{},True]:
    import_obj(page,{'items':before['items'],'records':{'2024-02-01':{'base0':bad}}});page.wait_for_timeout(80);assert state(page)==before,'invalid record accepted'
 def invalid_date_qty():
  with ctx() as (c,page):
   page_unlock(page);save(page,'2024-02-01',5);before=state(page)
   page.locator('#date').fill('');page.locator('#date').dispatch_event('change');page.locator('#i_base0').fill('7');page.locator('#save').click();assert state(page)==before,'blank date inserted record'
   date(page,'2024-02-01');page.locator('#i_base0').fill('2.5');page.locator('#save').click();assert state(page)==before
   page.locator('#i_base0').fill('-1');page.locator('#save').click();assert state(page)==before
 def csv_formula():
  with ctx() as (c,page):
   page_unlock(page);data={'items':[{'id':'custom1','name':'=1+1'}],'records':{'2024-02-01':{'custom1':2}}};import_obj(page,data);page.wait_for_timeout(100)
   page.locator('#month').fill('2024-02');page.locator('#month').dispatch_event('change')
   with page.expect_download() as info:page.locator('#csv').click()
   with open(info.value.path(),encoding='utf-8-sig',newline='') as f:rows=list(csv.reader(f))
   assert rows[0][1]=="'=1+1",'CSV formula-capable cell not neutralized';assert rows[-1][1]=='2'
 def mobile():
  with ctx({'width':390,'height':844}) as (c,page):
   page_unlock(page)
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),'tracker horizontal overflow'
   page.goto(url+'/for-you/')
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),'photo horizontal overflow'
 def photo():
  with ctx() as (c,page):
   page.goto(url+'/for-you/');expect(page.locator('#send')).to_be_disabled()
   page.locator('#picker').set_input_files([{'name':'test.png','mimeType':'image/png','buffer':b'x'*500},{'name':'unsupported.txt','mimeType':'text/plain','buffer':b'x'}]);expect(page.locator('#files .file')).to_have_count(1);expect(page.locator('#send')).to_be_enabled()
   expect(page.locator('#error')).to_be_visible()
   page.locator('#picker').set_input_files({'name':'big.jpg','mimeType':'image/jpeg','buffer':b'x'*(10*1024*1024)});expect(page.locator('#send')).to_be_disabled()
   page.locator('#files button').last.click();expect(page.locator('#send')).to_be_enabled()
   intercepted=[]
   def mock(r):
    intercepted.append(r.request.method)
    r.fulfill(status=200,content_type='text/html',body='MOCK ACCEPTED')
   page.route('https://formsubmit.co/**',mock)
   page.locator('#note').fill('synthetic');page.locator('#send').click(); page.wait_for_timeout(150)
   assert intercepted==['POST'],'expected intercepted synthetic submission only'
   page.go_back();page.goto(url+'/for-you/?sent=1');expect(page.locator('#sent')).to_be_visible()
 def photo_type():
  with ctx() as (c,page):
   page.goto(url+'/for-you/');page.locator('#picker').set_input_files({'name':'fake.heic','mimeType':'text/html','buffer':b'<html>'})
   expect(page.locator('#send')).to_be_disabled()
 for name,test in [('tracking core & lock & leap-year stats',basic),('custom names, backup, recovery, clear, delete',custom_backup),('malformed backup injection and atomic data preservation',bad_backup),('invalid date and quantities',invalid_date_qty),('CSV formula neutralization',csv_formula),('mobile viewports',mobile),('photo validation mock-only multipart submit',photo),('photo rejects explicitly non-image HEIC extension',photo_type)]:check(name,test)
 browser.close()
s.shutdown();print(json.dumps(results,ensure_ascii=False))
sys.exit(1 if any(r[1]=='FAIL' for r in results) else 0)
