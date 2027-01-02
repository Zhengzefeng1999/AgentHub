"""Regression checks for Android narrow layouts using the same assets as the APK."""
from playwright.sync_api import sync_playwright
from ui_v0120 import MOCK_0120
from ui_v0122 import open_page
from ui_v0140 import MOCK as TASKS


def fits(page, selectors):
    clipped = page.evaluate("""selectors => {
      const nodes = [...document.querySelectorAll(selectors)]
      return nodes.filter(n => !n.clientWidth || n.scrollWidth > n.clientWidth+1 ||
        n.getBoundingClientRect().right > innerWidth+1).map(n => n.id || n.className)
    }""", selectors)
    assert not clipped, clipped


def check_chat_and_files(browser):
    p = open_page(browser, MOCK_0120.replace('笔记本核心算法', '检查工作区并提交今天完成的代码改动')
                  .replace("'app'", "'跨设备协作工具与安卓客户端改版'"))
    p.set_viewport_size(dict(width=320, height=760))
    if p.is_visible('#compactExpandBtn'): p.click('#compactExpandBtn')
    p.click('#msgSearchModeBtn')
    p.fill('#search', '相似锚点关键词')
    p.wait_for_selector('.msgSearchHitTitle')
    assert not p.is_visible('#deviceRail') and not p.is_visible('#toolRail')
    fits(p, '.msgSearchScopeLabel,.msgScopeChip,.msgSearchHitTitle')
    p.fill('#search', '')
    p.click('#msgSearchModeBtn')
    assert p.is_visible('#deviceRail') and p.is_visible('#toolRail')
    p.click('#threads .threadCard')
    p.wait_for_selector('#messages .msgWrap')
    # Force the independent indicators to coexist, even if live data changes quickly.
    p.evaluate("""() => {
      for(const [id,value] of Object.entries({
        chatTasksCount:'21', modelLabel:'DeepSeek V4.1 Flash', effortLabel:'思考强度: 最大',
        charCounter:'12000/16000',liveBadge:'● 等待模型回复', collapsedInterTime:'59s',
        state:'实时流式接收中 · Pi 执行端暂不支持按轮次精确中止，请前往 Pi Web 操作'
      })) {by(id).hidden=false;by(id).textContent=value}
      by('chatTasksPill').hidden=by('collapsedInterBar').hidden=false
      showNetPill('reconnecting','正在重连办公机…')
    }""")
    for width in (320, 360, 390, 412):
        p.set_viewport_size(dict(width=width, height=760))
        assert p.evaluate("() => document.querySelector('.chatHeader').getBoundingClientRect().height") <= 64
        assert p.locator('#title').bounding_box()['width'] >= (120 if width <= 320 else 160 if width <= 360 else 190)
        fits(p, '#modelLabel,#paramBar,#effortLabel,#state,#liveBadge,#charCounter')
        assert p.evaluate("""() => {
          const rows=['.chatHeader','#netPill','#collapsedInterBar','#messages'].map(
            s=>document.querySelector(s).getBoundingClientRect())
          return rows.every((r,i)=>r.height>0 && (!i || r.top >= rows[i-1].bottom-1))
        }""")
    p.evaluate("""() => {
      by('collapsedInterBar').hidden=true
      window.keyboardChanged(true)
      by('composerSuggest').hidden=false
      by('composerSuggest').textContent='建议内容'.repeat(100)
    }""")
    p.set_viewport_size(dict(width=320, height=360))
    assert p.evaluate("""() => {
      const r=by('send').getBoundingClientRect()
      return r.height>=44 && r.bottom<=innerHeight && r.top>=0 &&
        by('send').contains(document.elementFromPoint(r.left+10,r.top+10))
    }""")
    p.evaluate("() => {window.keyboardChanged(false);by('composerSuggest').hidden=true}")
    p.set_viewport_size(dict(width=320, height=760))
    p.click('#chatMoreBtn')
    p.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
    p.wait_for_selector('.fileRow')
    p.wait_for_function("() => by('fileRootLabel').getBoundingClientRect().left>0")
    assert p.locator('#fileRootLabel').bounding_box()['width'] >= 175
    fits(p, '.fileToolbar,#fileRootLabel')
    p.locator('.fileRow:has-text("evil.html")').click()
    p.wait_for_selector('#fileViewer iframe')
    assert p.locator('#fileViewerName').bounding_box()['width'] >= 195
    p.click('#fileModeSource')
    assert p.locator('#fileModeSource').evaluate("el=>el.classList.contains('on')")
    p.close()


def check_tasks_and_new(browser):
    p = open_page(browser, TASKS)
    p.set_viewport_size(dict(width=812, height=375))
    p.click('#tasksBtn')
    p.click('[data-board=running]')
    p.wait_for_selector('.taskCard')
    filters = p.locator('.taskFilters').bounding_box()
    first = p.locator('.taskCard').first.bounding_box()
    assert first['x'] >= filters['x'] + filters['width']
    assert first['y'] + first['height'] <= 375
    p.locator('#taskList').evaluate("el=>el.scrollTop=el.scrollHeight")
    assert p.locator('#taskList').evaluate("el=>el.scrollTop>0")
    p.set_viewport_size(dict(width=360, height=820))
    p.click('#plus')
    p.click('#sheetBody .sheetOption:first-child')
    p.wait_for_selector('.kindCard')
    p.evaluate("""() => {
      selected.d.harnesses=['Codex','Antigravity','Pi','Claude Code','OpenCode','DeepSeek',
        'LongUnbrokenCustomClientName'].map(id=>({...selected.d.harnesses[0],id,name:id}))
      renderKindCards(selected)
      document.documentElement.dataset.theme='dark'
      for(const el of document.querySelectorAll('.kindCard strong,.kindCard small'))
        el.style.fontSize=parseFloat(getComputedStyle(el).fontSize)*1.25+'px'
    }""")
    assert p.locator('.kindCard').count() == 7
    for width in (320, 360, 390, 412):
        p.set_viewport_size(dict(width=width, height=760))
        fits(p, '.kindCard,.kindCard strong,.kindCard small,#kindCards')
    p.click('#projectPick')
    p.wait_for_selector('#sheetBody .sheetOption')
    fits(p, '#sheetBody,.sheetOptName')
    p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        check_chat_and_files(browser)
        check_tasks_and_new(browser)
        browser.close()
    print('Android mobile layout checks passed')
