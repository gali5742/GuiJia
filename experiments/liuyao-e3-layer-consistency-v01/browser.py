import json, threading, os, shutil
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from functools import partial
from playwright.sync_api import sync_playwright
root=Path('e3-site')
shutil.copy(Path(__file__).with_suffix('.mjs'),root/'browser.mjs')
(root/'index.html').write_text('<script src="/dist/ort.wasm.min.js"></script><script type="module" src="/browser.mjs"></script>')
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,args=['--no-sandbox'])
    page=browser.new_page();page.on('pageerror',lambda err:print(str(err),flush=True))
    page.goto('http://127.0.0.1:'+str(server.server_port))
    page.wait_for_function("typeof window.measure === 'function'",timeout=30000)
    result=page.evaluate('() => window.measure()');result['chromium']=browser.version;result['source']=os.environ['GITHUB_SHA'];result['runtime']='onnxruntime-web 1.23.2'
    (Path('trace-results')/'chromium-wasm.json').write_text(json.dumps(result))
    print([(k,v['p']) for k,v in result['runs'].items()])
server.shutdown()
