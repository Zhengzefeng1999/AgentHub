import os, time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent / "android" / "assets"


def run():
    now_ms = int(time.time() * 1000)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 412, "height": 915})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        page.add_init_script(f"""
        (() => {{
          const NOW = {now_ms};
          window.__mode = 'tool_running';
          window.Hub = {{
            invoke(id, cmd, raw) {{
              const args = JSON.parse(raw || '{{}}');
              const reply = (obj) => setTimeout(() => window.reply(id, JSON.stringify(obj)), 10);
              if (cmd === 'appInfo') return reply({{ versionName: '0.7.4', versionCode: 25, canInstall: true, hasCachedApk: false, notifGranted: true, watching: false }});
              if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
              if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}}, watchedCollabs: {{}} }});
              if (cmd === 'getPendingOps') return reply({{ items: [] }});
              if (cmd === 'devices') return reply({{
                devices: [{{ host: 'cf:office', name: '办公机', ip: 'office.example', mode: 'tunnel', control: true, approve: true, upload: true }}]
              }});
              if (cmd === 'list') return reply({{
                version: '0.7.4', apiVersion: 2, pairId: 'pair-office',
                control: true, approve: true, upload: true, streaming: true,
                capabilities: ['Pi'],
                harnesses: [{{ id: 'Pi', name: 'Pi', protocol: 'pi', color: '#059669', bg: '#ECFDF5', supportsModels: true, supportsEffort: true }}],
                rows: [{{ id: 'th-pi-run', kind: 'Pi', title: '防洪评价校核', time: NOW, busy: true, direct: true, workspace: '2026-08_防洪' }}]
              }});
              if (cmd === 'history') {{
                if (window.__mode === 'tool_running') {{
                  return reply({{
                    kind: 'Pi', title: '防洪评价校核', control: true, busy: true, awaitingInput: false,
                    direct: true, revision: 'rev-1',
                    messages: [
                      {{ role: 'user', text: '修复脚本并重跑' }},
                      {{
                        role: 'assistant', text: '', thinking: '先修改循环变量再执行',
                        tools: [
                          {{ name: 'edit', detail: 'verify.py', ok: true, durationMs: 40 }},
                          {{ name: 'bash', detail: 'python verify.py', ok: true, running: true, startedAt: NOW - 12000, durationMs: 0 }}
                        ]
                      }}
                    ]
                  }});
                }}
                if (window.__mode === 'waiting_model') {{
                  return reply({{
                    kind: 'Pi', title: '防洪评价校核', control: true, busy: true, awaitingInput: false,
                    direct: true, revision: 'rev-2',
                    messages: [
                      {{ role: 'user', text: '修复脚本并重跑' }},
                      {{
                        role: 'assistant', text: '', thinking: '先修改循环变量再执行',
                        tools: [
                          {{ name: 'edit', detail: 'verify.py', ok: true, durationMs: 40 }},
                          {{ name: 'bash', detail: 'python verify.py', ok: true, durationMs: 14500 }}
                        ]
                      }}
                    ]
                  }});
                }}
                if (window.__mode === 'awaiting_input') {{
                  return reply({{
                    kind: 'Pi', title: '防洪评价校核', control: true, busy: true, awaitingInput: true,
                    direct: true, revision: 'rev-3',
                    messages: [{{ role: 'user', text: '继续执行' }}]
                  }});
                }}
                return reply({{
                  kind: 'Pi', title: '防洪评价校核', control: true, busy: false, awaitingInput: false,
                  direct: true, revision: 'rev-4',
                  messages: [
                    {{ role: 'user', text: '修复脚本并重跑' }},
                    {{
                      role: 'assistant', text: '',
                      tools: [
                        {{ name: 'bash', detail: 'python verify.py', ok: false, incomplete: true, durationMs: 0 }}
                      ]
                    }}
                  ]
                }});
              }}
              if (cmd === 'tasksSnapshot') return reply({{ tasks: [], interactions: [], externalBusy: [], cursor: 1, generation: 'g1' }});
              if (cmd === 'options') return reply({{ models: [], projects: [] }});
              return reply({{ ok: true }});
            }}
          }};
        }})();
        """)

        page.goto(f"file:///{ROOT.as_posix()}/index.html")
        page.wait_for_selector(".threadCard")
        page.click(".threadCard")
        page.wait_for_selector(".toolCard.running")

        # 1. Running tool MUST NOT display "完成"; must show live elapsed timer + "正在执行 bash…" + liveBadge
        run_card = page.locator(".toolCard.running")
        assert run_card.count() == 1
        dur_text = run_card.locator(".toolDur").inner_text().strip()
        assert dur_text != "完成" and dur_text.endswith("s"), f"Expected live seconds, got: {dur_text}"
        assert run_card.locator(".toolDur").get_attribute("data-started-at"), "Expected data-started-at on running tool"
        assert "正在执行 bash" in page.locator(".asstStatus").inner_text()
        assert not page.locator("#liveBadge").is_hidden()
        assert "工具执行中" in page.locator("#liveBadge").inner_text()
        assert "电脑端正在执行 bash" in page.locator("#state").inner_text()

        # 2. Switch to waiting_model -> tool finished, session still busy -> MUST show "正在等待模型回复…"
        page.evaluate("window.__mode = 'waiting_model'")
        page.click("#chatMoreBtn")
        page.locator("#sheetBody .sheetOption", has_text="刷新对话").click()
        page.wait_for_selector(".liveWaitWrap")
        assert page.locator(".toolCard.running").count() == 0
        assert "正在等待模型回复" in page.locator(".liveWaitWrap .asstStatus").inner_text()
        assert "等待模型回复" in page.locator("#liveBadge").inner_text()
        assert "电脑端正在等待模型回复" in page.locator("#state").inner_text()

        # 3. Switch to awaiting_input -> MUST show "等待电脑端确认或输入…"
        page.evaluate("() => { window.__mode = 'awaiting_input'; }")
        page.click("#chatMoreBtn")
        page.locator("#sheetBody .sheetOption", has_text="刷新对话").click()
        page.wait_for_selector(".liveWaitWrap .asstStatus.warn")
        assert "等待电脑端确认或输入" in page.locator(".liveWaitWrap .asstStatus.warn").inner_text()
        assert "等待确认" in page.locator("#liveBadge").inner_text()

        # 4. Switch to aborted/incomplete tool -> MUST render .toolCard.incomplete with "未完成" (not "完成")
        page.evaluate("() => { window.__mode = 'incomplete'; }")
        page.click("#chatMoreBtn")
        page.locator("#sheetBody .sheetOption", has_text="刷新对话").click()
        page.wait_for_selector(".toolCard.incomplete")
        assert page.locator(".toolCard.incomplete .toolDur").inner_text().strip() == "未完成"
        assert page.locator(".liveWaitWrap").count() == 0
        assert page.locator("#liveBadge").is_hidden()

        assert not errors, f"Page errors: {errors}"
        browser.close()
        print("UI v0.7.4 running-tool & waiting-for-model E2E suite PASSED")


if __name__ == "__main__":
    run()
