import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from assets import HERE

cases = json.loads((HERE.parent/'liuyao-equivalence-v01/outputs/ubuntu-24.04.json').read_text())['rows']
out = []
with sync_playwright() as p:
    browser = p.chromium.launch()
    for r in cases:
        page = browser.new_page()
        session = page.context.new_cdp_session(page)
        session.send('Profiler.enable')
        session.send('Profiler.startPreciseCoverage',{'callCount':True,'detailed':True})
        errors = []
        page.on('pageerror',lambda exc: errors.append(str(exc)))
        response = page.goto('https://gali5742.github.io/GuiJia/',wait_until='domcontentloaded')
        assert response.ok
        page.locator('.module-tab').filter(has_text='六爻').click(timeout=15000)
        page.get_by_placeholder('一卦尽量只问一件具体的事。').fill(r['text'])
        inputs = page.locator('.yao-entry select').all()
        assert len(inputs)==6
        for control in inputs:
            control.select_option('7')
        session.send('Profiler.takePreciseCoverage')
        page.get_by_role('button',name='开始六爻排盘').click()
        page.wait_for_function("document.body.innerText.includes('返回修改起卦信息') || document.querySelector('.bg-red-50.border-red-300')")
        body = page.locator('body').inner_text()
        coverage = session.send('Profiler.takePreciseCoverage')['result']
        calls = {}
        for script in coverage:
            for f in script['functions']:
                name = f['functionName']
                count = f['ranges'][0]['count']
                if count and any(x in name.lower() for x in ('usegod','liuyao','classify','route','locate','hexagram')):
                    calls[name] = calls.get(name,0)+count
        chart = '返回修改起卦信息' in body
        out.append({'id':r['id'],'text':r['text'],'multi':r['multi'],'referenceStop':r['reference']>=.5,
                    'chart':chart,'echo':r['text'] in body,'calls':calls,'errors':errors,
                    'violatesMultiContract':r['multi'] and (chart or bool(calls.get('suggestUseGod')))})
        page.close()
    data = {'source':os.environ['GITHUB_SHA'],'browser':browser.version,'rows':out,
            'multiContractPassed':not any(r['violatesMultiContract'] for r in out)}
    Path('out/product.json').write_text(json.dumps(data,ensure_ascii=False))
    print('Observed multi-question contract:',data['multiContractPassed'])
