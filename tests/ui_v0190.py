"""0.19.0 Mobile UI slimming regression suite: 3-tab nav, single-row chat header + ⋯ menu, zero-idle stateLine, collapsed settings drawer, hidden low-freq files/stats, and legacy compactRail migration."""
from playwright.sync_api import sync_playwright
from ui_v0120 import mount_routes
from ui_v0160 import BASE_MOCK


def open_v0190(browser, extra_js="", width=390, height=844):
    p = browser.new_page(viewport={"width": width, "height": height})
    p.set_default_timeout(6000)
    p.add_init_script(BASE_MOCK + "\n" + extra_js)
    mount_routes(p)
    p.goto("https://app.agenthub.invalid/index.html")
    p.wait_for_selector("#threads .threadCard")
    return p


def test_slim_chrome_and_secondary_access(browser):
    for w in (320, 360, 390, 412):
        # Simulate upgrading from an old phone with saved compactRail=false (pre-v0.19.0!)
        js = """
          window.__cfg.prefs = { theme: 'auto', compactRail: false };
          const origInv = window.Hub.invoke;
          window.Hub.invoke = function(id, cmd, raw) {
            if (cmd === 'history') return setTimeout(() => window.reply(id, JSON.stringify({ messages: [], direct: true, control: true, revision: 'r1', kind: 'Codex' })), 10);
            return origInv.call(window.Hub, id, cmd, raw);
          };
        """
        p = open_v0190(browser, js, width=w, height=844)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))

        # 1. Primary nav has EXACTLY 3 visible tabs (会话 / 任务 / 电脑); #filesBtn is hidden!
        vis_tabs = p.evaluate("() => [...document.querySelectorAll('.sidebarNav > button')].filter(b => !b.hidden).map(b => b.innerText.trim())")
        assert len(vis_tabs) == 3 and vis_tabs[0] == "会话" and vis_tabs[2] == "电脑", vis_tabs
        assert p.evaluate("() => by('filesBtn').hidden === true")

        # 2. Upgraded phone migrated to compact single-row toolbar; empty workStrip takes 0px height; compact chrome height above #threads!
        assert p.evaluate("() => prefs.compactRail === true && prefs.slimV19 === true")
        assert p.evaluate("() => by('compactBar').hidden === false && by('deviceRail').hidden === true && by('toolRail').hidden === true")
        ws_h = p.evaluate("() => by('inbox').querySelector('.workStrip').getBoundingClientRect().height")
        assert ws_h == 0, f"Expected 0px idle workStrip at width {w}, got {ws_h}"
        threads_top = p.evaluate("() => by('threads').getBoundingClientRect().top")
        assert threads_top <= 165, f"Expected slim header above #threads <=165px at width {w}, got {threads_top}"

        # 3. Chat header is strictly SINGLE-ROW (no 2-row wrapping!) and idle stateLine takes 0px!
        p.locator("#threads .threadCard").first.click()
        p.wait_for_selector("#chat:not([hidden])")
        p.wait_for_function("() => !!selected && !!selected.history")
        hdr_h = p.evaluate("() => document.querySelector('#chat .chatHeader').getBoundingClientRect().height")
        assert hdr_h <= 62, f"Expected single-row chat header <=62px at width {w}, got {hdr_h}"
        assert p.evaluate("() => by('state').textContent === '' && by('state').getBoundingClientRect().height === 0")
        assert p.evaluate("() => by('chatInfoBtn').hidden === true && by('chatFilesBtn').hidden === true && by('refreshChat').hidden === true")
        assert p.evaluate("() => by('chatMoreBtn').hidden === false")

        # 4. Inline rate/progress pills stay hidden by default when showInlineStats=false
        assert p.evaluate("() => by('outputRate').hidden === true && by('progressLink').hidden === true")

        # 5. Chat ⋯ menu exposes Refresh, Session Inspector (with stats/context), and Workspace Files (with Back button!)
        p.click("#chatMoreBtn")
        p.wait_for_selector("#sheetVeil:not([hidden])")
        m_txt = p.locator("#sheetBody").inner_text()
        assert "刷新对话" in m_txt and "会话信息与上下文" in m_txt and "浏览工作区文件" in m_txt, m_txt
        p.locator("#sheetBody button", has_text="浏览工作区文件").click()
        p.wait_for_selector("#files:not([hidden])")
        assert p.locator("#filesBackBtn").is_visible()
        p.click("#filesBackBtn")
        p.wait_for_selector("#inbox:not([hidden])")

        # 6. Computers page hides Settings/OTA/Stats drawer by default; clicking 设置 opens it cleanly!
        p.click("#devicesBtn")
        p.wait_for_selector("#devices:not([hidden])")
        assert p.evaluate("() => by('devicesSettingsDrawer').hidden === true")
        assert p.locator("#addDevice").is_visible()
        p.click("#devicesSettingsBtn")
        p.wait_for_selector("#devicesSettingsDrawer:not([hidden])")
        assert p.locator("#statsOpen").is_visible() and p.locator("#otaBtn").is_visible() and p.locator("#inlineStatsToggle").is_visible()

        # Zero horizontal overflow across widths 320-412
        assert p.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth"), f"Horizontal overflow at width {w}"
        assert not errors, f"Page errors at width {w}: {errors}"
        p.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        test_slim_chrome_and_secondary_access(b)
        b.close()
    print("0.19.0 Mobile UI slimming checks PASSED (320/360/390/412px)")
