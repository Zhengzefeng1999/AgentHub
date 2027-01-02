"""Run successive 0.18.x -> 0.19.x APK migrations with a simulated native vault (including U02 54->55->56 & fresh install)."""
import json
from zipfile import ZipFile
import sys
from playwright.sync_api import sync_playwright
import ui_v0160
import ui_v0170 as ui
from upgrade_0170 import exercise, mount_from

if __name__=='__main__':
    with ZipFile(sys.argv[1]) as previous, ZipFile(sys.argv[2]) as current, sync_playwright() as pw:
        versions=[('0.17.0',52),('0.18.0',53),('0.18.1',54),('0.19.0',55),('0.19.1',56)]
        def identify(apk):
            source=apk.read('assets/hub.js').decode('utf-8')
            return next(v for v,c in versions if f"versionName:'{v}',versionCode:{c}" in source)
        pair=(identify(previous),identify(current))
        assert pair in [('0.17.0','0.18.0'),('0.18.0','0.18.1'),('0.18.1','0.19.0'),('0.19.0','0.19.1')],pair
        b=pw.chromium.launch()
        try:
            # Verify 3-PC pairing, 3 drafts, unbound form, quote, attachment ownership, selection & changed-pair isolation across real APK assets!
            exercise(b,previous,current)

            for compact in (False,True):
                ui_v0160.mount_routes=mount_from(previous)
                old=ui.page(b)
                if old.evaluate('prefs.compactRail')!=compact:
                    old.click('#compactExpandBtn' if not compact else '#railModeBtn')
                prefs=old.evaluate('JSON.stringify(prefs)')
                ui.finish(old)

                ui_v0160.mount_routes=mount_from(current)
                p=ui.new_page(b,ui.FIXTURE+';__cfg.prefs='+prefs+';')
                p.errors=[]
                p.on('pageerror',lambda e:p.errors.append(str(e)))
                ui.wait(p,"bootReady && devices.every(d=>d.online && d.rows.length)")
                if pair==('0.18.1','0.19.0'):
                    # U02: First upgrade into 0.19.0 migrates legacy saved layout ONCE to compactRail=True & sets slimV19=True!
                    assert p.is_visible('#compactBar') is True
                    assert p.evaluate('prefs.compactRail===true && prefs.slimV19===true')
                else:
                    # 0.17->0.18->0.18.1 AND 0.19.0->0.19.1: explicit user choice (both False and True) MUST be preserved!
                    assert p.is_visible('#compactBar')==compact
                if pair in [('0.17.0','0.18.0'),('0.18.0','0.18.1')]:
                    assert p.is_visible('#workOpen')
                else:
                    # 0.19.x hides empty #workOpen on cold idle inbox, and reveals it once visited or when drafts/checks exist
                    assert not p.is_visible('#workOpen')
                ui.finish(p)

            if pair==('0.19.0','0.19.1'):
                # U02: Verify restored verify submission across 55 -> 56 renders distinguishable Batch B 3-line card, PLUS fresh install on 56!
                ui_v0160.mount_routes=mount_from(previous)
                old=ui.page(b)
                enc_snap=old.evaluate("""()=>{
                  const s=msgQueue.enqueue({host:'pc0',pairId:'pair_pc0',op:'send',kind:'Codex',threadId:'same',clientRequestId:'cid-upg-55-56-111111111111',text:'private-upg'})
                  msgQueue.applyOutcome({host:'pc0',pairId:'pair_pc0',clientRequestId:s.submission.clientRequestId,status:'verify',error:'uncertain'})
                  return {...buildEncryptedDraftPayload(1),ok:true}
                }""")
                old.close()
                ui_v0160.mount_routes=mount_from(current)
                p=ui.new_page(b,ui.FIXTURE+"""
                  __cfg.prefs={persistDraftsEncrypted:true,slimV19:true,compactRail:false}
                  const snap55="""+json.dumps(enc_snap)+""";
                  const prevInv=Hub.invoke;
                  Hub.invoke=(id,cmd,raw)=>{
                    if(cmd==='loadEncryptedDrafts')return setTimeout(()=>reply(id,JSON.stringify(snap55)),15);
                    return prevInv(id,cmd,raw);
                  };
                """)
                p.errors=[]
                p.on('pageerror',lambda e:p.errors.append(str(e)))
                ui.wait(p,"bootReady && devices.every(d=>d.online && d.rows.length)")
                # Explicit compactRail=false from 0.19.0 MUST NOT be reset on 0.19.1!
                assert not p.is_visible('#compactBar') and p.is_visible('#deviceRail')
                # Pending verify submission surfaces #workOpen automatically and displays session title + 待核对!
                assert p.is_visible('#workOpen')
                p.click('#workOpen')
                p.locator('.workTabs button').nth(1).click()
                txt=p.inner_text('#sheetBody')
                assert '同名会话' in txt and '待核对' in txt and 'private-upg' not in txt
                ui.finish(p)

                # Fresh install on 0.19.1 (empty prefs)
                fresh=ui.new_page(b,ui.FIXTURE+';__cfg.prefs={};')
                fresh.errors=[]
                fresh.on('pageerror',lambda e:fresh.errors.append(str(e)))
                ui.wait(fresh,"bootReady && devices.every(d=>d.online && d.rows.length)")
                assert fresh.is_visible('#compactBar') and not fresh.is_visible('#workOpen')
                assert fresh.evaluate("prefs.compactRail===true && prefs.slimV19===true")
                ui.finish(fresh)

            print(f'{pair[0]} -> {pair[1]} APK migration & layout preference checks passed')
        finally:
            b.close()
