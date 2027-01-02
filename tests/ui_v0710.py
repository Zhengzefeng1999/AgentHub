import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent / "android" / "assets"


def run():
    now_ms = int(time.time() * 1000)
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # =====================================================================
        # Group 1: 710-D3a (reversible swap & no C leak on retry), 710-D3b (background retry stays on page), 710-R1 (stream-end before snapshot/create & Turn-B protection), 710-C2a (external A->B continuous switch)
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
          window.__activeStreamId = 0;
          window.__activeStreamArgs = null;
          window.__taskStreamId = 0;
          window.__createMode = 'reject_delay';
          window.__extPhase = 'A';
          window.__extAbortDelayMs = 350;
          window.__pickSeq = 0;

          window.Hub = {{
            invoke(id, cmd, raw) {{
              const args = JSON.parse(raw || '{{}}');
              const reply = (obj, ms = 10) => setTimeout(() => window.reply(id, JSON.stringify(obj)), ms);
              if (cmd === 'appInfo') return reply({{ versionName: '0.7.10', versionCode: 31, canInstall: true, hasCachedApk: false, notifGranted: true, watching: false }});
              if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
              if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}}, watchedCollabs: {{}}, persistDraftsEncrypted: false }});
              if (cmd === 'setPrefs' || cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'stopStream' || cmd === 'clearEncryptedDrafts') return reply({{ ok: true, writeGen: 0, cleared: true }});
              if (cmd === 'getUploads') return reply({{ items: [] }});
              if (cmd === 'hasLocalFile') return reply({{ ok: true, exists: true }});
              if (cmd === 'getPendingOps') return reply({{ items: [] }});
              if (cmd === 'clearPendingOp') return reply({{ ok: true }});
              if (cmd === 'devices') return reply({{
                devices: [{{ host: 'cf:pc1', name: '笔记本', ip: 'pc1.example', mode: 'tunnel', control: true, approve: true, upload: true }}]
              }});
              if (cmd === 'list') return reply({{
                version: '0.7.10', apiVersion: 2, pairId: 'pair-1',
                control: true, approve: true, upload: true, streaming: true,
                features: {{ tasks: true, turnAbort: true, piTurnAbort: true, piSelfTurnAbort: true }},
                capabilities: ['Codex'],
                harnesses: [{{ id: 'Codex', name: 'Codex', protocol: 'codex', color: '#2563EB', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: {{ images: 'verified', files: 'verified' }} }}],
                rows: [
                  {{ id: 'row-r1-ab', kind: 'Codex', title: 'R1流先终态会话', time: NOW, busy: false, direct: true, workspace: '项目A' }},
                  {{ id: 'row-c2a-ext', kind: 'Codex', title: 'C2a外部换轮会话', time: NOW - 5, busy: true, direct: true, workspace: '项目A' }}
                ]
              }});
              if (cmd === 'tasksSnapshot') return reply({{ generation: 'g1', cursor: 1, pairId: 'pair-1', tasks: [], pendingInteractions: [], verifyInteractions: [], interactionMeta: {{ complete: true }} }});
              if (cmd === 'taskStream') {{ window.__taskStreamId = id; return; }}
              if (cmd === 'options') {{
                if (args.part === 'projects') return reply({{ projects: [{{ id: 'proj-a', name: '项目A', hint: 'D:/a' }}, {{ id: 'proj-b', name: '项目B', hint: 'D:/b' }}] }}, 10);
                return reply({{ models: [] }});
              }}
              if (cmd === 'pickImages') {{
                window.__pickSeq++;
                return reply({{ files: [{{ localId: 'loc-img-' + window.__pickSeq, name: 'pic-' + window.__pickSeq + '.png', mime: 'image/png', size: 1024, isImage: true, preview: '' }}] }});
              }}
              if (cmd === 'uploadAttachment') {{
                return reply({{ ok: true, attId: args.attId, attempt: args.attempt, uploadId: 'up-' + args.localId, sha256: String(window.__pickSeq).padStart(64, 'a'), size: 1024, expiresAt: Date.now() + 600000 }}, 15);
              }}
              if (cmd === 'create') {{
                window.__creates.push(args);
                if (args.text === 'D3a-Create-A') {{
                  if (window.__createMode === 'reject_delay') {{
                    window.__releaseCreateA = () => reply({{ error: 'busy' }}, 10);
                    return;
                  }}
                  return reply({{
                    ok: true, runId: 'run-d3a-ok',
                    row: {{ id: 'thr-d3a-ok', kind: 'Codex', title: 'D3a新建会话', workspace: '项目A', projectId: 'proj-a', time: NOW, direct: true }}
                  }}, 25);
                }}
                if (args.text === 'D3b-Bg-A') {{
                  if (window.__createMode === 'reject_once') {{
                    window.__createMode = 'ok_bg';
                    return reply({{ error: 'busy' }}, 15);
                  }}
                  return reply({{
                    ok: true, runId: 'run-d3b-bg',
                    row: {{ id: 'thr-d3b-bg', kind: 'Codex', title: 'D3b后台会话', workspace: '项目A', projectId: 'proj-a', time: NOW, direct: true }}
                  }}, 25);
                }}
                return reply({{
                  ok: true, runId: 'run-c-' + window.__creates.length,
                  row: {{ id: 'thr-c-' + window.__creates.length, kind: 'Codex', title: args.text, workspace: '项目A', projectId: args.project, time: NOW, direct: true }}
                }}, 20);
              }}
              if (cmd === 'send') {{
                window.__sends.push(args);
                if (args.text === 'R1-Turn-A') return reply({{ ok: true, runId: 'run-r1-a' }}, 15);
                if (args.text === 'R1-Turn-B') return reply({{ ok: true, runId: 'run-r1-b' }}, 320);
                return reply({{ ok: true, runId: 'run-s-' + window.__sends.length }}, 15);
              }}
              if (cmd === 'stream') {{
                window.__streams.push({{ streamId: id, ...args }});
                window.__activeStreamId = id;
                window.__activeStreamArgs = args;
                return;
              }}
              if (cmd === 'abort') {{
                window.__aborts.push(args);
                return reply({{ ok: true, outcome: 'turn_changed', confirmed: true, stopped: false, stale: true }}, window.__extAbortDelayMs);
              }}
              if (cmd === 'history') {{
                if (args.id === 'row-c2a-ext') {{
                  const isB = window.__extPhase === 'B';
                  return reply({{
                    kind: 'Codex', title: 'C2a外部换轮会话', control: true, busy: true, direct: true,
                    revision: isB ? 'rev-ext-B' : 'rev-ext-A',
                    runSource: 'external_codex_runtime', canAbort: true, abortReason: '',
                    abortRef: isB ? 'abr_ext_B' : 'abr_ext_A',
                    messages: [{{ role: 'user', text: isB ? '外部轮B' : '外部轮A' }}]
                  }});
                }}
                return reply({{ kind: 'Codex', title: args.id, control: true, busy: false, direct: true, revision: 'rev-1', messages: [] }});
              }}
              if (cmd === 'tasksLookup') return reply({{ found: false, inFlight: false, task: null, generation: 'g1' }});
              return reply({{ ok: true }});
            }}
          }};
        }})();
        """)

        page.goto((ROOT / "index.html").as_uri())
        page.wait_for_selector("#threads .threadCard", timeout=5000)

        # --- 1. 710-D3a: Reversible B<->C swap (distinct attachments, ZERO loss of C) & direct retry migrates B (NOT C!) ---
        page.click("#plus")
        page.wait_for_selector("#newForm:not([hidden])", timeout=3000)
        page.click("#projectPick")
        page.locator("#sheetBody .sheetOption", has_text="项目A").click()
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目A'", timeout=3000)
        page.fill("#message", "D3a-Create-A")
        page.click("#send")
        # Write B + attach pic-1.png while A is still in flight (400ms busy delay)
        page.fill("#message", "D3a-FollowUp-B")
        page.click("#attachBtn")
        page.locator("#sheetBody .sheetOption", has_text="选择截图").click()
        page.wait_for_function("() => document.querySelector('#attTray')?.textContent.includes('已就绪')", timeout=3000)
        # Exit & re-open same project A BEFORE 400ms reject arrives -> write C + attach pic-2.png!
        page.click("#chat .back")
        page.click("#plus")
        page.wait_for_function("() => document.getElementById('projectName').textContent === '项目A'", timeout=3000)
        page.fill("#message", "D3a-NewDraft-C")
        page.click("#attachBtn")
        page.locator("#sheetBody .sheetOption", has_text="选择截图").click()
        page.wait_for_function("() => document.querySelector('#attTray')?.textContent.includes('pic-2.png')", timeout=3000)
        # Deterministically release A's busy rejection now that C + pic-2.png are in composer!
        page.evaluate("() => window.__releaseCreateA && window.__releaseCreateA()")
        page.wait_for_selector("#newForm .newSubBox .subCard.rejected", timeout=3000)
        # (a) Click '查看追问' -> '恢复到当前输入框' -> composer MUST become B + ONLY pic-1.png; C + pic-2.png MUST be in backup!
        page.locator("#newForm .newSubBox .subCard button", has_text="查看追问").click()
        page.locator("#sheetBody button", has_text="恢复到当前输入框").click()
        page.wait_for_function("() => document.getElementById('message').value === 'D3a-FollowUp-B'", timeout=3000)
        tray_b = page.locator("#attTray").text_content() or ""
        assert "pic-1.png" in tray_b and "pic-2.png" not in tray_b, f"710-D3a FAILED: attachments mixed on B! tray={tray_b}"
        # Swap back via '查看原草稿' -> restores C + ONLY pic-2.png!
        page.click("#draftBackupBtn")
        page.locator("#sheetBody .taskCard", has_text="D3a-NewDraft-C").locator("button", has_text="恢复").click()
        page.wait_for_function("() => document.getElementById('message').value === 'D3a-NewDraft-C'", timeout=3000)
        tray_c = page.locator("#attTray").text_content() or ""
        assert "pic-2.png" in tray_c and "pic-1.png" not in tray_c, f"710-D3a FAILED: C lost or attachments mixed! tray={tray_c}"
        # (b) With C active in composer and B in backup, click '重试原请求' -> enters A's thread with B (NOT C!), C remains in project!
        page.evaluate("() => { window.__createMode = 'ok_retry'; }")
        page.locator("#newForm .newSubBox .subCard button", has_text="重试原请求").click()
        page.wait_for_function("() => document.getElementById('title').textContent.includes('D3a新建会话')", timeout=3000)
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 1, type: 'done' }))")
        page.wait_for_timeout(80)
        assert page.locator("#message").input_value() == "D3a-FollowUp-B", f"710-D3a FAILED: thread composer got {page.locator('#message').input_value()!r} instead of B!"
        # Go back to project A -> C must STILL be intact!
        page.click("#chat .back")
        page.click("#plus")
        page.wait_for_function("() => document.getElementById('message').value === 'D3a-NewDraft-C'", timeout=3000)
        print("  [PASS] 710-D3a: reversible B<->C swap keeps distinct attachments; retry migrates B to thread while keeping C in project")

        # --- 2. 710-D3b: '仅后台重试' MUST NOT switch current page or open foreground stream! ---
        page.fill("#message", "D3b-Bg-A")
        page.evaluate("() => { window.__createMode = 'reject_once'; window.__streams = []; }")
        page.click("#send")
        page.wait_for_selector("#newForm .newSubBox .subCard.rejected", timeout=3000)
        page.fill("#message", "D3b-StayEditing-Draft")
        page.locator("#newForm .newSubBox .subCard button", has_text="仅后台重试").click()
        page.wait_for_timeout(180)
        assert not page.locator("#newForm").is_hidden(), "710-D3b FAILED: background retry switched away from #newForm!"
        assert page.locator("#message").input_value() == "D3b-StayEditing-Draft", "710-D3b FAILED: background retry disturbed composer!"
        bg_streams = page.evaluate("() => window.__streams.filter(x => x.runId === 'run-d3b-bg').length")
        assert bg_streams == 0, f"710-D3b FAILED: background retry opened {bg_streams} foreground streams!"
        print("  [PASS] 710-D3b: '仅后台重试' kept current page & composer untouched with 0 foreground streams")

        # --- 3. 710-R1: A chat stream finishes BEFORE snapshot -> user sends delayed B -> stale A running event arrives -> order MUST be [A, B]! ---
        page.click("#chat .back")
        page.locator("#threads .threadCard", has_text="R1流先终态会话").click()
        page.wait_for_selector("#messages", timeout=3000)
        page.evaluate("() => { window.__streams = []; }")
        page.fill("#message", "R1-Turn-A")
        page.click("#send")
        page.wait_for_function("() => window.__activeStreamArgs && window.__activeStreamArgs.runId === 'run-r1-a'", timeout=3000)
        a_cid = page.evaluate("() => window.__sends.find(x => x.text === 'R1-Turn-A').clientRequestId")
        # Chat stream finishes A BEFORE any task snapshot arrives!
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 1, type: 'done' }))")
        page.wait_for_timeout(60)
        # User immediately submits Turn B (delayed 320ms, NO runId yet!)
        page.fill("#message", "R1-Turn-B")
        page.click("#send")
        # While Turn B is still awaiting its first response (no runId!), a stale 'running' event for Turn A arrives!
        page.evaluate(f"""() => {{
          window.streamData(window.__taskStreamId, JSON.stringify({{
            type: 'task_updated', pairId: 'pair-1', generation: 'g1', cursor: 30,
            payload: {{ task: {{ taskId: 'run-r1-a', clientRequestId: '{a_cid}', kind: 'Codex', status: 'running', threadId: 'row-r1-ab', updatedAt: Date.now() - 5000 }} }}
          }}));
        }}""")
        # Wait for Turn B to respond & subscribe!
        page.wait_for_function("() => window.__activeStreamArgs && window.__activeStreamArgs.runId === 'run-r1-b'", timeout=3000)
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 1, type: 'delta', delta: 'B轮增量正常可见' }))")
        page.wait_for_function("() => document.getElementById('messages').textContent.includes('B轮增量正常可见')", timeout=3000)
        sub_order = page.evaluate("() => window.__streams.map(x => x.runId)")
        assert sub_order == ["run-r1-a", "run-r1-b"], f"710-R1 FAILED: expected ['run-r1-a', 'run-r1-b'], got {sub_order}"
        page.evaluate("() => window.streamData(window.__activeStreamId, JSON.stringify({ seq: 2, type: 'done' }))")
        page.wait_for_timeout(60)
        print(f"  [PASS] 710-R1: stream subscription order strictly {sub_order} (stale A never re-subscribed or stole Turn B)")

        # --- 4. 710-C2a: External A->B continuous switch (NO idle frame!) unlocks BOTH Stop & Refresh immediately! ---
        page.click("#chat .back")
        page.locator("#threads .threadCard", has_text="C2a外部换轮会话").click()
        page.wait_for_selector("#send.stopMode:not(.disabledStop)", timeout=3000)
        # Click Stop on external A (350ms delayed abort reply)
        page.click("#send")
        page.wait_for_function("() => window.__aborts.length === 1 && window.__aborts[0].abortRef === 'abr_ext_A'", timeout=2000)
        # Refresh action MUST remain clickable even while A abort is pending!
        assert not page.locator("#refreshChat").is_disabled(), "710-C2a FAILED: #refreshChat locked during pending abort!"
        # History switches directly from busy A to busy B (NO idle frame!)
        page.evaluate("() => { window.__extPhase = 'B'; }")
        page.click("#chatMoreBtn")
        page.locator("#sheetBody .sheetOption", has_text="刷新对话").click()
        # Both Stop (now targeting B!) and Refresh MUST be enabled BEFORE A's 350ms reply even returns!
        page.wait_for_function("() => !document.getElementById('send').disabled && !document.getElementById('refreshChat').disabled", timeout=2000)
        # Start a NEW abort on B -> wait past A's delayed response -> B's abort must target abr_ext_B!
        page.click("#send")
        page.wait_for_function("() => window.__aborts.some(a => a.abortRef === 'abr_ext_B')", timeout=2000)
        print("  [PASS] 710-C2a: external A->B continuous turn switch unlocked Stop & Refresh cleanly without locking on old A")

        assert not errors, f"Group 1 page errors: {errors}"
        page.close()

        # =====================================================================
        # Group 2: 710-D4a (rapid OFF->ON delayed callback race), 710-D4b (missing ok / prefs commit fail / corrupt load), 710-U1 (notification cancel vs recovery finish), 710-U2 (inFlight WebView recreate & stale attempt protection)
        # =====================================================================
        page2 = browser.new_page(viewport={"width": 412, "height": 915})
        errors2 = []
        page2.on("pageerror", lambda e: errors2.append(str(e)))

        page2.add_init_script(f"""
        (() => {{
          const NOW = {now_ms};
          let nativePrefs = {{ theme: 'light', sessions: {{}}, watchedCollabs: {{}}, persistDraftsEncrypted: true }};
          let nativeWriteGen = 1;
          let nativeSavedBlob = {{ drafts: {{ schemaVersion: 2, drafts: [{{ draftId: 'd-init', host: 'cf:pc1', pairId: 'pair-1', kind: 'Codex', scopeType: 'new_unbound', formId: 'f1', text: '初始加密稿', selStart: 0, selEnd: 0, editVersion: 1, attachmentIds: [] }}], backups: [] }}, queue: {{ schemaVersion: 2, submissions: [] }} }};
          window.__offDelayMs = 280;
          window.__failPrefsCommit = false;
          window.__returnEmptySaveResp = false;
          window.__getSavedBlob = () => nativeSavedBlob;
          window.__uploadFinishCalls = [];
          window.__uploadStatusResolvers = {{}};
          window.__nativeUploads = [
            {{ attId: 'att-u2-live', host: 'cf:pc1', pairId: 'pair-1', localId: 'loc-live', name: 'live.png', mimeType: 'image/png', size: 4096, sha256: '11'.repeat(32), uploadId: 'up-live', attempt: 1, offset: 1024, pct: 25, status: 'uploading', inFlight: true, updatedAt: NOW - 1000, isImage: true }},
            {{ attId: 'att-u1-cancel', host: 'cf:pc1', pairId: 'pair-1', localId: 'loc-c1', name: 'cancel.pdf', mimeType: 'application/pdf', size: 2048, sha256: '22'.repeat(32), uploadId: 'up-c1', attempt: 1, offset: 2048, pct: 100, status: 'needs_reconcile', inFlight: false, updatedAt: NOW - 5000, isImage: false }}
          ];

          window.Hub = {{
            invoke(id, cmd, raw) {{
              const args = JSON.parse(raw || '{{}}');
              const reply = (obj, ms = 10) => setTimeout(() => window.reply(id, JSON.stringify(obj)), ms);
              if (cmd === 'appInfo') return reply({{ versionName: '0.7.10', versionCode: 31, canInstall: true, hasCachedApk: false, notifGranted: true, watching: false }});
              if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
              if (cmd === 'getPrefs') return reply({{ ...nativePrefs }});
              if (cmd === 'loadEncryptedDrafts') return reply({{ ok: true, empty: false, ...nativeSavedBlob, writeGen: nativeWriteGen }});
              if (cmd === 'setPrefs') {{
                if (window.__failPrefsCommit) return reply({{ ok: false, error: 'prefs_commit_failed', writeGen: nativeWriteGen }}, 10);
                const wasOn = !!nativePrefs.persistDraftsEncrypted;
                const nowOn = !!args.persistDraftsEncrypted;
                nativePrefs = {{ ...args }};
                let cleared = false;
                if (wasOn && !nowOn) {{
                  nativeWriteGen = Math.max(nativeWriteGen + 100000, 100000);
                  nativeSavedBlob = null;
                  cleared = true;
                  return reply({{ ok: true, writeGen: nativeWriteGen, cleared }}, window.__offDelayMs);
                }}
                return reply({{ ok: true, writeGen: nativeWriteGen, cleared }}, 10);
              }}
              if (cmd === 'clearEncryptedDrafts') {{
                if (!nativePrefs.persistDraftsEncrypted) {{
                  nativeWriteGen = Math.max(nativeWriteGen + 100000, 100000);
                  nativeSavedBlob = null;
                  return reply({{ ok: true, cleared: true, writeGen: nativeWriteGen }});
                }}
                return reply({{ ok: true, cleared: false, skipped: true, writeGen: nativeWriteGen }});
              }}
              if (cmd === 'saveEncryptedDrafts') {{
                if (window.__returnEmptySaveResp) return reply({{}}, 10);
                const ver = args.writeVersion || args.version || 0;
                if (!nativePrefs.persistDraftsEncrypted) return reply({{ ok: false, error: 'disabled', writeGen: nativeWriteGen }});
                if (nativeWriteGen > 0 && ver < nativeWriteGen) return reply({{ ok: false, error: 'stale_write', writeGen: nativeWriteGen }});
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
                version: '0.7.10', apiVersion: 2, pairId: 'pair-1',
                control: true, approve: true, upload: true, streaming: true,
                features: {{ tasks: true, turnAbort: true, piTurnAbort: true, piSelfTurnAbort: true }},
                capabilities: ['Codex'],
                harnesses: [{{ id: 'Codex', name: 'Codex', protocol: 'codex', color: '#2563EB', bg: '#EFF6FF' }}],
                rows: []
              }});
              if (cmd === 'tasksSnapshot') return reply({{ generation: 'g1', cursor: 1, pairId: 'pair-1', tasks: [], pendingInteractions: [], verifyInteractions: [], interactionMeta: {{ complete: true }} }});
              if (cmd === 'taskStream') return;
              if (cmd === 'getUploads') return reply({{ items: window.__nativeUploads }});
              if (cmd === 'hasLocalFile') return reply({{ ok: true, exists: true }});
              if (cmd === 'uploadStatus') {{
                // Hold up-c1 so test can deliver notification cancel while uploadStatus is in flight!
                if (args.uploadId === 'up-c1') {{
                  window.__uploadStatusResolvers['up-c1'] = () => window.reply(id, JSON.stringify({{ state: 'uploading', uploadId: 'up-c1', offset: 2048, size: 2048, sha256: '22'.repeat(32), expiresAt: Date.now() + 600000 }}));
                  return;
                }}
                return reply({{ state: 'uploading', uploadId: args.uploadId, offset: 512, size: 4096, sha256: '11'.repeat(32), expiresAt: Date.now() + 600000 }});
              }}
              if (cmd === 'uploadFinish') {{
                window.__uploadFinishCalls.push(args);
                return reply({{ uploadId: args.uploadId, state: 'ready', size: 2048, sha256: '22'.repeat(32), expiresAt: Date.now() + 600000 }});
              }}
              return reply({{ ok: true }});
            }}
          }};
        }})();
        """)

        page2.goto((ROOT / "index.html").as_uri())
        page2.wait_for_function("() => !!window.__uploadStatusResolvers['up-c1']", timeout=4000)

        # --- 5. 710-U1: Notification cancel arrives while recovery uploadStatus is in flight -> 0 uploadFinish calls! ---
        page2.evaluate("""() => {
          window.uploadStateChanged(JSON.stringify({
            attId: 'att-u1-cancel', host: 'cf:pc1', pairId: 'pair-1',
            cancelled: true, cancelledAttempt: 1, attempt: 2, status: 'error', error: 'aborted'
          }));
          window.__uploadStatusResolvers['up-c1']();
        }""")
        page2.wait_for_timeout(150)
        assert page2.evaluate("() => window.__uploadFinishCalls.length") == 0, "710-U1 FAILED: recovery called uploadFinish AFTER notification cancel!"
        # Also verify 710-U2: att-u2-live (inFlight:true, offset 1024) stayed uploading and was NOT demoted to error!
        live_status = page2.evaluate("() => uploadMgr.get('att-u2-live')?.status")
        assert live_status == "uploading", f"710-U2 FAILED: live inFlight upload misclassified as {live_status!r}!"
        print("  [PASS] 710-U1 & 710-U2: notification cancel blocked recovery uploadFinish (0 calls); live inFlight upload preserved on WebView hydrate")

        # --- 6. 710-D4a: Rapid OFF (280ms delay) -> ON (60ms later) MUST NOT let old OFF wipe new snapshot! ---
        page2.click("#devicesBtn")
        page2.click("#devicesSettingsBtn")
        page2.wait_for_selector("#encDraftToggle", timeout=3000)
        page2.click("#encDraftToggle")  # Turn OFF (delayed 280ms)
        page2.wait_for_timeout(60)
        page2.click("#encDraftToggle")  # Rapidly turn ON again!
        page2.wait_for_timeout(450)
        assert page2.locator("#encDraftToggle").text_content() == "已开启"
        blob_after_rapid = page2.evaluate("() => window.__getSavedBlob()")
        assert blob_after_rapid is not None, "710-D4a FAILED: delayed OFF callback wiped newly re-enabled encrypted snapshot!"
        print("  [PASS] 710-D4a: rapid OFF->ON preserved newly saved encrypted snapshot cleanly")

        # --- 7. 710-D4b: Empty save response (missing ok:true) OR prefs commit failure MUST show failure, NEVER '已开启'! ---
        page2.evaluate("() => { window.__offDelayMs = 10; }")
        page2.click("#encDraftToggle")  # Turn OFF
        page2.wait_for_function("() => document.getElementById('encDraftToggle').textContent === '已关闭'", timeout=3000)
        page2.evaluate("() => { window.__returnEmptySaveResp = true; }")
        page2.click("#encDraftToggle")  # Turn ON with empty {} save reply -> MUST show failure!
        page2.wait_for_function("() => document.getElementById('encDraftToggle').textContent.includes('保存失败')", timeout=3000)
        page2.evaluate("() => { window.__returnEmptySaveResp = false; window.__failPrefsCommit = true; }")
        page2.click("#encDraftToggle")  # Retry with prefs_commit_failed -> MUST stay failed!
        page2.wait_for_timeout(120)
        assert "保存失败" in (page2.locator("#encDraftToggle").text_content() or ""), "710-D4b FAILED: prefs commit failure falsely showed enabled!"
        print("  [PASS] 710-D4b: missing ok:true and prefs_commit_failed both rejected honestly")

        assert not errors2, f"Group 2 page errors: {errors2}"
        browser.close()
        print("UI v0.7.10 full E2E suite PASSED (710-D3a, 710-D3b, 710-D4a, 710-D4b, 710-R1, 710-C2a, 710-U1, 710-U2)")


if __name__ == "__main__":
    run()
