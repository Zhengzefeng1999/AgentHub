import time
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
          window.__calls = [];
          window.__sendMode = 'busy'; // busy | changed | uncertain_then_recover | ok
          window.__sendCount = 0;
          window.__lookupCount = 0;
          window.__uploadMode = 'instant'; // instant | delayed | verifying_then_ready | expired
          window.__delayedUploadResolver = null;
          window.__delayedUploadId = 0;
          window.__encDraftStore = {{}};
          window.__persistDraftsEncrypted = false;
          window.__nativeUploads = [];

          window.Hub = {{
            invoke(id, cmd, raw) {{
              const args = JSON.parse(raw || '{{}}');
              window.__calls.push({{ cmd, args }});
              const reply = (obj, ms = 10) => setTimeout(() => window.reply(id, JSON.stringify(obj)), ms);
              if (cmd === 'appInfo') return reply({{ versionName: '0.7.5', versionCode: 26, canInstall: true, hasCachedApk: false, notifGranted: true, watching: false }});
              if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
              if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}}, watchedCollabs: {{}}, persistDraftsEncrypted: window.__persistDraftsEncrypted }});
              if (cmd === 'setPrefs') {{ window.__persistDraftsEncrypted = !!args.persistDraftsEncrypted; return reply({{ ok: true }}); }}
              if (cmd === 'loadEncryptedDrafts') return reply(window.__encDraftStore || {{}});
              if (cmd === 'saveEncryptedDrafts') {{ window.__encDraftStore = args; return reply({{ ok: true }}); }}
              if (cmd === 'clearEncryptedDrafts') {{ window.__encDraftStore = {{}}; return reply({{ ok: true }}); }}
              if (cmd === 'getUploads') return reply({{ items: window.__nativeUploads }});
              if (cmd === 'getPendingOps') return reply({{ items: [] }});
              if (cmd === 'devices') return reply({{
                devices: [
                  {{ host: 'cf:lap', name: '笔记本', ip: 'lap.example', mode: 'tunnel', control: true, approve: true, upload: true }},
                  {{ host: 'cf:off', name: '办公机', ip: 'off.example', mode: 'tunnel', control: true, approve: true, upload: true }}
                ]
              }});
              if (cmd === 'list') {{
                const isOff = args.host === 'cf:off';
                return reply({{
                  version: '0.7.5', apiVersion: 2, pairId: isOff ? 'pair-off' : 'pair-lap',
                  control: true, approve: true, upload: true, streaming: true,
                  capabilities: ['Codex'],
                  harnesses: [{{ id: 'Codex', name: 'Codex', protocol: 'codex', color: '#2563EB', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: {{ images: 'verified', files: 'verified' }} }}],
                  rows: [
                    {{ id: isOff ? 'th-off-1' : 'th-lap-1', kind: 'Codex', title: isOff ? '办公机任务' : '笔记本测试会话', time: NOW, busy: false, direct: true, workspace: '甲项目' }}
                  ]
                }});
              }}
              if (cmd === 'options' && args.part === 'projects') {{
                return reply({{ projects: [{{ id: 'pA', name: '甲项目', hint: 'D' }}, {{ id: 'pB', name: '乙项目', hint: 'D' }}] }});
              }}
              if (cmd === 'options' && args.part === 'models') return reply({{ models: [] }});
              if (cmd === 'pickImages') {{
                window.__pickSeq = (window.__pickSeq || 0) + 1;
                return reply({{ files: [{{ localId: 'loc-' + window.__pickSeq, name: 'shot-' + window.__pickSeq + '.png', size: 2048, isImage: true, preview: '' }}] }});
              }}
              if (cmd === 'uploadAttachment') {{
                window.__delayedUploadId++;
                const uid = 'up-' + window.__delayedUploadId;
                const sha = 'a'.repeat(63) + String(window.__delayedUploadId % 10);
                if (window.__uploadMode === 'delayed') {{
                  window.__delayedUploadResolver = (ok = true, err = '') => {{
                    window.reply(id, JSON.stringify(ok
                      ? {{ ok: true, uploadId: uid, sha256: sha, expiresAt: Date.now() + 1800000 }}
                      : {{ ok: false, error: err || 'offline', uploadId: uid }}));
                  }};
                  return;
                }}
                if (window.__uploadMode === 'verifying_then_ready') {{
                  setTimeout(() => {{
                    window.uploadProgress(JSON.stringify({{ attId: args.attId, localId: args.localId, host: args.host, pairId: args.pairId, attempt: args.attempt, uploadId: uid, pct: 100, phase: 'verifying' }}));
                  }}, 20);
                  window.__delayedUploadResolver = () => {{
                    window.reply(id, JSON.stringify({{ ok: true, uploadId: uid, sha256: sha, expiresAt: Date.now() + 1800000 }}));
                  }};
                  return;
                }}
                return reply({{ ok: true, uploadId: uid, sha256: sha, expiresAt: Date.now() + 1800000 }});
              }}
              if (cmd === 'history') {{
                return reply({{
                  kind: 'Codex', title: args.id === 'th-off-1' ? '办公机任务' : '笔记本测试会话',
                  control: true, busy: false, direct: true, revision: 'rev-1',
                  messages: [{{ role: 'user', text: '初始消息' }}]
                }});
              }}
              if (cmd === 'send' || cmd === 'create') {{
                window.__sendCount++;
                if (window.__sendMode === 'busy') return reply({{ error: 'busy' }}, 220);
                if (window.__sendMode === 'changed') return reply({{ error: 'changed' }}, 220);
                if (window.__sendMode === 'uncertain_then_recover') return reply({{ error: 'uncertain' }}, 180);
                if (window.__sendMode === 'delayed_create_bind') {{
                  return reply({{ ok: true, runId: 'run-new-1', row: {{ id: 'th-bound-75', kind: 'Codex', title: args.text, workspace: '甲项目', direct: true }} }}, 300);
                }}
                return reply({{ ok: true, runId: 'run-ok-' + window.__sendCount, row: {{ id: args.id || 'th-lap-1', kind: 'Codex', title: '笔记本测试会话', direct: true }} }}, 40);
              }}
              if (cmd === 'tasksLookup') {{
                window.__lookupCount++;
                if (window.__lookupHit) {{
                  return reply({{
                    found: true,
                    task: {{ taskId: 'run-recovered-1', status: 'succeeded', threadId: 'th-lap-1', kind: 'Codex', title: '笔记本测试会话', updatedAt: Date.now() }}
                  }}, 20);
                }}
                return reply({{ found: false }}, 20);
              }}
              if (cmd === 'tasksSnapshot') return reply({{ tasks: [], interactions: [], externalBusy: [], cursor: 1, generation: 'g1' }});
              return reply({{ ok: true }});
            }}
          }};
        }})();
        """)

        page.goto(f"file:///{ROOT.as_posix()}/index.html")
        page.wait_for_selector(".threadCard")

        # === 75-01: Write Chinese text + attach screenshot BEFORE picking first workspace (both uploading & ready!) ===
        page.click("#plus")
        page.wait_for_selector("#sheetBody .sheetOption")
        page.locator("#sheetBody .sheetOption", has_text="笔记本").click()
        page.wait_for_selector("#newForm:not([hidden])")
        page.fill("#message", "先写中文再选甲项目")
        page.evaluate("() => { window.__uploadMode = 'delayed'; }")
        page.click("#attachBtn")
        page.wait_for_selector("#sheetBody .sheetOption")
        page.locator("#sheetBody .sheetOption", has_text="截图").click()
        page.wait_for_selector("#attTray .attChip")
        # Pick Project A WHILE screenshot is still uploading!
        page.click("#projectPick")
        page.wait_for_selector("#sheetBody .sheetOption")
        page.locator("#sheetBody .sheetOption", has_text="甲项目").click()
        assert page.input_value("#message") == "先写中文再选甲项目", "75-01 failed: text wiped during first project pick!"
        assert page.locator("#attTray .attChip").count() == 1, "75-01 failed: uploading attachment wiped during first project pick!"
        # Complete upload now -> becomes ready cleanly
        page.evaluate("() => window.__delayedUploadResolver(true)")
        page.locator("#attTray .attChip", has_text="已就绪").wait_for(timeout=3000)
        assert page.input_value("#message") == "先写中文再选甲项目"
        print("  [PASS] 75-01: first-time workspace selection preserves Chinese text & uploading/ready screenshot")

        # === 75-02: Project A already has draft -> open unbound form, type new text, pick Project A -> conflict sheet! ===
        page.click("#chat .back")
        page.wait_for_selector(".threadCard")
        # Clear remembered workspace choice so next + opens an unbound form, then write new content and pick Project A
        page.evaluate("() => { if (typeof workspaceChoices !== 'undefined') workspaceChoices.clear(); }")
        page.click("#plus")
        page.locator("#sheetBody .sheetOption", has_text="笔记本").click()
        page.wait_for_selector("#newForm:not([hidden])")
        page.fill("#message", "新的未选项目内容")
        page.click("#projectPick")
        page.locator("#sheetBody .sheetOption", has_text="甲项目").click()
        page.wait_for_selector("#sheetTitle")
        assert "已有未发送草稿" in page.locator("#sheetTitle").inner_text(), "75-02 failed: conflict sheet did not appear"
        # First test Cancel -> stays on unbound form with new text intact
        page.locator("#sheetBody button", has_text="取消").click()
        assert page.input_value("#message") == "新的未选项目内容"
        # Pick Project A again -> choose "使用当前内容" -> original Project A draft preserved in backup bar!
        page.click("#projectPick")
        page.locator("#sheetBody .sheetOption", has_text="甲项目").click()
        page.locator("#sheetBody button", has_text="使用当前内容").click()
        assert page.input_value("#message") == "新的未选项目内容"
        page.wait_for_selector("#draftBackupBar:not([hidden])")
        # Open backup bar and restore original Project A draft!
        page.click("#draftBackupBtn")
        page.locator("#sheetBody button", has_text="恢复这份草稿").click()
        assert page.input_value("#message") == "先写中文再选甲项目"
        assert page.locator("#attTray .attChip").count() == 1
        # Switch to Project B -> Project A does NOT leak to Project B!
        page.click("#projectPick")
        page.locator("#sheetBody .sheetOption", has_text="乙项目").click()
        assert page.input_value("#message") == ""
        assert page.locator("#attTray .attChip").count() == 0
        print("  [PASS] 75-02: project draft conflict offers choices, preserves backups & isolates Project B")

        # === 75-06 & 75-07: Upload in progress -> jump to notification/tasks -> upload completes while away -> return & send! ===
        # Also test verifying (100% not sendable until ready) + removed item never resurrects!
        page.evaluate("() => { window.__uploadMode = 'verifying_then_ready'; }")
        page.fill("#message", "带图发给乙项目")
        page.click("#attachBtn")
        page.locator("#sheetBody .sheetOption", has_text="截图").click()
        page.locator("#attTray .attChip", has_text="校验中").wait_for(timeout=3000)
        assert page.locator("#send").is_disabled(), "75-07 failed: send must stay disabled during verifying stage!"
        # Jump away via notification deep link to Tasks tab while verifying!
        page.evaluate('() => window.openDeepLink(JSON.stringify({ tab: "tasks" }))')
        page.wait_for_selector("#tasks:not([hidden])")
        # Resolve upload while user is on Tasks tab!
        page.evaluate("() => window.__delayedUploadResolver(true)")
        page.wait_for_timeout(80)
        # Return to inbox -> open new form (remembers Project B) -> screenshot MUST be ready & sendable!
        page.click("#inboxBtn")
        page.click("#plus")
        page.locator("#sheetBody .sheetOption", has_text="笔记本").click()
        page.locator("#attTray .attChip", has_text="已就绪").wait_for(timeout=3000)
        page.locator("#projectName", has_text="乙项目").wait_for(timeout=3000)
        assert page.input_value("#message") == "带图发给乙项目"
        page.locator("#send:not([disabled])").wait_for(timeout=3000)

        # 75-07: Remove an uploading attachment -> late success callback MUST NOT resurrect it!
        page.evaluate("() => { window.__uploadMode = 'delayed'; }")
        page.click("#attachBtn")
        page.locator("#sheetBody .sheetOption", has_text="截图").click()
        page.locator("#attTray .attChip >> nth=1").wait_for(timeout=3000)
        assert page.locator("#attTray .attChip").count() == 2
        page.locator("#attTray .attChip >> nth=1 >> .attDel").click()
        assert page.locator("#attTray .attChip").count() == 1
        page.evaluate("() => window.__delayedUploadResolver(true)")
        page.wait_for_timeout(80)
        assert page.locator("#attTray .attChip").count() == 1, "75-07 failed: late callback resurrected removed attachment!"
        print("  [PASS] 75-06 & 75-07: verifying gate, cross-page upload completion & removed attachment non-resurrection")

        # === 75-03 & 75-04: Send A (delayed busy -> changed -> uncertain) while immediately typing B! ===
        page.click("#chat .back")
        page.wait_for_selector(".threadCard")
        page.locator(".threadCard", has_text="笔记本测试会话").click()
        page.wait_for_selector("#message:not([disabled])")

        # 75-03: Send A -> delayed 'busy' while user immediately types B -> B preserved untouched, A stays in list!
        page.evaluate("() => { window.__sendMode = 'busy'; }")
        page.fill("#message", "第一条消息A")
        page.click("#send")
        page.wait_for_timeout(30)
        page.fill("#message", "第二条草稿B绝对不能被覆盖")
        page.locator(".subCard.rejected").wait_for(timeout=3000)
        assert page.input_value("#message") == "第二条草稿B绝对不能被覆盖", "75-03 failed: delayed busy overwrote draft B!"
        assert "第一条消息A" in page.locator("#messages").inner_text()

        # 75-04: Retry A using EXACT same clientRequestId -> uncertain -> lookup miss -> retry again keeps SAME clientRequestId!
        req_id_before = page.locator(".subCard.rejected").get_attribute("data-req-id")
        page.evaluate("() => { window.__sendMode = 'uncertain_then_recover'; window.__lookupHit = false; }")
        page.locator(".subCard.rejected button", has_text="重试原请求").click()
        page.wait_for_timeout(350)
        assert page.input_value("#message") == "第二条草稿B绝对不能被覆盖", "75-04 failed: uncertain response overwrote draft B!"
        send_cids = [c["args"]["clientRequestId"] for c in page.evaluate("() => window.__calls") if c["cmd"] == "send"]
        assert len(send_cids) == 2 and send_cids[0] == send_cids[1] == req_id_before, f"75-04 failed: retry mutated clientRequestId! {send_cids}"
        # Now let lookup find the recovered task -> A updates to accepted while B stays intact!
        page.evaluate("() => { window.__lookupHit = true; }")
        page.locator(".subCard button", has_text="核对回执").click()
        page.wait_for_timeout(150)
        assert page.input_value("#message") == "第二条草稿B绝对不能被覆盖", "75-04 failed: recovery overwrote draft B!"
        print("  [PASS] 75-03 & 75-04: draft B preserved across busy/uncertain/recovery & exact retry reuses clientRequestId")

        # === 75-05: New session create A, immediately type B & jump to Office chat -> A binds later without overwriting Office! ===
        page.click("#chat .back")
        page.wait_for_selector(".threadCard")
        page.click("#plus")
        page.locator("#sheetBody .sheetOption", has_text="笔记本").click()
        page.wait_for_selector("#newForm:not([hidden])")
        # Pick Project B (clear any leftover draft first)
        page.fill("#message", "新建首条消息A")
        # Remove the leftover ready attachment from 75-06 if present
        while page.locator("#attTray .attDel").count() > 0:
            page.locator("#attTray .attDel >> nth=0").click()
        page.evaluate("() => { window.__sendMode = 'delayed_create_bind'; }")
        page.click("#send")
        page.wait_for_timeout(30)
        # Immediately type follow-up B, then leave to Office chat before create binds!
        page.fill("#message", "追问B跟着新会话走")
        page.click("#chat .back")
        page.wait_for_selector(".threadCard")
        page.locator(".threadCard", has_text="办公机任务").click()
        page.wait_for_selector("#message:not([disabled])")
        page.fill("#message", "办公机正在写的内容")
        # Wait for delayed create on Laptop to finish binding!
        page.wait_for_timeout(450)
        assert page.input_value("#message") == "办公机正在写的内容", "75-05 failed: late Laptop bind overwrote Office chat!"
        # Now open the newly bound Laptop thread -> follow-up B migrated cleanly to th-bound-75!
        page.evaluate("""() => {
          const lap = devices.find(d => d.host === 'cf:lap');
          openChat(lap, { id: 'th-bound-75', kind: 'Codex', title: '新建首条消息A', workspace: '甲项目', direct: true });
        }""")
        page.wait_for_timeout(100)
        assert page.input_value("#message") == "追问B跟着新会话走", "75-05 failed: follow-up B did not migrate to bound thread!"
        print("  [PASS] 75-05: delayed new-session bind migrates B to bound thread without overwriting another device")

        # === 75-08: Opt-in local encrypted draft persistence default OFF vs ON ===
        page.click("#chat .back")
        page.click("#devicesBtn")
        page.click("#devicesSettingsBtn")
        page.wait_for_selector("#encDraftToggle")
        assert page.locator("#encDraftToggle").inner_text().strip() == "已关闭", "75-08 failed: encrypted draft storage must default OFF"
        assert page.evaluate("() => Object.keys(window.__encDraftStore).length") == 0, "75-08 failed: drafts persisted while toggle OFF!"
        # Enable encrypted draft persistence -> saves snapshot to native encrypted store!
        page.click("#encDraftToggle")
        page.wait_for_function("() => document.getElementById('encDraftToggle').textContent.trim() === '已开启'", timeout=3000)
        page.wait_for_timeout(150)
        assert page.evaluate("() => !!(window.__encDraftStore && window.__encDraftStore.drafts)"), "75-08 failed: enabling toggle did not persist encrypted snapshot"
        # Disable again -> clears encrypted store immediately!
        page.click("#encDraftToggle")
        assert page.locator("#encDraftToggle").inner_text().strip() == "已关闭"
        page.wait_for_timeout(80)
        assert page.evaluate("() => Object.keys(window.__encDraftStore).length") == 0, "75-08 failed: disabling toggle did not clear encrypted store"
        print("  [PASS] 75-08: opt-in encrypted draft storage defaults OFF, persists when ON, clears when OFF")

        assert not errors, f"Page errors: {errors}"
        browser.close()
        print("UI v0.7.5 full E2E suite PASSED (75-01 through 75-08)")


if __name__ == "__main__":
    run()
