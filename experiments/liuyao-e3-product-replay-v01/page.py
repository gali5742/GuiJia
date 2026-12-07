import json, threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
from playwright.sync_api import sync_playwright
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory='.site'))
threading.Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:'+str(server.server_port)+'/index.html'
ev=json.loads(Path('evidence/webhost.json').read_text());out=[]
with sync_playwright() as p:
    browser=p.chromium.launch(args=['--no-sandbox'])
    for r in ev['rows']:
        page=browser.new_page();urls=[];page.on('request',lambda req:urls.append(req.url))
        page.goto(url);page.locator('.module-tab').filter(has_text='六爻').click()
        page.get_by_placeholder('一卦尽量只问一件具体的事。').fill(r['text'])
        for sel in page.locator('.yao-entry select').all():sel.select_option('7')
        assert page.locator('.yao-entry select').count()==6
        page.get_by_role('button',name='开始六爻排盘').click()
        page.wait_for_function("document.body.innerText.includes('返回修改起卦信息') || document.body.innerText.includes('当前不提供') || document.body.innerText.includes('请完整录入')")
        body=page.locator('body').inner_text()
        out.append({'id':r['id'],'multi':r['multi'],'result':'返回修改起卦信息' in body,'textEcho':r['text'] in body,'onnxRequests':[u for u in urls if '.onnx' in u or '.wasm' in u], 'researchStopOnHost':r['stop']})
        page.close()
    Path('evidence/product-page.json').write_text(json.dumps({'source':ev['source'],'chromium':browser.version,'page':'unmodified Pages build index.html','rows':out},ensure_ascii=False))
server.shutdown()
