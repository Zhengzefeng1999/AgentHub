from pathlib import Path
from playwright.sync_api import sync_playwright
import time

ROOT = Path(__file__).resolve().parent.parent
HTML = (ROOT / "android/assets/index.html").as_uri()
NOW = int(time.time() * 1000)


def run_v073_checks():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

        page.add_init_script(
            f"""
            window.__collabMode = 'normal'; // 'race' for F10 out-of-order test
            window.__collabReqNum = 0;
            window.__historyDelay = 500;
            window.__collabDetailOpened = [];

            const ALL_125 = [];
            for (let i = 1; i <= 125; i++) {{
              ALL_125.push({{
                collabId: 'c-' + i, nodeKey: '笔记本|c-' + i, ref: 'ref-' + i,
                title: '协作项 #' + i, kind: 'review', originDevice: '笔记本', executorDevice: '笔记本',
                executionStatus: i === 1 ? 'running' : 'returned',
                fileStatus: 'verified', acceptanceStatus: 'unassessed',
                authorizedArtifactCount: i === 1 ? 1 : 0,
                updatedAt: {NOW} - i * 100, anomalies: []
              }});
            }}
            const DONE_30 = [];
            for (let i = 1; i <= 30; i++) {{
              DONE_30.push({{
                taskId: 'tsk-done-' + i, threadId: 'th-1', kind: 'Codex',
                title: '已结束任务 #' + i, status: 'succeeded', workspace: 'AgentHub',
                startedAt: {NOW} - i * 10000, finishedAt: {NOW} - i * 9000, updatedAt: {NOW} - i * 1000
              }});
            }}

            window.Hub = {{
              invoke(id, cmd, raw) {{
                const p = raw ? JSON.parse(raw) : {{}};
                const reply = (obj, delayMs = 0) => setTimeout(() => window.reply(id, JSON.stringify(obj)), delayMs);
                if (cmd === 'appInfo') return reply({{ versionName: '0.7.3', versionCode: 24 }});
                if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}}, watchedCollabs: {{}} }});
                if (cmd === 'setPrefs' || cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'cancelUpload') return reply({{ ok: true }});
                if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
                if (cmd === 'getPendingOps') return reply({{ items: [] }});
                if (cmd === 'quota') return reply({{ source: 'agentctl-cached', pools: [] }});
                if (cmd === 'devices') return reply({{
                  devices: [{{ host: 'cf:laptop.test', name: '笔记本', ip: 'laptop.test', mode: 'tunnel' }}]
                }});
                if (cmd === 'list') {{
                  return reply({{
                    version: '0.7.3', apiVersion: 2, pairId: 'pair-lap',
                    control: true, approve: true, upload: true, collab: true, artifacts: true, compose: true, streaming: true,
                    features: {{ tasks: true, interactions: true, uploads: true, snapshotPaging: true, collab: true, artifacts: true, diagnostics: true }},
                    capabilities: ['Codex', 'Pi'],
                    harnesses: [
                      {{ id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: {{ images: 'verified', files: 'verified', abort: 'verified' }} }},
                      {{ id: 'Pi', name: 'Pi', short: 'Pi', color: '#047857', bg: '#ECFDF5', supportsModels: true, supportsEffort: true, features: {{ images: 'verified', abort: 'verified' }} }}
                    ],
                    rows: [{{ id: 'th-1', kind: 'Pi', title: 'Pi 工具调用会话', time: {NOW}, direct: true, workspace: 'AgentHub' }}],
                    remaining: 0, before: null
                  }});
                }}
                if (cmd === 'history') {{
                  return reply({{
                    kind: 'Pi', title: 'Pi 工具调用会话', revision: 'rev-1',
                    control: true, approve: true, upload: true, direct: true, busy: false,
                    workspace: 'AgentHub',
                    messages: [
                      {{ role: 'user', text: '检查仓库状态' }},
                      {{
                        role: 'assistant', text: '已检查完毕。',
                        tools: [
                          {{ name: 'bash', detail: 'git status --short', ok: true, durationMs: 1850 }},
                          {{ name: 'read', detail: 'desktop/history.mjs', ok: true, durationMs: 120 }}
                        ]
                      }}
                    ]
                  }}, window.__historyDelay);
                }}
                if (cmd === 'options') {{
                  if (p.part === 'projects') {{
                    return reply({{ projects: [{{ id: 'proj-a', name: '甲项目' }}, {{ id: 'proj-b', name: '乙项目' }}] }});
                  }}
                  return reply({{ models: [{{ id: 'm1', name: 'M1', levels: ['high'], defaultLevel: 'high', default: true }}] }});
                }}
                if (cmd === 'pickImages') {{
                  return reply({{ files: [{{ localId: 'loc-1', name: 'shot.png', mime: 'image/png', size: 1024, isImage: true, preview: '' }}] }});
                }}
                if (cmd === 'uploadAttachment') {{
                  return reply({{ ok: true, localId: p.localId, uploadId: 'up-1', isImage: true, sha256: 'a'.repeat(64) }});
                }}
                if (cmd === 'tasksSnapshot') {{
                  return reply({{
                    generation: 'gen-lap', pairId: 'pair-lap', cursor: 10,
                    tasks: DONE_30, pendingInteractions: [], verifyInteractions: [],
                    interactionMeta: {{ pendingHasMore: false, verifyHasMore: false, complete: true }},
                    externalBusy: [], permissions: {{ control: true, approve: true, upload: true, collab: true, artifacts: true }}
                  }});
                }}
                if (cmd === 'collabList') {{
                  window.__collabReqNum++;
                  if (window.__collabMode === 'empty') {{
                    return reply({{ state: 'empty', source: 'agentctl-tasks', complete: true, total: 0, offset: 0, hasMore: false, artifactsAllowed: true, fetchedAt: {NOW}, items: [] }});
                  }}
                  if (window.__collabMode === 'race') {{
                    const seq = window.__collabReqNum;
                    const isSlow = window.__nextSlow === true;
                    window.__nextSlow = false;
                    const st = isSlow ? 'running' : 'returned';
                    return reply({{
                      state: 'ok', source: 'agentctl-tasks', complete: true, total: 1, offset: 0, hasMore: false, artifactsAllowed: true, fetchedAt: {NOW},
                      items: [{{
                        collabId: 'c-race', nodeKey: '笔记本|c-race', ref: 'ref-race',
                        title: '并发乱序测试任务', kind: 'review', originDevice: '笔记本', executorDevice: '笔记本',
                        executionStatus: st, fileStatus: 'verified', acceptanceStatus: 'unassessed',
                        authorizedArtifactCount: 0, updatedAt: {NOW}, anomalies: []
                      }}]
                    }}, isSlow ? 450 : 20);
                  }}
                  const off = p.offset || 0;
                  const lim = p.limit || 50;
                  const slice = ALL_125.slice(off, off + lim);
                  return reply({{
                    state: 'ok', source: 'agentctl-tasks', complete: off + slice.length >= ALL_125.length,
                    total: ALL_125.length, offset: off, limit: lim,
                    hasMore: off + slice.length < ALL_125.length,
                    artifactsAllowed: true, fetchedAt: {NOW}, items: slice
                  }}, 10);
                }}
                if (cmd === 'collabDetail') {{
                  window.__collabDetailOpened.push(p);
                  return reply({{
                    state: 'ok', artifactsAllowed: true,
                    item: {{
                      collabId: p.collabId || 'c-1', ref: p.ref || 'ref-1', title: '深链定位协作任务',
                      kind: 'review', originDevice: '笔记本', executorDevice: '笔记本',
                      executionStatus: 'returned', fileStatus: 'verified', acceptanceStatus: 'rejected',
                      updatedAt: {NOW}, anomalies: []
                    }},
                    children: [],
                    artifacts: [{{ artifactId: 'dddddddddddddddddddddddd', displayName: 'rejected-report.md', kind: 'text', size: 80, version: 1, sha256: 'a'.repeat(64), mimeType: 'text/markdown', previewable: true, acceptanceStatus: 'rejected', createdAt: {NOW} }}]
                  }});
                }}
                if (cmd === 'artifactsList') {{
                  return reply({{
                    items: [{{ artifactId: 'eeeeeeeeeeeeeeeeeeeeeeee', displayName: 'task26-deliverable.md', kind: 'text', size: 128, version: 1, sha256: 'b'.repeat(64), mimeType: 'text/markdown', previewable: true, acceptanceStatus: 'rejected', taskId: 'tsk-done-26', createdAt: {NOW} }}]
                  }});
                }}
                if (cmd === 'artifactPreview') {{
                  return reply({{
                    displayName: 'rejected-report.md', kind: 'text', mimeType: 'text/markdown',
                    text: '# 拒绝报告正文', truncated: false, acceptanceStatus: 'rejected'
                  }});
                }}
                return reply({{ ok: true }});
              }},
              startTaskStream() {{}},
              stopTaskStream() {{}},
              startStream() {{}},
              stopStream() {{}},
              scan() {{}},
              openUpdate() {{}}
            }};
            """
        )

        page.goto(HTML)
        page.wait_for_selector(".threadCard", timeout=5000)

        # 1. Real-device Bug 1 & Bug 2: Open chat with slow 500ms /history -> #message MUST be typeable IMMEDIATELY!
        page.locator(".threadCard", has_text="Pi 工具调用会话").click()
        page.wait_for_selector("#chat:not([hidden])", timeout=3000)
        assert not page.locator("#message").is_disabled(), "Input bug: #message was disabled while /history was loading!"
        page.fill("#message", "加载中也能输入")
        assert page.locator("#message").input_value() == "加载中也能输入"

        # Wait for history tools to render -> verify real tool name ('bash'), detail ('git status --short'), duration ('1.9s')!
        page.wait_for_selector(".toolCard", timeout=3000)
        tool_text = page.locator(".toolCard").first.inner_text()
        assert "bash" in tool_text and "git status --short" in tool_text and "1.9s" in tool_text, f"Tool card wrong: {tool_text}"
        assert page.locator(".toolName").first.inner_text() == "bash"
        # Even when streaming=true, #message stays typeable!
        page.evaluate("() => { selected.streaming = true; paintState(selected); }")
        assert not page.locator("#message").is_disabled(), "Input bug: #message was locked during streaming!"
        page.evaluate("() => { selected.streaming = false; paintState(selected); }")
        page.fill("#message", "")
        page.evaluate("() => window.back()")
        print("  [PASS] Real-device Bugs 1 & 2: #message never locks during load/stream & tool cards show real name/detail/duration")

        # 2. F06: New-session draft & attachment isolation across Project A vs Project B + notification jump
        page.click("#plus")
        page.wait_for_selector("#newForm:not([hidden])", timeout=3000)
        page.locator("#projectPick").click()
        page.locator("#sheetBody .sheetOption", has_text="甲项目").click()
        page.fill("#message", "甲项目专属草稿")
        page.click("#attachBtn")
        page.locator("#sheetBody .sheetOption", has_text="选择截图").click()
        page.locator("#attTray .attChip", has_text="已就绪").wait_for(timeout=3000)

        # Notification deep-link jumps away to Tasks tab
        page.evaluate("() => window.openDeepLink(JSON.stringify({tab:'tasks'}))")
        page.wait_for_selector("#tasks:not([hidden])", timeout=3000)

        # Re-open New Session -> Project A restores BOTH text AND ready attachment!
        page.click("#inboxBtn")
        page.click("#plus")
        page.wait_for_selector("#newForm:not([hidden])", timeout=3000)
        page.wait_for_function("() => document.getElementById('message').value === '甲项目专属草稿'", timeout=3000)
        assert page.locator("#attTray .attChip").count() == 1, "F06 failed: attachment not restored for Project A!"

        # Switch to Project B -> MUST NOT leak Project A's text or attachment!
        page.locator("#projectPick").click()
        page.locator("#sheetBody .sheetOption", has_text="乙项目").click()
        assert page.locator("#message").input_value() == "", "F06 failed: Project A text leaked to Project B!"
        assert page.locator("#attTray .attChip").count() == 0, "F06 failed: Project A attachment leaked to Project B!"

        # Type Project B draft, switch back to Project A -> Project A text & attachment return intact!
        page.fill("#message", "乙项目新内容")
        page.locator("#projectPick").click()
        page.locator("#sheetBody .sheetOption", has_text="甲项目").click()
        assert page.locator("#message").input_value() == "甲项目专属草稿"
        assert page.locator("#attTray .attChip").count() == 1
        page.evaluate("() => window.back()")
        print("  [PASS] F06: new-session drafts & attachments strictly isolated per project and survive notification jump")

        # 3. F03: 30 completed tasks -> initially 25 shown -> click load more -> #26..#30 appear + direct all-artifacts button works!
        page.click("#tasksBtn")
        page.wait_for_selector(".loadMoreDoneBtn", timeout=4000)
        assert "已结束任务 #26" not in page.locator("#taskList").inner_text()
        page.locator(".loadMoreDoneBtn").click()
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('已结束任务 #26')", timeout=3000)
        page.locator("#taskList button", has_text="查看全部授权交付物").click()
        page.wait_for_function("() => document.getElementById('sheetBody').innerText.includes('task26-deliverable.md')", timeout=3000)
        # F08: Rejected preview must explicitly say 验收未通过 (not 结论尚未验收)!
        page.locator("#sheetBody button", has_text="安全预览").click()
        page.wait_for_function("() => document.getElementById('sheetBody').innerText.includes('验收未通过')", timeout=3000)
        page.evaluate("() => window.back()")
        print("  [PASS] F03 & F08: completed tasks >25 expandable, direct device artifacts sheet works, rejected preview explicitly shown")

        # 4. F10: Load all 125 collab items -> refresh MUST keep all 125 (NOT shrink to 100!)
        page.locator(".loadMoreCollabBtn").click()
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('协作项 #100')", timeout=3000)
        page.locator(".loadMoreCollabBtn").click()
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('协作项 #125')", timeout=3000)
        assert page.locator(".loadMoreCollabBtn").count() == 0
        # Trigger full refresh -> MUST preserve all 125 items!
        page.evaluate("() => syncDeviceCollab(devices[0], true)")
        page.wait_for_timeout(200)
        assert "协作项 #125" in page.locator("#taskList").inner_text(), "F10 failed: refresh truncated 125 items back to 100!"
        assert page.locator(".loadMoreCollabBtn").count() == 0

        # F10 race: slow req #1 (450ms, 'running') + fast req #2 (20ms, 'returned') -> after 600ms MUST stay '结果已返回'!
        page.evaluate("""() => {
          window.__collabMode = 'race';
          window.__nextSlow = true;
          syncDeviceCollab(devices[0], true);
          syncDeviceCollab(devices[0], true);
        }""")
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('结果已返回')", timeout=2000)
        page.wait_for_timeout(600)
        race_text = page.locator("#taskList").inner_text()
        assert "结果已返回" in race_text and "执行中" not in race_text, f"F10 failed: late slow response regressed status! text={race_text[:300]}"
        print("  [PASS] F10: 125-item refresh preserves all pages & late out-of-order responses never regress status")

        # 5. S02: Only normal done tasks exist, zero collab items -> switching to '协作' tab MUST render non-empty emptyState!
        page.evaluate("() => { window.__collabMode = 'empty'; syncDeviceCollab(devices[0], true); }")
        page.wait_for_timeout(100)
        page.click('#boardToggle')
        page.locator("#taskScopeBar button[data-task-scope='collab']").click()
        page.wait_for_timeout(150)
        collab_empty_text = page.locator("#taskList").inner_text().strip()
        assert len(collab_empty_text) > 0 and "没有可展示的协作任务" in collab_empty_text, f"S02 failed: empty collab tab rendered blank! text={collab_empty_text!r}"
        print("  [PASS] S02: switching to empty Collab scope renders clear empty state instead of blank list")

        # 6. F11: Collab notification deep-link with collabRef opens exact collab detail sheet!
        page.evaluate("() => window.openDeepLink(JSON.stringify({tab:'tasks', host:'cf:laptop.test', collabRef:'ref-1', collabId:'c-1', collabOrigin:'笔记本'}))")
        page.wait_for_function("() => document.getElementById('sheetTitle').innerText.includes('深链定位协作任务')", timeout=3000)
        assert page.evaluate("() => window.__collabDetailOpened.some(x => x.ref === 'ref-1')")
        print("  [PASS] F11: collab notification deep-link opens exact collab detail sheet directly")

        assert not errors, f"Unexpected page errors: {errors}"
        ctx.close()
        browser.close()
        print("UI v0.7.3 full E2E regression suite PASSED (Input / Tools / F03 / F06 / F08 / F10 / F11 / S02)")


if __name__ == "__main__":
    run_v073_checks()
