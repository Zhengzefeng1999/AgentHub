from pathlib import Path
from playwright.sync_api import sync_playwright
import time

ROOT = Path(__file__).resolve().parent.parent
HTML = (ROOT / "android/assets/index.html").as_uri()
NOW = int(time.time() * 1000)


def run_v068_checks():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

        page.add_init_script(
            f"""
            window.__calls = [];
            window.__scenario = '50v_1p';
            window.__streamIdForDev1 = 0;
            window.__page2DelayMs = 150;
            window.__restartDone = false;
            window.__page2FailOnce = false;
            window.Hub = {{
              invoke(id, cmd, raw) {{
                const p = raw ? JSON.parse(raw) : {{}};
                window.__calls.push({{ cmd, p, t: Date.now() }});
                const reply = (obj, delayMs = 0) => setTimeout(() => window.reply(id, JSON.stringify(obj)), delayMs);
                if (cmd === 'appInfo') return reply({{ versionName: '0.6.8', versionCode: 20 }});
                if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}} }});
                if (cmd === 'setPrefs' || cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'clearPendingOp') return reply({{ ok: true }});
                if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
                if (cmd === 'getPendingOps') return reply({{ items: [] }});
                if (cmd === 'quota') return reply({{ source: 'agentctl-cached', pools: [] }});
                if (cmd === 'devices') return reply({{
                  devices: [
                    {{ host: 'cf:dev1.test', name: '新服务端', ip: 'dev1.test', mode: 'tunnel' }},
                    {{ host: 'cf:dev2.test', name: '旧服务端067', ip: 'dev2.test', mode: 'tunnel' }}
                  ]
                }});
                if (cmd === 'list') {{
                  return reply({{
                    version: p.host === 'cf:dev1.test' ? '0.6.8' : '0.6.7',
                    apiVersion: 2,
                    pairId: p.host === 'cf:dev1.test' ? 'pair-1' : 'pair-2',
                    control: true, approve: true, upload: true, compose: true, streaming: true,
                    capabilities: ['Pi'],
                    harnesses: [{{ id: 'Pi', name: 'Pi', short: 'Pi', color: '#047857', bg: '#ECFDF5', supportsModels: true, supportsEffort: true, features: {{ approvals: 'verified', userInput: 'verified', images: 'unverified', files: 'unsupported', abort: 'verified' }} }}],
                    rows: [{{ id: p.host + '-r1', kind: 'Pi', title: '测试会话', time: {NOW}, direct: true, workspace: 'ws' }}],
                    remaining: 0, before: null
                  }});
                }}
                if (cmd === 'taskStream') {{
                  if (p.host === 'cf:dev1.test') window.__streamIdForDev1 = id;
                  return;
                }}
                if (cmd === 'stopStream') return;
                if (cmd === 'tasksSnapshot') {{
                  const now = Date.now();
                  // Legacy 0.6.7 server without interactionMeta (mixed-version compatibility)
                  if (p.host === 'cf:dev2.test') {{
                    return reply({{
                      generation: 'gen-legacy-2', pairId: 'pair-2', cursor: 5, tasks: [],
                      interactions: [{{
                        interactionId: 'legacy-p1', pairId: 'pair-2', taskId: 'tk-l1', threadId: 'cf:dev2.test-r1',
                        kind: 'Pi', type: 'user_input', title: '旧版电脑待办',
                        summary: {{ questions: [{{ id: 'pi_ui', question: '旧版正常可见' }}] }},
                        status: 'pending', version: 1, createdAt: now - 1000, expiresAt: now + 60000
                      }}],
                      externalBusy: [], permissions: {{ control: true, approve: true, upload: true }}
                    }});
                  }}

                  // Scenario 1: 50 old verify + 1 new pending
                  if (window.__scenario === '50v_1p') {{
                    const ver50 = Array.from({{ length: 50 }}, (_, i) => ({{
                      interactionId: 'ver-' + i, pairId: 'pair-1', taskId: 'tk-v', threadId: 'cf:dev1.test-r1',
                      kind: 'Pi', type: 'user_input', title: '历史核实-' + i,
                      summary: {{ questions: [{{ id: 'pi_ui', question: '旧' }}] }},
                      status: 'verify', version: 2, createdAt: now - 500000 + i * 10, resolvedAt: now - 10000 + i, expiresAt: now - 1000,
                      resolution: {{ action: 'answer', delivery: 'failed', reason: 'http_503' }}
                    }}));
                    const pFresh = [{{
                      interactionId: 'fresh-p1', pairId: 'pair-1', taskId: 'tk-p', threadId: 'cf:dev1.test-r1',
                      kind: 'Pi', type: 'user_input', title: '最新关键提问',
                      summary: {{ questions: [{{ id: 'pi_ui', question: '不被50条旧核实挤掉' }}] }},
                      status: 'pending', version: 1, createdAt: now, expiresAt: now + 60000
                    }}];
                    return reply({{
                      generation: 'gen-s1', pairId: 'pair-1', cursor: 100, tasks: [],
                      interactions: [...pFresh, ...ver50.slice(0, 49)],
                      pendingInteractions: pFresh,
                      verifyInteractions: ver50,
                      interactionMeta: {{
                        snapshotCursor: 100, pendingTotal: 1, verifyTotal: 50,
                        pendingReturned: 1, verifyReturned: 50,
                        pendingHasMore: false, verifyHasMore: false,
                        pendingNextCursor: null, verifyNextCursor: null,
                        pendingComplete: true, verifyComplete: true, complete: true
                      }},
                      externalBusy: [], permissions: {{ control: true, approve: true, upload: true }}
                    }});
                  }}

                  // Scenario 2: 101 pending interactions + concurrent resolution of #60 during paging!
                  if (window.__scenario === '101p_delta') {{
                    const mkP = i => ({{
                      interactionId: 'p101-' + i, pairId: 'pair-1', taskId: 'tk-101', threadId: 'cf:dev1.test-r1',
                      kind: 'Pi', type: 'user_input', title: '批量提问-' + i,
                      summary: {{ questions: [{{ id: 'pi_ui', question: 'Q' + i }}] }},
                      status: 'pending', version: 1, createdAt: now - 10000 + i, expiresAt: now + 60000 + i * 100
                    }});
                    if (!p.interactionBucket) {{
                      const p1 = Array.from({{ length: 50 }}, (_, i) => mkP(i));
                      return reply({{
                        generation: 'gen-101', pairId: 'pair-1', cursor: 200, tasks: [],
                        interactions: p1, pendingInteractions: p1, verifyInteractions: [],
                        interactionMeta: {{
                          snapshotCursor: 200, pendingTotal: 101, verifyTotal: 0,
                          pendingReturned: 50, verifyReturned: 0,
                          pendingHasMore: true, verifyHasMore: false,
                          pendingNextCursor: 'cur-p2', verifyNextCursor: null,
                          pendingComplete: false, verifyComplete: true, complete: false
                        }},
                        externalBusy: [], permissions: {{ control: true, approve: true, upload: true }}
                      }});
                    }}
                    if (p.interactionBucket === 'pending' && p.interactionCursor === 'cur-p2') {{
                      // While page 2 is in flight, push a live stream delta resolving p101-60 to answered (v2)!
                      setTimeout(() => {{
                        if (window.__streamIdForDev1) {{
                          window.streamData(window.__streamIdForDev1, JSON.stringify({{
                            cursor: 205, generation: 'gen-101', pairId: 'pair-1', taskId: 'tk-101',
                            type: 'interaction_resolved', replay: false,
                            payload: {{ interaction: {{ interactionId: 'p101-60', status: 'answered', version: 2, createdAt: now - 10000 + 60, expiresAt: now + 66000 }} }}
                          }}));
                        }}
                      }}, 40);
                      // Page 2 intentionally still contains stale p101-60 (v1 pending) to prove it is NOT resurrected!
                      const p2 = Array.from({{ length: 50 }}, (_, i) => mkP(50 + i));
                      return reply({{
                        snapshotExpired: false, generation: 'gen-101', snapshotCursor: 200, cursor: 205,
                        bucket: 'pending', items: p2, hasMore: true, nextCursor: 'cur-p3', total: 101
                      }}, window.__page2DelayMs);
                    }}
                    if (p.interactionBucket === 'pending' && p.interactionCursor === 'cur-p3') {{
                      return reply({{
                        snapshotExpired: false, generation: 'gen-101', snapshotCursor: 200, cursor: 205,
                        bucket: 'pending', items: [mkP(100)], hasMore: false, nextCursor: null, total: 101
                      }}, 30);
                    }}
                  }}

                  // Scenario 3: Page 2 returns snapshotExpired (service restart) -> auto re-fetch new generation!
                  if (window.__scenario === 'restart_expire') {{
                    if (!p.interactionBucket) {{
                      if (!window.__restartDone) {{
                        const p1 = [{{ interactionId: 'old-g-1', pairId: 'pair-1', taskId: 'tk-r', kind: 'Pi', type: 'user_input', title: '重启前待办', summary: {{}}, status: 'pending', version: 1, createdAt: now, expiresAt: now + 60000 }}];
                        return reply({{
                          generation: 'gen-old', pairId: 'pair-1', cursor: 300, tasks: [],
                          interactions: p1, pendingInteractions: p1, verifyInteractions: [],
                          interactionMeta: {{ snapshotCursor: 300, pendingTotal: 2, verifyTotal: 0, pendingReturned: 1, verifyReturned: 0, pendingHasMore: true, verifyHasMore: false, pendingNextCursor: 'cur-exp', verifyNextCursor: null, pendingComplete: false, verifyComplete: true, complete: false }},
                          externalBusy: [], permissions: {{ control: true, approve: true, upload: true }}
                        }});
                      }}
                      const pNew = [{{ interactionId: 'new-g-1', pairId: 'pair-1', taskId: 'tk-r2', kind: 'Pi', type: 'user_input', title: '重启后新代次待办', summary: {{}}, status: 'pending', version: 1, createdAt: now, expiresAt: now + 60000 }}];
                      return reply({{
                        generation: 'gen-new', pairId: 'pair-1', cursor: 10, tasks: [],
                        interactions: pNew, pendingInteractions: pNew, verifyInteractions: [],
                        interactionMeta: {{ snapshotCursor: 10, pendingTotal: 1, verifyTotal: 0, pendingReturned: 1, verifyReturned: 0, pendingHasMore: false, verifyHasMore: false, pendingNextCursor: null, verifyNextCursor: null, pendingComplete: true, verifyComplete: true, complete: true }},
                        externalBusy: [], permissions: {{ control: true, approve: true, upload: true }}
                      }});
                    }}
                    window.__restartDone = true;
                    return reply({{ snapshotExpired: true, reason: 'generation_changed', generation: 'gen-new', cursor: 10, bucket: 'pending', items: [] }}, 30);
                  }}

                  // Scenario 4: Page 2 offline drop preserves page-1 pending items and shows partial warning, then recovers!
                  if (window.__scenario === 'page2_offline') {{
                    const p1 = [{{ interactionId: 'keep-p1', pairId: 'pair-1', taskId: 'tk-o', kind: 'Pi', type: 'user_input', title: '首页已拿到的待办', summary: {{}}, status: 'pending', version: 1, createdAt: now, expiresAt: now + 60000 }}];
                    const p2 = [{{ interactionId: 'keep-p2', pairId: 'pair-1', taskId: 'tk-o', kind: 'Pi', type: 'user_input', title: '补齐后的第二页待办', summary: {{}}, status: 'pending', version: 1, createdAt: now + 10, expiresAt: now + 70000 }}];
                    if (!p.interactionBucket) {{
                      return reply({{
                        generation: 'gen-off', pairId: 'pair-1', cursor: 400, tasks: [],
                        interactions: p1, pendingInteractions: p1, verifyInteractions: [],
                        interactionMeta: {{ snapshotCursor: 400, pendingTotal: 2, verifyTotal: 0, pendingReturned: 1, verifyReturned: 0, pendingHasMore: true, verifyHasMore: false, pendingNextCursor: 'cur-off2', verifyNextCursor: null, pendingComplete: false, verifyComplete: true, complete: false }},
                        externalBusy: [], permissions: {{ control: true, approve: true, upload: true }}
                      }});
                    }}
                    if (window.__page2FailOnce) {{
                      window.__page2FailOnce = false;
                      return reply({{ error: 'offline' }}, 30);
                    }}
                    return reply({{ snapshotExpired: false, generation: 'gen-off', snapshotCursor: 400, cursor: 400, bucket: 'pending', items: p2, hasMore: false, nextCursor: null, total: 2 }}, 30);
                  }}
                }}
                return reply({{ ok: true }});
              }}
            }};
            """
        )

        page.goto(HTML)
        page.wait_for_selector("#threads .threadCard")
        page.click("#tasksBtn")
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('最新关键提问')", timeout=4000)

        # 1. Verify 50 old verify + 1 new pending + mixed legacy 0.6.7 server both visible!
        txt1 = page.locator("#taskList").inner_text()
        assert "最新关键提问" in txt1, "UI-1: fresh pending prompt must be visible above 50 old verify rows"
        assert "旧版电脑待办" in txt1, "UI-5: legacy 0.6.7 device without interactionMeta must still render cleanly"
        assert "历史核实-0" in txt1, "UI-1: verify items should also be preserved in verify section"

        # 2. 101 pending interactions + concurrent resolution of p101-60 during paging ->
        #    final count for dev1 MUST be 100 (plus 1 on legacy dev2 = 101 total) and p101-60 MUST NOT resurrect!
        page.evaluate("""() => {
            window.__calls = [];
            window.__scenario = '101p_delta';
            window.foreground(true);
        }""")
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('批量提问-100')", timeout=5000)
        page.wait_for_timeout(150)
        txt2 = page.locator("#taskList").inner_text()
        assert "批量提问-0" in txt2 and "批量提问-100" in txt2, "UI-2: page 1 and page 3 items must both be rendered"
        assert "批量提问-60" not in txt2, "UI-2 regression: p101-60 answered during paging MUST NOT be resurrected by stale page 2!"
        # Verify zero duplicate card titles
        urgent_titles = page.locator("#taskList .taskCard.urgent .taskTitle").all_inner_texts()
        assert len(urgent_titles) == len(set(urgent_titles)), f"UI-2: duplicate pending cards detected: {len(urgent_titles)} vs {len(set(urgent_titles))}"
        assert len(urgent_titles) == 101, f"UI-2: expected 100 on dev1 + 1 on dev2 = 101 urgent cards, got {len(urgent_titles)}"

        # 3. Service restart (snapshotExpired on page 2) -> auto re-fetches new generation without sending any message!
        page.evaluate("""() => {
            window.__calls = [];
            window.__restartDone = false;
            window.__scenario = 'restart_expire';
            window.foreground(true);
        }""")
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('重启后新代次待办')", timeout=4000)
        calls3 = page.evaluate("() => window.__calls.map(c => c.cmd)")
        assert "send" not in calls3 and "create" not in calls3, "UI-3: snapshotExpired recovery MUST NOT trigger send/create"

        # 4. Page 2 network failure keeps page-1 pending items visible, shows partial warning, and recovers on retry!
        page.evaluate("""() => {
            window.__page2FailOnce = true;
            window.__scenario = 'page2_offline';
            window.foreground(true);
        }""")
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('待办分页未拉齐')", timeout=4000)
        txt4 = page.locator("#taskList").inner_text()
        assert "首页已拿到的待办" in txt4, "UI-4: page-2 network drop MUST NOT wipe already-loaded page-1 pending prompts"
        page.locator("#taskList button", has_text="立即补齐").click()
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('补齐后的第二页待办')", timeout=4000)
        assert "待办分页未拉齐" not in page.locator("#taskList").inner_text(), "UI-4: warning should clear after paging completes"

        assert not errors, f"JS page errors: {errors}"
        browser.close()
        print("UI v0.6.8 M0 regression checks PASSED (50v+1p / 101p+delta / restart-expire / page2-offline / legacy-067)")


if __name__ == "__main__":
    run_v068_checks()
