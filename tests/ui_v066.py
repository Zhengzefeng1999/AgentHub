from pathlib import Path
from playwright.sync_api import sync_playwright
import time

ROOT = Path(__file__).resolve().parent.parent
HTML = (ROOT / "android/assets/index.html").as_uri()
NOW = int(time.time() * 1000)


def run_v066_checks():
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
            window.__dev2Offline = true;
            window.__snapshotInters = [];
            window.__resolveMode = 'fail502';
            window.Hub = {{
              invoke(id, cmd, raw) {{
                const p = raw ? JSON.parse(raw) : {{}};
                window.__calls.push({{ cmd, p, t: Date.now() }});
                const reply = (obj, delayMs = 0) => setTimeout(() => window.reply(id, JSON.stringify(obj)), delayMs);
                if (cmd === 'appInfo') return reply({{ versionName: '0.6.6', versionCode: 18 }});
                if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}} }});
                if (cmd === 'setPrefs' || cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'clearPicked' || cmd === 'cancelUpload') return reply({{ ok: true }});
                if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
                if (cmd === 'devices') return reply({{
                  devices: [
                    {{ host: 'cf:dev1.test', name: '主力机', ip: 'dev1.test', mode: 'tunnel' }},
                    {{ host: 'cf:dev2.test', name: '离线机', ip: 'dev2.test', mode: 'tunnel' }}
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
                    version: '0.6.6', apiVersion: 2, pairId: p.host === 'cf:dev1.test' ? 'pair-1' : 'pair-2',
                    control: true, approve: true, upload: true, compose: true, streaming: true,
                    capabilities: ['Codex'],
                    harnesses: [{{
                      id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF',
                      supportsModels: true, supportsEffort: true,
                      features: {{
                        approvals: 'verified', userInput: 'verified', images: 'verified', files: 'verified', abort: 'verified',
                        toolVersion: 'codex-cli 0.172.0', model: 'model-B',
                        details: {{
                          images: {{ status: 'verified', toolVersion: 'codex-cli 0.172.0', requestedModel: '', actualModel: 'model-B', model: 'model-B' }},
                          files: {{ status: 'verified', toolVersion: 'codex-cli 0.172.0', requestedModel: '', actualModel: 'model-B', model: 'model-B' }}
                        }}
                      }}
                    }}],
                    rows: [{{ id: p.host + '-r1', kind: 'Codex', title: '模型测试会话', time: {NOW}, direct: true, workspace: 'ws' }}],
                    remaining: 0, before: null
                  }});
                }}
                if (cmd === 'options') {{
                  if (p.part === 'projects') return reply({{ projects: [{{ id: 'p1', name: 'ws' }}] }});
                  return reply({{
                    models: [
                      {{ id: 'model-B', name: 'Model B', default: true, levels: [] }},
                      {{ id: 'model-C', name: 'Model C', default: false, levels: [] }}
                    ]
                  }});
                }}
                if (cmd === 'tasksSnapshot') {{
                  if (p.host === 'cf:dev2.test' && window.__dev2Offline) return reply({{ error: 'offline' }});
                  return reply({{
                    generation: 'gen-' + p.host,
                    pairId: p.host === 'cf:dev1.test' ? 'pair-1' : 'pair-2',
                    cursor: 10,
                    tasks: [],
                    interactions: p.host === 'cf:dev1.test' ? window.__snapshotInters.slice() : [],
                    externalBusy: [],
                    permissions: {{ control: true, approve: true, upload: true }}
                  }});
                }}
                if (cmd === 'tasksLookup') {{
                  if (p.host === 'cf:dev2.test' && !window.__dev2Offline) {{
                    return reply({{
                      found: true, inFlight: false, generation: 'gen-cf:dev2.test',
                      task: {{ taskId: 'tk-off-recovered', threadId: 'cf:dev2.test-r1', kind: 'Codex', title: '上线后查回', status: 'succeeded', statusVersion: 2, updatedAt: Date.now() }}
                    }});
                  }}
                  return reply({{ found: false, inFlight: false, task: null }});
                }}
                if (cmd === 'resolveInteraction') {{
                  if (p.action === 'ack') {{
                    window.__snapshotInters = window.__snapshotInters.filter(i => i.interactionId !== p.interactionId);
                    return reply({{ ok: true, outcome: 'ok' }});
                  }}
                  if (window.__resolveMode === 'fail502') {{
                    window.__snapshotInters = window.__snapshotInters.map(i => i.interactionId === p.interactionId ? {{ ...i, status: 'verify', version: i.version + 1, resolution: {{ action: p.action, delivery: 'failed', reason: 'http_503' }} }} : i);
                    return reply({{ error: 'interactionDeliveryFailed', delivery: 'failed' }});
                  }}
                  return reply({{ ok: true }});
                }}
                if (cmd === 'history') {{
                  return reply({{ kind: 'Codex', title: '模型测试会话', revision: 'rev-1', control: true, approve: true, upload: true, direct: true, busy: false, workspace: 'ws', messages: [{{ role: 'user', text: 'hi' }}] }});
                }}
                if (cmd === 'pickImages') return reply({{ files: [{{ localId: 'loc-img-1', name: 'shot.png', mime: 'image/png', size: 800, isImage: true, preview: '' }}] }});
                if (cmd === 'uploadAttachment') return reply({{ ok: true, localId: p.localId, uploadId: 'up-img-1' }});
                if (cmd === 'taskStream' || cmd === 'stopStream') return;
                return reply({{ ok: true }});
              }}
            }};
            """
        )

        page.goto(HTML)
        page.wait_for_selector("#threads .threadCard")

        # 1. Issue C (High): Device stays OFFLINE while pending op crosses 90s (starts at 88.2s) ->
        #    MUST auto-schedule local deadline wake-up and show verify card WITHOUT manual refresh or going online!
        page.click("#tasksBtn")
        page.evaluate("""() => {
            window.__dev2Offline = true;
            window.__pendingOps = [{
                host: 'cf:dev2.test',
                clientRequestId: 'cid-offline-cross-90s',
                op: 'create',
                kind: 'Codex',
                threadId: '',
                at: Date.now() - 88200
            }];
            window.foreground(true);
        }""")
        page.wait_for_timeout(300)
        assert "设备仍离线" not in page.locator("#taskList").inner_text(), "Issue C: should not trigger verify card before 90s"
        # Keep page open, stay offline, NO manual refresh -> wait for local deadline timer to fire past 90s!
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('设备仍离线')", timeout=3500)
        assert page.evaluate("() => window.__pendingOps.length") == 1, "Issue C: pendingOp must remain preserved"

        # Now bring dev2 back online -> auto-reconciles and removes verify card!
        page.evaluate("() => { window.__dev2Offline = false; }")
        page.click("#inboxBtn")
        page.click("#reload")
        page.wait_for_function("() => window.__pendingOps.length === 0", timeout=3500)
        page.click("#tasksBtn")
        page.wait_for_timeout(150)
        assert "设备仍离线" not in page.locator("#taskList").inner_text(), "Issue C: verify card must disappear once reconciled online"

        # 2. Issue A (High) & Issue B (High):
        #    (a) Short-deadline (1.1s) pending interaction auto-disappears from phone UI when expiresAt passes!
        page.evaluate("""() => {
            window.__snapshotInters = [{
                interactionId: 'int-short-exp',
                pairId: 'pair-1',
                taskId: 'tk-short',
                threadId: 'cf:dev1.test-r1',
                kind: 'Pi',
                type: 'user_input',
                title: '短期限提问',
                summary: { questions: [{ id: 'pi_ui', question: '1秒内作答', options: [{ label: 'A' }] }] },
                status: 'pending',
                version: 1,
                createdAt: Date.now(),
                expiresAt: Date.now() + 1100
            }];
            window.foreground(true);
        }""")
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('短期限提问')", timeout=2500)
        # Wait past 1.1s without any new server event -> UI timer revokes expired card automatically!
        page.wait_for_function("() => !document.getElementById('taskList').innerText.includes('短期限提问')", timeout=2600)

        #    (b) Pi HTTP 503 failure -> phone shows explicit failure notice + visible '回写未确认' verify card (no re-approve button) + ack removes it!
        page.evaluate("""() => {
            window.__resolveMode = 'fail502';
            window.__snapshotInters = [{
                interactionId: 'int-503-ui',
                pairId: 'pair-1',
                taskId: 'tk-503',
                threadId: 'cf:dev1.test-r1',
                kind: 'Pi',
                type: 'user_input',
                title: 'Pi 选择测试',
                summary: { questions: [{ id: 'pi_ui', question: '选一项', options: [{ label: 'Markdown' }] }] },
                status: 'pending',
                version: 1,
                createdAt: Date.now(),
                expiresAt: Date.now() + 30000
            }];
            window.foreground(true);
        }""")
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('Pi 选择测试')", timeout=2500)
        page.locator("#taskList button", has_text="去回答").click()
        page.locator("#sheetBody .sheetOption", has_text="Markdown").click()
        page.locator("#sheetBody button", has_text="提交回答").click()
        page.wait_for_timeout(300)
        assert "拒收" in page.locator("#toast").inner_text(), f"Issue A UI: expected rejection toast, got {page.locator('#toast').inner_text()}"
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('回写未确认')", timeout=2500)
        # Acknowledge & remove verify card
        page.locator("#taskList .verifyCard button", has_text="已核对移除").click()
        page.wait_for_function("() => !document.getElementById('taskList').innerText.includes('回写未确认')", timeout=2500)

        # 3. Issue D (Medium-High): Model-aware attachment eligibility BEFORE uploading & when switching models!
        page.click("#inboxBtn")
        page.locator("#threads .threadCard", has_text="模型测试会话").first.click()
        page.wait_for_selector("#composerWrap:not([hidden])")
        page.wait_for_timeout(200)

        # Select unverified Model C -> clicking attachBtn MUST block BEFORE picking/uploading!
        page.click("#modelPill")
        page.locator("#sheetBody .sheetOption", has_text="Model C").click()
        page.wait_for_timeout(150)
        page.evaluate("() => { window.__calls = []; }")
        page.click("#attachBtn")
        page.wait_for_timeout(200)
        toast_c = page.locator("#toast").inner_text()
        assert "model-B" in toast_c and "Model C" in toast_c, f"Issue D: expected model mismatch notice before upload, got: {toast_c}"
        assert page.locator("#sheetVeil").is_hidden(), "Issue D: attach sheet MUST NOT open when selected model is unverified"
        calls_c = page.evaluate("() => window.__calls.map(c => c.cmd)")
        assert "pickImages" not in calls_c and "uploadAttachment" not in calls_c

        # Switch to verified Model B -> attachBtn opens AND image uploads cleanly
        page.click("#modelPill")
        page.locator("#sheetBody .sheetOption", has_text="Model B").click()
        page.wait_for_timeout(150)
        page.click("#attachBtn")
        page.wait_for_selector("#sheetVeil:not([hidden])")
        page.locator("#sheetBody .sheetOption", has_text="选择截图").click()
        page.wait_for_timeout(250)
        page.fill("#message", "看下截图")
        assert not page.locator("#send").is_disabled(), "Issue D: Model B with verified image should be sendable"

        # Now switch to Model C while image is attached -> MUST warn and disable send immediately!
        page.click("#modelPill")
        page.locator("#sheetBody .sheetOption", has_text="Model C").click()
        page.wait_for_timeout(200)
        assert page.locator("#send").is_disabled(), "Issue D: switching to unverified Model C with image attached MUST disable send"
        assert "model-B" in page.locator("#state").inner_text()

        # Switch back to Model B -> send re-enables
        page.click("#modelPill")
        page.locator("#sheetBody .sheetOption", has_text="Model B").click()
        page.wait_for_timeout(150)
        assert not page.locator("#send").is_disabled(), "Issue D: switching back to verified Model B should re-enable send"

        assert not errors, f"JS page errors: {errors}"
        browser.close()
        print("UI v0.6.6 regression checks PASSED (Issues A/B/C/D)")


if __name__ == "__main__":
    run_v066_checks()
