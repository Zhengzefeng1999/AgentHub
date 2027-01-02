"""0.18.0 mobile navigation, compact layout, row identity and controls."""
from playwright.sync_api import sync_playwright
from ui_v0122 import open_page
from ui_v0140 import MOCK
from ui_v0120 import MOCK_0120

METER = """
;(() => {
 const old=Hub.invoke.bind(Hub)
 window.ops=[]
 Hub.invoke=(id,cmd,raw)=>{ops.push(cmd);return old(id,cmd,raw)}
})()
"""

def fixture(browser, compact=None):
    mock=MOCK
    if compact is not None:
        mock=mock.replace("inboxGroupMode: 'project'", "inboxGroupMode: 'project',slimV19:true,compactRail:"+str(compact).lower())
    p=open_page(browser, mock+METER)
    p.wait_for_selector('#sidebarLiveStrip')
    return p

def pending(browser):
    for compact in (False,True):
        p=fixture(browser,compact)
        assert p.is_visible('#compactBar')==compact
        for kind in ('running','query','machine','collab','all'):
            p.click('#tasksBtn')
            if p.is_visible('#boardToggle') and not p.is_visible('#taskDeviceRail'):
                p.click('#boardToggle')
            p.locator('#taskScopeBar button').first.click()
            p.locator('#taskDeviceRail button').first.click()
            if p.is_visible('#boardClear'):
                p.click('#boardClear')
            if kind=='running':
                p.click('[data-board=running]')
            if kind=='query':
                p.fill('#boardQuery','查无此项')
            if kind=='machine':
                p.locator('#taskDeviceRail button').nth(2).click()
            if kind=='collab':
                p.locator('#taskScopeBar button').last.click()
            state="[taskScopeFilter,boardStatus,taskMachineFilter,by('boardQuery').value,doneVisibleCount]"
            before=p.evaluate(state)
            p.click('#inboxBtn')
            p.click('#sidebarLiveStrip')
            assert p.locator('#taskList .urgent',has_text='整理工作区').count()==1,kind
            assert p.evaluate(state)[:4]==['all','pending','','']
            p.evaluate('window.back()')
            p.click('#tasksBtn')
            assert p.evaluate(state)==before
        p.click('#inboxBtn')
        p.click('#sidebarLiveStrip')
        p.wait_for_function("()=>devices.every(d=>!d.taskSync.inflightSnaps?.size)")
        p.evaluate("()=>{devices[0].taskSync.interactions=[];updateTasksBadge();renderTasks()}")
        assert '整理工作区' not in p.inner_text('#taskList')
        assert '暂无待确认' in p.inner_text('#taskList')
        assert not p.evaluate("ops.filter(x=>/^(create|send|approve|abort|fork|respond|resolve)/i.test(x))")
        p.close()

def identity(browser):
    p=fixture(browser)
    p.evaluate("refresh()")
    for _ in range(2):
        p.evaluate("""async()=>{
          window.card=document.querySelector('.threadCard')
          card.focus()
          await refresh({skipAuthError:true})
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
        }""")
        assert p.evaluate('card.isConnected && document.activeElement===card'), 'lost focus'
    p.evaluate("""()=>{
      devices[1].rows[0].title='办公机变化';render()
    }""")
    assert '办公机变化' in p.inner_text('#threads')
    assert p.evaluate('card.isConnected && document.activeElement===card')
    p.evaluate("()=>{devices[0].rows[0].time=Date.now()-130000;render()}")
    assert p.evaluate("card.isConnected && card.querySelector('time').innerText==='2 分钟前'")
    p.click('#devicesBtn')
    p.evaluate("""async()=>{window.hiddenCard=document.querySelector('.threadCard');await refresh()}""")
    assert p.evaluate('hiddenCard.isConnected')
    p.click('#inboxBtn')
    assert '办公机变化' not in p.inner_text('#threads')
    p.evaluate("()=>{devices[0].pairId='replacement';render()}")
    assert not p.evaluate('card.isConnected')
    p.close()

def density(browser):
    p=fixture(browser)
    assert p.is_visible('#compactBar') and not p.is_visible('#workOpen')
    assert p.locator('#inbox button:visible',has_text='待确认 1').count()==1
    p.evaluate("""()=>{
      for(const d of devices){
        const r=d.rows[0]
        for(let i=1;i<12;i++)d.rows.push({...r,id:r.id+'-'+i,title:'测试会话 '+i,time:r.time-i*1000})
      }
      render()
    }""")
    for w,h,n in [(390,844,8),(812,375,1),(320,712,5),(360,800,7),(412,915,8)]:
        p.set_viewport_size(dict(width=w,height=h))
        p.wait_for_timeout(130)
        y,count=p.evaluate("""()=>{
          const rows=Array.from(document.querySelectorAll('.threadCard'),x=>x.getBoundingClientRect())
          return [rows[0].y,rows.filter(r=>r.y>=0&&r.bottom<=innerHeight).length]
        }""")
        print('density',w,y,count)
        assert y<=260 and count>=n
    p.click('#compactFilterBtn')
    p.locator('#sheetBody .sheetOption',has_text='最近工作台与草稿').click()
    assert p.is_visible('.workTabs')
    p.evaluate('window.back()')
    p.click('#compactSearchBtn')
    assert p.evaluate("document.activeElement.id==='search'")
    assert not p.is_visible('#railModeBtn')
    p.click('#msgSearchModeBtn')
    assert p.is_visible('#msgSearchScopeBar')
    p.click('#msgSearchModeBtn')
    p.click('#compactSearchBtn')
    p.set_viewport_size(dict(width=320,height=700))
    p.evaluate('''()=>{
      devices[0].name='超长电脑名称'.repeat(10)
      machineFilter=devices[0].host
      render()
      document.documentElement.dataset.theme='dark'
      for(const n of document.querySelectorAll('#inbox button'))
        n.style.fontSize=parseFloat(getComputedStyle(n).fontSize)*1.25+'px'
    }''')
    assert p.evaluate('''()=>['compactDeviceBtn','compactFilterBtn','compactExpandBtn','compactSearchBtn'].every(id=>{
      const el=by(id),r=el.getBoundingClientRect()
      return r.width>=44&&r.height>=44&&r.right<=innerWidth&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }) && by('inbox').scrollWidth<=innerWidth''')
    p.click('.activeFilterPill')
    assert p.evaluate("machineFilter===''")
    p.close()

def board_position(browser):
    mock=MOCK.replace("tasks:[task,{...task,taskId:'done'", "tasks:[task,...Array.from({length:18},(_,i)=>({...task,taskId:'d'+i,status:'succeeded',finishedAt:now})),{...task,taskId:'done'")
    p=open_page(browser,mock)
    p.wait_for_selector('#sidebarLiveStrip')
    for width,height,container in [(390,844,'taskList'),(320,440,'tasks')]:
        p.set_viewport_size(dict(width=width,height=height))
        p.click('#tasksBtn')
        if p.locator('[data-board=done]').get_attribute('aria-pressed')!='true':
            p.click('[data-board=done]')
        p.wait_for_selector('.loadMoreDoneBtn')
        p.click('.loadMoreDoneBtn')
        p.evaluate("id=>by(id).scrollTop=250",container)
        assert p.evaluate("id=>by(id).scrollTop",container)==250
        p.click('#inboxBtn')
        p.click('#sidebarLiveStrip')
        assert p.evaluate("by('tasks').scrollTop+by('taskList').scrollTop")==0
        p.click('#inboxBtn')
        p.click('#tasksBtn')
        p.wait_for_function("()=>devices.every(d=>!d.taskSync.inflightSnaps?.size)")
        assert p.evaluate("doneVisibleCount")==50
        assert p.evaluate("id=>by(id).scrollTop",container)==250
        p.click('[data-board=done]')
        p.click('#inboxBtn')
    p.close()

def sidebar(browser):
    for width in [390,1024]:
        p=fixture(browser)
        p.set_viewport_size(dict(width=width,height=844))
        p.locator('.threadCard').nth(1).click()
        p.wait_for_selector('#messages .msgWrap')
        p.fill('#message','侧栏切换保留')
        if width==390:p.click('#menuBtn')
        p.click('#sidebarLiveStrip')
        assert p.is_visible('#tasks .urgent')
        p.evaluate('window.back()')
        assert p.is_visible('#workOpen')
        if width==390:p.evaluate('window.back()')
        assert p.input_value('#message')=='侧栏切换保留'
        assert not p.evaluate("window.__sends.length")
        p.close()

def message_controls(browser):
    p=open_page(browser,MOCK_0120)
    p.click('#threads .threadCard')
    p.wait_for_selector('#messages .msgWrap')
    assert not p.locator('.msgActionsBar:visible').count()
    for sel in ['.userWrap','.msgWrap:not(.userWrap)']:
        row=p.locator('#messages '+sel).last
        toggle=row.locator('.msgToggle')
        toggle.press('Enter')
        assert row.locator('.msgActionsBar').is_visible()
        toggle.press('Space')
        assert not row.locator('.msgActionsBar').is_visible()
    p.close()

def mixed_projection(browser):
    """Check every row against a separately sorted projection across 5,000 mutations."""
    p=fixture(browser)
    result=p.evaluate("""()=>{
 let seed=18053
 const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n}
 const ref=new Map()
 const names=['同名项目','移动端','服务','']
 devices.forEach((d,i)=>{
   d.rows=Array.from({length:6},(_,k)=>({id:'id-'+k,time:10000+k*7+i,kind:k%3?'Codex':'Pi',
    title:'同名标题 '+k,workspace:names[k%4],direct:true}))
   for(const r of d.rows)ref.set(d.host+'|'+r.id,{pinned:false,archived:false,favorite:false,alias:''})
 })
 prefs.sessions=Object.fromEntries(ref)
 for(let i=0;i<5000;i++){
   const d=devices[random(3)],r=d.rows[random(6)],m=ref.get(d.host+'|'+r.id)
   switch(random(11)){
    case 0:m.pinned=!m.pinned;break
    case 1:m.archived=!m.archived;break
    case 2:r.workspace=names[random(4)];break
    case 3:r.time=i+20000;break
    case 4:machineFilter=random(2)?d.host:'';break
    case 5:filter=random(2)?r.kind:'';break
    case 6:m.alias=random(2)?'自定'+i:'';break
    case 7:inboxGroupMode=inboxGroupMode==='time'?'project':'time';break
    case 8:d.pairId='new-'+i;break
    case 9:r.direct=!r.direct;break
    case 10:r.busy=!r.busy;break
   }
   render()
   const rows=[]
   for(const dev of devices)for(const row of dev.rows){
     const state=ref.get(dev.host+'|'+row.id)
     if(state.archived||machineFilter&&machineFilter!==dev.host||filter&&filter!==row.kind)continue
     rows.push({dev,row,state})
   }
   rows.sort((a,b)=>Number(b.state.pinned)-Number(a.state.pinned)||b.row.time-a.row.time)
   let expected=rows
   if(inboxGroupMode==='project'){
    const groups=[...new Set(rows.filter(t=>!t.state.pinned).map(t=>t.row.workspace))]
    expected=rows.filter(t=>t.state.pinned).concat(...groups.map(g=>rows.filter(t=>!t.state.pinned&&t.row.workspace===g)))
   }
   const actual=[...by('threads').querySelectorAll('.threadRow')]
   if(actual.length!==expected.length)return [i,'length',actual.length,expected.length]
   for(let j=0;j<actual.length;j++){
    const a=actual[j],{dev,row,state}=expected[j]
    if(a.target.d!==dev||a.target.r!==row||a.querySelector('.topic').textContent!==(state.alias||row.title)
     ||!!a.querySelector('.roTag')!==(!row.busy&&!row.direct)||!!a.querySelector('.liveTag')!==!!row.busy)
       return [i,'content',j,a.innerText,state]
   }
 }
 return '5000 mixed list operations passed (seed 18053)'
}""")
    assert result=='5000 mixed list operations passed (seed 18053)',result
    p.close()

if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch()
        for check in [pending,identity,density,board_position,sidebar,message_controls,mixed_projection]:
            check(b)
            print(check.__name__,'passed',flush=True)
        b.close()
