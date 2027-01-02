"""Run successive 0.18.x -> 0.19.x -> 0.20.0 APK migrations with a simulated native vault (54->55->56->57 & fresh install)."""
import json
from zipfile import ZipFile
import sys
from playwright.sync_api import sync_playwright
import ui_v0160
import ui_v0170 as ui
from upgrade_0170 import exercise, mount_from

if __name__=='__main__':
    with ZipFile(sys.argv[1]) as previous, ZipFile(sys.argv[2]) as current, sync_playwright() as pw:
        versions=[('0.17.0',52),('0.18.0',53),('0.18.1',54),('0.19.0',55),('0.19.1',56),('0.20.0',57)]
        def identify(apk):
            source=apk.read('assets/hub.js').decode('utf-8')
            return next(v for v,c in versions if f"versionName:'{v}',versionCode:{c}" in source)
        pair=(identify(previous),identify(current))
        assert pair in [('0.17.0','0.18.0'),('0.18.0','0.18.1'),('0.18.1','0.19.0'),('0.19.0','0.19.1'),('0.19.1','0.20.0')],pair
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

            if pair in [('0.19.0','0.19.1'),('0.19.1','0.20.0')]:
                # Verify restored verify submission across 55->56 / 56->57 renders distinguishable 3-line card, PLUS fresh install!
                ui_v0160.mount_routes=mount_from(previous)
                old=ui.page(b)
                enc_snap=old.evaluate("""()=>{
                  const s=msgQueue.enqueue({host:'pc0',pairId:'pair_pc0',op:'send',kind:'Codex',threadId:'same',clientRequestId:'cid-upg-55-57-111111111111',text:'private-upg'})
                  msgQueue.applyOutcome({host:'pc0',pairId:'pair_pc0',clientRequestId:s.submission.clientRequestId,status:'verify',error:'uncertain'})
                  return {...buildEncryptedDraftPayload(1),ok:true}
                }""")
                old.close()
                ui_v0160.mount_routes=mount_from(current)
                p=ui.new_page(b,ui.FIXTURE+"""
                  __cfg.prefs={persistDraftsEncrypted:true,slimV19:true,compactRail:false}
                  const snapPrev="""+json.dumps(enc_snap)+""";
                  const prevInv=Hub.invoke;
                  Hub.invoke=(id,cmd,raw)=>{
                    if(cmd==='loadEncryptedDrafts')return setTimeout(()=>reply(id,JSON.stringify(snapPrev)),15);
                    return prevInv(id,cmd,raw);
                  };
                """)
                p.errors=[]
                p.on('pageerror',lambda e:p.errors.append(str(e)))
                ui.wait(p,"bootReady && devices.every(d=>d.online && d.rows.length)")
                # Explicit compactRail=false MUST NOT be reset on 0.19.1 or 0.20.0!
                assert not p.is_visible('#compactBar') and p.is_visible('#deviceRail')
                # Pending verify submission surfaces #workOpen automatically and displays session title + 待核对!
                assert p.is_visible('#workOpen')
                p.click('#workOpen')
                p.locator('.workTabs button').nth(1).click()
                txt=p.inner_text('#sheetBody')
                assert '同名会话' in txt and '待核对' in txt and 'private-upg' not in txt
                ui.finish(p)

                # Fresh install on current build (empty prefs)
                fresh=ui.new_page(b,ui.FIXTURE+';__cfg.prefs={};')
                fresh.errors=[]
                fresh.on('pageerror',lambda e:fresh.errors.append(str(e)))
                ui.wait(fresh,"bootReady && devices.every(d=>d.online && d.rows.length)")
                assert fresh.is_visible('#compactBar') and not fresh.is_visible('#workOpen')
                assert fresh.evaluate("prefs.compactRail===true && prefs.slimV19===true")
                ui.finish(fresh)

                if pair==('0.19.1','0.20.0'):
                    # Verify 0.20.0 built APK assets bundle reading-position.js and support 继续阅读 with 0 auto-sends!
                    assert 'assets/reading-position.js' in current.namelist(), '0.20.0 APK must bundle reading-position.js'
                    rpage=ui.new_page(b,ui.FIXTURE+"""
                      window.__upgWrites=[];
                      const baseInv2=Hub.invoke;
                      Hub.invoke=(id,cmd,raw)=>{
                        const p=raw?JSON.parse(raw):{};
                        if(['send','create','resolveInteraction'].includes(cmd))window.__upgWrites.push(cmd);
                        if(cmd==='list'){
                          const r=baseInv2(id,cmd,raw);
                          return r;
                        }
                        if(cmd==='history'&&p.host==='pc0'){
                          const msgs=[];const anchors=[];
                          for(let i=0;i<36;i++){
                            msgs.push({id:'upg_m_'+i,role:i%2?'assistant':'user',text:'测试消息 '+i+'\\n\\n'+'长会话续读升级验证正文内容。'.repeat(12)});
                            anchors.push({index:i,mode:'stable',ref:'ra1_s_'+String(i).padStart(36,'0')});
                          }
                          return setTimeout(()=>reply(id,JSON.stringify({
                            messages:msgs,kind:'Codex',title:'同名会话',workspace:'同名项目',
                            projectId:'proj_same',rootId:'root_pc0',direct:true,control:true,revision:'rev_upg_36',
                            readingV1:{anchors}
                          })),15);
                        }
                        return baseInv2(id,cmd,raw);
                      };
                    """)
                    rpage.errors=[]
                    rpage.on('pageerror',lambda e:rpage.errors.append(str(e)))
                    ui.wait(rpage,"bootReady && devices.every(d=>d.online && d.rows.length)")
                    rpage.evaluate("""()=>{
                      devices[0].apiVersion=2;devices[0].serverFeatures={...(devices[0].serverFeatures||{}),readingPositionV1:true};
                      openChat(devices[0],devices[0].rows[0]);
                    }""")
                    ui.wait(rpage,"selected?.d?.host==='pc0' && document.querySelectorAll('#messages [data-read-ref]').length===36")
                    rpage.evaluate("""()=>{
                      const box=by('messages');
                      const el=box.querySelector('[data-msg-id="upg_m_10"]');
                      box.dispatchEvent(new Event('wheel'));
                      box.scrollTop=Math.max(0,box.scrollTop+(el.getBoundingClientRect().top-box.getBoundingClientRect().top-box.clientHeight*0.25));
                      box.dispatchEvent(new Event('scroll'));
                    }""")
                    rpage.wait_for_timeout(320)
                    assert rpage.evaluate("readingStore && readingStore.size()===1")
                    rpage.evaluate("openChat(devices[1],devices[1].rows[0])")
                    ui.wait(rpage,"selected?.d?.host==='pc1'")
                    rpage.evaluate("openWorkbench('recent')")
                    rpage.click('.workResumeBtn')
                    ui.wait(rpage,"selected?.d?.host==='pc0' && selected?.readingJump?.active")
                    assert rpage.evaluate("window.__upgWrites.length===0 && !('readingPositions' in prefs)")
                    ui.finish(rpage)

            print(f'{pair[0]} -> {pair[1]} APK migration & layout preference checks passed')
        finally:
            b.close()
