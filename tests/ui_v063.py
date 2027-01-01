from pathlib import Path
from playwright.sync_api import sync_playwright
import json, time

ROOT = Path(__file__).resolve().parent.parent
HTML = (ROOT / "android/assets/index.html").as_uri()
NOW = int(time.time() * 1000)


def run_v063_checks():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

        # Build 101 favorite rows where ONLY #101 (s-100) has local alias containing "RAREKEY",
        # and NONE of the server titles contain "RAREKEY".
        rows_105 = [
            {
                "id": f"s-{i:03d}",
                "kind": "Codex",
                "title": f"普通标题 {i}",
                "time": NOW - i * 1000,
                "direct": True,
                "workspace": "ws",
            }
            for i in range(105)
        ]
        fav_sessions = {
            f"cf:dev1.test|s-{i:03d}": (
                {"favorite": True, "alias": "RAREKEY-末批命中"} if i == 100 else {"favorite": True}
            )
            for i in range(101)
        }

        page.add_init_script(
            f"""
            window.__calls = [];
            window.__pendingOps = [];
            window.__lookupCount = 0;
            window.__lookupPlan = 'delayed_second_hit';
            window.__listOffline = false;
            window.__rows = {json.dumps(rows_105)};
            window.__prefs = {{ theme: 'light', sessions: {json.dumps(fav_sessions)} }};
            window.Hub = {{
              invoke(id, cmd, raw) {{
                const p = raw ? JSON.parse(raw) : {{}};
                window.__calls.push({{ cmd, p }});
                const reply = obj => setTimeout(() => window.reply(id, JSON.stringify(obj)), 0);
                if (cmd === 'appInfo') return reply({{ versionName: '0.6.3', versionCode: 15 }});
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
                  if (window.__listOffline) return reply({{ error: 'offline' }});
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
                    version: '0.6.3', apiVersion: 2, pairId: 'pair-1', control: true, approve: true, upload: true,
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
                  return reply({{
                    generation: 'gen-1', pairId: 'pair-1', cursor: 5,
                    tasks: [], interactions: [], externalBusy: [],
                    permissions: {{ control: true, approve: true, upload: true }}
                  }});
                }}
                if (cmd === 'taskStream' || cmd === 'stopStream') return;
                if (cmd === 'create') {{
                  // Native Main.java stores pendingOp before request fails with uncertain
                  window.__pendingOps.push({{
                    host: p.host, clientRequestId: p.clientRequestId, op: 'create',
                    kind: p.kind, threadId: '', at: Date.now()
                  }});
                  return reply({{ error: 'uncertain' }});
                }}
                if (cmd === 'send') {{
                  return reply({{ ok: true, runId: 'run-followup-after-delay' }});
                }}
                if (cmd === 'stream') {{
                  setTimeout(() => window.streamDone(id, 'end'), 20);
                  return;
                }}
                if (cmd === 'history') {{
                  return reply({{ kind: 'Codex', title: '延迟找回的原会话', revision: 'rev-1', control: true, approve: true, upload: true, direct: true, busy: false, workspace: 'ws', messages: [{{ role: 'user', text: '延迟测试第一句' }}, {{ role: 'assistant', text: '原会话已完成' }}] }});
                }}
                if (cmd === 'tasksLookup') {{
                  window.__lookupCount++;
                  if (window.__lookupPlan === 'delayed_second_hit') {{
                    if (window.__lookupCount === 1) return reply({{ found: false, inFlight: false, task: null, generation: 'gen-1' }});
                    return reply({{
                      found: true, inFlight: false, generation: 'gen-1',
                      task: {{ taskId: 'tk-delayed-1', threadId: 'thread-delayed-1', kind: 'Codex', title: '延迟找回的原会话', workspace: 'ws', status: 'succeeded', statusVersion: 3, updatedAt: Date.now() }},
                      row: {{ id: 'thread-delayed-1', kind: 'Codex', title: '延迟找回的原会话', workspace: 'ws', direct: true, time: Date.now() }}
                    }});
                  }}
                  if (window.__lookupPlan === 'always_not_found') {{
                    return reply({{ found: false, inFlight: false, task: null, generation: 'gen-1' }});
                  }}
                  if (window.__lookupPlan === 'hit_after_reconnect') {{
                    return reply({{
                      found: true, inFlight: false, generation: 'gen-1',
                      task: {{ taskId: 'tk-reconn-1', threadId: 's-002', kind: 'Codex', title: '重连找回', workspace: 'ws', status: 'succeeded', statusVersion: 2, updatedAt: Date.now() }}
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

        # 1. F4: Switch to Favorites ("仅看收藏") and search "RAREKEY" where ONLY item #101 matches!
        page.click('#compactExpandBtn')
        page.click("#viewFilterBtn")
        page.locator("#sheetBody .sheetOption", has_text="仅看收藏").click()
        page.wait_for_timeout(200)
        page.fill("#search", "RAREKEY")
        page.wait_for_timeout(300)
        cards_txt = page.locator("#threads").inner_text()
        assert "RAREKEY-末批命中" in cards_txt, f"F4 regression: 101st favorite alias missed on search! got: {cards_txt}"

        # Also check F4 non-negative remaining math: when 101 favorites exist without search, #101 triggers moreBtn!
        page.fill("#search", "")
        page.wait_for_timeout(300)
        assert page.locator("#threads .moreBtn").count() == 1, "F4 regression: moreBtn disappeared despite unfetched 101st favorite!"
        page.click("#viewFilterBtn")
        page.locator("#sheetBody .sheetOption", has_text="全部会话").click()
        page.wait_for_timeout(200)

        # 2. F1 (Scenario A): New chat -> uncertain -> 1st lookup found:false -> delayed timer (~4s) hits succeeded task ->
        #    MUST bind original threadId, call history ONCE, and next message MUST call `send` (total create === 1)!
        page.evaluate("() => { window.__calls = []; window.__lookupCount = 0; window.__lookupPlan = 'delayed_second_hit'; window.__pendingOps = []; }")
        page.click("#plus")
        page.wait_for_selector("#newForm:not([hidden])")
        page.fill("#message", "延迟测试第一句")
        page.click("#send")
        page.wait_for_timeout(300)
        assert page.evaluate("() => window.__lookupCount") == 1
        # Wait for the real 4s delayed reconcile timer to fire and bind the original session!
        page.wait_for_function("() => window.__calls.some(c => c.cmd === 'history')", timeout=7000)
        page.wait_for_timeout(200)
        # Send follow-up in the same chat view
        page.fill("#message", "延迟后的第二句")
        page.click("#send")
        page.wait_for_timeout(300)
        seq = [c["cmd"] for c in page.evaluate("() => window.__calls") if c["cmd"] in ("create", "tasksLookup", "history", "send")]
        assert seq.count("create") == 1, f"F1 regression: called create more than once after delayed reconcile! seq={seq}"
        assert seq.count("history") >= 1 and "send" in seq, f"F1 regression: did not bind and send! seq={seq}"

        # 3. F1 (Scenario B): User edits draft while waiting for delayed reconcile -> draft MUST be preserved & "回到原会话" shown!
        page.click("#chat .back")
        page.wait_for_timeout(150)
        page.evaluate("() => { window.__calls = []; window.__lookupCount = 0; window.__lookupPlan = 'delayed_second_hit'; window.__pendingOps = []; }")
        page.click("#plus")
        page.wait_for_selector("#newForm:not([hidden])")
        page.fill("#message", "原草稿内容")
        page.click("#send")
        page.wait_for_timeout(300)
        # User modifies draft before delayed lookup returns
        page.fill("#message", "用户改写的新草稿")
        page.wait_for_function("() => !document.getElementById('syncWarn').hidden", timeout=7000)
        assert page.input_value("#message") == "用户改写的新草稿", "F1b: edited draft must be preserved!"
        assert "回到原会话" in page.locator("#syncWarnClose").inner_text()
        page.click("#syncWarnClose")
        page.wait_for_timeout(200)
        assert "延迟找回的原会话" in page.locator("#title").inner_text()
        assert page.input_value("#message") == "用户改写的新草稿", "F1b: edited draft must survive jump back!"
        page.fill("#message", "")
        page.click("#chat .back")
        page.wait_for_timeout(150)

        # 4. F2: 6 consecutive not_found lookups within 90s deadline MUST NOT clear pending op (no 5-try 20s cutoff);
        #    past 90s deadline MUST surface as visible local verify card instead of silently deleting!
        page.evaluate("""() => {
            window.__calls = [];
            window.__lookupPlan = 'always_not_found';
            window.__pendingOps = [{ host: 'cf:dev1.test', clientRequestId: 'cid-f2-within90', op: 'send', kind: 'Codex', threadId: 's-001', at: Date.now() - 25000 }];
        }""")
        for _ in range(6):
            page.evaluate("() => window.foreground(true)")
            page.wait_for_timeout(120)
        assert page.evaluate("() => window.__pendingOps.length") == 1, "F2 regression: cleared pendingOp after 6 tries even though <90s!"

        # Past 90s deadline -> transitions to visible local verify card in Tasks tab (pendingOp retained for user action!)
        page.evaluate("""() => {
            window.__pendingOps = [{ host: 'cf:dev1.test', clientRequestId: 'cid-f2-expired90', op: 'create', kind: 'Codex', threadId: '', at: Date.now() - 95000 }];
            window.foreground(true);
        }""")
        page.wait_for_timeout(250)
        assert page.evaluate("() => window.__pendingOps.length") == 1, "F2 regression: silently deleted pendingOp past 90s instead of promoting to verify!"
        page.click("#tasksBtn")
        page.wait_for_selector("#taskList .verifyCard")
        assert "未确认的新建会话请求" in page.locator("#taskList").inner_text()

        # 5. F2: Offline device coming back online via refresh MUST trigger reconcilePendingOps automatically!
        page.evaluate("""() => {
            window.__listOffline = true;
            window.__pendingOps = [{ host: 'cf:dev1.test', clientRequestId: 'cid-f2-reconn', op: 'send', kind: 'Codex', threadId: 's-002', at: Date.now() - 10000 }];
        }""")
        page.click("#inboxBtn")
        page.click("#reload")
        page.wait_for_timeout(200)
        page.evaluate("""() => {
            window.__listOffline = false;
            window.__lookupPlan = 'hit_after_reconnect';
        }""")
        page.click("#reload")
        page.wait_for_timeout(300)
        assert page.evaluate("() => window.__pendingOps.length") == 0, "F2 regression: coming back online did not reconcile pendingOp!"

        assert not errors, f"JS page errors: {errors}"
        browser.close()
        print("UI v0.6.3 regression checks PASSED (F1a/F1b/F2-90s-verify-reconnect/F4-101st-favorite)")


if __name__ == "__main__":
    run_v063_checks()
