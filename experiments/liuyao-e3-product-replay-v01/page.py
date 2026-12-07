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
    for site,addr in [('research-build',url),('deployed','https://gali5742.github.io/GuiJia/')]:
        for r in ev['rows']:
            page=browser.new_page();urls=[];errors=[]
            page.on('request',lambda req:urls.append(req.url))
            page.on('pageerror',lambda err:errors.append(str(err)))
            row={'site':site,'id':r['id'],'multi':r['multi'],'researchStopOnHost':r['stop']}
            try:
                response=page.goto(addr,wait_until='domcontentloaded',timeout=60000)
                row['http']=response.status if response else None
                page.locator('.module-tab').filter(has_text='六爻').click(timeout=15000)
                page.get_by_placeholder('一卦尽量只问一件具体的事。').fill(r['text'])
                for sel in page.locator('.yao-entry select').all():sel.select_option('7')
                assert page.locator('.yao-entry select').count()==6
                page.get_by_role('button',name='开始六爻排盘').click()
                page.wait_for_function("document.body.innerText.includes('返回修改起卦信息') || document.querySelector('.bg-red-50.border-red-300')",timeout=10000)
                body=page.locator('body').inner_text()
                row.update({'result':'返回修改起卦信息' in body,'textEcho':r['text'] in body,'visible':body[:450]})
            except Exception as error:
                row.update({'blocked':str(error)[:350],'visible':page.locator('body').inner_text()[:450]})
            row.update({'errors':errors,'assets':[u for u in urls if u.endswith('.onnx') or '.wasm' in u],'url':page.url})
            out.append(row);page.close()
            if 'blocked' in row:break
    Path('evidence/product-page.json').write_text(json.dumps({'source':ev['source'],'chromium':browser.version,'rows':out},ensure_ascii=False))
server.shutdown()
