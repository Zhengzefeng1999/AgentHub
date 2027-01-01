"""Exercise transport failure handling and revalidation with existing bindings."""
from playwright.sync_api import sync_playwright
from ui_v0160 import new_page

def check(browser):
    p=new_page(browser, """
      __cfg.devices=__cfg.devices.slice(0,3)
      for(const d of __cfg.devices){
        d.pairId='pair_'+d.host
        __cfg.listMode[d.host]='tls'
      }
    """)
    p.click('#devicesBtn')
    p.wait_for_function("()=>devices.every(d=>d.error==='tls')")
    assert p.evaluate("devices.every(d=>!d.authError && !d.online)")
    assert '指纹' not in p.inner_text('#machines')
    p.evaluate("async()=>{__cfg.listMode={};await refresh({skipAuthError:true})}")
    assert p.evaluate("devices.every(d=>d.online && d.control)")
    p.evaluate("""async()=>{
      for(const d of devices)__cfg.listMode[d.host]='certificate'
      await refresh()
      __calls.length=0
      await refresh({skipAuthError:true})
      await refresh()
    }""")
    assert p.evaluate("devices.every(d=>d.authError==='certificate'&&!d.control&&!d.online)")
    assert not p.evaluate("__calls.some(c=>c.cmd==='list')")
    p.evaluate("""async()=>{
      const d=devices[1]
      await Promise.all([verifyCertificate(d),verifyCertificate(d)])
    }""")
    assert p.evaluate("__calls.filter(c=>c.cmd==='list').length===1 && !devices[1].online")
    p.evaluate("""async()=>{
      const d=devices[1]
      __cfg.listMode[d.host]='ok'
      d.pairId='changed'
      await verifyCertificate(d)
    }""")
    assert p.evaluate("devices[1].authError==='certificate'&&!devices[1].control")
    p.evaluate("devices[1].pairId='pair_'+devices[1].host")
    p.locator('.deviceCard').nth(1).get_by_role('button',name='重新验证').click()
    p.wait_for_function("()=>devices[1].online && devices[1].control && !devices[1].authError")
    assert p.evaluate("!devices[0].online && !devices[2].online")
    assert p.evaluate("__calls.every(c=>!['forget','pair','send','create','resolveInteraction'].includes(c.cmd))")
    p.evaluate("""()=>{const d=devices[1]
      const fail=pairId=>onNativeTaskEvent(JSON.stringify({host:d.host,event:{type:'sync_error',error:'certificate',pairId}}))
      fail('outdated')
      if(!d.online||d.authError)throw Error('stale background failure applied')
      fail(d.pairId)
    }""")
    assert p.evaluate("devices[1].authError==='certificate'&&!devices[1].online")
    p.evaluate("async()=>await verifyCertificate(devices[1])")
    assert p.evaluate("devices[1].online&&!devices[1].authError")
    p.close()

if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch()
        check(b)
        b.close()
    print('0.18.1 TLS interruption recovery, lockout, one-device recheck and replacement isolation passed')
