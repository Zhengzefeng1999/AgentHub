"""Mobile Pi extension lease, exact turn, safe rehydration, receipt and draft controls."""
from ui_v0122 import open_page, MOCK_0110, sync_playwright

def check(browser):
    mock=MOCK_0110.replace("busy: false, revision: p.id", "busy: true, revision: p.id")
    mock=mock.replace("if (cmd === 'tasksSnapshot')", """if (cmd === 'queueStatus'){
        return reply({piTarget:window.target||null,items:window.pending||[]})
      }
      if (cmd === 'queueEnqueue'||cmd==='steerTurn'){
        window.calls.push(p)
        if(window.preDrop){selected.d.authError='unauthorized';return reply({error:'offline'})}
        if(window.rejectFollow)return reply({error:'turn_changed'})
        const item={queueItemId:(cmd==='steerTurn'?'pis_':'piq_')+window.calls.length,clientRequestId:p.clientRequestId,
          threadId:p.id,text:p.text,kind:'Pi',status:'queued',instanceId:'inst-A',turnId:p.targetTurnId}
        window.pending.push(item)
        if(window.drop)return reply({error:'offline'})
        return reply({ok:true,item},250)
      }
      if(cmd==='abort'){window.stopRequest=p;return reply({ok:true,confirmed:true,outcome:'aborted'})}
      if(cmd==='queueCancel'){
        if(p.clientRequestId)return reply({outcome:'cancelled'})
        let item=window.pending.find(i=>i.queueItemId===p.queueItemId)
        item.status='cancelled'
        return reply({item,outcome:'cancelled'})
      }
      if (cmd === 'tasksSnapshot')""")
    p=open_page(browser,mock)
    p.evaluate("""()=>{window.calls=[];window.pending=[]
      const d=devices.find(d=>d.host==='gpu'); openChat(d,d.rows.find(r=>r.id==='gpu-pi-1'))}""")
    p.wait_for_selector('[data-followup-mode="draft"]')
    assert not p.locator('[data-followup-mode="queue"]').count()
    p.fill('#message','先核对输入清单')
    def change(turn):
        p.evaluate("""async t=>{window.target=t?{protocol:'pi-boundary-v1',instanceId:'inst-A',turnId:t,steer:true,canAbort:true}:null
        await hydrateThreadNativeQueue(selected)}""",turn)
    change('turn-A')
    p.click('[data-followup-mode="queue"]')
    assert 'turn-A' in p.locator('.piTurnHint').inner_text()
    change('turn-B')
    assert not p.locator('#nativeQueueSubmitBtn').count()
    assert p.locator('#message').input_value()=='先核对输入清单'
    p.click('[data-followup-mode="queue"]')
    p.click('#nativeQueueSubmitBtn')
    blocked=p.evaluate('''()=>{
      const s=selected
      s.history.busy=false;paintState(s)
      const result=document.querySelector('#send').disabled
      s.history.busy=true;paintState(s)
      return result
    }''')
    assert blocked,'normal send must wait for queue receipt'
    p.fill('#message','保留这条草稿')
    p.wait_for_selector('[data-queue-item-id="piq_1"]')
    assert p.locator('#message').input_value()=='保留这条草稿'
    assert p.evaluate("calls.length===1 && calls[0].targetTurnId==='turn-B' && calls[0].protocol==='pi-boundary-v1'")
    p.click('.nqActs button:has-text("取消排队")')
    p.wait_for_selector('.nqCard:has-text("已取消")')
    p.evaluate("window.rejectFollow=true")
    p.click('[data-followup-mode="steer"]')
    p.click('#nativeSteerSubmitBtn')
    p.wait_for_function("()=>!selected.queueBusy")
    assert p.locator('#message').input_value()=='保留这条草稿'
    assert p.evaluate("calls.length===2 && calls[1].expectedTurnId==='turn-B' && !window.__sends.length")
    p.evaluate("window.rejectFollow=false;window.drop=true")
    change('turn-C')
    p.click('[data-followup-mode="steer"]')
    p.click('#nativeSteerSubmitBtn')
    p.wait_for_selector('.nqCard.verify')
    change('turn-C')
    p.wait_for_selector('[data-queue-item-id="pis_3"]')
    assert p.evaluate("window.calls.length===3&&!window.__sends.length")
    assert not p.locator('.nqCard.verify').count()
    assert p.locator('#message').input_value()==''
    p.fill('#message','继续对比')
    p.click('[data-followup-mode="queue"]')
    for width,height in [(320,570),(390,844),(412,915)]:
        p.set_viewport_size(dict(width=width,height=height))
        assert p.locator('#nativeQueueSubmitBtn').evaluate("""e=>{const r=e.getBoundingClientRect()
          return r.left>=0&&r.right<=innerWidth&&r.top>0&&r.bottom<=innerHeight}""")
        assert p.locator('#message').evaluate("e=>e.getBoundingClientRect().bottom<=innerHeight")
    change(None)
    assert not p.locator('[data-followup-mode="queue"]').count()
    assert p.locator('.nqCard').count()==2
    change('turn-D')
    p.evaluate("window.preDrop=true")
    p.fill('#message','断线时保留原文')
    p.click('[data-followup-mode="queue"]')
    p.click('#nativeQueueSubmitBtn')
    p.wait_for_selector('.nqCard.verify')
    p.evaluate("selected.d.authError=''")
    assert p.locator('#message').input_value()=='断线时保留原文'
    assert p.evaluate("buildEncryptedDraftPayload(1).piPending.length===1")
    p.evaluate('''()=>{const s=selected;openChat(s.d,s.r)}''')
    p.wait_for_selector('[data-followup-mode="queue"]')
    p.click('[data-followup-mode="queue"]')
    assert p.locator('#nativeQueueSubmitBtn').is_disabled()
    assert p.evaluate('calls.length===4&&!__sends.length')
    p.click('.nqCard.verify button:has-text("撤回待核对项")')
    p.wait_for_function('()=>piPending.size===0')
    assert p.locator('#message').input_value()=='断线时保留原文'
    p.click('#send')
    assert 'turn-D' in p.locator('#detail').inner_text()
    change('turn-E')
    p.click('#confirm')
    assert p.evaluate('!window.stopRequest')
    p.click('#send')
    p.click('#confirm')
    p.wait_for_function("()=>window.stopRequest?.expectedTurnId==='turn-E'")
    assert p.evaluate('!window.__sends.length')
    p.close()

if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch()
        check(b)
        b.close()
    print('0.13.0 mobile Pi lease, lost receipt, cancellation, draft and stale-target checks passed')
