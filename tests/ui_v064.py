from pathlib import Path
from playwright.sync_api import sync_playwright
import json, time

ROOT = Path(__file__).resolve().parent.parent
HTML = (ROOT / "android/assets/index.html").as_uri()
NOW = int(time.time() * 1000)


def run_v064_checks():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

        page.add_init_script(
            f"""
            window.__calls = [];
            window.__pendingOps = [];
            window.__lookupCount = 0;
            window.__lookupPlan = 'delayed_second_hit';
            window.__dev2Offline = false;
            window.__slowDelayMs = 0;
            window.__lookupEvents = [];
            window.__uploadMode = 'fileChanged';
            window.Hub = {{
              invoke(id, cmd, raw) {{
                const p = raw ? JSON.parse(raw) : {{}};
                window.__calls.push({{ cmd, p, t: Date.now() }});
                const reply = (obj, delayMs = 0) => setTimeout(() => window.reply(id, JSON.stringify(obj)), delayMs);
                if (cmd === 'appInfo') return reply({{ versionName: '0.6.4', versionCode: 16 }});
                if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}} }});
                if (cmd === 'setPrefs' || cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'clearPicked' || cmd === 'cancelUpload') return reply({{ ok: true }});
                if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, stopReason: '' }});
                if (cmd === 'devices') return reply({{
                  devices: [
                    {{ host: 'cf:dev1.test', name: '慢电脑', ip: 'dev1.test', mode: 'tunnel' }},
                    {{ host: 'cf:dev2.test', name: '快电脑', ip: 'dev2.test', mode: 'tunnel' }}
                  ]
                }});
                if (cmd === 'getPendingOps') return reply({{ items: window.__pendingOps.slice() }});
                if (cmd === 'clearPendingOp') {{
                  window.__pendingOps = window.__pendingOps.filter(x => !(x.host === p.host && x.clientRequestId === p.clientRequestId));
                  return reply({{ ok: true }});
                }}
                if (cmd === 'quota') return reply({{ source: 'agentctl-cached', pools: [] }});
                if (cmd === 'list') {{
                  if (p.host === 'cf:dev2.test' && window.__dev2Offline) return reply({{ error: 'offline' }});
                  return reply({{
                    version: '0.6.4', apiVersion: 2, pairId: p.host === 'cf:dev1.test' ? 'pair-1' : 'pair-2',
                    control: true, approve: true, upload: true, compose: true, streaming: true,
                    capabilities: ['Codex'],
                    harnesses: [{{ id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: {{ approvals: 'verified', userInput: 'verified', images: 'verified', files: 'verified', abort: 'verified' }} }}],
                    rows: [{{ id: p.host + '-r1', kind: 'Codex', title: '已有会话', time: {NOW}, direct: true, workspace: 'ws' }}],
                    remaining: 0, before: null
                  }});
                }}
                if (cmd === 'options') {{
                  if (p.part === 'projects') return reply({{ projects: [{{ id: 'p1', name: 'ws' }}] }});
                  return reply({{ models: [{{ id: 'gpt-5', name: 'GPT-5', levels: [] }}] }});
                }}
                if (cmd === 'tasksSnapshot') {{
                  if (p.host === 'cf:dev2.test' && window.__dev2Offline) return reply({{ error: 'offline' }});
                  return reply({{ generation: 'gen-' + p.host, pairId: p.host === 'cf:dev1.test' ? 'pair-1' : 'pair-2', cursor: 1, tasks: [], interactions: [], externalBusy: [], permissions: {{ control: true, approve: true, upload: true }} }});
                }}
                if (cmd === 'taskStream' || cmd === 'stopStream') return;
                if (cmd === 'create') {{
                  window.__pendingOps.push({{ host: p.host, clientRequestId: p.clientRequestId, op: 'create', kind: p.kind, threadId: '', at: Date.now() }});
                  return reply({{ error: 'uncertain' }});
                }}
                if (cmd === 'send') return reply({{ ok: true, runId: 'run-sent-ok' }});
                if (cmd === 'stream') {{ setTimeout(() => window.streamDone(id, 'end'), 20); return; }}
                if (cmd === 'history') {{
                  return reply({{ kind: 'Codex', title: '找回的原会话', revision: 'rev-1', control: true, approve: true, upload: true, direct: true, busy: false, workspace: 'ws', messages: [{{ role: 'user', text: '旧消息' }}, {{ role: 'assistant', text: '旧答复' }}] }});
                }}
                if (cmd === 'pickImages') return reply({{ files: [{{ localId: 'loc-f3', name: 'changed.png', mime: 'image/png', size: 1000, isImage: true, preview: '' }}] }});
                if (cmd === 'uploadAttachment') {{
                  if (window.__uploadMode === 'fileChanged') return reply({{ error: 'fileChanged' }});
                  return reply({{ ok: true, localId: p.localId, uploadId: 'up-new-fresh' }});
                }}
                if (cmd === 'tasksLookup') {{
                  window.__lookupCount++;
                  window.__lookupEvents.push({{ host: p.host, cid: p.clientRequestId, start: Date.now() }});
                  if (window.__lookupPlan === 'parallel_slow_fast') {{
                    if (p.host === 'cf:dev1.test') {{
                      return reply({{ found: true, task: {{ taskId: 'tk-slow', threadId: 'cf:dev1.test-r1', kind: 'Codex', title: '慢端任务', status: 'succeeded', statusVersion: 2, updatedAt: Date.now() }} }}, 1100);
                    }}
                    return reply({{ found: true, task: {{ taskId: 'tk-fast', threadId: 'cf:dev2.test-r1', kind: 'Codex', title: '快端任务', status: 'succeeded', statusVersion: 2, updatedAt: Date.now() }} }}, 10);
                  }}
                  if (window.__lookupPlan === 'first_timeout_then_hit') {{
                    if (window.__lookupCount === 1) return reply({{ error: 'timeout' }});
                    return reply({{
                      found: true, inFlight: false, generation: 'gen-cf:dev1.test',
                      task: {{ taskId: 'tk-after-to', threadId: 'thread-after-timeout', kind: 'Codex', title: '超时后找回', workspace: 'ws', status: 'succeeded', statusVersion: 3, updatedAt: Date.now() }},
                      row: {{ id: 'thread-after-timeout', kind: 'Codex', title: '超时后找回', workspace: 'ws', direct: true, time: Date.now() }}
                    }});
                  }}
                  if (window.__lookupPlan === 'delayed_second_hit') {{
                    if (window.__lookupCount === 1) return reply({{ found: false, inFlight: false, task: null }});
                    return reply({{
                      found: true, inFlight: false, generation: 'gen-cf:dev1.test',
                      task: {{ taskId: 'tk-f1', threadId: 'thread-f1-keep', kind: 'Codex', title: '找回的原会话', workspace: 'ws', status: 'succeeded', statusVersion: 3, updatedAt: Date.now() }},
                      row: {{ id: 'thread-f1-keep', kind: 'Codex', title: '找回的原会话', workspace: 'ws', direct: true, time: Date.now() }}
                    }});
                  }}
                  if (window.__lookupPlan === 'err_timeout') return reply({{ error: 'timeout' }});
                  if (window.__lookupPlan === 'err_inflight') return reply({{ found: true, inFlight: true, task: null }});
                  if (window.__lookupPlan === 'err_not_found') return reply({{ found: false, inFlight: false, task: null }});
                }}
                return reply({{ ok: true }});
              }}
            }};
            """
        )

        page.goto(HTML)
        page.wait_for_selector("#threads .threadCard")

        # 1. Item 1 (High): Edit draft while waiting -> delayed recover -> click "回到原会话" ->
        #    MUST preserve edited draft BEFORE click, AFTER click & history load, and send THAT draft to recovered threadId!
        page.evaluate("() => { window.__calls = []; window.__lookupCount = 0; window.__lookupPlan = 'delayed_second_hit'; window.__pendingOps = []; }")
        page.click("#plus")
        page.locator("#sheetBody .sheetOption", has_text="慢电脑").click()
        page.wait_for_selector("#newForm:not([hidden])")
        page.fill("#message", "第一句原草稿")
        page.click("#send")
        page.wait_for_timeout(200)
        page.fill("#message", "等待期改写的新追问")
        page.wait_for_function("() => !document.getElementById('syncWarn').hidden", timeout=7000)
        assert page.input_value("#message") == "等待期改写的新追问", "Item 1: draft lost before click"
        page.click("#syncWarnClose")
        page.wait_for_function("() => window.__calls.some(c => c.cmd === 'history')", timeout=4000)
        page.wait_for_timeout(200)
        assert page.input_value("#message") == "等待期改写的新追问", "Item 1 regression: clicking '回到原会话' cleared the edited draft!"
        page.click("#send")
        page.wait_for_timeout(250)
        sends = [c for c in page.evaluate("() => window.__calls") if c["cmd"] == "send"]
        creates = [c for c in page.evaluate("() => window.__calls") if c["cmd"] == "create"]
        assert len(creates) == 1, f"Item 1: expected exactly 1 create, got {len(creates)}"
        assert len(sends) == 1 and sends[0]["p"]["id"] == "thread-f1-keep" and sends[0]["p"]["text"] == "等待期改写的新追问", \
            f"Item 1: expected send to thread-f1-keep with edited draft, got {sends}"

        # 2. Item 2a (High): First tasksLookup after uncertain create returns TIMEOUT -> MUST schedule automatic retry & recover!
        page.click("#chat .back")
        page.wait_for_timeout(150)
        page.evaluate("() => { window.__calls = []; window.__lookupCount = 0; window.__lookupPlan = 'first_timeout_then_hit'; window.__pendingOps = []; }")
        page.click("#plus")
        page.locator("#sheetBody .sheetOption", has_text="慢电脑").click()
        page.wait_for_selector("#newForm:not([hidden])")
        page.fill("#message", "首次查询超时测试")
        page.click("#send")
        page.wait_for_function("() => window.__lookupCount >= 2 && window.__calls.some(c => c.cmd === 'history')", timeout=7000)
        assert "超时后找回" in page.locator("#title").inner_text(), "Item 2a: did not auto-recover after initial lookup timeout!"
        page.click("#chat .back")
        page.wait_for_timeout(150)

        # 3. Item 2b (High): All 4 branches past 90s deadline (not_found, timeout, inFlight, offline) MUST show a visible verify card!
        page.click("#tasksBtn")
        for plan, label_hint, offline_dev2, host_key in [
            ("err_not_found", "未查到电脑回执", False, "cf:dev1.test"),
            ("err_timeout", "查询回执失败", False, "cf:dev1.test"),
            ("err_inflight", "正在建档", False, "cf:dev1.test"),
            ("err_not_found", "设备仍离线", True, "cf:dev2.test"),
        ]:
            page.evaluate(f"""() => {{
                window.__lookupPlan = '{plan}';
                window.__dev2Offline = {'true' if offline_dev2 else 'false'};
                window.__pendingOps = [{{ host: '{host_key}', clientRequestId: 'cid-{plan}-{host_key}', op: 'create', kind: 'Codex', threadId: '', at: Date.now() - 96000 }}];
            }}""")
            if offline_dev2:
                page.click("#inboxBtn")
                page.click("#reload")
                page.wait_for_timeout(200)
                page.click("#tasksBtn")
            page.evaluate("() => window.foreground(true)")
            page.wait_for_timeout(250)
            txt = page.locator("#taskList").inner_text()
            assert label_hint in txt, f"Item 2b ({plan}, offline={offline_dev2}): missing visible verify card hint '{label_hint}', got:\n{txt}"
            assert page.evaluate("() => window.__pendingOps.length") == 1, f"Item 2b: pendingOp dropped prematurely for {plan}"

        # Restore dev2 online
        page.evaluate("() => { window.__dev2Offline = false; window.__pendingOps = []; }")
        page.click("#inboxBtn")
        page.click("#reload")
        page.wait_for_timeout(200)

        # 4. Item 4 (Medium): Slow PC (1.1s lookup) MUST NOT delay fast PC (10ms lookup) reconciliation!
        t0 = page.evaluate("""() => {
            window.__lookupPlan = 'parallel_slow_fast';
            window.__lookupEvents = [];
            window.__pendingOps = [
                { host: 'cf:dev1.test', clientRequestId: 'cid-slow-pc', op: 'send', kind: 'Codex', threadId: 'cf:dev1.test-r1', at: Date.now() - 5000 },
                { host: 'cf:dev2.test', clientRequestId: 'cid-fast-pc', op: 'send', kind: 'Codex', threadId: 'cf:dev2.test-r1', at: Date.now() - 5000 }
            ];
            const start = Date.now();
            window.foreground(true);
            return start;
        }""")
        page.wait_for_function("() => window.__pendingOps.length === 1 && window.__pendingOps[0].host === 'cf:dev1.test'", timeout=600)
        fast_elapsed = page.evaluate(f"() => Date.now() - {t0}")
        assert fast_elapsed < 600, f"Item 4 regression: fast PC took {fast_elapsed}ms (blocked by 1.1s slow PC!)"
        # Wait for slow PC to finish too
        page.wait_for_function("() => window.__pendingOps.length === 0", timeout=2500)

        # 5. F3 UI: fileChanged error clears old uploadId and notifies user explicitly
        page.locator("#threads .threadCard").first.click()
        page.wait_for_timeout(200)
        page.evaluate("() => { window.__calls = []; window.__uploadMode = 'fileChanged'; }")
        page.click("#attachBtn")
        page.locator("#sheetBody .sheetOption", has_text="选择截图").click()
        page.wait_for_timeout(250)
        assert "本地文件内容已变更" in page.locator("#toast").inner_text()
        assert page.locator(".attRetry").inner_text() in ("重试", "重选"), "F3 UI: fileChanged must clear uploadId so button resets from 续传 to 重试/重选"

        assert not errors, f"JS page errors: {errors}"
        browser.close()
        print("UI v0.6.4 regression checks PASSED (Items 1/2a/2b/4 + F3 fileChanged)")


if __name__ == "__main__":
    run_v064_checks()
