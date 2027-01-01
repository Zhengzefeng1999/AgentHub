"""Cross-device task board, query and live clock regression."""
import os
from ui_v0122 import open_page, MOCK_0110, sync_playwright

MOCK=MOCK_0110.replace("if (cmd === 'tasksSnapshot')", """if (cmd === 'taskStream'){
        (window.subscriptions ||= {})[p.host] = {...p,id}
        return
      }
      if (cmd === 'tasksSnapshot' && p.externalOnly) return reply({generation:window.extGen||'g-'+p.host,pairId:'pair_'+p.host,externalBusy:window.extRows||[]})
      if (cmd === 'tasksSnapshot'){
        const host=p.host, laptop=host==='lap', office=host==='off'
        const task={taskId:'same',status:laptop?'waiting_approval':'running',kind:host==='gpu'?'Pi':'Codex',
          title:laptop?'整理工作区':office?'检查文件索引':'生成渲染脚本',workspace:office?'文档中心':'render',
          latestAction:laptop?'等待你的审批':office?'正在读取目录':'正在生成回复',
          threadId:laptop?'lap-cx-1':office?'off-cx-1':'gpu-pi-1',startedAt:now-12000,updatedAt:now}
        return reply({generation:'g-'+host,pairId:'pair_'+host,cursor:1,serverTime:laptop?now-90000:now+60000,features:{externalTaskRefresh:true},
          tasks:[task,{...task,taskId:'done',title:'检查版本',status:'succeeded',latestAction:'已完成',finishedAt:now}],
          interactions:laptop?[{...task,interactionId:'i1',version:1,status:'pending',type:'approval',expiresAt:now-30000,summary:{command:'git status'}}]:office?[{...task,interactionId:'expired',version:1,status:'pending',expiresAt:now+20000}]:[],
          externalBusy:office?[{threadId:'other',kind:'Codex',title:'校对报表'}]:[]})
      }
      if (cmd === 'tasksSnapshot')""")

def check(browser):
    p=open_page(browser,MOCK)
    p.locator('#tasksBtn').click()
    p.wait_for_function("window.subscriptions?.gpu?.liveMetrics && document.querySelector('[data-board=running] b').textContent==='3'")
    counts=lambda:p.locator('.boardCounts b').all_text_contents()
    assert counts()==['1','3','0','3'], counts()
    assert p.locator('#tasksBadge').inner_text()=='4'
    p.locator('[data-board=running]').click()
    assert p.locator('#taskList .taskCard').count()==3
    p.evaluate("window.extGen='old';refreshExternalTasks()")
    assert counts()[1]=='3'
    p.evaluate("window.extGen='';window.inFlightExternal=refreshExternalTasks();devices.find(d=>d.host==='off').taskSync.cursor++;window.inFlightExternal")
    assert counts()[1]=='2'
    p.evaluate("window.extRows=[{threadId:'x',kind:'Codex',title:'编译'}];taskMachineFilter='off';refreshExternalTasks()")
    p.evaluate("taskMachineFilter='';renderTasks()")
    assert counts()[1]=='3'
    assert '编译' in p.locator('#taskList').inner_text()
    p.evaluate("""()=>{
      window.gpuDevice=devices.find(d=>d.host==='gpu')
      window.gpuCard=document.querySelectorAll('#taskList .boardClock')[1]
      window.metrics={type:'task_metrics',pairId:'pair_gpu',generation:'g-gpu',samples:[{taskId:'same',elapsedMs:756000,tps:86.3}]}
      window.beforeEvents=gpuDevice.taskSync.liveEvents?.length
      window.streamData(subscriptions.gpu.id,JSON.stringify(metrics))
    }""")
    gpu=p.locator('#taskList .taskCard',has_text='GPU-box')
    assert '86.3 t/s' in gpu.inner_text(),gpu.inner_text()
    assert '12:36' in gpu.inner_text()
    assert p.locator('.boardRate:visible').count()==1
    assert p.evaluate("""()=>gpuCard.isConnected && gpuDevice.taskSync.cursor===1 &&
       gpuDevice.taskSync.liveEvents?.length===beforeEvents &&
       !applyTaskEventToDevice(gpuDevice,{...metrics,pairId:'pair_off'}) &&
       !applyTaskEventToDevice(gpuDevice,{...metrics,generation:'outdated'})""")
    for width in (320,390):
        p.set_viewport_size({'width':width,'height':800})
        assert p.evaluate('document.documentElement.scrollWidth')==width
        if os.environ.get('AH_QA_SCREEN'):
            p.screenshot(path=os.environ['AH_QA_SCREEN']+str(width)+'.png')
    p.evaluate("gpuDevice.taskSync.measurement.received-=4000;tickBoard()")
    assert not p.locator('.boardRate:visible').count()
    p.evaluate("onNativeTaskEvent(JSON.stringify({host:'gpu',event:metrics}))")
    assert p.locator('.boardRate:visible').count()==1
    p.evaluate("gpuDevice.online=false;tickBoard()")
    assert '同步中断' in gpu.inner_text() and 't/s' not in gpu.inner_text()
    p.evaluate("gpuDevice.online=true")
    p.click('#boardToggle')
    p.locator('[data-task-scope=mine]').click()
    assert counts()==['1','2','0','3']
    p.locator('#boardQuery').fill('文档中心')
    assert counts()==['0','1','0','1']
    assert p.evaluate("document.activeElement.id==='boardQuery'")
    p.locator('#boardClear').click()
    p.locator('[data-board=pending]').click()
    assert p.locator('#taskList .urgent .approveBtn').is_visible()
    assert not gpu.count()
    p.locator('#taskList .urgent .approveBtn').click()
    p.wait_for_function("activeInteractionSheet && !activeInteractionSheet.invalidated")
    assert p.evaluate("activeInteractionSheet.expiresAt-taskNow(devices.find(d=>d.host==='lap'))>30000")
    p.evaluate("devices.find(d=>d.host==='lap').taskSync.boardClock.server+=61000")
    p.locator('#taskList .urgent').wait_for(state='detached')
    assert p.evaluate("!activeInteractionSheet || activeInteractionSheet.invalidated")
    p.evaluate("closeSheet()")
    p.locator('[data-task-scope=collab]').click()
    assert not p.locator('#taskOverview').is_visible()
    p.locator('[data-task-scope=all]').click()
    p.locator('#taskDeviceRail button',has_text='GPU-box').click()
    assert counts()==['0','1','0','1']
    p.locator('[data-board=running]').click()
    gpu.locator('button',has_text='打开原会话').click()
    p.wait_for_function("view==='chat' && selected.d.host==='gpu' && selected.r.id==='gpu-pi-1'")
    assert p.evaluate('!window.__sends.length')
    p.close()


def stale_badge(browser):
    # An external session can end while the ledger stream is idle on another tab.
    mock=MOCK.replace("if (cmd === 'tasksSnapshot' && p.externalOnly) return reply(",
        "if (cmd === 'tasksSnapshot' && p.externalOnly) return (window.probes ||= []).push(p.host),reply(")
    p=open_page(browser,mock)
    p.wait_for_function("window.subscriptions?.off && by('tasksBadge').textContent==='4'")
    p.evaluate("window.off=devices.find(d=>d.host==='off');refreshExternalTasks()")
    assert p.evaluate("window.probes")==['off']
    assert p.locator('#tasksBadge').inner_text()=='3'
    p.evaluate("window.probes=[];refreshExternalTasks()")
    assert p.evaluate("window.probes")==[]
    p.locator('#tasksBtn').click()
    p.wait_for_function("off.taskSync.externalBusy.length===1")
    p.evaluate("off.online=false;refreshExternalTasks()")
    assert p.locator('#tasksBadge').inner_text()=='3'
    assert p.evaluate("off.taskSync.tasks.length")==2
    p.evaluate("off.online=true;window.extRows=[{threadId:'ext',title:'still active'}];taskMachineFilter='off';refreshExternalTasks()")
    assert p.locator('#tasksBadge').inner_text()=='4'
    p.evaluate("off.taskSync.externalSeenAt-=31000;refreshExternalTasks()")
    assert p.locator('#tasksBadge').inner_text()=='4'
    p.evaluate("window.extGen='old';off.taskSync.externalSeenAt-=31000;refreshExternalTasks()")
    assert p.locator('#tasksBadge').inner_text()=='3'
    assert p.evaluate("!window.__sends.length")
    p.close()

if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch()
        check(b)
        stale_badge(b)
        b.close()
    print('0.14.0 cross-device board and task stream checks passed')
