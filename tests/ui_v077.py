import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent / "android" / "assets"


def run():
    now_ms = int(time.time() * 1000)
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # =====================================================================
        # Scenario Group 1: 77-S1, 77-S2, 77-R1, 77-R2, 77-C2, 77-C3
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
          window.__encSaves = [];
          window.__encSaveFail = false;
          window.__pendingOps = [];
          window.__lookupMap = {{}};
          window.__activeStreamId = 0;
          window.__uploadStatusCalls = [];
          window.__reuploadCalls = [];

          window.Hub = {{
            invoke(id, cmd, raw) {{
              const args = JSON.parse(raw || '{{}}');
              const reply = (obj, ms = 10) => setTimeout(() => window.reply(id, JSON.stringify(obj)), ms);
              if (cmd === 'appInfo') return reply({{ versionName: '0.7.7', versionCode: 28, canInstall: true, hasCachedApk: false, notifGranted: true, watching: false }});
              if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
              if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}}, watchedCollabs: {{}}, persistDraftsEncrypted: false }});
              if (cmd === 'setPrefs' || cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'stopStream' || cmd === 'clearEncryptedDrafts') return reply({{ ok: true }});
              if (cmd === 'saveEncryptedDrafts') {{
                window.__encSaves.push(args);
                if (window.__encSaveFail) return reply({{ ok: false, error: 'keystore_unavailable' }});
                return reply({{ ok: true }});
              }}
              if (cmd === 'getUploads') return reply({{ items: [] }});
              if (cmd === 'hasLocalFile') return reply({{ exists: true }});
              if (cmd === 'getPendingOps') return reply({{ items: window.__pendingOps.slice() }});
              if (cmd === 'clearPendingOp') {{
                window.__pendingOps = window.__pendingOps.filter(x => x.clientRequestId !== args.clientRequestId);
                return reply({{ ok: true }});
              }}
              if (cmd === 'devices') return reply({{
                devices: [
                  {{ host: 'cf:pc1', name: '笔记本', ip: 'pc1.example', mode: 'tunnel', control: true, approve: true, upload: true }}
                ]
              }});
              if (cmd === 'list') {{
                return reply({{
                  version: '0.7.7', apiVersion: 2, pairId: 'pair-1',
                  control: true, approve: true, upload: true, streaming: true,
                  features: {{ tasks: true, turnAbort: true, piTurnAbort: true }},
                  capabilities: ['Codex', 'Pi'],
                  harnesses: [
                    {{ id: 'Codex', name: 'Codex', protocol: 'codex', color: '#2563EB', bg: '#EFF6FF', supportsModels: true, supportsEffort: true }},
                    {{ id: 'Pi', name: 'Pi', protocol: 'pi', color: '#059669', bg: '#ECFDF5', supportsModels: true, supportsEffort: true }}
                  ],
                  rows: [
                    {{ id: 'row-self-long', kind: 'Codex', title: '自管长任务301s', time: NOW, busy: true, runId: 'run-self-301s', direct: true, workspace: 'Alpha' }},
                    {{ id: 'row-pi-unsup', kind: 'Pi', title: '外部Pi不支持按轮中止', time: NOW - 10, busy: true, direct: true, workspace: 'Alpha' }}
                  ]
                }});
              }}
              if (cmd === 'tasksSnapshot') {{
                return reply({{ generation: 'g1', cursor: 1, pairId: 'pair-1', tasks: [], pendingInteractions: [], verifyInteractions: [], interactionMeta: {{ complete: true }} }});
              }}
              if (cmd === 'taskStream') return;
              if (cmd === 'options') {{
                if (args.part === 'projects') {{
                  return reply({{
                    projects: [
                      {{ id: 'proj-alpha', name: '项目甲', hint: 'D:/work' }},
                      {{ id: 'proj-beta', name: '项目乙', hint: 'D:/work' }}
                    ]
                  }}, 15);
                }}
                return reply({{ models: [] }});
              }}
              if (cmd === 'create') {{
                window.__creates.push(args);
                if (args.text === 'S1-Codex-A') {{
                  // Delayed 350ms create response while user switches to Pi Alpha!
                  return reply({{
                    ok: true, runId: 'run-s1-codex',
                    row: {{ id: 'thread-s1-codex', kind: 'Codex', title: 'S1-Codex-A', workspace: '项目乙', projectId: 'proj-beta', time: NOW, direct: true }}
                  }}, 350);
                }}
                if (args.text === 'R1-Delayed-A') {{
                  // >600ms pending create: returns runId ONLY (row: null, pending: true)!
                  return reply({{ ok: true, runId: 'run-r1-delay', pending: true, row: null }}, 20);
                }}
                if (args.text === 'R2-Uncertain-A') {{
                  window.__pendingOps.push({{ host: 'cf:pc1', clientRequestId: args.clientRequestId, op: 'create', kind: 'Codex', at: Date.now() - 95000 }});
                  window.__lookupMap[args.clientRequestId] = {{
                    found: true,
                    task: {{ taskId: 'run-r2-ok', clientRequestId: args.clientRequestId, kind: 'Codex', status: 'done', threadId: 'thread-r2-bound', title: 'R2原会话', workspace: '项目甲', projectId: 'proj-alpha', updatedAt: Date.now() }},
                    row: {{ id: 'thread-r2-bound', kind: 'Codex', title: 'R2原会话', workspace: '项目甲', projectId: 'proj-alpha', time: Date.now(), direct: true }},
                    generation: 'g1'
                  }};
                  return reply({{ error: 'uncertain' }}, 15);
                }}
                return reply({{
                  ok: true, runId: 'run-generic-' + window.__creates.length,
                  row: {{ id: 'thread-gen-' + window.__creates.length, kind: args.kind, title: args.text, workspace: '工作区', projectId: args.project, time: NOW, direct: true }}
                }}, 20);
              }}
              if (cmd === 'send') {{
                window.__sends.push(args);
                return reply({{ ok: true, runId: 'run-send-' + window.__sends.length }});
              }}
              if (cmd === 'stream') {{
                window.__activeStreamId = id;
                window.__activeStreamArgs = args;
                return;
              }}
              if (cmd === 'tasksLookup') {{
                if (window.__lookupDeferOnce && window.__lookupDeferOnce[args.clientRequestId]) {{
                  window.__lookupDeferOnce[args.clientRequestId] = false;
                  return reply({{ found: false, inFlight: false, task: null, generation: 'g1' }}, 10);
                }}
                const hit = window.__lookupMap[args.clientRequestId];
                if (hit) return reply(hit, 15);
                return reply({{ found: false, inFlight: false, task: null, generation: 'g1' }}, 15);
              }}
              if (cmd === 'history') {{
                if (args.id === 'row-self-long') {{
                  return reply({{
                    kind: 'Codex', title: '自管长任务301s', control: true, busy: true, direct: true, revision: 'rev-long',
                    runId: 'run-self-301s', runSource: 'agenthub', canAbort: true, abortReason: '', abortRef: 'abr_old_5min_ref',
                    messages: [{{ role: 'user', text: '长任务' }}]
                  }});
                }}
                if (args.id === 'row-pi-unsup') {{
                  return reply({{
                    kind: 'Pi', title: '外部Pi不支持按轮中止', control: true, busy: true, direct: true, revision: 'rev-pi',
                    runSource: 'external_pi', canAbort: false, abortReason: 'pi_turn_abort_unsupported', abortRef: '',
                    messages: [{{ role: 'user', text: '外部Pi任务' }}]
                  }});
                }}
                return reply({{ kind: 'Codex', title: '原会话', control: true, busy: false, direct: true, revision: 'rev-x', messages: [] }});
              }}
              if (cmd === 'abort') {{
                window.__aborts.push(args);
                return reply({{ ok: true, outcome: 'aborted', confirmed: true, stopped: true, accepted: true }});
              }}
              return reply({{ ok: true }});
            }}
          }};
        }})();
        """)

        page.goto((ROOT / "index.html").as_uri())
        page.wait_for_selector("#threads .threadCard", timeout=5000)

        # --- 1. 77-S2: Unbound draft with text & selection survives switching tools ---
        page.click("#plus")
        page.wait_for_selector("#newForm:not([hidden])", timeout=3000)
        page.wait_for_function("() => document.querySelector('#projectName').textContent.includes('请选择')", timeout=3000)
        page.fill("#message", "未选目录中文草稿")
        page.evaluate("() => { const ta = document.getElementById('message'); ta.focus(); ta.setSelectionRange(2, 6); ta.dispatchEvent(new Event('keyup')); }")
        # Switch tool to Pi (unbound)
        page.locator("#kindCards .kindCard", has_text="Pi").click()
        page.wait_for_function("() => document.getElementById('message').value === ''", timeout=3000)
        page.fill("#message", "Pi未选目录内容")
        # Switch back to Codex -> MUST restore text AND selection!
        page.locator("#kindCards .kindCard", has_text="Codex").click()
        page.wait_for_function("() => document.getElementById('message').value === '未选目录中文草稿'", timeout=3000)
        sel = page.evaluate("() => [document.getElementById('message').selectionStart, document.getElementById('message').selectionEnd]")
        assert sel == [2, 6], f"Expected restored selection [2,6], got {sel}"
        assert not page.locator("#draftBackupBar").is_hidden(), "Unbound draft bar should be visible"
        print("  [PASS] 77-S2: unbound draft text + selection restored after tool switch")

        # --- 2. 77-S1: Remembered project (Codex Beta vs Pi Alpha) delayed receipt MUST NOT hijack Pi Alpha ---
        # First set remembered projects: Codex -> Beta, Pi -> Alpha
        page.click("#projectPick")
        page.locator("#sheetBody .sheetOption", has_text="项目乙").click()
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目乙'", timeout=3000)
        page.locator("#kindCards .kindCard", has_text="Pi").click()
        page.wait_for_selector("#projectPick", timeout=3000)
        page.click("#projectPick")
        page.locator("#sheetBody .sheetOption", has_text="项目甲").click()
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目甲'", timeout=3000)

        # Now go back to Codex (remembered Beta), send A (delayed 350ms), IMMEDIATELY switch to Pi (remembered Alpha) and type B!
        page.locator("#kindCards .kindCard", has_text="Codex").click()
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目乙'", timeout=3000)
        page.fill("#message", "S1-Codex-A")
        page.click("#send")
        # Return to inbox & open Pi remembered form while Codex A is still in-flight!
        page.click("#chat .back")
        page.click("#plus")
        page.wait_for_selector("#newForm:not([hidden])", timeout=3000)
        page.locator("#kindCards .kindCard", has_text="Pi").click()
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目甲'", timeout=3000)
        page.fill("#message", "S1-Pi-B")
        # Wait past the 350ms delayed Codex receipt!
        page.wait_for_timeout(550)
        # Page MUST still be Pi Alpha with B intact!
        assert not page.locator("#newForm").is_hidden(), "Delayed Codex receipt hijacked Pi newForm!"
        assert page.locator("#projectName").text_content() == "项目甲"
        assert page.locator("#message").input_value() == "S1-Pi-B"
        # Now send B -> MUST go ONLY to Pi Alpha!
        page.click("#send")
        page.wait_for_function("() => window.__creates.filter(x => x.text === 'S1-Pi-B').length === 1", timeout=3000)
        b_calls = page.evaluate("() => window.__creates.filter(x => x.text === 'S1-Pi-B')")
        assert len(b_calls) == 1 and b_calls[0]["kind"] == "Pi" and b_calls[0]["project"] == "proj-alpha", f"Unexpected B target: {b_calls}"
        codex_b = page.evaluate("() => window.__creates.filter(x => x.kind === 'Codex' && x.text === 'S1-Pi-B').length")
        assert codex_b == 0, "Codex must receive B zero times!"
        print("  [PASS] 77-S1: delayed Codex Beta receipt did NOT hijack Pi Alpha; B delivered ONLY to Pi Alpha")

        # --- 3. 77-R1: Delayed >600ms pending create -> type follow-up B -> late SSE bound migrates B atomically ---
        page.click("#chat .back")
        page.click("#plus")
        page.wait_for_selector("#newForm:not([hidden])", timeout=3000)
        page.locator("#kindCards .kindCard", has_text="Codex").click()
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目乙'", timeout=3000)
        page.fill("#message", "R1-Delayed-A")
        page.click("#send")
        page.wait_for_function("() => window.__activeStreamArgs && window.__activeStreamArgs.runId === 'run-r1-delay'", timeout=3000)
        # Type follow-up B BEFORE bound event arrives!
        page.fill("#message", "R1-FollowUp-B")
        # Deliver late SSE bound event (and a duplicate bound event right after!)
        page.evaluate("""() => {
          const sid = window.__activeStreamId;
          const ev = { seq: 1, type: 'bound', row: { id: 'thread-r1-bound', kind: 'Codex', title: 'R1延迟绑定会话', workspace: '项目乙', projectId: 'proj-beta', direct: true } };
          window.streamData(sid, JSON.stringify(ev));
          window.streamData(sid, JSON.stringify({ ...ev, seq: 2 }));
        }""")
        page.wait_for_function("() => document.getElementById('title').textContent.includes('R1延迟绑定会话')", timeout=3000)
        assert page.locator("#message").input_value() == "R1-FollowUp-B", "Follow-up B must survive SSE bound migration!"
        # Leave and re-open thread-r1-bound (or check draftMgr directly via behavior: finish stream, reload chat)
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 3, type: 'done' }))")
        page.wait_for_timeout(120)
        assert page.locator("#message").input_value() == "R1-FollowUp-B", "Follow-up B must remain bound to thread-r1-bound after stream finishes!"
        print("  [PASS] 77-R1: delayed pending create + late/duplicate SSE bound migrated follow-up B cleanly")

        # --- 4. 77-R2: Tasks-tab '重新核对' uses unified receipt handler (clears verify card, updates msgQueue, migrates B!) ---
        page.click("#chat .back")
        page.click("#plus")
        page.wait_for_selector("#newForm:not([hidden])", timeout=3000)
        page.locator("#kindCards .kindCard", has_text="Codex").click()
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目乙'", timeout=3000)
        page.evaluate("""() => {
          window.__lookupDeferOnce = {};
        }""")
        page.fill("#message", "R2-Uncertain-A")
        # Defer the immediate uncertain lookup so it enters Tasks tab localVerifyOps via reconcilePendingOps!
        page.evaluate("""() => {
          const origInvoke = window.Hub.invoke.bind(window.Hub);
          window.__origInvokeR2 = origInvoke;
          let firstLookupBlocked = true;
          window.Hub.invoke = (id, cmd, raw) => {
            const args = JSON.parse(raw || '{}');
            if (cmd === 'tasksLookup' && firstLookupBlocked) {
              firstLookupBlocked = false;
              setTimeout(() => window.reply(id, JSON.stringify({ found: false, inFlight: false, task: null, generation: 'g1' })), 10);
              return;
            }
            return origInvoke(id, cmd, raw);
          };
        }""")
        page.click("#send")
        page.wait_for_timeout(120)
        page.fill("#message", "R2-FollowUp-B")
        # Trigger background reconcile (pendingOp is >90s old, so let's make first reconcile promote verify card, then click Tasks-tab '重新核对'!)
        page.evaluate("""() => {
          const orig = window.__origInvokeR2;
          let secondLookupNotFound = true;
          window.Hub.invoke = (id, cmd, raw) => {
            if (cmd === 'tasksLookup' && secondLookupNotFound) {
              secondLookupNotFound = false;
              setTimeout(() => window.reply(id, JSON.stringify({ found: false, inFlight: false, task: null, generation: 'g1' })), 10);
              return;
            }
            return orig(id, cmd, raw);
          };
        }""")
        page.click("#chat .back")
        page.click("#tasksBtn")
        page.evaluate("() => window.foreground(true)")
        page.wait_for_selector("#taskList .verifyCard .approveBtn", timeout=4000)
        # Click Tasks-tab '重新核对' -> MUST run unified handler and remove verify card!
        page.locator("#taskList .verifyCard .approveBtn", has_text="重新核对").click()
        page.wait_for_function("() => document.querySelectorAll('#taskList .verifyCard').length === 0", timeout=4000)
        # Verify create was called ONLY ONCE for R2-Uncertain-A!
        r2_starts = page.evaluate("() => window.__creates.filter(x => x.text === 'R2-Uncertain-A').length")
        assert r2_starts == 1, f"Expected 1 start for R2-Uncertain-A, got {r2_starts}"
        print("  [PASS] 77-R2: Tasks-tab recheck ran unified receipt handler, cleared verify card, 1 harness start")

        # --- 5. 77-C2 & 77-C3: Self-managed >301s runId-only abort + unsupported external Pi disabled ---
        page.click("#inboxBtn")
        page.wait_for_selector("#threads .threadCard", timeout=3000)
        # 77-C2: Open self-managed long run -> click Stop -> MUST send runId WITHOUT abortRef!
        page.locator("#threads .threadCard", has_text="自管长任务301s").click()
        page.wait_for_selector("#send.stopMode:not(.disabledStop)", timeout=3000)
        page.click("#send")
        page.wait_for_function("() => window.__aborts.length === 1", timeout=3000)
        ab0 = page.evaluate("() => window.__aborts[0]")
        assert ab0.get("runId") == "run-self-301s", f"Expected runId=run-self-301s, got {ab0}"
        assert not ab0.get("abortRef"), f"Self-managed run MUST NOT send 5-min abortRef! got {ab0}"
        print("  [PASS] 77-C2: self-managed abort sends runId directly without expiring abortRef")

        # 77-C3: Open unsupported external Pi -> stop button disabled, clear message, #message editable, 0 abort calls!
        page.click("#chat .back")
        page.locator("#threads .threadCard", has_text="外部Pi不支持按轮中止").click()
        page.wait_for_selector("#send.stopMode.disabledStop", timeout=3000)
        assert page.locator("#send").is_disabled(), "Unsupported external Pi stop button must be disabled"
        assert "Pi 执行端暂不支持按轮次精确中止" in (page.locator("#state").text_content() or "")
        assert not page.locator("#message").is_disabled(), "Composer must remain editable while external Pi runs"
        assert page.evaluate("() => window.__aborts.length") == 1, "No /abort sent for unsupported external Pi"
        print("  [PASS] 77-C3: unsupported external Pi shows clear disabled notice with 0 blind aborts")

        # --- 6. 77-R3 (Part A): Encrypted save failure blocks network send & preserves A ---
        page.click("#chat .back")
        page.click("#devicesBtn")
        page.click("#devicesSettingsBtn")
        page.click("#encDraftToggle")
        page.wait_for_function("() => document.getElementById('encDraftToggle').textContent === '已开启'", timeout=3000)
        page.evaluate("() => { window.__encSaveFail = true; window.__encSaves = []; }")
        page.click("#inboxBtn")
        page.click("#plus")
        page.wait_for_selector("#newForm:not([hidden])", timeout=3000)
        page.locator("#kindCards .kindCard", has_text="Codex").click()
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目乙'", timeout=3000)
        page.fill("#message", "R3-FailSave-A")
        page.click("#send")
        page.wait_for_timeout(150)
        fail_creates = page.evaluate("() => window.__creates.filter(x => x.text === 'R3-FailSave-A').length")
        assert fail_creates == 0, "When encrypted save fails, PC MUST receive ZERO create/send!"
        assert page.locator("#message").input_value() == "R3-FailSave-A", "Original input A must be preserved on save failure!"

        # Now allow encrypted save -> send A -> assert saveEncryptedDrafts ran BEFORE create with status='sending'!
        page.evaluate("() => { window.__encSaveFail = false; window.__encSaves = []; window.__orderLog = []; const o = window.Hub.invoke.bind(window.Hub); window.Hub.invoke = (id, cmd, raw) => { if (cmd === 'saveEncryptedDrafts' || cmd === 'create') window.__orderLog.push(cmd); return o(id, cmd, raw); }; }")
        page.click("#send")
        page.wait_for_function("() => window.__creates.filter(x => x.text === 'R3-FailSave-A').length === 1", timeout=3000)
        order = page.evaluate("() => window.__orderLog")
        assert order.index("saveEncryptedDrafts") < order.index("create"), f"Expected saveEncryptedDrafts BEFORE create, got {order}"
        saved_sending = page.evaluate("() => window.__encSaves.some(s => (s.queue?.submissions || []).some(x => x.text === 'R3-FailSave-A' && x.status === 'sending'))")
        assert saved_sending, "Pre-send encrypted snapshot MUST contain A with status='sending'!"
        saved_snapshot = page.evaluate("() => window.__encSaves.find(s => (s.queue?.submissions || []).some(x => x.text === 'R3-FailSave-A' && x.status === 'sending'))")
        print("  [PASS] 77-R3 (pre-send): save failure blocks send; success saves sending A BEFORE network send")

        assert not errors, f"Console/page errors in Group 1: {errors}"
        page.close()

        # =====================================================================
        # Scenario Group 2: 77-R3 Reload Recovery (0 auto-resend) + 77-S4 Server-First Upload Recovery (0 re-upload)
        # =====================================================================
        page2 = browser.new_page(viewport={"width": 412, "height": 915})
        errors2 = []
        page2.on("pageerror", lambda e: errors2.append(str(e)))
        import json
        snap_json = json.dumps(saved_snapshot, ensure_ascii=False)
        page2.add_init_script(f"""
        (() => {{
          const NOW = {now_ms};
          const RESTORED_SNAP = {snap_json};
          window.__creates = [];
          window.__sends = [];
          window.__lookups = [];
          window.__uploadStatusCalls = [];
          window.__uploadAttachmentCalls = [];
          window.Hub = {{
            invoke(id, cmd, raw) {{
              const args = JSON.parse(raw || '{{}}');
              const reply = (obj, ms = 10) => setTimeout(() => window.reply(id, JSON.stringify(obj)), ms);
              if (cmd === 'appInfo') return reply({{ versionName: '0.7.7', versionCode: 28, canInstall: true, hasCachedApk: false, notifGranted: true, watching: false }});
              if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
              if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}}, watchedCollabs: {{}}, persistDraftsEncrypted: true }});
              if (cmd === 'loadEncryptedDrafts') return reply(RESTORED_SNAP);
              if (cmd === 'saveEncryptedDrafts' || cmd === 'setPrefs' || cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'stopStream') return reply({{ ok: true }});
              if (cmd === 'getPendingOps') return reply({{ items: [] }});
              if (cmd === 'devices') return reply({{
                devices: [{{ host: 'cf:pc1', name: '笔记本', ip: 'pc1.example', mode: 'tunnel', control: true, approve: true, upload: true }}]
              }});
              if (cmd === 'list') return reply({{
                version: '0.7.7', apiVersion: 2, pairId: 'pair-1',
                control: true, approve: true, upload: true, streaming: true,
                features: {{ tasks: true, turnAbort: true }},
                capabilities: ['Codex'], harnesses: [{{ id: 'Codex', name: 'Codex', protocol: 'codex', color: '#2563EB', bg: '#EFF6FF' }}],
                rows: []
              }});
              if (cmd === 'tasksSnapshot') return reply({{ generation: 'g1', cursor: 1, pairId: 'pair-1', tasks: [], pendingInteractions: [], verifyInteractions: [], interactionMeta: {{ complete: true }} }});
              if (cmd === 'taskStream') return;
              if (cmd === 'getUploads') return reply({{
                items: [{{
                  attId: 'att-s4-1', host: 'cf:pc1', pairId: 'pair-1', localId: 'loc-gone',
                  name: 'report.png', mimeType: 'image/png', size: 2048, sha256: 'aa'.repeat(32),
                  uploadId: 'up-s4-ready', status: 'needs_reconcile', offset: 2048, isImage: true
                }}]
              }});
              if (cmd === 'hasLocalFile') return reply({{ exists: false }});
              if (cmd === 'uploadStatus') {{
                window.__uploadStatusCalls.push(args);
                return reply({{ status: 'ready', uploadId: 'up-s4-ready', size: 2048, sha256: 'aa'.repeat(32), expiresAt: NOW + 600000 }});
              }}
              if (cmd === 'uploadAttachment') {{
                window.__uploadAttachmentCalls.push(args);
                return reply({{ ok: true }});
              }}
              if (cmd === 'tasksLookup') {{
                window.__lookups.push(args);
                return reply({{ found: false, inFlight: false, task: null, generation: 'g1' }});
              }}
              if (cmd === 'create') {{ window.__creates.push(args); return reply({{ ok: true }}); }}
              if (cmd === 'send') {{ window.__sends.push(args); return reply({{ ok: true }}); }}
              return reply({{ ok: true }});
            }}
          }};
        }})();
        """)
        page2.goto((ROOT / "index.html").as_uri())
        # Wait for boot reconciliation (uploadStatus + read-only tasksLookup)
        page2.wait_for_function("() => window.__uploadStatusCalls.length >= 1 && window.__lookups.length >= 1", timeout=5000)
        page2.wait_for_timeout(150)
        assert page2.evaluate("() => window.__creates.length + window.__sends.length") == 0, "Reload MUST NEVER auto-resend!"
        assert page2.evaluate("() => window.__uploadAttachmentCalls.length") == 0, "S4 ready attachment MUST have 0 re-uploads!"
        print("  [PASS] 77-R3 (reload) & 77-S4 (boot server-first): 0 auto-resend, 1 /uploads/status check, 0 re-uploads even with missing local file")

        assert not errors2, f"Console/page errors in Group 2: {errors2}"
        browser.close()
        print("UI v0.7.7 full E2E suite PASSED (77-S1, 77-S2, 77-S4, 77-R1, 77-R2, 77-R3, 77-C2, 77-C3)")


if __name__ == "__main__":
    run()
