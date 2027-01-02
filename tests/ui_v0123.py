"""Live timer and output meter across skew, replay, parallel tools and stale events."""
from playwright.sync_api import sync_playwright
from ui_v0122 import open_page, MOCK_0110


def check(b):
    mock = MOCK_0110.replace("setTimeout(() => window.streamDone && window.streamDone(id, 'eof'), 30);", "window.__testStream=id;")
    p = open_page(b, mock)
    p.evaluate("prefs.showInlineStats = true")
    p.locator('.threadCard', has_text='笔记本核心算法').click()
    p.fill('#message', '同时检查两份报告')
    p.click('#send')
    p.wait_for_function('()=>!!window.__testStream')
    p.evaluate("""() => {
      let seq=0
      window.ev = e=>window.streamData(window.__testStream,JSON.stringify({seq:++seq,...e}))
    }""")

    def emit(kind, **kw):
        p.evaluate("e=>window.ev(e)", dict(type=kind, **kw))

    def wait_status(needle):
        p.wait_for_function("v=>document.querySelector('.liveHead .asstStatus')?.textContent.includes(v)", arg=needle)

    rate = p.locator('#composerWrap .outputRate')
    emit("thinking", delta="核对文件清单")
    emit("rate", tokens=426, tps=131.5)
    p.wait_for_selector('.outputRate:visible')
    assert '131.5 t/s' in rate.inner_text() and '426' in rate.inner_text()
    for width in (320, 360, 390, 412):
        p.set_viewport_size({"width": width, "height": 844})
        assert rate.evaluate('e=>e.getBoundingClientRect().right<=innerWidth&&e.parentElement.scrollWidth<=e.parentElement.clientWidth')
    now = p.evaluate("Date.now()")
    emit("tool_start", toolId="a", name="bash", startedAt=now-62000, elapsedMs=2000)
    emit("tool_start", toolId="b", name="bash", startedAt=now+60000, elapsedMs=32000)
    p.wait_for_selector('.toolCard.slow')
    assert not rate.is_visible()
    assert p.locator('.thinkTitle').last.inner_text()=='思考过程'
    times = p.locator('.toolCard.running .toolDur').all_text_contents()
    assert len(times)==2 and times[0].startswith('2.') and times[1] in ('32s','33s'), times
    emit("tool_end", toolId="b", name="bash", durationMs=32900)
    emit("status", text="工具执行完成，等待模型回复…")
    wait_status('正在运行工具')
    assert p.locator('.toolCard.running').count()==1
    emit("tool_end", toolId="a", name="bash", durationMs=800)
    wait_status('等待模型回复')
    assert p.locator('.toolCard.running').count()==0
    assert p.locator('.toolDur').all_text_contents()[-2:]==['0.8s','33s']
    emit("rate", tokens=100, tps=50, ageMs=30000)
    assert not rate.is_visible()
    emit("delta", delta="检查完毕。")
    emit("rate", tokens=21, tps=7.5)
    assert '7.5 t/s' in rate.inner_text()
    emit("gap")
    assert not rate.is_visible()
    emit("tool_start", toolId="d", name="bash", startedAt=now-80000)
    p.wait_for_selector('.toolCard.running')
    assert not p.locator('.toolCard.slow').count()
    emit("tool_end", toolId="d", name="bash", durationMs=0)
    wait_status('等待模型回复')
    assert p.locator('.toolDur').last.inner_text()=='完成'
    p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch()
        check(browser)
        browser.close()
    print('0.12.3 live rate, parallel timers, skew, replay and legacy streams passed')
