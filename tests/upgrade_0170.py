"""Run the 0.16.1 -> 0.17.0 front-end migration using two trusted APKs.

python tests/upgrade_0170.py dist/AgentHub-0.16.1.apk dist/AgentHub-0.17.0.apk

The Android bridge is simulated. The test exercises the bundled JS snapshot
export/import formats, not Android Keystore or the native connection layer.
"""
import argparse
import json
from zipfile import ZipFile

from playwright.sync_api import sync_playwright
import ui_v0160
import ui_v0170 as ui


def mount_from(apk):
    def mount(page):
        def router(route):
            name = route.request.url.split('/')[-1]
            mime = {'.js':'application/javascript','.css':'text/css','.html':'text/html'}
            content_type = mime.get('.'+name.split('.')[-1])
            if not content_type or 'assets/'+name not in apk.namelist():
                return route.abort()
            route.fulfill(status=200,content_type=content_type+'; charset=utf-8',
                          body=apk.read('assets/'+name))
        page.route('https://app.agenthub.invalid/**',router)
    return mount


def exercise(b, previous, current):
    ui_v0160.mount_routes=mount_from(previous)
    old=ui.page(b)
    snapshot=old.evaluate("""()=>{
      const scope={host:'pc0',pairId:'pair_pc0',kind:'Codex'}
      const a=draftMgr.openNewForm({...scope,forceNew:true})
      draftMgr.edit(a.draftId,{text:'first-017',selStart:2,selEnd:5})
      draftMgr.addQuote(a.draftId,AgentHubQuotes.createQuoteRecord({
        type:'message_excerpt',sourceHost:scope.host,sourcePairId:scope.pairId,
        sourceKind:scope.kind,sourceThreadId:'same',sourceTitle:'fixture',messageId:'m1',
        role:'assistant',sourceVersion:'r1',excerpt:'quote-private'
      }))
      const c=draftMgr.openNewForm({...scope,forceNew:true})
      draftMgr.edit(c.draftId,{text:'second-017'})
      const d=draftMgr.openThread({...scope,threadId:'same'})
      draftMgr.edit(d.draftId,{text:'thread-017'})
      return {...buildEncryptedDraftPayload(1),ok:true}
    }""")
    assert len(snapshot['drafts']['drafts'])==3
    old.close()
    ui_v0160.mount_routes=mount_from(current)
    def cold(extra):
        p=ui.new_page(b,ui.FIXTURE+"""
          __cfg.prefs={persistDraftsEncrypted:true}
          window.snapshot="""+json.dumps(snapshot)+""";
          const previous=Hub.invoke
          Hub.invoke=(id,cmd,raw)=>{
             if(cmd==='loadEncryptedDrafts')return setTimeout(()=>reply(id,JSON.stringify(snapshot)),40)
             previous(id,cmd,raw)
          }
        """+extra)
        p.errors=[]
        p.on('pageerror',lambda e:p.errors.append(str(e)))
        ui.wait(p,"bootReady && devices.every(d=>d.online && d.rows.length)")
        return p
    p=cold('')
    assert p.evaluate("workDrafts().length")==3
    # Simulate an attachment already restored by the native upload queue.
    p.evaluate("""()=>{
      const d=draftMgr.listAll().find(x=>x.text==='first-017')
      const a=uploadMgr.createAttachment({host:d.host,pairId:d.pairId,ownerId:d.draftId,
        localId:'fixture-file',name:'file-private.pdf',size:1234,mimeType:'application/pdf'})
      draftMgr.addAttachment(d.draftId,a.attId)
      window.expectedAttachment=a.attId
      openWorkbench('drafts')
    }""")
    assert not any(s in p.inner_text('#sheetBody') for s in ['first-017','second-017','thread-017'])
    assert 'file-private' not in p.inner_text('#sheetBody')
    assert 'quote-private' not in p.inner_text('#sheetBody')
    assert '1 个附件' in p.inner_text('#sheetBody')
    idx=p.evaluate("workDrafts().findIndex(x=>draftMgr.get(x.draftId).text==='first-017')")
    p.locator('.workItem').nth(idx).click()
    ui.wait(p,"selected?.new")
    assert p.input_value('#message')=='first-017'
    assert p.evaluate("currentQuotes(selected)[0].excerpt==='quote-private' && currentAttachments(selected)[0].attId===expectedAttachment")
    assert p.evaluate("!selected.project && by('message').selectionStart===2 && by('message').selectionEnd===5")
    assert p.evaluate("draftMgr.listAll().map(d=>d.text).sort()")==['first-017','second-017','thread-017']
    p.evaluate("()=>{show('inbox');openWorkbench('drafts')}")
    p.locator('.workItem').filter(has_text='同名会话').click()
    ui.wait(p,"selected?.visitRecorded")
    assert p.input_value('#message')=='thread-017'
    persisted=p.evaluate("prefs")
    ui.finish(p)
    p=cold('__cfg.prefs='+json.dumps(persisted)+';')
    assert p.evaluate("visits.length===1 && workDrafts().length===3")
    p.click('#workOpen')
    assert '有草稿' in p.inner_text('#sheetBody')
    ui.finish(p)
    p=cold("snapshot.drafts.drafts.forEach(d=>d.pairId='previous-pair');")
    assert p.evaluate("workDrafts().length")==0
    ui.finish(p)
    print('0.16.1 -> 0.17.0 APK assets + mock vault: 3/3 drafts, unbound form, quote, attachment ownership, selection, cold visits, changed pair isolation, zero sends OK')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('previous')
    parser.add_argument('current')
    args=parser.parse_args()
    with ZipFile(args.previous) as previous, ZipFile(args.current) as current, sync_playwright() as pw:
        assert b'workbench-state.js' not in previous.read('assets/index.html')
        assert b'workbench-state.js' in current.read('assets/index.html')
        browser=pw.chromium.launch()
        try:
            exercise(browser,previous,current)
        finally:
            browser.close()
