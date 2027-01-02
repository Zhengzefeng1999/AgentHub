"""Regression for the mobile composer and live tools. No network or real prompts."""
from ui_v0122 import open_page, MOCK_0110, sync_playwright

def check(browser):
    mock=MOCK_0110.replace("setTimeout(() => window.streamDone && window.streamDone(id, 'eof'), 30);", "window.__ts=id;")
    mock=mock.replace("if (cmd === 'options') {", """if (cmd === 'options') {
         if (p.force && p.part==='models') {
           window.__refreshes=(window.__refreshes||0)+1
           if(window.__offlineModels)return reply({error:'offline'})
         }""")
    mock=mock.replace("default: true }] });","default: true }, { id: 'pi-alt', name: 'Pi Alt' }] });")
    p=open_page(browser,mock)
    p.evaluate("""()=>{prefs.showInlineStats=true;const d=devices.find(d=>d.host==='gpu'); openChat(d,d.rows.find(r=>r.id==='gpu-pi-1'))
      window.emit=e=>window.streamData(window.__ts,JSON.stringify(e))
    }""")
    def send(text):
        p.evaluate('window.__ts=0')
        p.fill('#message',text)
        p.click('#send')
        p.wait_for_function("()=>!!window.__ts")
    p.locator('#modelPill').click()
    p.locator('#sheetBody .sheetOption',has_text='GPT-5').click()
    send("检查报告")
    p.evaluate("emit({type:'error',error:'model',detail:'404 model_not_found'})")
    p.wait_for_selector('.subCard.failed')
    p.wait_for_function("()=>!!selected.history?.revision && !selected.streaming")
    p.locator('.subCard.failed button:has-text("切换模型")').click()
    p.locator('#sheetBody .sheetOption',has_text='GPT-5').click()
    assert p.evaluate("window.__refreshes===1 && window.__sends.length===1")
    p.evaluate("window.__offlineModels=true")
    p.locator('.subCard.failed button:has-text("切换模型")').click()
    p.wait_for_selector('#sheetBody .sheetOption')
    assert '该次请求失败' in p.locator('#sheetBody').inner_text()
    p.evaluate('closeSheet()')
    assert p.evaluate("selected.modelObj.id==='gpt-5' && window.__sends.length===1")
    p.evaluate("()=>{selected.history.busy=true;renderMessages(selected)}")
    assert p.locator('.pastFailure:not([open])').count()==1, 'desktop busy after failure'
    p.evaluate("""()=>{selected.history.busy=false;selected.history.messages.push(
      {role:'user',id:'desktop-b',time:Date.now()+2000,text:'电脑追问'},
      {role:'assistant',id:'desktop-r',time:Date.now()+3000,text:'已完成'})
      renderMessages(selected)}""")
    assert p.locator('.pastFailure:not([open])').count()==1, 'desktop finished after failure'
    p.evaluate("()=>{selected.history.messages.splice(-2);renderMessages(selected);window.__offlineModels=false}")
    p.locator('.subCard.failed button:has-text("切换模型")').click()
    p.locator('#sheetBody .sheetOption',has_text='Pi Alt').click()
    assert p.evaluate("selected.modelObj.id==='pi-alt' && window.__sends.length===1")
    p.locator('.subCard.failed .retryCompleted').click()
    assert 'Pi Alt' in p.locator('#detail').inner_text()
    assert p.evaluate("window.__sends.length===1")
    p.click('#cancel')
    send("继续检查")
    assert p.evaluate("window.__sends[1].model==='pi-alt'")
    assert p.locator('.pastFailure:not([open])').count()==1
    assert not p.locator('.subCard.failed').is_visible()
    p.locator('.pastFailure summary').click()
    assert 'model_not_found' in p.locator('.subCard.failed').inner_text()
    assert '切换模型' not in p.locator('.subCard.failed').inner_text()
    assert not p.locator('.subCard.failed button:has-text("作为新消息重试")').is_enabled()
    p.locator('.pastFailure summary').click()
    assert p.locator('.followUpChip:disabled:visible').count()==0
    assert p.locator('[data-followup-mode="draft"]').is_visible()
    p.fill('#message','这是未发送的追问')
    p.evaluate("emit({type:'tool_start',name:'bash',toolId:'a',detail:'echo first',elapsedMs:900})")
    p.wait_for_selector('.toolCard.running')
    p.locator('.toolCard.running').first.click()
    p.evaluate("emit({type:'tool_start',name:'bash',toolId:'b',detail:'echo second'})")
    p.wait_for_function("()=>document.querySelectorAll('.toolCard.running').length===2")
    assert p.locator('.toolCard.expanded .toolDetail').all_text_contents()==['echo first']
    p.evaluate("""()=>{
      emit({type:'tool_end',name:'bash',toolId:'a',durationMs:1000})
      emit({type:'tool_end',name:'bash',toolId:'b',durationMs:2000})
      emit({type:'delta',delta:'检查数据。'.repeat(350)})
      emit({type:'rate',tokens:1300,tps:70.3})
    }""")
    p.wait_for_function("()=>!document.querySelector('.toolCard.running')")
    assert p.locator('.toolCard.expanded .toolDetail').all_text_contents()==['echo first']
    for w,h in [(320,570),(390,844),(412,915)]:
        p.set_viewport_size(dict(width=w,height=h))
        p.evaluate("()=>{renderMessages(selected,{forceStick:true});paintState(selected)}")
        assert p.locator('#composerWrap .outputRate').evaluate("""e=>{
          const r=e.getBoundingClientRect()
          return r.top>0&&r.bottom<=document.querySelector('#message').getBoundingClientRect().top&&
                 r.left>=0&&r.right<=innerWidth&&e.innerText.includes('70.3 t/s')
        }""")
    p.evaluate("emit({type:'error',error:'network',detail:'interrupted'})")
    p.wait_for_function("()=>!selected.streaming")
    assert not p.locator('.outputRate').is_visible()
    assert p.locator('.pastFailure').count()==1
    assert p.locator('#message').input_value()=='这是未发送的追问'
    assert p.evaluate("window.__sends.length")==2
    assert p.locator('.pastFailure button:has-text("切换模型")').count()==1
    p.evaluate("""()=>{
      selected.history.messages.push({role:'assistant',id:'tools',text:'已有结果',
        tools:['a','b','c','d'].map(toolId=>({toolId,name:'bash',detail:'command '+toolId}))})
      renderMessages(selected)
    }""")
    assert p.locator('.toolGroupWrap .toolCard.expanded').is_visible(), 'live expansion on history'
    p.locator('.toolGroupToggle').click()
    p.evaluate("renderMessages(selected)")
    assert not p.locator('.toolGroupWrap .toolCard.expanded').is_visible()
    p.locator('.toolGroupToggle').click()
    p.evaluate("renderMessages(selected)")
    assert p.locator('.toolGroupWrap .toolCard.expanded').is_visible(), 'reopen on refresh'
    p.locator('.pastFailure summary').click()
    p.locator('.pastFailure .retryCompleted').click()
    p.click('#confirm')
    p.wait_for_function("()=>window.__sends.length===3")
    assert p.evaluate("window.__sends[2].model==='pi-alt'")
    p.close()

if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch()
        check(b)
        b.close()
    print('0.12.4 Pi failure recovery, sticky speed, tool expansion and offline queue controls passed')
