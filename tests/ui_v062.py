from pathlib import Path
from playwright.sync_api import sync_playwright
import json, sys, time

ROOT = Path(__file__).resolve().parent.parent
HTML = (ROOT / "android/assets/index.html").as_uri()
NOW = int(time.time() * 1000)


def run_v062_checks():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

        # Build 205 rows where server titles do NOT contain the local alias keyword "ALPHAKEY"
        rows_205 = [
            {
                "id": f"s-{i:03d}",
                "kind": "Codex",
                "title": f"普通标题 {i}",
                "time": NOW - i * 1000,
                "direct": True,
                "workspace": "ws",
            }
            for i in range(205)
        ]
        # Give 201 rows local alias containing "ALPHAKEY"
        alias_sessions = {
            f"cf:dev1.test|s-{i:03d}": {"alias": f"ALPHAKEY-{i:03d}"}
            for i in range(201)
        }

        page.add_init_script(
            f"""
            window.__calls = [];
            window.__pendingOps = [];
            window.__lookupMode = 'succeeded_with_thread';
            window.__snapOffline = false;
            window.__taskStreamCount = 0;
            window.__rows = {json.dumps(rows_205)};
            window.__prefs = {{ theme: 'light', sessions: {json.dumps(alias_sessions)} }};
            window.Hub = {{
              invoke(id, cmd, raw) {{
                const p = raw ? JSON.parse(raw) : {{}};
                window.__calls.push({{ cmd, p }});
                const reply = obj => setTimeout(() => window.reply(id, JSON.stringify(obj)), 0);
                if (cmd === 'appInfo') return reply({{ versionName: '0.6.2', versionCode: 14 }});
                if (cmd === 'getPrefs') return reply(window.__prefs);
                if (cmd === 'setPrefs') {{ window.__prefs = p; return reply({{ ok: true }}); }}
                if (cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'clearPicked') return reply({{ ok: true }});
                if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, stopReason: '' }});
                if (cmd === 'devices') return reply({{ devices: [{{ host: 'cf:dev1.test', name: '测试机', ip: 'dev1.test', mode: 'tunnel' }}] }});
                if (cmd === 'getPendingOps') return reply({{ items: window.__pendingOps.slice() }});
                if (cmd === 'clearPendingOp') {{
                  window.__pendingOps = window.__pendingOps.filter(x => !(x.host === p.host && x.clientRequestId === p.clientRequestId));
                  return reply({{ ok: true }});
                }}
                if (cmd === 'quota') return reply({{ source: 'agentctl-cached', pools: [] }});
                if (cmd === 'list') {{
                  const wantIds = Array.isArray(p.ids) ? new Set(p.ids) : null;
                  const q = (p.q || '').toLowerCase();
                  let filtered = window.__rows.filter(r => {{
                    if (wantIds) return wantIds.has(r.id);
                    if (q) return r.title.toLowerCase().includes(q);
                    return true;
                  }});
                  const lim = p.limit || 80;
                  const out = filtered.slice(0, lim);
                  return reply({{
                    version: '0.6.2', apiVersion: 2, pairId: 'pair-1', control: true, approve: true, upload: true,
                    compose: true, streaming: true, capabilities: ['Codex'],
                    harnesses: [{{ id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: {{ approvals: 'verified', userInput: 'verified', images: 'verified', files: 'verified', abort: 'verified' }} }}],
                    rows: out, remaining: Math.max(0, filtered.length - out.length), before: null
                  }});
                }}
                if (cmd === 'options') {{
                  if (p.part === 'projects') return reply({{ projects: [{{ id: 'p1', name: 'ws' }}] }});
                  return reply({{ models: [{{ id: 'gpt-5', name: 'GPT-5', levels: [] }}] }});
                }}
                if (cmd === 'tasksSnapshot') {{
                  if (window.__snapOffline) return reply({{ error: 'offline' }});
                  return reply({{
                    generation: 'gen-1', pairId: 'pair-1', cursor: 5,
                    tasks: [{{ taskId: 'tk-n2', threadId: 's-001', kind: 'Codex', title: 'N2测试任务', status: 'running', statusVersion: 1, updatedAt: {NOW} }}],
                    interactions: [{{ interactionId: 'int-legacy', taskId: 'tk-n2', threadId: 's-001', kind: 'Codex', type: 'approval_command', title: '旧摘要', status: 'pending', version: 1, expiresAt: Date.now() + 60000, summary: {{ command: 'echo legacy' }} }}],
                    externalBusy: [], permissions: {{ control: true, approve: true, upload: true }}
                  }});
                }}
                if (cmd === 'taskStream') {{
                  window.__taskStreamCount++;
                  window.__lastTaskStreamId = id;
                  return;
                }}
                if (cmd === 'stopStream') return;
                if (cmd === 'create') {{
                  return reply({{ error: 'uncertain' }});
                }}
                if (cmd === 'send') {{
                  return reply({{ ok: true, runId: 'run-followup-2' }});
                }}
                if (cmd === 'stream') {{
                  setTimeout(() => window.streamDone(id, 'end'), 20);
                  return;
                }}
                if (cmd === 'history') {{
                  return reply({{ kind: 'Codex', title: '已找回的新会话', revision: 'rev-1', control: true, approve: true, upload: true, direct: true, busy: false, workspace: 'ws', messages: [{{ role: 'user', text: '第一句' }}, {{ role: 'assistant', text: '已答复' }}] }});
                }}
                if (cmd === 'tasksLookup') {{
                  if (window.__lookupMode === 'succeeded_with_thread') {{
                    return reply({{
                      found: true, inFlight: false, generation: 'gen-1',
                      task: {{ taskId: 'tk-new-1', threadId: 'thread-new-1', kind: 'Codex', title: '已找回的新会话', workspace: 'ws', status: 'succeeded', statusVersion: 3, updatedAt: Date.now() }},
                      row: {{ id: 'thread-new-1', kind: 'Codex', title: '已找回的新会话', workspace: 'ws', direct: true, time: Date.now() }}
                    }});
                  }}
                  if (window.__lookupMode === 'verify_no_thread') {{
                    return reply({{
                      found: true, inFlight: false, generation: 'gen-1',
                      task: {{ taskId: 'tk-new-nothread', threadId: '', kind: 'Codex', title: '无编号新建', workspace: 'ws', status: 'verify', statusVersion: 2, updatedAt: Date.now() }},
                      row: null
                    }});
                  }}
                  if (window.__lookupMode === 'not_found') {{
                    return reply({{ found: false, inFlight: false, task: null, generation: 'gen-1' }});
                  }}
                  if (window.__lookupMode === 'stale_running') {{
                    return reply({{
                      found: true, inFlight: false, generation: 'gen-1',
                      task: {{ taskId: 'tk-n2', threadId: 's-001', kind: 'Codex', title: 'N2测试任务', status: 'running', statusVersion: 1, updatedAt: {NOW} }}
                    }});
                  }}
                }}
                return reply({{ ok: true }});
              }}
            }};
            """
        )

        page.goto(HTML)
        page.wait_for_selector("#threads .threadCard")

        # 1. Repro 6 (A4): Search local alias "ALPHAKEY" matching 201 items -> first batches fetch 200, "more" loads #201!
        page.click("#compactSearchBtn")
        page.fill("#search", "ALPHAKEY")
        page.wait_for_timeout(350)
        # Click more until all 201 appear
        for _ in range(5):
            more_btn = page.locator("#threads .moreBtn")
            if more_btn.count() == 0:
                break
            more_btn.click()
            page.wait_for_timeout(200)
        card_count = page.locator("#threads .threadCard").count()
        assert card_count == 201, f"Expected all 201 local-aliased rows, got {card_count}"
        assert page.locator("#threads").inner_text().find("ALPHAKEY-200") >= 0, "Missing 201st aliased session!"
        page.fill("#search", "")
        page.wait_for_timeout(250)

        # 2. Repro 1 (R2): Legacy approval missing allowMobileApprove MUST disable mobile approve button!
        page.click("#tasksBtn")
        page.wait_for_selector("#taskList .taskCard.urgent button.approveBtn")
        page.locator("#taskList .taskCard.urgent button.approveBtn").first.click()
        page.wait_for_selector("#sheetBody .allowOnceBtn")
        assert page.locator("#sheetBody .allowOnceBtn").is_disabled(), "Legacy approval without allowMobileApprove must be disabled"
        page.locator("#sheetVeil").click(position={"x": 10, "y": 10})
        page.wait_for_timeout(100)

        # 3. N2: Stale running lookup MUST NOT overwrite cursor=7 terminal succeeded state!
        page.evaluate("""() => {
            window.onNativeTaskEvent(JSON.stringify({
                host: 'cf:dev1.test',
                event: {
                    type: 'task_finished', cursor: 7, generation: 'gen-1', pairId: 'pair-1',
                    payload: { task: { taskId: 'tk-n2', threadId: 's-001', kind: 'Codex', title: 'N2测试任务', status: 'succeeded', statusVersion: 3, updatedAt: Date.now() } }
                }
            }));
            window.__pendingOps = [{ host: 'cf:dev1.test', clientRequestId: 'cid-stale-n2', op: 'send', kind: 'Codex', threadId: 's-001', at: Date.now() }];
            window.__lookupMode = 'stale_running';
            window.foreground(true);
        }""")
        page.wait_for_timeout(250)
        tasks_text = page.locator("#taskList").inner_text()
        assert "已完成" in tasks_text and "运行中" not in tasks_text, f"N2 regression: stale lookup overwrote terminal status: {tasks_text}"

        # 4. Repro 3 (R3): Recent pending op with lookup found:false MUST NOT be deleted or show "可放心重新发送"!
        page.evaluate("""() => {
            window.__pendingOps = [{ host: 'cf:dev1.test', clientRequestId: 'cid-recent-notfound', op: 'send', kind: 'Codex', threadId: 's-001', at: Date.now() }];
            window.__lookupMode = 'not_found';
            window.__calls = [];
            window.foreground(true);
        }""")
        page.wait_for_timeout(250)
        remaining_ops = page.evaluate("() => window.__pendingOps.length")
        assert remaining_ops == 1, f"Repro 3 regression: found:false prematurely cleared pending op! remaining={remaining_ops}"
        toast_txt = page.locator("#toast").inner_text()
        assert "可放心重新发送" not in toast_txt, f"Repro 3 regression: misleading toast shown: {toast_txt}"
        page.evaluate("() => { window.__pendingOps = []; }")

        # 5. N3: Task stream disconnect -> first reconnect snapshot fails (offline) -> list refresh recovers -> stream MUST reattach!
        page.evaluate("""() => {
            window.__snapOffline = true;
            window.__taskStreamCount = 0;
            const sid = window.__lastTaskStreamId;
            if (sid) window.streamDone(sid, 'offline');
        }""")
        page.wait_for_timeout(3100)
        # Now server comes back online and user triggers reload/list refresh
        page.evaluate("() => { window.__snapOffline = false; }")
        page.click("#inboxBtn")
        page.click("#reload")
        page.wait_for_timeout(300)
        stream_reattached = page.evaluate("() => window.__taskStreamCount")
        assert stream_reattached >= 1, f"N3 regression: taskStream did not reattach after recovery (count={stream_reattached})"

        # 6. Repro 2 (R3): New chat create returns uncertain -> tasksLookup finds succeeded task with threadId ->
        #    MUST bind threadId + call history, and next message MUST call `send`, NEVER second `create`!
        page.evaluate("() => { window.__lookupMode = 'succeeded_with_thread'; window.__calls = []; }")
        page.click("#plus")
        page.wait_for_selector("#newForm:not([hidden])")
        page.fill("#message", "第一句测试新建")
        page.click("#send")
        page.wait_for_timeout(300)
        calls_after_first = page.evaluate("() => window.__calls.map(c => c.cmd)")
        assert "create" in calls_after_first and "tasksLookup" in calls_after_first and "history" in calls_after_first, \
            f"Repro 2: expected create -> tasksLookup -> history, got {calls_after_first}"
        # Now send follow-up message in the same view!
        page.fill("#message", "第二句追问")
        page.click("#send")
        page.wait_for_timeout(300)
        calls_seq = [c for c in page.evaluate("() => window.__calls.map(c => c.cmd)") if c in ("create", "tasksLookup", "history", "send")]
        assert calls_seq.count("create") == 1, f"Repro 2 regression: called create twice! seq={calls_seq}"
        assert "send" in calls_seq, f"Repro 2 regression: follow-up did not call send! seq={calls_seq}"

        # 7. Repro 2b: Recovered create task with missing threadId keeps draft and does NOT silently create again
        page.click("#chat .back")
        page.wait_for_timeout(150)
        page.evaluate("() => { window.__lookupMode = 'verify_no_thread'; window.__calls = []; }")
        page.click("#plus")
        page.wait_for_selector("#newForm:not([hidden])")
        page.fill("#message", "草稿保留验证")
        page.click("#send")
        page.wait_for_timeout(250)
        draft_val = page.input_value("#message")
        assert draft_val == "草稿保留验证", f"Expected draft to be preserved when threadId missing, got {draft_val!r}"

        assert not errors, f"JS page errors: {errors}"
        browser.close()
        print("UI v0.6.2 regression checks PASSED (Repro 1/2/3/6 + N2/N3)")


if __name__ == "__main__":
    run_v062_checks()
