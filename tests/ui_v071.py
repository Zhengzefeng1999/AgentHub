from pathlib import Path
from playwright.sync_api import sync_playwright
import time

ROOT = Path(__file__).resolve().parent.parent
HTML = (ROOT / "android/assets/index.html").as_uri()
NOW = int(time.time() * 1000)


def run_v071_checks():
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # ------------------------------------------------------------------
        # Scenario 1 (F01 + F06 + F12):
        # - F01: Delayed page-1 tasksSnapshot (cursor=205) while incremental
        #   events cursor=210 (new pending) and cursor=211 (old answered)
        #   arrive mid-flight -> new prompt stays visible once, answered
        #   prompt NEVER resurrects!
        # - F06: Typing 5 chars in chat, notification jump (openDeepLink)
        #   to tasks -> returning restores exact 5 chars; opening another
        #   device's chat does NOT leak those 5 chars; clearing draft &
        #   going back clears saved draft.
        # - F12: Slow collabDetail / artifactPreview closed early NEVER
        #   reopens the sheet; switching A -> B never lets late A overwrite B.
        # ------------------------------------------------------------------
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

        page.add_init_script(
            f"""
            window.__pushedF01Events = false;
            window.__detailDelayMs = 600;
            window.Hub = {{
              invoke(id, cmd, raw) {{
                const p = raw ? JSON.parse(raw) : {{}};
                const reply = (obj, delayMs = 0) => setTimeout(() => window.reply(id, JSON.stringify(obj)), delayMs);
                if (cmd === 'appInfo') return reply({{ versionName: '0.7.1', versionCode: 22 }});
                if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}} }});
                if (cmd === 'setPrefs' || cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'copy') return reply({{ ok: true }});
                if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
                if (cmd === 'getPendingOps') return reply({{ items: [] }});
                if (cmd === 'quota') return reply({{ source: 'agentctl-cached', pools: [] }});
                if (cmd === 'devices') return reply({{
                  devices: [
                    {{ host: 'cf:laptop.test', name: '笔记本', ip: 'laptop.test', mode: 'tunnel' }},
                    {{ host: 'cf:office.test', name: '办公机', ip: 'office.test', mode: 'tunnel' }}
                  ]
                }});
                if (cmd === 'list') {{
                  const isLap = p.host === 'cf:laptop.test';
                  return reply({{
                    version: '0.7.1', apiVersion: 2, pairId: isLap ? 'pair-lap' : 'pair-off',
                    control: true, approve: true, upload: true, collab: isLap, artifacts: isLap, compose: true, streaming: true,
                    features: {{ tasks: true, interactions: true, uploads: true, snapshotPaging: true, collab: isLap, artifacts: isLap, diagnostics: true }},
                    capabilities: ['Codex'],
                    harnesses: [{{ id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: {{ abort: 'verified' }} }}],
                    rows: [
                      isLap
                        ? {{ id: 'lap-chat-1', kind: 'Codex', title: '笔记本主会话', time: {NOW}, direct: true, workspace: 'AgentHub' }}
                        : {{ id: 'off-chat-1', kind: 'Codex', title: '办公机对话', time: {NOW}, direct: true, workspace: 'OfficeWS' }}
                    ],
                    remaining: 0, before: null
                  }});
                }}
                if (cmd === 'history') {{
                  return reply({{
                    kind: 'Codex',
                    title: p.host === 'cf:laptop.test' ? '笔记本主会话' : '办公机对话',
                    revision: 'rev-1', control: true, approve: true, upload: true, direct: true, busy: false,
                    workspace: p.host === 'cf:laptop.test' ? 'AgentHub' : 'OfficeWS',
                    messages: [{{ role: 'user', text: '历史消息' }}]
                  }});
                }}
                if (cmd === 'options') return reply({{ models: [{{ id: 'm1', name: 'M1', levels: ['high'], defaultLevel: 'high', default: true }}], projects: [{{ id: 'p1', name: 'AgentHub' }}] }});
                if (cmd === 'tasksSnapshot') {{
                  if (p.host === 'cf:office.test') {{
                    return reply({{ generation: 'gen-off', pairId: 'pair-off', cursor: 1, tasks: [], pendingInteractions: [], verifyInteractions: [], interactionMeta: {{ pendingHasMore: false, verifyHasMore: false, complete: true }}, externalBusy: [], permissions: {{ control: true, approve: true, upload: true }} }});
                  }}
                  // First page for laptop: delayed 220ms at cursor=205 while live events 210 & 211 arrive mid-flight!
                  if (!p.interactionBucket) {{
                    if (!window.__pushedF01Events) {{
                      window.__pushedF01Events = true;
                      setTimeout(() => {{
                        window.onNativeTaskEvent(JSON.stringify({{
                          host: 'cf:laptop.test',
                          event: {{
                            type: 'interaction_created', generation: 'gen-lap', pairId: 'pair-lap', cursor: 210,
                            payload: {{ interaction: {{ interactionId: 'int-live-210', taskId: 'tsk-210', kind: 'Codex', type: 'question', status: 'pending', version: 1, title: '实时新提问210', summary: {{ prompt: '不能被旧快照吞掉' }}, createdAt: {NOW}, expiresAt: {NOW} + 600000 }} }}
                          }}
                        }}));
                        window.onNativeTaskEvent(JSON.stringify({{
                          host: 'cf:laptop.test',
                          event: {{
                            type: 'interaction_resolved', generation: 'gen-lap', pairId: 'pair-lap', cursor: 211,
                            payload: {{ interaction: {{ interactionId: 'int-old-1', taskId: 'tsk-old', kind: 'Codex', type: 'approval', status: 'answered', version: 2, title: '已处理的旧审批', summary: {{ reason: '已处理绝不可复活' }}, createdAt: {NOW} - 5000, expiresAt: {NOW} + 600000 }} }}
                          }}
                        }}));
                      }}, 60);
                    }}
                    return reply({{
                      generation: 'gen-lap', pairId: 'pair-lap', cursor: 205,
                      tasks: [],
                      pendingInteractions: [
                        {{ interactionId: 'int-old-1', taskId: 'tsk-old', kind: 'Codex', type: 'approval', status: 'pending', version: 1, title: '已处理的旧审批', summary: {{ reason: '快照里仍为pending' }}, createdAt: {NOW} - 5000, expiresAt: {NOW} + 600000 }},
                        {{ interactionId: 'int-keep-2', taskId: 'tsk-keep', kind: 'Codex', type: 'question', status: 'pending', version: 1, title: '保留提问2', summary: {{ prompt: '正常待处理' }}, createdAt: {NOW} - 4000, expiresAt: {NOW} + 600000 }}
                      ],
                      verifyInteractions: [],
                      interactionMeta: {{ pendingHasMore: false, verifyHasMore: false, complete: true }},
                      externalBusy: [],
                      permissions: {{ control: true, approve: true, upload: true, collab: true, artifacts: true }}
                    }}, 220);
                  }}
                  return reply({{ items: [], hasMore: false, nextCursor: null }});
                }}
                if (cmd === 'collabList') {{
                  return reply({{
                    state: 'ok', source: 'synthetic', complete: true, artifactsAllowed: true, fetchedAt: {NOW},
                    items: [
                      {{ collabId: 'col-A', ref: 'ref-A', title: '慢速协作 A', kind: 'review', originDevice: '笔记本', executorDevice: '笔记本', executionStatus: 'returned', fileStatus: 'verified', acceptanceStatus: 'unassessed', authorizedArtifactCount: 1, updatedAt: {NOW}, anomalies: [] }},
                      {{ collabId: 'col-B', ref: 'ref-B', title: '快速协作 B', kind: 'review', originDevice: '笔记本', executorDevice: '笔记本', executionStatus: 'returned', fileStatus: 'verified', acceptanceStatus: 'unassessed', authorizedArtifactCount: 0, updatedAt: {NOW} - 1000, anomalies: [] }}
                    ]
                  }});
                }}
                if (cmd === 'collabDetail') {{
                  const isA = p.ref === 'ref-A';
                  const delay = isA ? window.__detailDelayMs : 40;
                  return reply({{
                    state: 'ok', artifactsAllowed: true,
                    item: {{
                      collabId: isA ? 'col-A' : 'col-B', ref: p.ref, title: isA ? '慢速协作 A' : '快速协作 B',
                      kind: 'review', originDevice: '笔记本', executorDevice: '笔记本',
                      executionStatus: 'returned', fileStatus: 'verified', acceptanceStatus: 'unassessed', updatedAt: {NOW}, anomalies: []
                    }},
                    children: [],
                    artifacts: isA ? [{{ artifactId: 'aaaaaaaaaaaaaaaaaaaaaaaa', displayName: 'slow-report.md', kind: 'text', size: 120, version: 1, sha256: 'abc', mimeType: 'text/markdown', previewable: true, createdAt: {NOW} }}] : []
                  }}, delay);
                }}
                if (cmd === 'artifactPreview') {{
                  return reply({{ text: '# 延迟返回的预览内容', truncated: false }}, 600);
                }}
                return reply({{ ok: true }});
              }},
              startTaskStream() {{}},
              stopTaskStream() {{}},
              startStream() {{}},
              stopStream() {{}},
              scan() {{}},
              pickMedia() {{}},
              openUpdate() {{}}
            }};
            """
        )

        page.goto(HTML)
        page.wait_for_selector("#tasksBtn", timeout=5000)

        # Verify F01: Go to Tasks tab and wait for slow snapshot + live events to settle
        page.click("#tasksBtn")
        page.wait_for_timeout(450)
        tasks_text = page.locator("#taskList").inner_text()
        assert "实时新提问210" in tasks_text, f"F01 failed: live cursor=210 prompt disappeared! text={tasks_text}"
        assert "保留提问2" in tasks_text, f"F01 failed: normal pending prompt missing! text={tasks_text}"
        assert "已处理的旧审批" not in tasks_text, f"F01 failed: answered cursor=211 prompt resurrected! text={tasks_text}"
        assert tasks_text.count("实时新提问210") == 1, f"F01 failed: duplicate live prompt! count={tasks_text.count('实时新提问210')}"
        print("  [PASS] F01: live cursor=210 preserved once & answered cursor=211 never resurrected across delayed snapshot")

        # Verify F12 (1): Open slow Collab A detail, close immediately -> wait 750ms -> sheet MUST stay closed!
        page.locator(".taskCard", has_text="慢速协作 A").locator("button", has_text="详情").click()
        page.wait_for_selector("#sheetVeil:not([hidden])", timeout=2000)
        page.wait_for_timeout(40)
        page.evaluate("() => window.back()")
        page.wait_for_selector("#sheetVeil[hidden]", state="attached", timeout=2000)
        page.wait_for_timeout(750)
        assert page.locator("#sheetVeil").is_hidden(), "F12 failed: late collabDetail reopened closed sheet!"

        # Verify F12 (2): Open slow Collab A, immediately close & open fast Collab B -> wait 750ms -> sheet MUST show B!
        page.locator(".taskCard", has_text="慢速协作 A").locator("button", has_text="详情").click()
        page.wait_for_timeout(30)
        page.evaluate("() => window.back()")
        page.locator(".taskCard", has_text="快速协作 B").locator("button", has_text="详情").click()
        page.wait_for_function("() => document.getElementById('sheetTitle').innerText.includes('快速协作 B')", timeout=2000)
        page.wait_for_timeout(750)
        sheet_title = page.locator("#sheetTitle").inner_text()
        sheet_body = page.locator("#sheetBody").inner_text()
        assert "快速协作 B" in sheet_title and "慢速协作 A" not in sheet_body, f"F12 failed: stale A overwrote B! title={sheet_title}"
        page.evaluate("() => window.back()")

        # Verify F12 (3): Open Collab A fast, trigger slow Artifact preview, close immediately -> wait 750ms -> sheet stays closed!
        page.evaluate("() => { window.__detailDelayMs = 20; }")
        page.locator(".taskCard", has_text="慢速协作 A").locator("button", has_text="详情").click()
        page.wait_for_selector("#sheetBody button:has-text('预览')", timeout=2000)
        page.locator("#sheetBody button", has_text="预览").click()
        page.wait_for_timeout(40)
        page.evaluate("() => window.back()")
        page.wait_for_timeout(750)
        assert page.locator("#sheetVeil").is_hidden(), "F12 failed: late artifactPreview reopened closed sheet!"
        print("  [PASS] F12: late collabDetail / artifactPreview responses never reopen closed sheet or overwrite newer sheet")

        # Verify F06: Draft preservation across notification jump & cross-device isolation
        page.click("#inboxBtn")
        page.locator(".threadCard", has_text="笔记本主会话").click()
        page.wait_for_selector("#chat:not([hidden])", timeout=3000)
        page.fill("#message", "草稿五字！")
        assert page.locator("#message").input_value() == "草稿五字！"

        # Trigger notification deep-link jump to Tasks tab
        page.evaluate("() => window.openDeepLink(JSON.stringify({tab:'tasks'}))")
        page.wait_for_selector("#tasks:not([hidden])", timeout=3000)

        # Open Office device's chat -> MUST NOT leak laptop's 5-char draft!
        page.click("#inboxBtn")
        page.locator(".threadCard", has_text="办公机对话").click()
        page.wait_for_selector("#chat:not([hidden])", timeout=3000)
        assert page.locator("#message").input_value() == "", "F06 failed: laptop draft leaked to office chat!"

        # Return to Laptop chat -> MUST restore exact 5-char draft!
        page.evaluate("() => window.back()")
        page.wait_for_selector("#inbox:not([hidden])", timeout=3000)
        page.locator(".threadCard", has_text="笔记本主会话").click()
        page.wait_for_selector("#chat:not([hidden])", timeout=3000)
        assert page.locator("#message").input_value() == "草稿五字！", "F06 failed: draft lost after notification jump!"

        # Clear draft to empty and go back -> returning must stay empty (not resurrect old saved draft)
        page.fill("#message", "")
        page.evaluate("() => window.back()")
        page.locator(".threadCard", has_text="笔记本主会话").click()
        page.wait_for_selector("#chat:not([hidden])", timeout=3000)
        assert page.locator("#message").input_value() == "", "F06 failed: intentionally cleared draft resurrected!"
        print("  [PASS] F06: draft preserved across notification jump, isolated across devices, and clears cleanly")

        assert not errors, f"Unexpected page errors in Scenario 1: {errors}"
        ctx.close()

        # ------------------------------------------------------------------
        # Scenario 2 (F02):
        # 101 pending items (page 1: 50, page 2: 50, page 3: 1) + 51 verify items
        # (page 1: 50, page 2: network error) -> ALL 101 pending items MUST render
        # & stay immediately actionable even though verify page 2 fails!
        # ------------------------------------------------------------------
        ctx2 = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        page2 = ctx2.new_page()
        errors2 = []
        page2.on("pageerror", lambda e: errors2.append(f"pageerror: {e}"))

        page2.add_init_script(
            f"""
            function mkPending(start, end) {{
              const arr = [];
              for (let i = start; i <= end; i++) {{
                arr.push({{
                  interactionId: 'int-p-' + i, taskId: 'tsk-p-' + i, kind: 'Codex',
                  type: 'user_input', status: 'pending', version: 1, title: '待处理项 #' + i,
                  summary: {{ questions: [{{ question: '摘要 ' + i }}] }}, createdAt: {NOW} - i * 10, expiresAt: {NOW} + 600000
                }});
              }}
              return arr;
            }}
            function mkVerify(start, end) {{
              const arr = [];
              for (let i = start; i <= end; i++) {{
                arr.push({{
                  interactionId: 'int-v-' + i, taskId: 'tsk-v-' + i, kind: 'Codex',
                  type: 'question', status: 'verify', version: 1, title: '核实项 #' + i,
                  summary: {{ prompt: '核实摘要 ' + i }}, createdAt: {NOW} - 10000 - i * 10, expiresAt: {NOW} + 600000
                }});
              }}
              return arr;
            }}
            window.Hub = {{
              invoke(id, cmd, raw) {{
                const p = raw ? JSON.parse(raw) : {{}};
                const reply = (obj, delayMs = 0) => setTimeout(() => window.reply(id, JSON.stringify(obj)), delayMs);
                if (cmd === 'appInfo') return reply({{ versionName: '0.7.1', versionCode: 22 }});
                if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}} }});
                if (cmd === 'setPrefs' || cmd === 'setTheme' || cmd === 'setActiveChat') return reply({{ ok: true }});
                if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
                if (cmd === 'getPendingOps') return reply({{ items: [] }});
                if (cmd === 'quota') return reply({{ source: 'agentctl-cached', pools: [] }});
                if (cmd === 'devices') return reply({{
                  devices: [{{ host: 'cf:laptop.test', name: '笔记本', ip: 'laptop.test', mode: 'tunnel' }}]
                }});
                if (cmd === 'list') {{
                  return reply({{
                    version: '0.7.1', apiVersion: 2, pairId: 'pair-lap',
                    control: true, approve: true, upload: true, collab: false, artifacts: true, compose: true, streaming: true,
                    features: {{ tasks: true, interactions: true, uploads: true, snapshotPaging: true, artifacts: true }},
                    capabilities: ['Codex'],
                    harnesses: [{{ id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: {{ abort: 'verified' }} }}],
                    rows: [], remaining: 0, before: null
                  }});
                }}
                if (cmd === 'tasksSnapshot') {{
                  if (!p.interactionBucket) {{
                    return reply({{
                      generation: 'gen-f02', pairId: 'pair-lap', cursor: 500,
                      tasks: [],
                      pendingInteractions: mkPending(1, 50),
                      verifyInteractions: mkVerify(1, 50),
                      interactionMeta: {{
                        pendingHasMore: true, pendingNextCursor: 'p2',
                        verifyHasMore: true, verifyNextCursor: 'v2',
                        complete: false
                      }},
                      externalBusy: [],
                      permissions: {{ control: true, approve: true, upload: true, artifacts: true }}
                    }}, 15);
                  }}
                  if (p.interactionBucket === 'pending') {{
                    if (p.interactionCursor === 'p2') {{
                      return reply({{ items: mkPending(51, 100), hasMore: true, nextCursor: 'p3' }}, 15);
                    }}
                    return reply({{ items: mkPending(101, 101), hasMore: false, nextCursor: null }}, 15);
                  }}
                  if (p.interactionBucket === 'verify') {{
                    // Verify page 2 fails!
                    return reply({{ error: 'offline' }}, 15);
                  }}
                  return reply({{ items: [], hasMore: false, nextCursor: null }});
                }}
                return reply({{ ok: true }});
              }},
              startTaskStream() {{}},
              stopTaskStream() {{}},
              startStream() {{}},
              stopStream() {{}},
              scan() {{}},
              pickMedia() {{}},
              openUpdate() {{}}
            }};
            """
        )

        page2.goto(HTML)
        page2.wait_for_selector("#tasksBtn", timeout=5000)
        page2.click("#tasksBtn")
        page2.wait_for_function("() => document.querySelectorAll('.taskCard.urgent').length >= 101", timeout=5000)
        assert page2.locator(".taskCard.urgent button", has_text="去回答").count() >= 101, "F02 failed: pending items not immediately actionable!"
        # Verify page 2 fails shortly after; wait for partial verify warning while all 101 pending items STAY intact!
        page2.wait_for_function("() => document.getElementById('taskList').innerText.includes('部分历史待核实记录未拉齐')", timeout=3000)
        list_text = page2.locator("#taskList").inner_text()
        assert "待处理项 #101" in list_text, "F02 failed: 101st pending item missing!"
        assert page2.locator(".taskCard.urgent button", has_text="去回答").count() >= 101, "F02 failed: pending items disappeared after verify failure!"
        # When verify history fails, a same-cursor retry of page one must never hide
        # page 2/3 approvals already confirmed by this same snapshot.
        minimum=page2.evaluate("""async()=>{
          const d=devices[0],ts=d.taskSync
          clearTimeout(ts.retryTimer)
          let min=101
          const observer=new MutationObserver(()=>{
            min=Math.min(min,document.querySelectorAll('.taskCard.urgent').length)
          })
          observer.observe(document.getElementById('taskList'),{childList:true})
          await syncDeviceTasks(d,true)
          observer.disconnect()
          clearTimeout(ts.retryTimer)
          return min
        }""")
        assert minimum==101, f"refresh hid pending items ({minimum} visible)"
        assert page2.evaluate("""()=>{
          const d=devices[0],ts=d.taskSync
          const partial={pairId:d.pairId,generation:ts.generation,cursor:ts.cursor,
             pendingInteractions:ts.interactions.filter(i=>i.status==='pending'&&i.interactionId!=='int-p-101').slice(0,50),
             interactionMeta:{pendingHasMore:true}}
          const apply=snapshot=>applyTaskEventToDevice(d,{type:'snapshot',snapshot,partial:true})
          const count=()=>ts.interactions.filter(i=>i.status==='pending').length
          if(apply({...partial,pairId:'not-this-pair'})||count()!==101)return false
          const extra=ts.interactions.find(i=>i.interactionId==='int-p-101')
          extra.expiresAt=1
          apply(partial)
          if(count()!==100)return false
          apply({...partial,cursor:ts.cursor+1})
          return count()===50
        }""")
        print("  [PASS] F02: 101 pending items remain actionable through retry, with pair/cursor/expiry guards")

        assert not errors2, f"Unexpected page errors in Scenario 2: {errors2}"
        ctx2.close()
        browser.close()
        print("UI v0.7.1 full E2E regression suite PASSED (F01 / F02 / F06 / F12)")


if __name__ == "__main__":
    run_v071_checks()
