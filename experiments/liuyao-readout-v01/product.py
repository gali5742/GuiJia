"""Serve the research checkout on loopback and inject only the test dependency."""
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import json
import os
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

here=Path(__file__).resolve().parent
root=here.parent.parent
app=(root/'js/app.js').read_text()
start='const calculateLiuYao = () => {'
export='clearLiuYaoLines, calculateLiuYao,'
assert app.count(start)==app.count(export)==1
app=(here/'entry.js').read_text()+app.replace(start,'''const calculateLiuYao = guardedCast({
    recognize: window.mockRecognize, cast: () => castOriginal(), form: liuyaoForm,
    module: activeModule, page: currentPage, message: errorMsg, watch, timeout: 800
});
const castOriginal = () => {''')
# Load the actual domain dependency before setup if dynamic page scripts skipped it.
dependency=(root/'js/bazi-interpretation.js').read_text()
app='if (!window.GuiJia.baziInterpretation) {\n'+dependency+'\n}\n'+app
class QuietHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.split('?')[0]=='/js/app.js':
            self.send_response(200)
            self.send_header('Content-Type','text/javascript; charset=utf-8')
            self.end_headers()
            self.wfile.write(app.encode())
        else:
            super().do_GET()

    def log_message(self,*args):
        pass

server=ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHandler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
cases=['MULTIPLE','SINGLE','UNRESOLVED','ERROR','reject','timeout','invalid','duplicate',
       'stale','editBack','lineEdit','retry','policy','invalidLines']
names=['getHexagram','rankUseGodQuestionRules','resolveUseGodFocus','suggestUseGod','buildUseGodAnalysis']
results=[]
with sync_playwright() as p:
    browser=p.chromium.launch()
    for case in cases:
        page=browser.new_page()
        page.set_default_timeout(8000)
        errors=[]
        page.on('pageerror',lambda e: (errors.append(str(e)),print(str(e),flush=True)))
        page.on('console',lambda msg: print(msg.type,msg.text[:240]) if msg.type=='error' else None)
        page.add_init_script("""window.calls=[];window.queue=[];
          window.mockRecognize=text=>{
            calls.push(text);
            return new Promise((resolve,reject)=>queue.push({resolve,reject}));
          };""")
        page.goto(f'http://127.0.0.1:{server.server_port}/',wait_until='domcontentloaded')
        print(case,page.title(),page.evaluate('Object.keys(window.GuiJia)'),flush=True)
        assert not errors, errors
        page.locator('.module-tab').filter(has_text='六爻').click()
        field=page.get_by_placeholder('一卦尽量只问一件具体的事。')
        question='我能调动工作吗' if case in ['SINGLE','duplicate','retry'] else '我能调动工作吗他能升职吗'
        if case=='policy':
            question='身体能康复吗'
        field.fill(question)
        lines=page.locator('.yao-entry select').all()
        assert len(lines)==6
        if case!='invalidLines':
            for line in lines:
                line.select_option('7')
        session=page.context.new_cdp_session(page)
        session.send('Profiler.enable')
        session.send('Profiler.startPreciseCoverage',{'callCount':True,'detailed':True})
        button=page.get_by_role('button',name='开始六爻排盘')
        button.click()
        page.wait_for_function('calls.length===1')
        def finish(status,index=0):
            page.evaluate('([i,v])=>queue[i].resolve(v)',[index,status])
        if case=='duplicate':
            button.click()
            finish('SINGLE')
        elif case in ('stale','editBack','lineEdit'):
            if case=='lineEdit':
                lines[0].select_option('8')
            else:
                field.fill('我能找到工作吗')
                if case=='editBack':
                    field.fill(question)
                else:
                    question=field.input_value()
            button.click()
            page.wait_for_function('calls.length===2')
            finish('MULTIPLE',1)
            finish('SINGLE',0)
        elif case=='reject':
            page.evaluate('queue[0].reject(new Error("test"))')
        elif case=='retry':
            finish('ERROR')
            page.get_by_text('问题识别失败',exact=False).first.wait_for()
            button.click()
            finish('SINGLE',1)
        elif case in ('policy','invalidLines'):
            finish('SINGLE')
        elif case!='timeout':
            finish(case)
        passed=case in ('SINGLE','duplicate','retry')
        message={'UNRESOLVED':'暂时无法判断','policy':'当前不提供','invalidLines':'请完整录入六爻结果'}
        expect='返回修改起卦信息' if passed else message.get(case,
            '一次只问' if case in ('MULTIPLE','stale','editBack','lineEdit') else '问题识别失败')
        page.wait_for_function('s=>document.body.innerText.includes(s)',arg=expect)
        if case=='timeout':
            finish('SINGLE')
        page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        counts=dict.fromkeys(names,0)
        for script in session.send('Profiler.takePreciseCoverage')['result']:
            for f in script['functions']:
                name=f['functionName']
                if name in counts:
                    counts[name]+=f['ranges'][0]['count']
        chart='返回修改起卦信息' in page.locator('body').inner_text()
        calls=page.evaluate('calls')
        print(case,chart,counts,calls,errors,flush=True)
        assert not errors and chart==passed
        assert len(calls)==(2 if case in ('stale','editBack','lineEdit','retry') else 1)
        if passed:
            assert min(counts.values())>=1 and counts['suggestUseGod']==1
        else:
            assert not any(counts.values()) and field.input_value()==question
        results.append(dict(case=case,chart=chart,calls=calls,downstream=counts))
        page.close()
    Path('out/form.json').write_text(json.dumps(dict(source=os.environ['GITHUB_SHA'],browser=browser.version,results=results),ensure_ascii=False))
    browser.close()
server.shutdown()
