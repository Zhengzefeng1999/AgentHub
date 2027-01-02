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
        # Group 1: 79-C2 (late A abort & poll vs B stream), 79-N1/N2 (terminal-before-create & stale-running), 79-C3 (old self-managed Pi & turn_binding), 79-D3 (pre-runId resume + rejected B recovery)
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
          window.__stopStreams = [];
          window.__activeStreamId = 0;
          window.__activeStreamArgs = null;
          window.__taskStreamId = 0;
          window.__abortDelayMs = 350;
          window.__abortReply = {{ ok: true, outcome: 'already_completed', confirmed: true, stopped: false }};
          window.__createRejectBusy = false;

          window.Hub = {{
            invoke(id, cmd, raw) {{
              const args = JSON.parse(raw || '{{}}');
              const reply = (obj, ms = 10) => setTimeout(() => window.reply(id, JSON.stringify(obj)), ms);
              if (cmd === 'appInfo') return reply({{ versionName: '0.7.9', versionCode: 30, canInstall: true, hasCachedApk: false, notifGranted: true, watching: false }});
              if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
              if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}}, watchedCollabs: {{}}, persistDraftsEncrypted: false }});
              if (cmd === 'setPrefs' || cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'clearEncryptedDrafts') return reply({{ ok: true, writeGen: 0 }});
              if (cmd === 'stopStream') {{ window.__stopStreams.push(args); return reply({{ ok: true }}); }}
              if (cmd === 'getUploads') return reply({{ items: [] }});
              if (cmd === 'hasLocalFile') return reply({{ ok: true, exists: true }});
              if (cmd === 'getPendingOps') return reply({{ items: [] }});
              if (cmd === 'clearPendingOp') return reply({{ ok: true }});
              if (cmd === 'devices') return reply({{
                devices: [
                  {{ host: 'cf:pc1', name: '新版079电脑', ip: 'pc1.example', mode: 'tunnel', control: true, approve: true, upload: true }},
                  {{ host: 'cf:old078', name: '旧版078电脑', ip: 'old78.example', mode: 'tunnel', control: true, approve: true, upload: true }}
                ]
              }});
              if (cmd === 'list') {{
                if (args.host === 'cf:old078') {{
                  return reply({{
                    version: '0.7.8', apiVersion: 2, pairId: 'pair-old78',
                    control: true, approve: true, upload: true, streaming: true,
                    features: {{ tasks: true, turnAbort: true, piTurnAbort: true }},
                    capabilities: ['Pi'],
                    harnesses: [{{ id: 'Pi', name: 'Pi', protocol: 'pi', color: '#059669', bg: '#ECFDF5' }}],
                    rows: [
                      {{ id: 'row-old78-self-pi', kind: 'Pi', title: '旧服务端自管Pi', time: NOW, busy: true, runId: 'run-old78-pi', direct: true, workspace: 'W' }}
                    ]
                  }});
                }}
                return reply({{
                  version: '0.7.9', apiVersion: 2, pairId: 'pair-1',
                  control: true, approve: true, upload: true, streaming: true,
                  features: {{ tasks: true, turnAbort: true, piTurnAbort: true, piSelfTurnAbort: true }},
                  capabilities: ['Codex', 'Pi'],
                  harnesses: [
                    {{ id: 'Codex', name: 'Codex', protocol: 'codex', color: '#2563EB', bg: '#EFF6FF', supportsModels: true, supportsEffort: true }},
                    {{ id: 'Pi', name: 'Pi', protocol: 'pi', color: '#059669', bg: '#ECFDF5', supportsModels: true, supportsEffort: true }}
                  ],
                  rows: [
                    {{ id: 'row-c2-ab', kind: 'Codex', title: 'C2连续两轮会话', time: NOW, busy: false, direct: true, workspace: '项目A' }}
                  ]
                }});
              }}
              if (cmd === 'tasksSnapshot') return reply({{ generation: 'g1', cursor: 1, pairId: args.host === 'cf:old078' ? 'pair-old78' : 'pair-1', tasks: [], pendingInteractions: [], verifyInteractions: [], interactionMeta: {{ complete: true }} }});
              if (cmd === 'taskStream') {{
                if (args.host === 'cf:pc1') window.__taskStreamId = id;
                return;
              }}
              if (cmd === 'options') {{
                if (args.part === 'projects') return reply({{ projects: [{{ id: 'proj-a', name: '项目A', hint: 'D:/a' }}, {{ id: 'proj-b', name: '项目B', hint: 'D:/b' }}] }}, 10);
                return reply({{ models: [] }});
              }}
              if (cmd === 'create') {{
                window.__creates.push(args);
                if (args.text === 'N1-TermFirst-A') {{
                  // Snapshot delivers terminal state at 40ms, then HTTP /create returns old running state at 280ms!
                  setTimeout(() => {{
                    window.streamData(window.__taskStreamId, JSON.stringify({{
                      type: 'snapshot', allowSameCursor: true,
                      snapshot: {{
                        generation: 'g1', cursor: 10, pairId: 'pair-1',
                        tasks: [{{ taskId: 'run-n1-tf', clientRequestId: args.clientRequestId, kind: 'Codex', status: 'succeeded', threadId: 'thr-n1-tf', title: 'N1先终态会话', updatedAt: Date.now() }}],
                        pendingInteractions: [], verifyInteractions: [], interactionMeta: {{ complete: true }}
                      }}
                    }}));
                  }}, 40);
                  return reply({{
                    ok: true, runId: 'run-n1-tf',
                    row: {{ id: 'thr-n1-tf', kind: 'Codex', title: 'N1先终态会话', workspace: '项目A', projectId: 'proj-a', time: NOW, direct: true }}
                  }}, 280);
                }}
                if (args.text === 'D3-PreRunId-A') {{
                  // Slow 1200ms first /create response so user exits, re-opens & clicks '继续等待原会话' BEFORE runId arrives!
                  return reply({{
                    ok: true, runId: 'run-d3-prerun',
                    row: {{ id: 'thr-d3-prerun', kind: 'Codex', title: 'D3无runId恢复会话', workspace: '项目A', projectId: 'proj-a', time: NOW, direct: true }}
                  }}, 1200);
                }}
                if (args.text === 'D3-RejectBusy-A') {{
                  if (window.__createRejectBusy) {{
                    return reply({{ error: 'busy' }}, 120);
                  }}
                  return reply({{
                    ok: true, runId: 'run-d3-retried',
                    row: {{ id: 'thr-d3-retried', kind: 'Codex', title: 'D3重试成功会话', workspace: '项目A', projectId: 'proj-a', time: NOW, direct: true }}
                  }}, 25);
                }}
                if (args.text === 'C3-NewSelfPi') {{
                  return reply({{
                    ok: true, runId: 'run-c3-selfpi',
                    row: {{ id: 'thr-c3-selfpi', kind: 'Pi', title: '新版自管Pi', workspace: '项目A', projectId: 'proj-a', time: NOW, direct: true }}
                  }}, 20);
                }}
                return reply({{
                  ok: true, runId: 'run-gen-' + window.__creates.length,
                  row: {{ id: 'thr-gen-' + window.__creates.length, kind: args.kind, title: args.text, workspace: '项目A', projectId: args.project, time: NOW, direct: true }}
                }}, 20);
              }}
              if (cmd === 'send') {{
                window.__sends.push(args);
                if (args.text === 'C2-Turn-A') return reply({{ ok: true, runId: 'run-c2-a' }}, 15);
                if (args.text === 'C2-Turn-B') return reply({{ ok: true, runId: 'run-c2-b' }}, 15);
                return reply({{ ok: true, runId: 'run-send-' + window.__sends.length }}, 15);
              }}
              if (cmd === 'stream') {{
                window.__streams.push({{ streamId: id, ...args }});
                window.__activeStreamId = id;
                window.__activeStreamArgs = args;
                return;
              }}
              if (cmd === 'abort') {{
                window.__aborts.push(args);
                return reply(window.__abortReply, window.__abortDelayMs);
              }}
              if (cmd === 'history') {{
                if (args.id === 'row-old78-self-pi') {{
                  return reply({{
                    kind: 'Pi', title: '旧服务端自管Pi', control: true, busy: true, direct: true, revision: 'rev-o78',
                    runId: 'run-old78-pi', runSource: 'agenthub', canAbort: true, abortReason: '', abortRef: '',
                    messages: [{{ role: 'user', text: '旧自管 Pi' }}]
                  }});
                }}
                return reply({{ kind: args.id.includes('pi') ? 'Pi' : 'Codex', title: args.id, control: true, busy: false, direct: true, revision: 'rev-h', messages: [] }});
              }}
              if (cmd === 'tasksLookup') return reply({{ found: false, inFlight: false, task: null, generation: 'g1' }});
              return reply({{ ok: true }});
            }}
          }};
        }})();
        """)

        page.goto((ROOT / "index.html").as_uri())
        page.wait_for_selector("#threads .threadCard", timeout=5000)

        def open_new_pc1():
            page.click("#plus")
            page.locator("#sheetBody .sheetOption", has_text="新版079电脑").click()
            page.wait_for_selector("#newForm:not([hidden])", timeout=3000)

        # --- 1. 79-C2: Delayed Turn-A abort response MUST NOT break Turn-B live stream! ---
        page.locator("#threads .threadCard", has_text="C2连续两轮会话").click()
        page.wait_for_selector("#messages", timeout=3000)
        page.fill("#message", "C2-Turn-A")
        page.click("#send")
        page.wait_for_function("() => window.__activeStreamArgs && window.__activeStreamArgs.runId === 'run-c2-a'", timeout=3000)
        # Click Stop on Turn A (mock delays already_completed by 350ms!)
        page.click("#send")
        page.wait_for_function("() => window.__aborts.length === 1", timeout=2000)
        # Turn A naturally finishes via SSE 'done' BEFORE abort response arrives!
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 1, type: 'done' }))")
        page.wait_for_timeout(60)
        # User immediately starts Turn B and receives Turn B delta!
        page.fill("#message", "C2-Turn-B")
        page.click("#send")
        page.wait_for_function("() => window.__activeStreamArgs && window.__activeStreamArgs.runId === 'run-c2-b'", timeout=3000)
        stream_b_id = page.evaluate("() => window.__activeStreamId")
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 1, type: 'delta', delta: 'B轮实时正文正常输出' }))")
        page.wait_for_function("() => document.getElementById('messages').textContent.includes('B轮实时正文正常输出')", timeout=3000)
        # Wait past Turn A's 350ms delayed already_completed abort reply!
        page.wait_for_timeout(450)
        # Turn B's stream MUST NOT have been stopped, and another B delta MUST render cleanly!
        stopped_b = page.evaluate(f"() => window.__stopStreams.some(x => x.streamId === {stream_b_id})")
        assert not stopped_b, "79-C2 FAILED: Turn A's delayed abort response closed Turn B's stream!"
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 2, type: 'delta', delta: '·续接完好' }))")
        page.wait_for_function("() => document.getElementById('messages').textContent.includes('续接完好')", timeout=3000)
        # Finish Turn B and test 79-N2: replay an older 'running' event for Turn B AFTER Turn B completed -> 0 new streams!
        b_cid = page.evaluate("() => window.__sends.find(x => x.text === 'C2-Turn-B').clientRequestId")
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 3, type: 'done' }))")
        page.wait_for_timeout(80)
        # First send terminal snapshot for Turn B, then send OLDER running event for Turn B!
        streams_before = page.evaluate("() => window.__streams.filter(x => x.runId === 'run-c2-b').length")
        page.evaluate(f"""() => {{
          window.streamData(window.__taskStreamId, JSON.stringify({{
            type: 'task_updated', pairId: 'pair-1', generation: 'g1', cursor: 20,
            payload: {{ task: {{ taskId: 'run-c2-b', clientRequestId: '{b_cid}', kind: 'Codex', status: 'succeeded', threadId: 'row-c2-ab', updatedAt: 2000000 }} }}
          }}));
          window.streamData(window.__taskStreamId, JSON.stringify({{
            type: 'task_updated', pairId: 'pair-1', generation: 'g1', cursor: 21,
            payload: {{ task: {{ taskId: 'run-c2-b', clientRequestId: '{b_cid}', kind: 'Codex', status: 'running', threadId: 'row-c2-ab', updatedAt: 1999000 }} }}
          }}));
        }}""")
        page.wait_for_timeout(120)
        streams_after = page.evaluate("() => window.__streams.filter(x => x.runId === 'run-c2-b').length")
        assert streams_after == streams_before, f"79-N2 FAILED: stale running event re-opened stream ({streams_before} -> {streams_after})!"
        print("  [PASS] 79-C2 & 79-N2: delayed Turn-A abort NEVER broke Turn-B stream; stale running event after terminal opened 0 streams")

        # --- 2. 79-N1: Terminal snapshot BEFORE delayed /create HTTP response -> 0 re-subscriptions! ---
        page.click("#chat .back")
        open_new_pc1()
        page.click("#projectPick")
        page.locator("#sheetBody .sheetOption", has_text="项目A").click()
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目A'", timeout=3000)
        page.fill("#message", "N1-TermFirst-A")
        page.click("#send")
        page.wait_for_timeout(420)
        n1_streams = page.evaluate("() => window.__streams.filter(x => x.runId === 'run-n1-tf').length")
        assert n1_streams == 0, f"79-N1 FAILED: late /create response after terminal snapshot re-opened stream! count={n1_streams}"
        assert "N1先终态会话" in (page.locator("#title").text_content() or ""), "79-N1 should still transition cleanly to the bound thread"
        print("  [PASS] 79-N1: terminal snapshot before late /create HTTP response opened 0 fake streams")

        # --- 3. 79-C3: Old v0.7.8 self-managed Pi disabled; new v0.7.9 self-managed Pi disabled until turn_binding:true ---
        page.click("#chat .back")
        page.locator("#threads .threadCard", has_text="旧服务端自管Pi").click()
        page.wait_for_selector("#send.stopMode.disabledStop", timeout=3000)
        assert page.locator("#send").is_disabled(), "79-C3 FAILED: old v0.7.8 server self-managed Pi must disable Stop!"

        page.click("#chat .back")
        open_new_pc1()
        page.locator("#kindCards .kindCard", has_text="Pi").click()
        page.click("#projectPick")
        page.locator("#sheetBody .sheetOption", has_text="项目A").click()
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目A'", timeout=3000)
        page.fill("#message", "C3-NewSelfPi")
        page.click("#send")
        page.wait_for_function("() => window.__activeStreamArgs && window.__activeStreamArgs.runId === 'run-c3-selfpi'", timeout=3000)
        # Before turn_binding arrives -> Stop MUST be disabled!
        assert page.locator("#send").is_disabled(), "79-C3 FAILED: new self-managed Pi must disable Stop BEFORE turn_binding confirms!"
        # Deliver turn_binding: true -> Stop enables!
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 1, type: 'turn_binding', turnScopedAbort: true }))")
        page.wait_for_function("() => !document.getElementById('send').disabled", timeout=3000)
        # Deliver instance_changed -> Stop disables immediately!
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 2, type: 'turn_binding', turnScopedAbort: false, reason: 'instance_changed' }))")
        page.wait_for_function("() => document.getElementById('send').disabled", timeout=3000)
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 3, type: 'done' }))")
        page.wait_for_timeout(80)
        print("  [PASS] 79-C3: old v0.7.8 self-managed Pi blocked; new self-managed Pi gated strictly on confirmed turn_binding")

        # --- 4. 79-D3 (Path 1): Resume '继续等待原会话' BEFORE first /create response (no runId yet!) -> binds, attaches stream & sends B via /send! ---
        page.click("#chat .back")
        open_new_pc1()
        page.locator("#kindCards .kindCard", has_text="Codex").click()
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目A'", timeout=3000)
        page.fill("#message", "D3-PreRunId-A")
        page.click("#send")
        # IMMEDIATELY type B BEFORE the 320ms /create responds, exit, re-open same project, and click '继续等待原会话'!
        page.fill("#message", "D3-PreRunId-FollowUp-B")
        page.click("#chat .back")
        open_new_pc1()
        page.locator("#kindCards .kindCard", has_text="Codex").click()
        page.wait_for_function("() => document.getElementById('draftBackupBtn').textContent === '继续等待原会话'", timeout=3000)
        page.click("#draftBackupBtn")
        # Wait for the 320ms /create response to arrive -> MUST transition to thread AND attach live stream!
        page.wait_for_function("() => document.getElementById('title').textContent.includes('D3无runId恢复会话')", timeout=4000)
        page.wait_for_function("() => window.__activeStreamArgs && window.__activeStreamArgs.runId === 'run-d3-prerun'", timeout=3000)
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 1, type: 'done' }))")
        page.wait_for_timeout(100)
        assert page.locator("#message").input_value() == "D3-PreRunId-FollowUp-B", "79-D3 Path 1 lost follow-up B!"
        page.click("#send")
        page.wait_for_function("() => window.__sends.some(x => x.text === 'D3-PreRunId-FollowUp-B' && x.id === 'thr-d3-prerun')", timeout=3000)
        assert page.evaluate("() => window.__creates.filter(x => x.text === 'D3-PreRunId-FollowUp-B').length") == 0
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 1, type: 'done' }))")
        page.wait_for_timeout(80)

        # --- 5. 79-D3 (Path 2): First /create rejected (busy) after writing B -> exit & re-open -> B is directly recoverable AND retry attaches stream! ---
        page.click("#chat .back")
        page.evaluate("() => { window.__createRejectBusy = true; }")
        open_new_pc1()
        page.locator("#kindCards .kindCard", has_text="Codex").click()
        page.fill("#message", "D3-RejectBusy-A")
        page.click("#send")
        page.fill("#message", "D3-Reject-FollowUp-B")
        page.wait_for_selector("#newForm .newSubBox .subCard.rejected", timeout=3000)
        # Leave and re-open the same project!
        page.click("#chat .back")
        open_new_pc1()
        page.locator("#kindCards .kindCard", has_text="Codex").click()
        page.wait_for_selector("#newForm .newSubBox .subCard.rejected", timeout=3000)
        # B MUST be directly restored into composer (or immediately accessible via '查看追问') WITHOUT resending A!
        assert page.locator("#message").input_value() == "D3-Reject-FollowUp-B", f"79-D3 Path 2 FAILED: follow-up B vanished on re-open! got={page.locator('#message').input_value()!r}"
        # Now allow retry to succeed and click '重试原请求' -> MUST transition & attach live stream!
        page.evaluate("() => { window.__createRejectBusy = false; }")
        page.locator("#newForm .newSubBox .subCard button", has_text="重试原请求").click()
        page.wait_for_function("() => document.getElementById('title').textContent.includes('D3重试成功会话')", timeout=3000)
        page.wait_for_function("() => window.__activeStreamArgs && window.__activeStreamArgs.runId === 'run-d3-retried'", timeout=3000)
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 1, type: 'done' }))")
        page.wait_for_timeout(80)
        print("  [PASS] 79-D3: pre-runId resume transitions & streams; rejected create preserves follow-up B across re-open & retry attaches stream")

        assert not errors, f"Group 1 page errors: {errors}"
        page.close()

        # =====================================================================
        # Group 2: 79-D4 (theme switch while OFF -> enable encryption -> 1st write succeeds + stale_write auto-retry) + 79-U2 (30s stall recovery parity!)
        # =====================================================================
        page2 = browser.new_page(viewport={"width": 412, "height": 915})
        errors2 = []
        page2.on("pageerror", lambda e: errors2.append(str(e)))

        page2.add_init_script(f"""
        (() => {{
          const NOW = {now_ms};
          // Faithfully simulate Vault.java applyPrefsSerialized + draftWriteGen!
          let nativePrefs = {{ theme: 'light', sessions: {{}}, watchedCollabs: {{}}, persistDraftsEncrypted: false }};
          let nativeWriteGen = 0;
          let nativeSavedBlob = null;
          window.__forceStaleOnce = false;
          window.__forceKeystoreFail = false;
          window.__saveAttempts = [];
          window.__getSavedBlob = () => nativeSavedBlob;
          window.__nativeUploads = [];
          window.__uploadFinishCalls = [];
          window.__uploadStatusCalls = [];
          window.__timeOffsetMs = 0;
          const origDateNow = Date.now.bind(Date);
          Date.now = () => origDateNow() + window.__timeOffsetMs;

          window.Hub = {{
            invoke(id, cmd, raw) {{
              const args = JSON.parse(raw || '{{}}');
              const reply = (obj, ms = 10) => setTimeout(() => window.reply(id, JSON.stringify(obj)), ms);
              if (cmd === 'appInfo') return reply({{ versionName: '0.7.9', versionCode: 30, canInstall: true, hasCachedApk: false, notifGranted: true, watching: false }});
              if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
              if (cmd === 'getPrefs') return reply({{ ...nativePrefs }});
              if (cmd === 'setPrefs') {{
                const wasOn = !!nativePrefs.persistDraftsEncrypted;
                const nowOn = !!args.persistDraftsEncrypted;
                nativePrefs = {{ ...args }};
                let cleared = false;
                if (wasOn && !nowOn) {{
                  nativeWriteGen = Math.max(nativeWriteGen + 100000, 100000);
                  nativeSavedBlob = null;
                  cleared = true;
                }}
                return reply({{ ok: true, writeGen: nativeWriteGen, cleared }});
              }}
              if (cmd === 'clearEncryptedDrafts') {{
                nativeWriteGen = Math.max(nativeWriteGen + 100000, 100000);
                nativeSavedBlob = null;
                return reply({{ ok: true, writeGen: nativeWriteGen }});
              }}
              if (cmd === 'saveEncryptedDrafts') {{
                const ver = args.writeVersion || args.version || 0;
                window.__saveAttempts.push({{ ver, nativeWriteGen }});
                if (!nativePrefs.persistDraftsEncrypted) return reply({{ ok: false, error: 'disabled', writeGen: nativeWriteGen }});
                if (window.__forceKeystoreFail) return reply({{ ok: false, error: 'keystore_unavailable', writeGen: nativeWriteGen }});
                if (window.__forceStaleOnce) {{
                  window.__forceStaleOnce = false;
                  nativeWriteGen = Math.max(nativeWriteGen + 50, ver + 50);
                  return reply({{ ok: false, error: 'stale_write', writeGen: nativeWriteGen }});
                }}
                if (nativeWriteGen > 0 && ver < nativeWriteGen) {{
                  return reply({{ ok: false, error: 'stale_write', writeGen: nativeWriteGen }});
                }}
                if (ver > nativeWriteGen) nativeWriteGen = ver;
                nativeSavedBlob = args;
                return reply({{ ok: true, writeGen: nativeWriteGen }});
              }}
              if (cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'stopStream') return reply({{ ok: true }});
              if (cmd === 'getPendingOps') return reply({{ items: [] }});
              if (cmd === 'devices') return reply({{
                devices: [{{ host: 'cf:pc1', name: '笔记本', ip: 'pc1.example', mode: 'tunnel', control: true, approve: true, upload: true }}]
              }});
              if (cmd === 'list') return reply({{
                version: '0.7.9', apiVersion: 2, pairId: 'pair-1',
                control: true, approve: true, upload: true, streaming: true,
                features: {{ tasks: true, turnAbort: true, piTurnAbort: true, piSelfTurnAbort: true }},
                capabilities: ['Codex'],
                harnesses: [{{ id: 'Codex', name: 'Codex', protocol: 'codex', color: '#2563EB', bg: '#EFF6FF', features: {{ images: 'verified', files: 'verified' }} }}],
                rows: []
              }});
              if (cmd === 'options') {{
                if (args.part === 'projects') return reply({{ projects: [{{ id: 'proj-a', name: '项目A', hint: 'D:/a' }}] }}, 10);
                return reply({{ models: [] }});
              }}
              if (cmd === 'tasksSnapshot') return reply({{ generation: 'g1', cursor: 1, pairId: 'pair-1', tasks: [], pendingInteractions: [], verifyInteractions: [], interactionMeta: {{ complete: true }} }});
              if (cmd === 'taskStream') return;

              // 79-U2: Live in-flight uploads + 31s stall recovery with real native/server shapes!
              if (cmd === 'getUploads') return reply({{ items: window.__nativeUploads }});
              if (cmd === 'pickFiles') return reply({{
                files: [
                  {{ localId: 'loc-part', name: 'part.pdf', mime: 'application/pdf', size: 2048, isImage: false }},
                  {{ localId: 'loc-full', name: 'full.pdf', mime: 'application/pdf', size: 2048, isImage: false }},
                  {{ localId: 'loc-slow', name: 'slow.png', mime: 'image/png', size: 4096, isImage: true }}
                ]
              }});
              if (cmd === 'uploadAttachment') {{
                // Keep all 3 uploads in-flight (progress delivered via uploadProgress events)
                const uidMap = {{ 'loc-part': 'up-st-part', 'loc-full': 'up-st-full', 'loc-slow': 'up-st-slow' }};
                const offMap = {{ 'loc-part': 256, 'loc-full': 2048, 'loc-slow': 512 }};
                const phaseMap = {{ 'loc-part': 'uploading', 'loc-full': 'verifying', 'loc-slow': 'uploading' }};
                const pctMap = {{ 'loc-part': 12, 'loc-full': 100, 'loc-slow': 12 }};
                window.__attMap = window.__attMap || {{}};
                window.__attMap[args.localId] = args.attId;
                setTimeout(() => {{
                  window.uploadProgress(JSON.stringify({{
                    attId: args.attId, localId: args.localId, host: args.host, pairId: 'pair-1',
                    attempt: args.attempt, uploadId: uidMap[args.localId],
                    offset: offMap[args.localId], pct: pctMap[args.localId], phase: phaseMap[args.localId]
                  }}));
                }}, 15);
                return;
              }}
              if (cmd === 'hasLocalFile') return reply({{ ok: true }});
              if (cmd === 'uploadStatus') {{
                window.__uploadStatusCalls.push(args);
                if (args.uploadId === 'up-st-part') return reply({{ state: 'uploading', uploadId: 'up-st-part', offset: 256, size: 2048, sha256: '11'.repeat(32), expiresAt: Date.now() + 600000 }});
                if (args.uploadId === 'up-st-full') return reply({{ state: 'uploading', uploadId: 'up-st-full', offset: 2048, size: 2048, sha256: '22'.repeat(32), expiresAt: Date.now() + 600000 }});
                return reply({{ state: 'uploading', uploadId: args.uploadId, offset: 512, size: 4096, sha256: '33'.repeat(32), expiresAt: Date.now() + 600000 }});
              }}
              if (cmd === 'uploadFinish') {{
                window.__uploadFinishCalls.push(args);
                // Real desktop/uploads.mjs shape (state:'ready', NO ok/status!)
                return reply({{ uploadId: args.uploadId, state: 'ready', size: 2048, sha256: '22'.repeat(32), expiresAt: Date.now() + 600000 }});
              }}
              return reply({{ ok: true }});
            }}
          }};
        }})();
        """)

        page2.goto((ROOT / "index.html").as_uri())
        page2.wait_for_selector("#devicesBtn", timeout=5000)

        # --- 79-D4: OFF -> switch theme -> write draft -> enable encryption -> MUST save 1st snapshot immediately! ---
        page2.click("#devicesBtn")
        page2.click("#devicesSettingsBtn")
        page2.locator("#themeSeg button[data-theme-opt='dark']").click()
        page2.wait_for_timeout(60)
        page2.click("#inboxBtn")
        page2.click("#plus")
        page2.wait_for_selector("#newForm:not([hidden])", timeout=3000)
        page2.fill("#message", "D4-换主题后开启加密的首份草稿")
        page2.click("#chat .back")
        page2.click("#devicesBtn")
        page2.click("#encDraftToggle")
        page2.wait_for_function("() => document.getElementById('encDraftToggle').textContent === '已开启'", timeout=3000)
        blob = page2.evaluate("() => window.__getSavedBlob()")
        assert blob is not None, "79-D4 FAILED: first encrypted snapshot was NOT saved after theme switch!"
        saved_texts = [d.get("text", "") for d in (blob.get("drafts", {}).get("drafts", []))]
        assert "D4-换主题后开启加密的首份草稿" in saved_texts, f"79-D4 FAILED: draft text missing from first snapshot! {saved_texts}"

        # Test stale_write auto-retry calibration!
        page2.evaluate("() => { window.__forceStaleOnce = true; }")
        page2.click("#inboxBtn")
        page2.click("#plus")
        page2.wait_for_selector("#newForm:not([hidden])", timeout=3000)
        page2.fill("#message", "D4-版本校准自动补存最新内容")
        page2.wait_for_function("() => (window.__getSavedBlob()?.drafts?.drafts || []).some(d => d.text === 'D4-版本校准自动补存最新内容')", timeout=3000)

        # Test storage failure -> toggle reports '保存失败·重试', NOT '已开启'!
        page2.click("#chat .back")
        page2.click("#devicesBtn")
        page2.click("#encDraftToggle")  # Turn OFF
        page2.wait_for_function("() => document.getElementById('encDraftToggle').textContent === '已关闭'", timeout=3000)
        page2.evaluate("() => { window.__forceKeystoreFail = true; }")
        page2.click("#encDraftToggle")  # Try turning ON while keystore fails
        page2.wait_for_function("() => document.getElementById('encDraftToggle').textContent.includes('保存失败')", timeout=3000)
        print("  [PASS] 79-D4: theme switch no longer breaks 1st encrypted save; stale_write auto-retries with latest text; failure shown honestly")

        # --- 79-U2: Pick 3 live uploads -> advance clock 31s -> trigger stall recovery via foreground(true) & verify real DOM chips! ---
        page2.click("#inboxBtn")
        page2.click("#plus")
        page2.wait_for_selector("#newForm:not([hidden])", timeout=3000)
        page2.click("#attachBtn")
        page2.locator("#sheetBody .sheetOption", has_text="选择文档").click()
        page2.wait_for_function("() => document.querySelectorAll('#attTray .attChip').length === 3", timeout=3000)
        page2.wait_for_timeout(80)
        # Advance clock by 31s! Mark slow.png as actively progressing 3s ago in native; part.pdf & full.pdf stalled 35s ago!
        page2.evaluate("""() => {
          window.__timeOffsetMs = 31000;
          const nowT = Date.now();
          const m = window.__attMap || {};
          window.__nativeUploads = [
            { attId: m['loc-part'], host: 'cf:pc1', pairId: 'pair-1', localId: 'loc-part', name: 'part.pdf', mimeType: 'application/pdf', size: 2048, sha256: '11'.repeat(32), uploadId: 'up-st-part', status: 'uploading', offset: 256, pct: 12, updatedAt: nowT - 35000, isImage: false },
            { attId: m['loc-full'], host: 'cf:pc1', pairId: 'pair-1', localId: 'loc-full', name: 'full.pdf', mimeType: 'application/pdf', size: 2048, sha256: '22'.repeat(32), uploadId: 'up-st-full', status: 'verifying', offset: 2048, pct: 100, updatedAt: nowT - 35000, isImage: false },
            { attId: m['loc-slow'], host: 'cf:pc1', pairId: 'pair-1', localId: 'loc-slow', name: 'slow.png', mimeType: 'image/png', size: 4096, sha256: '33'.repeat(32), uploadId: 'up-st-slow', status: 'uploading', offset: 1024, pct: 25, updatedAt: nowT - 3000, isImage: true }
          ];
          window.__uploadFinishCalls = [];
          window.__uploadStatusCalls = [];
          window.foreground(true);
        }""")
        page2.wait_for_function("() => window.__uploadFinishCalls.some(x => x.uploadId === 'up-st-full')", timeout=4000)
        page2.wait_for_timeout(150)
        chip_map = page2.evaluate("""() => {
          const out = {};
          document.querySelectorAll('#attTray .attChip').forEach(c => {
            out[c.querySelector('.attName').textContent] = c.querySelector('.attSub').textContent;
          });
          return out;
        }""")
        assert "已就绪" in chip_map.get("full.pdf", ""), f"79-U2 FAILED: full.pdf stayed stuck instead of ready! {chip_map}"
        assert "可续传" in chip_map.get("part.pdf", "") and "重选" not in chip_map.get("part.pdf", ""), f"79-U2 FAILED: readable part.pdf falsely demanded re-select! {chip_map}"
        assert "上传中" in chip_map.get("slow.png", ""), f"79-U2 FAILED: active slow.png misclassified as stalled! {chip_map}"
        u2_check = page2.evaluate("""() => ({
          statusIds: window.__uploadStatusCalls.map(x => x.uploadId),
          finishIds: window.__uploadFinishCalls.map(x => x.uploadId)
        })""")
        assert "up-st-slow" not in u2_check["statusIds"], f"79-U2: active slow.png should not query uploadStatus: {u2_check}"
        print(f"  [PASS] 79-U2: unified 30s stall recovery verified on live DOM chips {chip_map}")

        assert not errors2, f"Group 2 page errors: {errors2}"
        browser.close()
        print("UI v0.7.9 full E2E suite PASSED (79-C2, 79-C3, 79-N1, 79-N2, 79-D3, 79-D4, 79-U2)")


if __name__ == "__main__":
    run()
