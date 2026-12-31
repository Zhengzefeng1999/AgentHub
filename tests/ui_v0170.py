"""0.17.0. Isolated three-device fixtures for navigation, form recovery and model stats."""
from playwright.sync_api import sync_playwright
from ui_v0160 import new_page
import os
from pathlib import Path

FIXTURE = r"""
__cfg.devices = ['笔记本','办公机','渲染机'].map((name,i)=>({host:'pc'+i,name,mode:'tunnel'}))
window.lag=15
window.statLag=20
window.project='work'
window.statsPair=''
const oldInvoke=Hub.invoke
Hub.invoke=function(id,cmd,raw){
 const p=JSON.parse(raw||'{}')
 const send=(r,ms=10)=>{
   __calls.push({cmd,p})
   setTimeout(()=>reply(id,JSON.stringify(r)),ms)
 }
 if(cmd==='options'&&p.part==='projects')
   return send({projects:[{id:project,name:'同名工作区'}]},lag)
 if(cmd==='list'){
   const row={id:'same',kind:'Codex',title:'同名会话 '+p.host+' '+'跨设备会话'.repeat(12),workspace:'项目甲',projectId:'work',direct:true}
   return send({rows:[row],control:true,compose:true,apiVersion:2,pairId:'pair_'+p.host,
     features:{runStats:true},harnesses:[{id:'Codex',name:'Codex',supportsModels:true}]},p.ids?lag:10)
 }
 if(cmd==='tasksLookup' && window.lookupTest){
   return send({found:true,pairId:'pair_pc0',task:{taskId:'fixture',status:'running',
      clientRequestId:window.lookupTest==='wrong'?'mismatch':p.clientRequestId}},100)
 }
 if(cmd==='stats')return send({days:7,pairId:statsPair||'pair_'+p.host,groups:[
   {kind:'Codex',model:'gpt-5',provider:'',effort:'high',success:4,failed:2,aborted:1,measured:2,avgTps:51.7,firstMs:1800},
   {kind:'Codex',model:'gpt-5',provider:'else',effort:'high',success:1,measured:5,avgTps:888}
 ]},statLag)
 oldInvoke(id,cmd,raw)
}
"""

def wait(p, expr):
    for _ in range(100):
        if p.evaluate(expr):
            return
        p.wait_for_timeout(40)
    raise AssertionError((expr,p.errors))

def page(browser):
    p = new_page(browser, FIXTURE)
    wait(p,"bootReady && devices.length===3 && devices.every(d=>d.online&&d.rows.length)")
    p.errors = []
    p.on('pageerror',lambda e:p.errors.append(str(e)))
    return p

def finish(p):
    assert p.evaluate("!__calls.some(c=>['send','create','start','branch','retry'].includes(c.cmd))")
    assert not p.errors, p.errors
    p.close()

def visit(p,i):
    p.evaluate("i=>{let d=devices[i]; openChat(d,d.rows[0])}",i)
    wait(p,"selected?.visitRecorded")

def recent(browser):
    p=page(browser)
    for i in [0,1,0]:
        visit(p,i)
    assert p.evaluate("visits.map(x=>x.host)") == ['pc0','pc1']
    assert p.evaluate("!JSON.stringify(prefs.workbench).includes('同名')")
    p.click('#menuBtn')
    p.click('#workPrevious')
    wait(p,"selected?.d.host==='pc1' && selected.visitRecorded")
    p.click('#menuBtn')
    p.click('#workOpen')
    p.locator('.workTabs button').nth(2).click()
    assert p.locator('.workItem').count()==2
    p.locator('.workItem').nth(1).click()
    assert p.locator('.workItem').count()==1
    p.locator('.workItem').click()
    wait(p,"selected?.d.host==='pc0' && selected.visitRecorded")
    p.evaluate("""()=>{
      show('inbox');devices[0].rows=[];lag=350;openWorkbench()
      const buttons=document.querySelectorAll('.workItem')
      buttons[0].click(); buttons[1].click()
    }""")
    p.wait_for_timeout(450)
    assert p.evaluate("selected.d.host")=='pc1'
    p.evaluate("""()=>{
      show('inbox');openWorkbench();markDeviceAuthError(devices[1])
    }""")
    assert 'pc1' not in p.inner_text('#sheetBody')
    p.evaluate("()=>{devices[0].pairId='new';pruneVisits()}")
    assert not p.evaluate("visits.some(t=>t.host==='pc0')")
    p.click('#sheetAction')
    p.locator('#sheetBody button').first.click()
    assert p.evaluate("prefs.workbench.disabled && !visits.length && !prefs.workbench.rows.length")
    finish(p)

def forms(browser):
    p=page(browser)
    p.evaluate("""()=>{
      const base={host:'pc0',pairId:'pair_pc0',kind:'Codex'}
      window.forms=['a','b'].map(formId=>{
        const d=draftMgr.openNewForm({...base,formId,forceNew:true})
        draftMgr.edit(d.draftId,{text:'private-'+formId,selStart:1,selEnd:4})
        return d.draftId
      })
      workspaceChoices.set(JSON.stringify(['pc0','Codex']),'work')
      window.target=workDrafts().findIndex(d=>d.draftId===forms[0])
      openWorkbench('drafts')
    }""")
    assert 'private-' not in p.inner_text('#sheetBody')
    assert p.locator('.workItem').count()==2
    p.locator('.workItem').nth(p.evaluate('target')).click()
    wait(p,"selected?.new")
    assert p.input_value('#message')=='private-a'
    assert p.evaluate("selected.project===null && selected.draftId===forms[0] && by('message').selectionEnd===4")
    assert p.evaluate("draftMgr.get(forms[1]).text")=='private-b'
    p.evaluate("""()=>{
      show('inbox')
      const d=draftMgr.openProject({host:'pc0',pairId:'pair_pc0',kind:'Codex',projectId:'work'})
      draftMgr.edit(d.draftId,{text:'project-note'})
      window.projectDraft=d.draftId
      project='removed';openWorkbench('drafts')
    }""")
    p.locator('.workItem').filter(has_text='已选工作区').click()
    p.wait_for_timeout(150)
    assert p.evaluate("!selected && draftMgr.get(projectDraft).text==='project-note'")
    p.evaluate("project='work'")
    p.locator('.workItem').filter(has_text='已选工作区').click()
    wait(p,"selected?.project?.id==='work'")
    assert p.input_value('#message')=='project-note'
    p.evaluate("""()=>{
      show('inbox')
      const sub={host:'pc0',pairId:'pair_pc0',kind:'Codex',op:'send',threadId:'same',clientRequestId:'cid-verify-11111111111111111111',text:'private'}
      msgQueue.enqueue(sub);msgQueue.reconcileReceipt({...sub,status:'verify'})
      const d=draftMgr.openThread(sub)
      draftMgr.edit(d.draftId,{text:'independent'})
      openWorkbench('drafts')
    }""")
    assert '核对送达' in p.inner_text('#sheetBody')
    assert p.evaluate("workDrafts().length") == 4
    p.locator('.workItem').filter(has_text='同名会话').click()
    wait(p,"selected?.visitRecorded")
    assert p.input_value('#message')=='independent'
    p.evaluate("()=>{window.before=currentDraft(selected);openDrawer();openWorkbench('drafts')}")
    assert p.evaluate("currentDraft(selected).editVersion===before.editVersion")
    p.evaluate("window.lookupTest='wrong'")
    p.locator('.workItem').filter(has_text='核对送达').click()
    p.wait_for_timeout(220)
    assert p.evaluate("msgQueue.listAll()[0].status==='verify'"),p.evaluate('msgQueue.listAll()[0].status')
    p.evaluate("""()=>{
      window.lookupTest='late'
      checkSubmissionNow(msgQueue.listAll()[0].submissionId)
      devices[0].pairId='different'
    }""")
    p.wait_for_timeout(240)
    assert p.evaluate("!devices[0].taskSync.tasks.some(t=>t.taskId==='fixture')")
    assert p.input_value('#message')=='independent'
    finish(p)

def stats(browser):
    p=page(browser)
    visit(p,0)
    p.click('#modelPill')
    assert p.evaluate("__calls.filter(x=>x.cmd==='stats').length")==0
    p.click('.workStatsToggle')
    p.wait_for_selector('text=/51.7 t\\/s/')
    text=p.inner_text('#sheetBody')
    assert '888' not in text and '样本少' in text and '1.80 秒' in text, text
    p.click('.workStatsToggle')
    p.click('.workStatsToggle')
    assert p.evaluate("__calls.filter(x=>x.cmd==='stats').length")==1
    assert p.evaluate("selected.modelObj===null && selected.effort===''")
    p.evaluate("()=>{closeSheet();pickerStats.delete(selected.d);statLag=320}")
    p.click('#modelPill')
    p.click('.workStatsToggle')
    p.evaluate("()=>{closeSheet();openWorkbench()}")
    p.wait_for_timeout(380)
    assert '51.7' not in p.inner_text('#sheetBody')
    p.evaluate("()=>{closeSheet();selected.d.serverFeatures.runStats=false}")
    p.click('#modelPill')
    assert not p.locator('.workStatsToggle').count()
    p.locator('.sheetOption').last.click()
    assert p.evaluate("selected.modelObj.id")=='gpt-5'
    finish(p)

def invalidation(browser):
    p=page(browser)
    visit(p,0)
    p.click('#modelPill')
    p.click('.workStatsToggle')
    wait(p,"by('sheetBody').innerText.includes('51.7')")
    p.evaluate("markDeviceAuthError(devices[0])")
    assert not p.is_visible('.workStatsToggle')
    assert '51.7' not in p.text_content('#sheetBody')
    assert p.evaluate("!pickerStats.has(devices[0])")
    finish(p)

def recovery(browser):
    p=page(browser)
    visit(p,0)
    p.fill('#message','private-cold')
    p.evaluate("""()=>{
      show('inbox')
      setSessionMeta('pc0','same',{archived:true})
      openWorkbench()
    }""")
    assert p.locator('.workItem').count()==0
    p.locator('.workTabs button').nth(1).click()
    assert p.locator('.workItem').count()==1
    assert p.evaluate("!JSON.stringify(prefs).includes('private-cold') && !JSON.stringify(workDrafts()).includes('private-cold')")
    p.evaluate("""()=>{
      closeSheet()
      prefs.persistDraftsEncrypted=true
      encSaveState='failed'
      openWorkbench('drafts')
    }""")
    assert '尚未保存' in p.inner_text('#sheetBody')
    p.evaluate("()=>{closeSheet();encLoadCorrupt=true;openWorkbench('drafts')}")
    assert '读取失败' in p.inner_text('#sheetBody')
    p.evaluate("()=>{closeSheet();encLoadCorrupt=false;prefs.persistDraftsEncrypted=false}")
    assert p.evaluate("""()=>{
      const d=devices[0],t=d.taskSync
      t.tasks=[];updateTasksBadge()
      const result=[by('tasksBadge').hidden]
      t.tasks=[{kind:'Codex',taskId:'run-1',threadId:'same',status:'running',updatedAt:Date.now()}]
      updateTasksBadge()
      result.push(!by('tasksBadge').hidden && by('tasksBadge').textContent==='1')
      t.tasks[0].status='succeeded'
      updateTasksBadge()
      result.push(by('tasksBadge').hidden)
      return result
    }""")==[True,True,True]
    finish(p)

def drawer_task(browser):
    p=page(browser)
    visit(p,0)
    p.fill('#message','draft one')
    visit(p,1)
    p.evaluate("""()=>{
        devices[0].taskSync.tasks=[{kind:'Codex',taskId:'run-1',threadId:'same',status:'running',updatedAt:Date.now()}]
        updateTasksBadge();openDrawer()
    }""")
    for width in [320,360,390,412]:
        p.set_viewport_size({'width':width,'height':712})
        p.wait_for_timeout(240)
        assert p.evaluate("""()=>{
           const bar=document.querySelector('.workStrip')
           const buttons=[...bar.querySelectorAll('button')].filter(x=>!x.hidden)
           return buttons.length===3 && bar.clientHeight<=64 && bar.scrollWidth<=bar.clientWidth+1 &&
            by('sidebarLiveText').clientHeight<28 && buttons.every(b=>{
             const r=b.getBoundingClientRect()
             return r.height>=44&&b.scrollWidth<=b.clientWidth+1&&b.contains(document.elementFromPoint(r.left+12,r.top+16))
            })
        }"""),(width,p.locator('.workStrip').bounding_box())
    p.click('#sidebarLiveStrip')
    assert p.is_visible('#tasks')
    finish(p)

def layout(browser):
    p=page(browser)
    visit(p,0)
    p.evaluate("show('inbox')")
    p.click('#workOpen')
    for w,h in [(320,720),(360,780),(390,844),(412,890),(812,375),(1024,760)]:
        p.set_viewport_size({'width':w,'height':h})
        p.evaluate("""w=>{
          document.documentElement.dataset.theme=w===390?'light':'dark'
          if(w===360){
             const style=document.createElement('style')
             style.id='large-test'
             style.textContent='.workTabs button,.workItem strong{font-size:22px!important}'
             document.head.append(style)
          }else document.getElementById('large-test')?.remove()
        }""",w)
        p.wait_for_timeout(200)
        assert p.evaluate("""()=>{
          const b=document.querySelector('.workItem'),r=b.getBoundingClientRect()
          return b.scrollWidth<=b.clientWidth+1 && r.height>=44 &&
           b.querySelector('strong').clientWidth>=r.width*.7 &&
           b.contains(document.elementFromPoint(r.left+r.width/2,r.top+15)) &&
           document.documentElement.scrollWidth<=innerWidth
        }"""),w
        if os.getenv('AGENTHUB_017_SHOTS'):
            p.screenshot(path=str(Path(os.environ['AGENTHUB_017_SHOTS'])/f'work-{w}.png'))
    p.evaluate("()=>{closeSheet();prefs.compactRail=true;syncRailModeUI()}")
    p.click('#compactFilterBtn')
    p.locator('.sheetOption').filter(has_text='继续工作').click()
    assert p.is_visible('.workTabs')
    assert p.evaluate("by('sidebarLiveStrip').hidden")
    finish(p)

if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch()
        for case in [recent,forms,stats,invalidation,recovery,drawer_task,layout]:
            case(browser)
            print(case.__name__,'passed',flush=True)
        browser.close()
