"""Model comparison and inspector under out-of-order replies, clock samples and unknown usage."""
import os
from ui_v0122 import open_page, MOCK_0110, sync_playwright

mock=MOCK_0110.replace("features: { tasks: true", "features: { runStats:p.host!=='gpu',tasks: true")
mock=mock.replace("if (cmd === 'tasksSnapshot')", """if(cmd==='quota')return reply({pools:[{provider:'Codex',sharedPool:'team',updatedAt:now,windows:[
 {window:'5 h',remainingPct:0,reset:'18:00'},{window:'7 d',remainingPct:null}]}]})
 if(cmd==='stats'){
   const item={kind:'Codex',provider:'Lab',model:p.days===7?'old-model':'Code Model '+p.days,effort:'high',status:'done',
    firstMs:1280,avgTps:81.5,elapsedMs:43100,tools:3,input:560,output:30,at:now}
   return reply({pairId:'pair_'+p.host,count:5,groups:[{...item,total:5,success:4,failed:1,aborted:0,measured:3}],recent:[item],current:[]},p.days===7?400:20)
 }
 if (cmd === 'tasksSnapshot')""")
mock=mock.replace("setTimeout(() => window.streamDone && window.streamDone(id, 'eof'), 30);","window.testStream=id;")

def check(browser):
    p=open_page(browser,mock)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.click('#devicesBtn')
    p.click('#devicesSettingsBtn')
    p.click('#statsOpen')
    p.click('[data-days="1"]')
    p.wait_for_timeout(600)
    assert 'old-model' not in p.locator('#sheetBody').inner_text()
    assert 'Code Model 1' in p.locator('#sheetBody').inner_text()
    assert '升级电脑端' in p.locator('#sheetBody').inner_text()
    p.select_option('.statsDevice','lap')
    p.click('#sheetAction')
    p.wait_for_selector('.statsModel')
    assert p.locator('.statsSection').count()==1
    p.locator('.statsSection .statsDetails summary',has_text='电脑额度').click()
    txt=p.locator('#sheetBody').inner_text()
    assert '剩余 0%' in txt and '剩余 未知' in txt and '81.5 t/s' in txt,txt
    for w in (320,390):
        p.evaluate("theme=>{prefs.theme=theme;applyTheme()}",'dark' if w==320 else 'light')
        p.wait_for_timeout(200)
        p.set_viewport_size({'width':w,'height':844})
        assert p.eval_on_selector('#sheetBody','x=>x.scrollWidth<=x.clientWidth')
        if os.getenv('AH_QA_SCREEN'):p.screenshot(path=os.getenv('AH_QA_SCREEN')+str(w)+'.png')
    p.evaluate('closeSheet();show("inbox")')
    p.locator('.threadCard',has_text='笔记本核心算法').click()
    p.wait_for_selector('#chatMoreBtn')
    p.evaluate("selected.history.sessionInfo={contextTokens:8500,contextWindow:10000}")
    p.click('#chatMoreBtn')
    p.locator('#sheetBody .sheetOption',has_text='会话信息与上下文').click()
    p.wait_for_selector('.statsBody .statsGrid')
    p.wait_for_timeout(230)
    if os.getenv('AH_QA_SCREEN'):p.screenshot(path=os.getenv('AH_QA_SCREEN')+'info.png')
    assert '85%' in p.locator('.contextMeter.pressure').inner_text()
    assert '560' in p.locator('.statsBody').inner_text()
    assert '1.3s' in p.locator('.statsGrid').inner_text()
    assert not p.evaluate('window.__sends.length')
    p.evaluate("closeSheet(); prefs.showInlineStats = true")
    p.fill('#message','测试运行时统计')
    p.click('#send')
    p.wait_for_function("()=>!!window.testStream")
    p.evaluate("""()=>{
      streamData(testStream,JSON.stringify({type:'delta',delta:'开始',seq:1,progress:{firstMs:1000,tools:2,elapsedMs:12345}}))
      streamData(testStream,JSON.stringify({type:'rate',seq:2,ageMs:0,tokens:910,tps:75.4}))
    }""")
    assert '首字 1.0s' in p.locator('#progressLink').inner_text()
    assert '工具 2' in p.locator('#progressLink').inner_text()
    p.set_viewport_size({'width':320,'height':680})
    assert p.evaluate('document.documentElement.scrollWidth===320')
    if os.getenv('AH_QA_SCREEN'):p.screenshot(path=os.getenv('AH_QA_SCREEN')+'stream.png')
    p.click('#outputRate')
    p.wait_for_selector('.statsBody .statsGrid')
    assert '本次运行' in p.locator('.statsBody').inner_text()
    assert not p.locator('.contextMeter').count(), 'never inherit previous model limit'
    p.evaluate("streamData(testStream,JSON.stringify({type:'delta',delta:'继续',seq:3,progress:{model:'B',effort:'high',contextTokens:8400,contextWindow:10000,elapsedMs:13000}}))")
    top=p.locator('.infoMetricGrid').inner_text()
    assert '84%' in top and '高' in top and '85%' not in top,top
    assert '84%' in p.locator('.contextMeter').inner_text()
    p.evaluate("streamData(testStream,JSON.stringify({type:'delta',delta:'继续',seq:4,progress:{model:'C',contextTokens:9100,elapsedMs:13400}}))")
    assert not p.locator('.contextMeter').count()
    assert '%' not in p.locator('.infoMetricGrid').inner_text()
    assert p.evaluate('window.__sends.length')==1
    assert not errors,errors
    p.close()

if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch()
        check(b)
        b.close()
    print('0.15.0 performance, quota, context and live run checks passed')
