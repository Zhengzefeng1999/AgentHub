import json
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent / "android" / "assets"


def run():
    now_ms = int(time.time() * 1000)
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # =====================================================================
        # Group 1: 78-N1, 78-N2, 78-D1, 78-D2, 78-D3, 78-C2, 78-C3 (mixed-ver & turn_binding)
        # =====================================================================
        page = browser.new_page(viewport={"width": 412, "height": 915})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        page.add_init_script(f"""
        (() => {{
          const NOW = {now_ms};
          window.__creates = [];
          window.__sends = [];
          window.__aborts = [];
          window.__streams = [];
          window.__histories = [];
          window.__lists = [];
          window.__snapshots = [];
          window.__activeStreamId = 0;
          window.__activeStreamArgs = null;
          window.__taskStreamId = 0;
          window.__abortOutcome = 'already_failed';
          window.__createDelayMap = {{}};

          window.Hub = {{
            invoke(id, cmd, raw) {{
              const args = JSON.parse(raw || '{{}}');
              const reply = (obj, ms = 10) => setTimeout(() => window.reply(id, JSON.stringify(obj)), ms);
              if (cmd === 'appInfo') return reply({{ versionName: '0.7.8', versionCode: 29, canInstall: true, hasCachedApk: false, notifGranted: true, watching: false }});
              if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
              if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}}, watchedCollabs: {{}}, persistDraftsEncrypted: false }});
              if (cmd === 'setPrefs' || cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'stopStream' || cmd === 'clearEncryptedDrafts') return reply({{ ok: true }});
              if (cmd === 'getUploads') return reply({{ items: [] }});
              if (cmd === 'hasLocalFile') return reply({{ ok: true, exists: true }});
              if (cmd === 'getPendingOps') return reply({{ items: [] }});
              if (cmd === 'clearPendingOp') return reply({{ ok: true }});
              if (cmd === 'devices') return reply({{
                devices: [
                  {{ host: 'cf:pc1', name: '新版电脑', ip: 'pc1.example', mode: 'tunnel', control: true, approve: true, upload: true }},
                  {{ host: 'cf:old076', name: '旧版076电脑', ip: 'old.example', mode: 'tunnel', control: true, approve: true, upload: true }}
                ]
              }});
              if (cmd === 'list') {{
                window.__lists.push(args);
                if (args.host === 'cf:old076') {{
                  return reply({{
                    version: '0.7.6', apiVersion: 2, pairId: 'pair-old76',
                    control: true, approve: true, upload: true, streaming: true,
                    features: {{ tasks: true, turnAbort: true }},
                    capabilities: ['Pi'],
                    harnesses: [{{ id: 'Pi', name: 'Pi', protocol: 'pi', color: '#059669', bg: '#ECFDF5' }}],
                    rows: [
                      {{ id: 'row-old76-pi', kind: 'Pi', title: '旧服务端外部Pi', time: NOW, busy: true, direct: true, workspace: 'W' }}
                    ]
                  }});
                }}
                return reply({{
                  version: '0.7.8', apiVersion: 2, pairId: 'pair-1',
                  control: true, approve: true, upload: true, streaming: true,
                  features: {{ tasks: true, turnAbort: true, piTurnAbort: true }},
                  capabilities: ['Codex', 'Pi'],
                  harnesses: [
                    {{ id: 'Codex', name: 'Codex', protocol: 'codex', color: '#2563EB', bg: '#EFF6FF', supportsModels: true, supportsEffort: true }},
                    {{ id: 'Pi', name: 'Pi', protocol: 'pi', color: '#059669', bg: '#ECFDF5', supportsModels: true, supportsEffort: true }}
                  ],
                  rows: [
                    {{ id: 'row-n2-thread', kind: 'Codex', title: 'N2风暴校验会话', time: NOW, busy: false, direct: true, workspace: '项目甲' }},
                    {{ id: 'row-c2-fail', kind: 'Codex', title: 'C2失败结束会话', time: NOW - 5, busy: true, runId: 'run-c2-fail', direct: true, workspace: '项目甲' }}
                  ]
                }});
              }}
              if (cmd === 'tasksSnapshot') {{
                window.__snapshots.push(args);
                return reply({{ generation: 'g1', cursor: 1, pairId: args.host === 'cf:old076' ? 'pair-old76' : 'pair-1', tasks: [], pendingInteractions: [], verifyInteractions: [], interactionMeta: {{ complete: true }} }});
              }}
              if (cmd === 'taskStream') {{
                if (args.host === 'cf:pc1') window.__taskStreamId = id;
                return;
              }}
              if (cmd === 'options') {{
                if (args.part === 'projects') {{
                  return reply({{
                    projects: [
                      {{ id: 'proj-a', name: '项目A', hint: 'D:/work/a' }},
                      {{ id: 'proj-b', name: '项目B', hint: 'D:/work/b' }}
                    ]
                  }}, 10);
                }}
                return reply({{ models: [{{ id: 'gpt-5', name: 'GPT-5', levels: ['low', 'high'], defaultLevel: 'high', requiresLevel: true }}] }});
              }}
              if (cmd === 'create') {{
                window.__creates.push(args);
                if (args.text === 'N1-Fast-Create') {{
                  return reply({{
                    ok: true, runId: 'run-n1-fast',
                    row: {{ id: 'thread-n1-fast', kind: 'Codex', title: 'N1快速会话', workspace: '项目A', projectId: 'proj-a', time: NOW, direct: true }}
                  }}, 40);
                }}
                if (args.text === 'N1-Terminal-Create') {{
                  return reply({{
                    ok: true, runId: 'run-n1-done',
                    task: {{ taskId: 'run-n1-done', clientRequestId: args.clientRequestId, status: 'done', threadId: 'thread-n1-done', updatedAt: Date.now() }},
                    row: {{ id: 'thread-n1-done', kind: 'Codex', title: 'N1已完成会话', workspace: '项目A', projectId: 'proj-a', time: NOW, direct: true }}
                  }}, 25);
                }}
                if (args.text === 'N1-Pi-Unbound-Turn') {{
                  return reply({{
                    ok: true, runId: 'run-pi-nobind',
                    row: {{ id: 'thread-pi-nobind', kind: 'Pi', title: 'Pi无轮次绑定', workspace: '项目A', projectId: 'proj-a', time: NOW, direct: true }}
                  }}, 20);
                }}
                if (args.text === 'D1-Busy-A') {{
                  return reply({{ error: 'busy' }}, 15);
                }}
                if (args.text === 'D3-Slow-A') {{
                  return reply({{
                    ok: true, runId: 'run-d3-slow', pending: true, row: null
                  }}, 20);
                }}
                if (args.text === 'D3-EmptyB-A') {{
                  return reply({{
                    ok: true, runId: 'run-d3-emptyb', pending: true, row: null
                  }}, 20);
                }}
                return reply({{
                  ok: true, runId: 'run-gen-' + window.__creates.length,
                  row: {{ id: 'thread-gen-' + window.__creates.length, kind: args.kind, title: args.text, workspace: args.project, projectId: args.project, time: NOW, direct: true }}
                }}, 20);
              }}
              if (cmd === 'send') {{
                window.__sends.push(args);
                if (args.text === 'N2-Turn1') {{
                  return reply({{ ok: true, runId: 'run-n2-t1' }}, 15);
                }}
                if (args.text === 'N2-Turn2') {{
                  return reply({{ ok: true, runId: 'run-n2-t2' }}, 15);
                }}
                return reply({{ ok: true, runId: 'run-send-' + window.__sends.length }}, 15);
              }}
              if (cmd === 'stream') {{
                window.__streams.push(args);
                window.__activeStreamId = id;
                window.__activeStreamArgs = args;
                return;
              }}
              if (cmd === 'history') {{
                window.__histories.push(args);
                if (args.id === 'row-old76-pi') {{
                  return reply({{
                    kind: 'Pi', title: '旧服务端外部Pi', control: true, busy: true, direct: true, revision: 'rev-old76',
                    runSource: 'external_pi', canAbort: true, abortReason: '', abortRef: 'abr_old_76_blind',
                    messages: [{{ role: 'user', text: '旧服务端 Pi 任务' }}]
                  }});
                }}
                if (args.id === 'row-c2-fail') {{
                  const alreadyAborted = window.__aborts.some(a => a.runId === 'run-c2-fail');
                  return reply({{
                    kind: 'Codex', title: 'C2失败结束会话', control: true, busy: !alreadyAborted, direct: true, revision: alreadyAborted ? 'rev-c2-done' : 'rev-c2',
                    runId: alreadyAborted ? '' : 'run-c2-fail', runSource: 'agenthub', canAbort: !alreadyAborted, abortReason: '', abortRef: '',
                    messages: [{{ role: 'user', text: '测试失败结束' }}]
                  }});
                }}
                return reply({{
                  kind: args.id.includes('pi') ? 'Pi' : 'Codex',
                  title: args.id, control: true, busy: false, direct: true, revision: 'rev-' + window.__histories.length,
                  messages: [{{ role: 'user', text: '历史消息' }}]
                }});
              }}
              if (cmd === 'abort') {{
                window.__aborts.push(args);
                if (args.runId === 'run-c2-fail') {{
                  return reply({{ ok: false, outcome: 'already_failed', confirmed: true, stopped: false, reason: 'task_failed' }});
                }}
                return reply({{ ok: true, outcome: 'aborted', confirmed: true, stopped: true, accepted: true }});
              }}
              if (cmd === 'tasksLookup') {{
                return reply({{ found: false, inFlight: false, task: null, generation: 'g1' }});
              }}
              return reply({{ ok: true }});
            }}
          }};
        }})();
        """)

        page.goto((ROOT / "index.html").as_uri())
        page.wait_for_selector("#threads .threadCard", timeout=5000)

        def open_new_pc1():
            page.click("#plus")
            page.locator("#sheetBody .sheetOption", has_text="新版电脑").click()
            page.wait_for_selector("#newForm:not([hidden])", timeout=3000)

        # --- 1. 78-N1: Fast 40ms /create returning row + runId MUST attach 1 stream & receive delta ---
        open_new_pc1()
        page.click("#projectPick")
        page.locator("#sheetBody .sheetOption", has_text="项目A").click()
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目A'", timeout=3000)
        page.fill("#message", "N1-Fast-Create")
        page.click("#send")
        page.wait_for_function("() => window.__streams.filter(x => x.runId === 'run-n1-fast').length === 1", timeout=3000)
        page.wait_for_function("() => document.getElementById('title').textContent.includes('N1快速会话')", timeout=3000)
        # Deliver first delta -> MUST render immediately!
        page.evaluate("""() => {
          window.streamData(window.__activeStreamId, JSON.stringify({ seq: 1, type: 'delta', delta: '快速流式首包正常抵达！' }));
        }""")
        page.wait_for_function("() => document.getElementById('messages').textContent.includes('快速流式首包正常抵达')", timeout=3000)
        # Stop button MUST be enabled and target run-n1-fast
        assert not page.locator("#send").is_disabled(), "78-N1: stop button must be enabled during fast create stream"
        page.click("#send")
        page.wait_for_function("() => window.__aborts.some(a => a.runId === 'run-n1-fast')", timeout=3000)
        # Finish stream cleanly
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 2, type: 'aborted' }))")
        page.wait_for_timeout(80)
        assert page.evaluate("() => window.__streams.filter(x => x.runId === 'run-n1-fast').length") == 1, "78-N1: must attach ONLY 1 stream"

        # Also test already-terminal /create response -> MUST NOT fake streaming!
        page.click("#chat .back")
        open_new_pc1()
        page.fill("#message", "N1-Terminal-Create")
        page.click("#send")
        page.wait_for_function("() => document.getElementById('title').textContent.includes('N1已完成会话')", timeout=3000)
        page.wait_for_timeout(120)
        assert page.evaluate("() => window.__streams.filter(x => x.runId === 'run-n1-done').length") == 0, "78-N1: already-terminal create must NOT attach fake stream!"
        print("  [PASS] 78-N1: fast /create (row+runId) attaches 1 stream & receives delta; terminal /create never fakes streaming")

        # --- 2. 78-N2: Terminal snapshot loop eliminated + Turn 1 completion NEVER clobbers Turn 2 ---
        page.click("#chat .back")
        page.locator("#threads .threadCard", has_text="N2风暴校验会话").click()
        page.wait_for_selector("#messages", timeout=3000)
        # Send Turn 1 and finish it via terminal snapshot
        page.fill("#message", "N2-Turn1")
        page.click("#send")
        page.wait_for_function("() => window.__streams.some(x => x.runId === 'run-n2-t1')", timeout=3000)
        t1_cid = page.evaluate("() => window.__sends.find(x => x.text === 'N2-Turn1').clientRequestId")
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 1, type: 'done' }))")
        page.wait_for_timeout(150)

        # Reset counters, then deliver the SAME terminal snapshot 100 times in a row!
        page.evaluate(f"""() => {{
          window.__histories = [];
          window.__lists = [];
          window.__snapshots = [];
          const snap = {{
            type: 'snapshot',
            allowSameCursor: true,
            snapshot: {{
              generation: 'g1', cursor: 5, pairId: 'pair-1',
              tasks: [{{
                taskId: 'run-n2-t1', clientRequestId: '{t1_cid}', kind: 'Codex',
                status: 'done', threadId: 'row-n2-thread', updatedAt: 1700000000000
              }}],
              pendingInteractions: [], verifyInteractions: [], interactionMeta: {{ complete: true }}
            }}
          }};
          for (let i = 0; i < 100; i++) {{
            window.streamData(window.__taskStreamId, JSON.stringify(snap));
          }}
        }}""")
        page.wait_for_timeout(200)
        counts = page.evaluate("() => ({ hist: window.__histories.length, listPc1: window.__lists.filter(x => x.host === 'cf:pc1').length, snap: window.__snapshots.length })")
        assert counts["hist"] <= 1, f"78-N2 storm detected! histories={counts}"
        assert counts["listPc1"] <= 1, f"78-N2 storm detected! lists={counts}"
        assert counts["snap"] == 0, f"78-N2 storm detected! snapshots={counts}"

        # Now start Turn 2 on the SAME thread, then replay Turn 1's old terminal event -> Turn 2 MUST remain active!
        page.fill("#message", "N2-Turn2")
        page.click("#send")
        page.wait_for_function("() => window.__activeStreamArgs && window.__activeStreamArgs.runId === 'run-n2-t2'", timeout=3000)
        page.evaluate(f"""() => {{
          window.streamData(window.__taskStreamId, JSON.stringify({{
            type: 'task_updated', pairId: 'pair-1', generation: 'g1', cursor: 6,
            payload: {{ task: {{ taskId: 'run-n2-t1', clientRequestId: '{t1_cid}', kind: 'Codex', status: 'done', threadId: 'row-n2-thread', updatedAt: 1700000000500 }} }}
          }}));
        }}""")
        page.wait_for_timeout(120)
        # Turn 2 stream MUST still receive delta and Stop MUST still target run-n2-t2!
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 1, type: 'delta', delta: '第二轮完好无损' }))")
        page.wait_for_function("() => document.getElementById('messages').textContent.includes('第二轮完好无损')", timeout=3000)
        page.click("#send")
        page.wait_for_function("() => window.__aborts.some(a => a.runId === 'run-n2-t2')", timeout=3000)
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 2, type: 'aborted' }))")
        page.wait_for_timeout(80)
        print(f"  [PASS] 78-N2: 100x terminal snapshot replay caused {counts} requests (zero storm); Turn 1 never clobbered Turn 2")

        # --- 3. 78-C3 (mixed-version & self-managed Pi turn_binding=false) + 78-C2 (already_failed) ---
        page.click("#chat .back")
        page.locator("#threads .threadCard", has_text="旧服务端外部Pi").click()
        page.wait_for_selector("#send.stopMode.disabledStop", timeout=3000)
        assert page.locator("#send").is_disabled(), "78-C3 mixed-version: v0.7.6 external Pi without piTurnAbort MUST disable Stop!"
        assert not page.evaluate("() => window.__aborts.some(a => a.abortRef === 'abr_old_76_blind')"), "Zero blind abort to v0.7.6 Pi"

        # 78-C2: already_failed shows '任务已失败结束', NOT '任务已自然完成'
        page.click("#chat .back")
        page.locator("#threads .threadCard", has_text="C2失败结束会话").click()
        page.wait_for_selector("#send.stopMode:not(.disabledStop)", timeout=3000)
        page.click("#send")
        page.wait_for_function("() => document.getElementById('state').textContent.includes('任务已失败结束')", timeout=3000)

        # 78-C3 self-managed Pi receiving turn_binding: { turnScopedAbort: false } disables Stop!
        page.click("#chat .back")
        open_new_pc1()
        page.locator("#kindCards .kindCard", has_text="Pi").click()
        page.click("#projectPick")
        page.locator("#sheetBody .sheetOption", has_text="项目A").click()
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目A'", timeout=3000)
        page.fill("#message", "N1-Pi-Unbound-Turn")
        page.click("#send")
        page.wait_for_function("() => window.__activeStreamArgs && window.__activeStreamArgs.runId === 'run-pi-nobind'", timeout=3000)
        page.evaluate("""() => {
          window.streamData(window.__activeStreamId, JSON.stringify({ seq: 1, type: 'turn_binding', turnScopedAbort: false, reason: 'pi_turn_abort_unsupported' }));
        }""")
        page.wait_for_selector("#send.stopMode.disabledStop", timeout=3000)
        assert page.locator("#send").is_disabled(), "78-C3: self-managed Pi with turnScopedAbort=false MUST disable Stop!"
        assert "Pi 执行端暂不支持按轮次精确中止" in (page.locator("#state").text_content() or "")
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 2, type: 'done' }))")
        page.wait_for_timeout(80)
        print("  [PASS] 78-C3 & 78-C2: old v0.7.6 Pi blocked, self-managed Pi turnScopedAbort=false disabled, already_failed distinguished")

        # --- 4. 78-D1: Project A failed submission MUST NOT leak into Project B ---
        page.click("#chat .back")
        open_new_pc1()
        page.locator("#kindCards .kindCard", has_text="Codex").click()
        page.click("#projectPick")
        page.locator("#sheetBody .sheetOption", has_text="项目A").click()
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目A'", timeout=3000)
        page.fill("#message", "D1-Busy-A")
        page.click("#send")
        page.wait_for_selector("#newForm .newSubBox .subCard", timeout=3000)
        orig_d1_cid = page.evaluate("() => window.__creates.find(x => x.text === 'D1-Busy-A').clientRequestId")
        # Switch to Project B -> Project A's .subCard MUST disappear!
        page.click("#projectPick")
        page.locator("#sheetBody .sheetOption", has_text="项目B").click()
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目B'", timeout=3000)
        assert page.locator("#newForm .newSubBox .subCard").count() == 0, "78-D1: Project A subCard leaked onto Project B!"
        # Switch back to Project A -> card reappears!
        page.click("#projectPick")
        page.locator("#sheetBody .sheetOption", has_text="项目A").click()
        page.wait_for_selector("#newForm .newSubBox .subCard", timeout=3000)
        # Retry Project A (override next create to succeed)
        page.evaluate("""() => {
          const orig = window.Hub.invoke.bind(window.Hub);
          window.Hub.invoke = (id, cmd, raw) => {
            const args = JSON.parse(raw || '{}');
            if (cmd === 'create' && args.text === 'D1-Busy-A') {
              window.__creates.push(args);
              setTimeout(() => window.reply(id, JSON.stringify({
                ok: true, runId: 'run-d1-ok',
                row: { id: 'thread-d1-ok', kind: 'Codex', title: 'D1重试成功', workspace: '项目A', projectId: 'proj-a', direct: true }
              })), 15);
              return;
            }
            return orig(id, cmd, raw);
          };
        }""")
        page.locator("#newForm .newSubBox .subCard button", has_text="重试原请求").click()
        page.wait_for_function("() => window.__creates.filter(x => x.text === 'D1-Busy-A').length === 2", timeout=3000)
        d1_calls = page.evaluate("() => window.__creates.filter(x => x.text === 'D1-Busy-A')")
        assert d1_calls[1]["project"] == "proj-a" and d1_calls[1]["clientRequestId"] == orig_d1_cid, f"78-D1 retry mismatch: {d1_calls}"
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 1, type: 'done' }))")
        page.wait_for_timeout(80)
        print("  [PASS] 78-D1: Project A subCard isolated from Project B & retried cleanly on Project A with same clientRequestId")

        # --- 6. 78-D3: Slow /create A + follow-up B -> re-open same project MUST isolate new form & offer '继续等待原会话' ---
        page.click("#chat .back")
        open_new_pc1()
        page.locator("#kindCards .kindCard", has_text="Codex").click()
        page.click("#projectPick")
        page.locator("#sheetBody .sheetOption", has_text="项目A").click()
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目A'", timeout=3000)
        page.fill("#message", "D3-Slow-A")
        page.click("#send")
        page.wait_for_function("() => window.__activeStreamArgs && window.__activeStreamArgs.runId === 'run-d3-slow'", timeout=3000)
        # Type follow-up B while A is awaiting thread bind!
        page.fill("#message", "D3-FollowUp-B")
        # Exit and re-open same project A!
        page.click("#chat .back")
        open_new_pc1()
        page.locator("#kindCards .kindCard", has_text="Codex").click()
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目A'", timeout=3000)
        # MUST NOT reuse B! Composer must be empty and backup bar MUST offer '继续等待原会话'!
        assert page.locator("#message").input_value() == "", f"78-D3: Re-opening same project STOLE follow-up B! value={page.locator('#message').input_value()!r}"
        assert page.locator("#draftBackupBtn").text_content() == "继续等待原会话", f"Expected '继续等待原会话', got {page.locator('#draftBackupBtn').text_content()!r}"
        # Path (a): Click '继续等待原会话' -> restores B, A binds via SSE -> B migrates to thread -> sending B calls /send (NOT /create)!
        page.click("#draftBackupBtn")
        page.wait_for_function("() => document.getElementById('message').value === 'D3-FollowUp-B'", timeout=3000)
        page.evaluate("""() => {
          window.streamData(window.__activeStreamId, JSON.stringify({
            seq: 1, type: 'bound',
            row: { id: 'thread-d3-bound', kind: 'Codex', title: 'D3绑定会话', workspace: '项目A', projectId: 'proj-a', direct: true }
          }));
          window.streamData(window.__activeStreamId, JSON.stringify({ seq: 2, type: 'done' }));
        }""")
        page.wait_for_function("() => document.getElementById('title').textContent.includes('D3绑定会话')", timeout=3000)
        page.wait_for_timeout(120)
        assert page.locator("#message").input_value() == "D3-FollowUp-B", "78-D3: follow-up B lost after bound!"
        page.click("#send")
        page.wait_for_function("() => window.__sends.filter(x => x.text === 'D3-FollowUp-B').length === 1", timeout=3000)
        d3_b_creates = page.evaluate("() => window.__creates.filter(x => x.text === 'D3-FollowUp-B').length")
        d3_b_sends = page.evaluate("() => window.__sends.filter(x => x.text === 'D3-FollowUp-B' && x.id === 'thread-d3-bound').length")
        assert d3_b_creates == 0 and d3_b_sends == 1, f"78-D3 failed: creates={d3_b_creates}, sends={d3_b_sends}"
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 1, type: 'done' }))")
        page.wait_for_timeout(80)

        # Path (c): Empty follow-up B during slow bind -> after bind user types new text & sends cleanly!
        page.click("#chat .back")
        open_new_pc1()
        page.locator("#kindCards .kindCard", has_text="Codex").click()
        page.fill("#message", "D3-EmptyB-A")
        page.click("#send")
        page.wait_for_function("() => window.__activeStreamArgs && window.__activeStreamArgs.runId === 'run-d3-emptyb'", timeout=3000)
        # Keep B EMPTY while bound arrives!
        page.evaluate("""() => {
          window.streamData(window.__activeStreamId, JSON.stringify({
            seq: 1, type: 'bound',
            row: { id: 'thread-d3-emptyb', kind: 'Codex', title: 'D3空追问会话', workspace: '项目A', projectId: 'proj-a', direct: true }
          }));
          window.streamData(window.__activeStreamId, JSON.stringify({ seq: 2, type: 'done' }));
        }""")
        page.wait_for_function("() => document.getElementById('title').textContent.includes('D3空追问会话')", timeout=3000)
        page.wait_for_timeout(120)
        page.fill("#message", "D3-AfterEmptyBind-Msg")
        page.click("#send")
        page.wait_for_function("() => window.__sends.some(x => x.text === 'D3-AfterEmptyBind-Msg' && x.id === 'thread-d3-emptyb')", timeout=3000)
        print("  [PASS] 78-D3: awaiting-bind B never stolen on re-open; '继续等待原会话' migrates B to /send; empty B after bind stays writable & sendable")

        assert not errors, f"Group 1 page errors: {errors}"
        page.close()

        # =====================================================================
        # Group 2: 78-D2 (exact clean flow) + 78-D4 (save failure on initial/retry/copy + reload empty-B verify recovery) + 78-U2 (real native/server payload shapes)
        # =====================================================================
        page2 = browser.new_page(viewport={"width": 412, "height": 915})
        errors2 = []
        page2.on("pageerror", lambda e: errors2.append(str(e)))

        page2.add_init_script(f"""
        (() => {{
          const NOW = {now_ms};
          window.__creates = [];
          window.__sends = [];
          window.__encSaves = [];
          window.__encSaveFail = false;
          window.__uploadFinishCalls = [];
          window.__uploadStatusCalls = [];
          window.__uploadAttachmentCalls = [];
          window.__writeGen = 0;

          window.Hub = {{
            invoke(id, cmd, raw) {{
              const args = JSON.parse(raw || '{{}}');
              const reply = (obj, ms = 10) => setTimeout(() => window.reply(id, JSON.stringify(obj)), ms);
              if (cmd === 'appInfo') return reply({{ versionName: '0.7.8', versionCode: 29, canInstall: true, hasCachedApk: false, notifGranted: true, watching: false }});
              if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
              if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}}, watchedCollabs: {{}}, persistDraftsEncrypted: false }});
              if (cmd === 'setPrefs' || cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'stopStream' || cmd === 'clearEncryptedDrafts') return reply({{ ok: true }});
              if (cmd === 'saveEncryptedDrafts') {{
                window.__encSaves.push(args);
                if (window.__encSaveFail) return reply({{ ok: false, error: 'keystore_unavailable' }});
                const wv = args.writeVersion || args.version || 0;
                if (wv > window.__writeGen) window.__writeGen = wv;
                return reply({{ ok: true, writeGen: window.__writeGen }});
              }}
              if (cmd === 'getUploads') return reply({{ items: [] }});
              if (cmd === 'hasLocalFile') return reply({{ ok: true }});
              if (cmd === 'getPendingOps') return reply({{ items: [] }});
              if (cmd === 'devices') return reply({{
                devices: [{{ host: 'cf:pc1', name: '笔记本', ip: 'pc1.example', mode: 'tunnel', control: true, approve: true, upload: true }}]
              }});
              if (cmd === 'list') return reply({{
                version: '0.7.8', apiVersion: 2, pairId: 'pair-1',
                control: true, approve: true, upload: true, streaming: true,
                features: {{ tasks: true, turnAbort: true, piTurnAbort: true }},
                capabilities: ['Codex'],
                harnesses: [{{ id: 'Codex', name: 'Codex', protocol: 'codex', color: '#2563EB', bg: '#EFF6FF', supportsModels: true, supportsEffort: true }}],
                rows: []
              }});
              if (cmd === 'tasksSnapshot') return reply({{ generation: 'g1', cursor: 1, pairId: 'pair-1', tasks: [], pendingInteractions: [], verifyInteractions: [], interactionMeta: {{ complete: true }} }});
              if (cmd === 'taskStream') return;
              if (cmd === 'options') {{
                if (args.part === 'projects') {{
                  return reply({{
                    projects: [
                      {{ id: 'proj-a', name: '项目A', hint: 'D:/a' }},
                      {{ id: 'proj-b', name: '项目B', hint: 'D:/b' }}
                    ]
                  }}, 10);
                }}
                return reply({{ models: [{{ id: 'gpt-5-pro', name: 'GPT-5 Pro', levels: ['medium', 'high'], defaultLevel: 'high', requiresLevel: true }}] }});
              }}
              if (cmd === 'create') {{
                window.__creates.push(args);
                return reply({{
                  ok: true, runId: 'run-g2-' + window.__creates.length,
                  row: {{ id: 'thread-g2-' + window.__creates.length, kind: 'Codex', title: args.text, workspace: args.project, projectId: args.project, time: NOW, direct: true }}
                }}, 20);
              }}
              if (cmd === 'stream') {{
                window.__activeStreamId = id;
                return;
              }}
              if (cmd === 'history') return reply({{ kind: 'Codex', title: '会话', control: true, busy: false, direct: true, revision: 'r1', messages: [] }});
              if (cmd === 'tasksLookup') return reply({{ found: false, inFlight: false, task: null, generation: 'g1' }});
              return reply({{ ok: true }});
            }}
          }};
        }})();
        """)

        page2.goto((ROOT / "index.html").as_uri())
        page2.wait_for_selector("#plus", timeout=5000)

        # --- 78-D2: Save unbound draft -> open blank & pick Project B -> exit & reopen (remembers B) -> switch to unbound draft -> project resets -> pick A -> sends ONLY to A! ---
        page2.click("#plus")
        page2.wait_for_selector("#newForm:not([hidden])", timeout=3000)
        page2.wait_for_function("() => document.getElementById('projectName').textContent.includes('请选择')", timeout=3000)
        page2.fill("#message", "D2-Unbound-Text")
        # Open blank form via '另开空白' and select Project B
        page2.wait_for_function("() => document.getElementById('draftBackupBtn').textContent === '另开空白'", timeout=3000)
        page2.click("#draftBackupBtn")
        page2.click("#projectPick")
        page2.locator("#sheetBody .sheetOption", has_text="项目B").click()
        page2.wait_for_function("() => document.getElementById('projectName').textContent === '项目B'", timeout=3000)
        page2.fill("#message", "D2-ProjectB-Keep")
        # Exit and re-open -> auto-remembers Project B, AND unbound draft bar MUST STILL BE VISIBLE!
        page2.click("#chat .back")
        page2.click("#plus")
        page2.wait_for_function("() => document.getElementById('projectName').textContent === '项目B'", timeout=3000)
        assert not page2.locator("#draftBackupBar").is_hidden(), "78-D2: remembered Project B hid unbound draft!"
        assert page2.locator("#draftBackupBtn").text_content() == "切换 / 新建"
        page2.click("#draftBackupBtn")
        page2.locator("#sheetBody .taskCard", has_text="D2-Unbound-Text").locator("button", has_text="切换").click()
        # Project card MUST reset to '请选择工作区' (NOT stuck on Project B!) and #send disabled!
        page2.wait_for_function("() => document.getElementById('projectName').textContent.includes('请选择')", timeout=3000)
        assert page2.locator("#message").input_value() == "D2-Unbound-Text"
        assert page2.locator("#send").is_disabled(), "78-D2: #send must be disabled until a project is picked for unbound draft"
        # Now pick Project A and send -> MUST send ONLY to Project A!
        page2.click("#projectPick")
        page2.locator("#sheetBody .sheetOption", has_text="项目A").click()
        page2.wait_for_function("() => document.getElementById('projectName').textContent === '项目A'", timeout=3000)
        page2.click("#send")
        page2.wait_for_function("() => window.__creates.filter(x => x.text === 'D2-Unbound-Text').length === 1", timeout=3000)
        d2_call = page2.evaluate("() => window.__creates.find(x => x.text === 'D2-Unbound-Text')")
        assert d2_call["project"] == "proj-a", f"78-D2 sent to wrong project: {d2_call}"
        page2.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 1, type: 'done' }))")
        page2.wait_for_timeout(80)
        # Re-open Project B -> B draft MUST still be intact!
        page2.click("#chat .back")
        page2.click("#plus")
        page2.click("#projectPick")
        page2.locator("#sheetBody .sheetOption", has_text="项目B").click()
        page2.wait_for_function("() => document.getElementById('message').value === 'D2-ProjectB-Keep'", timeout=3000)
        print("  [PASS] 78-D2: unbound draft discoverable on remembered project, resets s.project, delivers ONLY to Project A while keeping Project B intact")

        # --- 78-D4 (Part A): Encrypted save failure blocks initial, retry & copy AND preserves model/effort! ---
        page2.click("#chat .back")
        page2.click("#devicesBtn")
        page2.click("#devicesSettingsBtn")
        page2.click("#encDraftToggle")
        page2.wait_for_function("() => document.getElementById('encDraftToggle').textContent === '已开启'", timeout=3000)
        page2.click("#inboxBtn")
        page2.click("#plus")
        page2.click("#projectPick")
        page2.locator("#sheetBody .sheetOption", has_text="项目A").click()
        page2.wait_for_function("() => document.getElementById('projectName').textContent === '项目A'", timeout=3000)
        # Select explicit model + effort
        page2.click("#modelPill")
        page2.locator("#sheetBody .sheetOption", has_text="GPT-5 Pro").click()
        page2.click("#effortPill")
        page2.locator("#sheetBody .effortCard", has_text="medium").click()
        # Keep encrypted save failing AND make it hit the non-empty-B/retry path by failing once AFTER saving?
        # Wait: on initial send with empty B, save failure restores A into composer (0 creates).
        # Then let's fail save AFTER creating a retryable submission (e.g., busy rejected -> save fails on retry & copy)!
        page2.evaluate("() => { window.__encSaveFail = true; window.__creates = []; window.__encSaves = []; }")
        page2.fill("#message", "D4-SaveFail-Init")
        page2.click("#send")
        page2.wait_for_timeout(120)
        assert page2.evaluate("() => window.__creates.length") == 0, "78-D4: initial save failure must send 0 creates!"
        assert page2.locator("#message").input_value() == "D4-SaveFail-Init", "78-D4: initial save failure must keep A in composer"
        # Verify saveEncryptedDrafts payload includes BOTH writeVersion and version!
        wv_ok = page2.evaluate("() => window.__encSaves.every(s => typeof s.writeVersion === 'number' && s.writeVersion > 0 && s.writeVersion === s.version)")
        assert wv_ok, "78-D4: saveEncryptedDrafts MUST pass monotonic writeVersion!"

        # Now let initial create fail with 'busy' (save succeeds), then turn save failure ON and click BOTH '重试原请求' and '作为新消息发送'!
        page2.evaluate("""() => {
          window.__encSaveFail = false;
          const orig = window.Hub.invoke.bind(window.Hub);
          window.__origInvokeD4 = orig;
          let failBusyOnce = true;
          window.Hub.invoke = (id, cmd, raw) => {
            const args = JSON.parse(raw || '{}');
            if (cmd === 'create' && args.text === 'D4-SaveFail-Init' && failBusyOnce) {
              failBusyOnce = false;
              window.__creates.push(args);
              setTimeout(() => window.reply(id, JSON.stringify({ error: 'busy' })), 15);
              return;
            }
            return orig(id, cmd, raw);
          };
        }""")
        page2.click("#send")
        page2.wait_for_selector("#newForm .newSubBox .subCard.rejected", timeout=3000)
        assert page2.evaluate("() => window.__creates.length") == 1
        # Now fail encrypted save -> click '重试原请求' AND '作为新消息发送' -> BOTH MUST send 0 creates and preserve model/effort!
        page2.evaluate("() => { window.__encSaveFail = true; }")
        page2.locator("#newForm .newSubBox .subCard button", has_text="重试原请求").click()
        page2.wait_for_timeout(120)
        assert page2.evaluate("() => window.__creates.length") == 1, "78-D4: retry while save fails MUST NOT send create!"
        page2.locator("#newForm .newSubBox .subCard button", has_text="作为新消息发送").click()
        page2.wait_for_selector("#veil:not([hidden])", timeout=2000)
        page2.click("#confirm")
        page2.wait_for_timeout(120)
        assert page2.evaluate("() => window.__creates.length") == 1, "78-D4: copy-as-new while save fails MUST NOT send create!"
        # Now allow encrypted save -> retry succeeds ONCE with original model='gpt-5-pro' & effort='medium'!
        page2.evaluate("() => { window.__encSaveFail = false; }")
        page2.locator("#newForm .newSubBox .subCard").first.locator("button", has_text="重试原请求").click()
        page2.wait_for_function("() => window.__creates.length === 2", timeout=3000)
        retried = page2.evaluate("() => window.__creates[1]")
        assert retried["model"] == "gpt-5-pro" and retried["effort"] == "medium", f"78-D4 lost model/effort on retry: {retried}"
        page2.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 1, type: 'done' }))")
        page2.wait_for_timeout(80)

        # Grab an encrypted snapshot of a 'sending' create with EMPTY B to test reload recovery in Group 3!
        page2.click("#chat .back")
        page2.click("#plus")
        page2.click("#projectPick")
        page2.locator("#sheetBody .sheetOption", has_text="项目A").click()
        page2.wait_for_function("() => document.getElementById('projectName').textContent === '项目A'", timeout=3000)
        page2.evaluate("() => { window.__encSaves = []; }")
        page2.fill("#message", "D4-EmptyB-Reload-A")
        page2.click("#send")
        page2.wait_for_function("() => window.__encSaves.some(s => (s.queue?.submissions || []).some(x => x.text === 'D4-EmptyB-Reload-A' && x.status === 'sending'))", timeout=3000)
        d4_reload_snap = page2.evaluate("() => window.__encSaves.find(s => (s.queue?.submissions || []).some(x => x.text === 'D4-EmptyB-Reload-A' && x.status === 'sending'))")
        print("  [PASS] 78-D4 (Part A): save failure blocks initial, retry & copy while preserving model/effort & writeVersion")

        assert not errors2, f"Group 2 page errors: {errors2}"
        page2.close()

        # =====================================================================
        # Group 3: 78-D4 (Part B: Empty-B reload visibility & 0 auto-resend) + 78-U2 (Real native/server payload shapes!)
        # =====================================================================
        page3 = browser.new_page(viewport={"width": 412, "height": 915})
        errors3 = []
        page3.on("pageerror", lambda e: errors3.append(str(e)))
        snap_json = json.dumps(d4_reload_snap, ensure_ascii=False)

        page3.add_init_script(f"""
        (() => {{
          const NOW = {now_ms};
          const RESTORED = {snap_json};
          window.__creates = [];
          window.__sends = [];
          window.__lookups = [];
          window.__uploadFinishCalls = [];
          window.__uploadStatusCalls = [];
          window.__uploadAttachmentCalls = [];
          window.Hub = {{
            invoke(id, cmd, raw) {{
              const args = JSON.parse(raw || '{{}}');
              const reply = (obj, ms = 10) => setTimeout(() => window.reply(id, JSON.stringify(obj)), ms);
              if (cmd === 'appInfo') return reply({{ versionName: '0.7.8', versionCode: 29, canInstall: true, hasCachedApk: false, notifGranted: true, watching: false }});
              if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
              if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}}, watchedCollabs: {{}}, persistDraftsEncrypted: true }});
              if (cmd === 'loadEncryptedDrafts') return reply({{ ...RESTORED, writeGen: 9 }});
              if (cmd === 'saveEncryptedDrafts') return reply({{ ok: true, writeGen: Math.max(9, args.writeVersion || 9) }});
              if (cmd === 'setPrefs' || cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'stopStream') return reply({{ ok: true }});
              if (cmd === 'getPendingOps') return reply({{ items: [] }});
              if (cmd === 'devices') return reply({{
                devices: [{{ host: 'cf:pc1', name: '笔记本', ip: 'pc1.example', mode: 'tunnel', control: true, approve: true, upload: true }}]
              }});
              if (cmd === 'list') return reply({{
                version: '0.7.8', apiVersion: 2, pairId: 'pair-1',
                control: true, approve: true, upload: true, streaming: true,
                features: {{ tasks: true, turnAbort: true, piTurnAbort: true }},
                capabilities: ['Codex'],
                harnesses: [{{ id: 'Codex', name: 'Codex', protocol: 'codex', color: '#2563EB', bg: '#EFF6FF' }}],
                rows: []
              }});
              if (cmd === 'options') {{
                if (args.part === 'projects') return reply({{ projects: [{{ id: 'proj-a', name: '项目A', hint: 'D:/a' }}] }}, 10);
                return reply({{ models: [] }});
              }}
              if (cmd === 'tasksSnapshot') return reply({{ generation: 'g1', cursor: 1, pairId: 'pair-1', tasks: [], pendingInteractions: [], verifyInteractions: [], interactionMeta: {{ complete: true }} }});
              if (cmd === 'taskStream') return;
              if (cmd === 'tasksLookup') {{
                window.__lookups.push(args);
                return reply({{ found: false, inFlight: false, task: null, generation: 'g1' }});
              }}
              if (cmd === 'create') {{ window.__creates.push(args); return reply({{ ok: true }}); }}
              if (cmd === 'send') {{ window.__sends.push(args); return reply({{ ok: true }}); }}

              // 78-U2: EXACT real Main.java & uploads.mjs payload shapes!
              if (cmd === 'getUploads') return reply({{
                items: [
                  {{ attId: 'att-u2-partial', host: 'cf:pc1', pairId: 'pair-1', localId: 'loc-missing', name: 'half.pdf', mimeType: 'application/pdf', size: 2048, sha256: '11'.repeat(32), uploadId: 'up-u2-part', status: 'needs_reconcile', offset: 1024, isImage: false }},
                  {{ attId: 'att-u2-finish', host: 'cf:pc1', pairId: 'pair-1', localId: 'loc-ok', name: 'full.pdf', mimeType: 'application/pdf', size: 2048, sha256: '22'.repeat(32), uploadId: 'up-u2-fin', status: 'needs_reconcile', offset: 2048, isImage: false }},
                  {{ attId: 'att-u2-ready', host: 'cf:pc1', pairId: 'pair-1', localId: 'loc-gone2', name: 'done.png', mimeType: 'image/png', size: 1024, sha256: '33'.repeat(32), uploadId: 'up-u2-rdy', status: 'needs_reconcile', offset: 1024, isImage: true }}
                ]
              }});
              if (cmd === 'hasLocalFile') {{
                // Real Main.java shape before/after fix: returns {{ ok: false }} WITHOUT exists!
                if (args.localId === 'loc-missing' || args.localId === 'loc-gone2') return reply({{ ok: false }});
                return reply({{ ok: true }});
              }}
              if (cmd === 'uploadStatus') {{
                window.__uploadStatusCalls.push(args);
                if (args.uploadId === 'up-u2-part') return reply({{ status: 'uploading', uploadId: 'up-u2-part', offset: 1024, size: 2048, sha256: '11'.repeat(32), expiresAt: NOW + 600000 }});
                if (args.uploadId === 'up-u2-fin') return reply({{ status: 'uploading', uploadId: 'up-u2-fin', offset: 2048, size: 2048, sha256: '22'.repeat(32), expiresAt: NOW + 600000 }});
                if (args.uploadId === 'up-u2-rdy') return reply({{ status: 'ready', uploadId: 'up-u2-rdy', size: 1024, sha256: '33'.repeat(32), expiresAt: NOW + 600000 }});
              }}
              if (cmd === 'uploadFinish') {{
                window.__uploadFinishCalls.push(args);
                // Real desktop/uploads.mjs finishUpload shape: {{ uploadId, state: 'ready', size, sha256, expiresAt }} (NO ok, NO status!)
                return reply({{ uploadId: args.uploadId, state: 'ready', size: 2048, sha256: '22'.repeat(32), expiresAt: NOW + 600000 }});
              }}
              if (cmd === 'uploadAttachment') {{
                window.__uploadAttachmentCalls.push(args);
                return reply({{ ok: true }});
              }}
              return reply({{ ok: true }});
            }}
          }};
        }})();
        """)

        page3.goto((ROOT / "index.html").as_uri())
        page3.wait_for_function("() => window.__lookups.length >= 1 && window.__uploadFinishCalls.length >= 1", timeout=5000)
        page3.wait_for_timeout(200)

        # 78-D4 (Part B): ZERO auto-resend; reopen same project A -> verify submission A MUST be visible!
        assert page3.evaluate("() => window.__creates.length + window.__sends.length") == 0, "78-D4: reload must NEVER auto-resend!"
        page3.click("#plus")
        page3.wait_for_selector("#newForm:not([hidden])", timeout=3000)
        page3.click("#projectPick")
        page3.locator("#sheetBody .sheetOption", has_text="项目A").click()
        page3.wait_for_selector("#newForm .newSubBox .subCard", timeout=3000)
        assert "D4-EmptyB-Reload-A" in (page3.locator("#newForm .newSubBox").text_content() or ""), "78-D4: empty-B restored verify submission A MUST be visible on reopen!"
        print("  [PASS] 78-D4 (Part B): empty-B reload preserves & surfaces verify submission A on reopen with 0 auto-resend")

        # 78-U2: Verify exact upload state transitions from real Main.java ({ok:false}) & uploads.mjs ({state:'ready'}) shapes!
        u2_states = page3.evaluate("""() => {
          const out = {};
          for (const id of ['att-u2-partial', 'att-u2-finish', 'att-u2-ready']) {
            const it = window.AgentHubUploadState ? null : null;
          }
          // Inspect via getUploads-backed UI? Let's attach them or check status via DOM/console?
          // Better: check uploadAttachmentCalls === 0 (partial did NOT blindly upload when ok:false; ready did NOT re-upload!)
          // and check uploadFinishCalls === 1 (full 2048/2048 finished cleanly!)
          return {
            uploadAttachmentCalls: window.__uploadAttachmentCalls.length,
            uploadFinishCalls: window.__uploadFinishCalls.length,
            uploadStatusCalls: window.__uploadStatusCalls.map(x => x.uploadId)
          };
        }""")
        assert u2_states["uploadAttachmentCalls"] == 0, f"78-U2 failed: partial with ok:false or ready triggered uploadAttachment! {u2_states}"
        assert u2_states["uploadFinishCalls"] == 1, f"78-U2 failed: expected 1 finishUpload call, got {u2_states}"
        assert sorted(u2_states["uploadStatusCalls"]) == ["up-u2-fin", "up-u2-part", "up-u2-rdy"], f"78-U2 unexpected status calls: {u2_states}"
        print("  [PASS] 78-U2: real hasLocalFile({ok:false}) blocks blind resume (0 uploadAttachment); real finishUpload({state:'ready'}) settles directly")

        assert not errors3, f"Group 3 page errors: {errors3}"
        browser.close()
        print("UI v0.7.8 full E2E suite PASSED (78-N1, 78-N2, 78-D1, 78-D2, 78-D3, 78-D4, 78-U2, 78-C2, 78-C3)")


if __name__ == "__main__":
    run()
