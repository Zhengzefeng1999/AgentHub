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
            window.__snapshotTasks = [];
            window.__codexFeatures = {{
              approvals: 'verified', userInput: 'verified', images: 'verified', files: 'verified', abort: 'verified',
              toolVersion: 'codex-cli 0.172.0', model: 'model-B',
              details: {{
                images: {{ status: 'verified', toolVersion: 'codex-cli 0.172.0', requestedModel: '', actualModel: 'model-B', model: 'model-B' }},
                files: {{ status: 'verified', toolVersion: 'codex-cli 0.172.0', requestedModel: '', actualModel: 'model-B', model: 'model-B' }}
              }}
            }};
            window.__resolveMode = 'fail502';
            window.Hub = {{
              invoke(id, cmd, raw) {{
                const p = raw ? JSON.parse(raw) : {{}};
                window.__calls.push({{ cmd, p, t: Date.now() }});
                const reply = (obj, delayMs = 0) => setTimeout(() => window.reply(id, JSON.stringify(obj)), delayMs);
                if (cmd === 'appInfo') return reply({{ versionName: '0.6.7', versionCode: 19 }});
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
                    version: '0.6.7', apiVersion: 2, pairId: p.host === 'cf:dev1.test' ? 'pair-1' : 'pair-2',
                    control: true, approve: true, upload: true, compose: true, streaming: true,
                    capabilities: ['Codex'],
                    harnesses: [{{
                      id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF',
                      supportsModels: true, supportsEffort: true,
                      features: window.__codexFeatures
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
                    tasks: p.host === 'cf:dev1.test' ? window.__snapshotTasks.slice() : [],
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
                    let updatedTask = null;
                    window.__snapshotTasks = window.__snapshotTasks.map(tk => {{
                      if (tk.taskId === p.taskId && tk.status === 'verify' && tk.errorCode === 'interaction_delivery_uncertain') {{
                        const rem = window.__snapshotInters.filter(i => i.taskId === p.taskId && i.status === 'verify').length;
                        if (rem === 0) {{
                          updatedTask = {{ ...tk, status: 'acknowledged', statusVersion: (tk.statusVersion || 1) + 1, latestAction: '交互回写未确认送达（已核对）' }};
                          return updatedTask;
                        }}
                      }}
                      return tk;
                    }});
                    return reply({{ ok: true, outcome: 'ok', ...(updatedTask ? {{ task: updatedTask }} : {{}}) }});
                  }}
                  if (window.__resolveMode === 'fail502') {{
                    window.__snapshotInters = window.__snapshotInters.map(i => i.interactionId === p.interactionId ? {{ ...i, status: 'verify', version: i.version + 1, resolution: {{ action: p.action, delivery: 'failed', reason: 'http_503' }} }} : i);
                    return reply({{ error: 'interactionDeliveryFailed', delivery: 'failed' }});
                  }}
                  window.__snapshotInters = window.__snapshotInters.filter(i => i.interactionId !== p.interactionId);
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

        # Clear draft & attachment so leaving chat goes straight back to inbox without confirmation dialog
        page.fill("#message", "")
        page.locator("#attTray .attDel").click()
        page.locator("#chat .back").click()
        page.wait_for_selector("#threads .threadCard")

        # 4. Spec 5 UI: Bidirectional mixed records MUST NOT borrow another capability's model before upload!
        # (a) images actualModel='' + files actualModel='model-B' with top-level model='model-B' -> attach sheet shows ONLY 文档, NOT 图片!
        page.evaluate("""() => {
            window.__codexFeatures = {
                approvals: 'verified', userInput: 'verified', images: 'verified', files: 'verified', abort: 'verified',
                toolVersion: 'codex-cli 0.172.0', model: 'model-B',
                details: {
                    images: { status: 'verified', toolVersion: 'codex-cli 0.172.0', requestedModel: '', actualModel: '', model: '' },
                    files: { status: 'verified', toolVersion: 'codex-cli 0.172.0', requestedModel: '', actualModel: 'model-B', model: 'model-B' }
                }
            };
        }""")
        page.click("#reload")
        page.wait_for_timeout(200)
        page.locator("#threads .threadCard", has_text="模型测试会话").first.click()
        page.wait_for_selector("#composerWrap:not([hidden])")
        page.click("#modelPill")
        page.locator("#sheetBody .sheetOption", has_text="Model B").click()
        page.wait_for_timeout(150)
        page.click("#attachBtn")
        page.wait_for_selector("#sheetVeil:not([hidden])")
        sheet_txt_a = page.locator("#sheetBody").inner_text()
        assert "图片暂不可用" in sheet_txt_a and "选择文档" in sheet_txt_a, f"Spec 5A: expected image blocked & file allowed, got: {sheet_txt_a}"
        assert page.locator("#sheetBody .sheetOption", has_text="选择截图").count() == 0
        page.locator("#sheetVeil").click(position={"x": 5, "y": 5})
        page.wait_for_function("() => document.getElementById('sheetVeil').hidden === true", timeout=1500)
        page.locator("#chat .back").click()
        page.wait_for_selector("#threads .threadCard")

        # (b) Reverse: files actualModel='' + images actualModel='model-B' -> attach sheet shows ONLY 图片, NOT 文档!
        page.evaluate("""() => {
            window.__codexFeatures = {
                approvals: 'verified', userInput: 'verified', images: 'verified', files: 'verified', abort: 'verified',
                toolVersion: 'codex-cli 0.172.0', model: 'model-B',
                details: {
                    files: { status: 'verified', toolVersion: 'codex-cli 0.172.0', requestedModel: '', actualModel: '', model: '' },
                    images: { status: 'verified', toolVersion: 'codex-cli 0.172.0', requestedModel: '', actualModel: 'model-B', model: 'model-B' }
                }
            };
        }""")
        page.click("#reload")
        page.wait_for_timeout(200)
        page.locator("#threads .threadCard", has_text="模型测试会话").first.click()
        page.wait_for_selector("#composerWrap:not([hidden])")
        page.click("#modelPill")
        page.locator("#sheetBody .sheetOption", has_text="Model B").click()
        page.wait_for_timeout(150)
        page.click("#attachBtn")
        page.wait_for_selector("#sheetVeil:not([hidden])")
        sheet_txt_b = page.locator("#sheetBody").inner_text()
        assert "文档暂不可用" in sheet_txt_b and "选择截图" in sheet_txt_b, f"Spec 5B: expected file blocked & image allowed, got: {sheet_txt_b}"
        assert page.locator("#sheetBody .sheetOption", has_text="选择文档").count() == 0
        page.locator("#sheetVeil").click(position={"x": 5, "y": 5})
        page.wait_for_function("() => document.getElementById('sheetVeil').hidden === true", timeout=1500)
        page.locator("#chat .back").click()
        page.wait_for_selector("#threads .threadCard")

        # 5. Spec 3 UI: Ack removes interaction verify card AND moves interaction-verify task out of 待核实 into 最近结束 (已核对, NOT 已完成),
        #    while restarted verify task remains in 待核实!
        page.click("#tasksBtn")
        page.evaluate("""() => {
            window.__snapshotInters = [{
                interactionId: 'int-spec3',
                pairId: 'pair-1',
                taskId: 'tk-spec3-inter',
                threadId: 'cf:dev1.test-r1',
                kind: 'Pi',
                type: 'user_input',
                title: '交互核对测试',
                summary: {},
                status: 'verify',
                version: 2,
                createdAt: Date.now() - 5000,
                expiresAt: Date.now() + 25000,
                resolution: { action: 'answer', delivery: 'failed', reason: 'http_503' }
            }];
            window.__snapshotTasks = [
                {
                    taskId: 'tk-spec3-inter', threadId: 'cf:dev1.test-r1', kind: 'Pi',
                    title: '回写失败任务', status: 'verify', statusVersion: 2,
                    errorCode: 'interaction_delivery_uncertain',
                    latestAction: '交互回写未确认送达，请查看原会话核对',
                    startedAt: Date.now() - 6000, updatedAt: Date.now() - 1000, finishedAt: Date.now() - 1000
                },
                {
                    taskId: 'tk-spec3-restart', threadId: 'cf:dev1.test-r1', kind: 'Codex',
                    title: '重启待核实任务', status: 'verify', statusVersion: 2,
                    errorCode: 'restarted',
                    latestAction: '服务已重启，请核对原会话结果',
                    startedAt: Date.now() - 9000, updatedAt: Date.now() - 2000, finishedAt: 0
                }
            ];
            window.foreground(true);
        }""")
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('回写失败任务')", timeout=2500)
        page.locator("#taskList .verifyCard button", has_text="已核对移除").click()
        page.wait_for_function("() => !document.getElementById('taskList').innerText.includes('交互核对测试') && document.getElementById('taskList').innerText.includes('已核对（未确认送达）')", timeout=2500)
        # Verify '回写失败任务' is no longer a verifyCard and is NOT labeled 已完成, while '重启待核实任务' stays a verifyCard!
        verify_cards_txt = " ".join(page.locator("#taskList .verifyCard").all_inner_texts())
        assert "回写失败任务" not in verify_cards_txt, f"Spec 3 UI: acked task must exit verify cards, got: {verify_cards_txt}"
        assert "重启待核实任务" in verify_cards_txt, f"Spec 3 UI: restarted task must remain in verify cards, got: {verify_cards_txt}"
        all_tasks_txt = page.locator("#taskList").inner_text()
        assert "回写失败任务" in all_tasks_txt and "已核对（未确认送达）" in all_tasks_txt

        # 6. Spec 6 UI: Empty Pi answer MUST disable submit button; explicit skip & valid answer both work!
        page.evaluate("""() => {
            window.__resolveMode = 'ok';
            window.__snapshotTasks = [];
            window.__calls = [];
            window.__snapshotInters = [{
                interactionId: 'int-spec6-empty',
                pairId: 'pair-1',
                taskId: 'tk-spec6',
                threadId: 'cf:dev1.test-r1',
                kind: 'Pi',
                type: 'user_input',
                title: 'Pi 空回答防护',
                summary: { questions: [{ id: 'pi_ui', question: '请选择', options: [{ label: 'Markdown' }, { label: 'HTML' }] }] },
                status: 'pending',
                version: 1,
                createdAt: Date.now(),
                expiresAt: Date.now() + 30000
            }];
            window.foreground(true);
        }""")
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('Pi 空回答防护')", timeout=2500)
        page.locator("#taskList button", has_text="去回答").click()
        page.wait_for_selector("#sheetVeil:not([hidden])")
        assert page.locator("#sheetBody button", has_text="提交回答").is_disabled(), "Spec 6 UI: submit button MUST be disabled before selecting an option"
        assert not page.locator("#sheetBody button", has_text="跳过 / 取消").is_disabled(), "Spec 6 UI: explicit skip MUST stay enabled"
        # Click explicit skip -> sends action:'cancel' with no answers
        page.locator("#sheetBody button", has_text="跳过 / 取消").click()
        page.wait_for_timeout(200)
        cancel_calls = page.evaluate("() => window.__calls.filter(c => c.cmd === 'resolveInteraction')")
        assert len(cancel_calls) == 1 and cancel_calls[0]["p"]["action"] == "cancel" and "answers" not in cancel_calls[0]["p"]

        # Valid selection enables submit and sends answers:{pi_ui:['Markdown']}
        page.evaluate("""() => {
            window.__calls = [];
            window.__snapshotInters = [{
                interactionId: 'int-spec6-valid',
                pairId: 'pair-1',
                taskId: 'tk-spec6-v',
                threadId: 'cf:dev1.test-r1',
                kind: 'Pi',
                type: 'user_input',
                title: 'Pi 有效回答',
                summary: { questions: [{ id: 'pi_ui', question: '请选择', options: [{ label: 'Markdown' }, { label: 'HTML' }] }] },
                status: 'pending',
                version: 1,
                createdAt: Date.now(),
                expiresAt: Date.now() + 30000
            }];
            window.foreground(true);
        }""")
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('Pi 有效回答')", timeout=2500)
        page.locator("#taskList button", has_text="去回答").click()
        page.wait_for_selector("#sheetVeil:not([hidden])")
        assert page.locator("#sheetBody button", has_text="提交回答").is_disabled()
        page.locator("#sheetBody .sheetOption", has_text="Markdown").click()
        assert not page.locator("#sheetBody button", has_text="提交回答").is_disabled()
        page.locator("#sheetBody button", has_text="提交回答").click()
        page.wait_for_timeout(200)
        ans_calls = page.evaluate("() => window.__calls.filter(c => c.cmd === 'resolveInteraction')")
        assert len(ans_calls) == 1 and ans_calls[0]["p"]["action"] == "answer" and ans_calls[0]["p"]["answers"] == {"pi_ui": ["Markdown"]}

        # 7. Spec 4 UI: Open 1.1s question sheet auto-disables/closes on expiry; open approval closes on remote resolution; subsequent sheet NOT mis-closed!
        # (a) Open 1.1s question, pick option, wait 1.5s -> sheet closes & submit button disabled & 0 resolveInteraction sent!
        page.evaluate("""() => {
            window.__calls = [];
            window.__snapshotInters = [{
                interactionId: 'int-spec4-open-exp',
                pairId: 'pair-1',
                taskId: 'tk-spec4-a',
                threadId: 'cf:dev1.test-r1',
                kind: 'Pi',
                type: 'user_input',
                title: '弹窗到期测试',
                summary: { questions: [{ id: 'pi_ui', question: '1.1秒内作答', options: [{ label: 'A' }] }] },
                status: 'pending',
                version: 1,
                createdAt: Date.now(),
                expiresAt: Date.now() + 1100
            }];
            window.foreground(true);
        }""")
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('弹窗到期测试')", timeout=2500)
        page.locator("#taskList button", has_text="去回答").click()
        page.wait_for_selector("#sheetVeil:not([hidden])")
        page.locator("#sheetBody .sheetOption", has_text="A").click()
        assert not page.locator("#sheetBody button", has_text="提交回答").is_disabled()
        # Wait past 1.1s -> open sheet MUST close and disable submit button automatically!
        page.wait_for_function("() => document.getElementById('sheetVeil').hidden === true", timeout=2500)
        assert page.locator("#sheetBody button", has_text="提交回答").is_disabled(), "Spec 4 UI: expired sheet submit button MUST be disabled"
        assert "已过期" in page.locator("#toast").inner_text()
        assert page.evaluate("() => window.__calls.filter(c => c.cmd === 'resolveInteraction').length") == 0

        # (b) Open approval sheet resolved remotely by another client -> closes & disables automatically!
        page.evaluate("""() => {
            window.__calls = [];
            window.__snapshotInters = [{
                interactionId: 'int-spec4-remote',
                pairId: 'pair-1',
                taskId: 'tk-spec4-b',
                threadId: 'cf:dev1.test-r1',
                kind: 'Codex',
                type: 'approval_command',
                title: '他端处理审批',
                summary: { command: 'echo ok', allowMobileApprove: true, truncated: false, scopeUnclear: false },
                status: 'pending',
                version: 1,
                createdAt: Date.now(),
                expiresAt: Date.now() + 30000
            }];
            window.foreground(true);
        }""")
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('他端处理审批')", timeout=2500)
        page.locator("#taskList button", has_text="查看并处理").click()
        page.wait_for_selector("#sheetVeil:not([hidden])")
        page.evaluate("""() => {
            window.onNativeTaskEvent(JSON.stringify({
                host: 'cf:dev1.test',
                event: {
                    type: 'interaction_resolved',
                    pairId: 'pair-1',
                    payload: { interaction: { interactionId: 'int-spec4-remote', status: 'approved', version: 2, expiresAt: Date.now() + 30000 } }
                }
            }));
        }""")
        page.wait_for_function("() => document.getElementById('sheetVeil').hidden === true", timeout=1500)
        assert "已被其他端处理" in page.locator("#toast").inner_text()

        # (c) Opening a subsequent sheet (long TTL) after closing a short-TTL sheet MUST NOT be closed when the first expires!
        page.evaluate("""() => {
            const now = Date.now();
            window.__snapshotInters = [
                {
                    interactionId: 'int-spec4-first',
                    pairId: 'pair-1',
                    taskId: 'tk-spec4-c1',
                    threadId: 'cf:dev1.test-r1',
                    kind: 'Pi',
                    type: 'user_input',
                    title: '先开短弹窗',
                    summary: { questions: [{ id: 'pi_ui', question: '短', options: [{ label: 'X' }] }] },
                    status: 'pending',
                    version: 1,
                    createdAt: now,
                    expiresAt: now + 900
                },
                {
                    interactionId: 'int-spec4-second',
                    pairId: 'pair-1',
                    taskId: 'tk-spec4-c2',
                    threadId: 'cf:dev1.test-r1',
                    kind: 'Pi',
                    type: 'user_input',
                    title: '后开长弹窗',
                    summary: { questions: [{ id: 'pi_ui', question: '长', options: [{ label: 'Y' }] }] },
                    status: 'pending',
                    version: 1,
                    createdAt: now,
                    expiresAt: now + 30000
                }
            ];
            window.foreground(true);
        }""")
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('后开长弹窗')", timeout=2500)
        page.locator("#taskList .taskCard", has_text="先开短弹窗").locator("button", has_text="去回答").click()
        page.wait_for_selector("#sheetVeil:not([hidden])")
        # Close first sheet, immediately open second sheet
        page.locator("#sheetVeil").click(position={"x": 5, "y": 5})
        page.wait_for_function("() => document.getElementById('sheetVeil').hidden === true", timeout=1500)
        page.locator("#taskList .taskCard", has_text="后开长弹窗").locator("button", has_text="去回答").click()
        page.wait_for_selector("#sheetVeil:not([hidden])")
        # Wait past first sheet's 900ms deadline -> second sheet MUST stay open and usable!
        page.wait_for_timeout(1200)
        assert not page.locator("#sheetVeil").is_hidden(), "Spec 4 UI: expiring first interaction MUST NOT close subsequent open sheet"
        assert "后开长弹窗" in page.locator("#sheetTitle").inner_text()

        assert not errors, f"JS page errors: {errors}"
        browser.close()
        print("UI v0.6.7 regression checks PASSED (Issues A/B/C/D + Spec 3/4/5/6)")


if __name__ == "__main__":
    run_v066_checks()
