from pathlib import Path
from playwright.sync_api import sync_playwright
import time

ROOT = Path(__file__).resolve().parent.parent
HTML = (ROOT / "android/assets/index.html").as_uri()
NOW = int(time.time() * 1000)


def run_v072_checks():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

        page.add_init_script(
            f"""
            window.__historyCalls = [];
            window.__createCalls = [];
            window.__collabWatchCalls = [];
            window.__collabListCalls = [];

            const ALL_GPU_COLLABS = [];
            // Item 1: Originated on Laptop, reported ONLY by GPU-box (F05 verified origin jump)
            ALL_GPU_COLLABS.push({{
              collabId: 'col-cross-ok', nodeKey: '笔记本|col-cross-ok', ref: 'ref-cross-ok',
              title: '跨机任务：笔记本发起 GPU 执行', kind: 'review',
              originDevice: '笔记本', executorDevice: 'GPU-box',
              threadId: 'lap-th-1', threadKind: 'Codex', project: 'AgentHub',
              executionStatus: 'running', fileStatus: 'not_collected', acceptanceStatus: 'unassessed',
              authorizedArtifactCount: 0, updatedAt: {NOW}, anomalies: []
            }});
            // Item 2: Originated on Laptop, reported ONLY by GPU-box, unknown threadId (F05 unverified -> MUST NOT call GPU /history!)
            ALL_GPU_COLLABS.push({{
              collabId: 'col-cross-unver', nodeKey: '笔记本|col-cross-unver', ref: 'ref-cross-unver',
              title: '仅执行端上报未核对线程', kind: 'review',
              originDevice: '笔记本', executorDevice: 'GPU-box',
              threadId: 'ghost-th-99', threadKind: 'Codex', project: 'AgentHub',
              executionStatus: 'returned', fileStatus: 'verified', acceptanceStatus: 'unassessed',
              authorizedArtifactCount: 0, updatedAt: {NOW} - 100, anomalies: []
            }});
            // Item 3..5: Deep 3-level tree (F07: root -> child -> grandchild)
            ALL_GPU_COLLABS.push({{
              collabId: 'col-root', nodeKey: 'gpu-box|col-root', ref: 'ref-root',
              title: '三级主协作任务', kind: 'review',
              originDevice: 'GPU-box', executorDevice: 'GPU-box',
              executionStatus: 'returned', fileStatus: 'verified', acceptanceStatus: 'unassessed',
              authorizedArtifactCount: 0, updatedAt: {NOW} - 200, anomalies: []
            }});
            ALL_GPU_COLLABS.push({{
              collabId: 'col-child', nodeKey: 'gpu-box|col-child', ref: 'ref-child',
              parentId: 'col-root', resolvedParentId: 'col-root', resolvedParentKey: 'gpu-box|col-root',
              step: '二级复核步骤', title: '二级复核步骤', kind: 'review',
              originDevice: 'GPU-box', executorDevice: 'GPU-box',
              executionStatus: 'returned', fileStatus: 'verified', acceptanceStatus: 'unassessed',
              authorizedArtifactCount: 1, updatedAt: {NOW} - 250, anomalies: []
            }});
            ALL_GPU_COLLABS.push({{
              collabId: 'col-grand', nodeKey: 'gpu-box|col-grand', ref: 'ref-grand',
              parentId: 'col-child', resolvedParentId: 'col-child', resolvedParentKey: 'gpu-box|col-child',
              step: '三级终检步骤', title: '三级终检步骤', kind: 'review',
              originDevice: 'GPU-box', executorDevice: 'GPU-box',
              executionStatus: 'returned', fileStatus: 'verified', acceptanceStatus: 'unassessed',
              authorizedArtifactCount: 1, updatedAt: {NOW} - 260, anomalies: []
            }});
            // Fill up to 65 items total for F10 pagination ("加载更多协作任务")
            for (let i = 6; i <= 65; i++) {{
              ALL_GPU_COLLABS.push({{
                collabId: 'col-extra-' + i, nodeKey: 'gpu-box|col-extra-' + i, ref: 'ref-extra-' + i,
                title: '分页协作项 #' + i, kind: 'review',
                originDevice: 'GPU-box', executorDevice: 'GPU-box',
                executionStatus: 'returned', fileStatus: 'verified', acceptanceStatus: 'unassessed',
                authorizedArtifactCount: 0, updatedAt: {NOW} - 1000 - i * 10, anomalies: []
              }});
            }}

            window.Hub = {{
              invoke(id, cmd, raw) {{
                const p = raw ? JSON.parse(raw) : {{}};
                const reply = (obj, delayMs = 0) => setTimeout(() => window.reply(id, JSON.stringify(obj)), delayMs);
                if (cmd === 'appInfo') return reply({{ versionName: '0.7.2', versionCode: 23 }});
                if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}}, watchedCollabs: {{}} }});
                if (cmd === 'setPrefs' || cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'copy' || cmd === 'syncWatchedCollabs') return reply({{ ok: true }});
                if (cmd === 'setCollabWatch') {{
                  window.__collabWatchCalls.push(p);
                  return reply({{ ok: true, watchedCount: p.watched ? 1 : 0 }});
                }}
                if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
                if (cmd === 'getPendingOps') return reply({{ items: [] }});
                if (cmd === 'quota') return reply({{ source: 'agentctl-cached', pools: [] }});
                if (cmd === 'devices') return reply({{
                  devices: [
                    {{ host: 'cf:laptop.test', name: '笔记本', ip: 'laptop.test', mode: 'tunnel' }},
                    {{ host: 'cf:gpu.test', name: 'GPU-box', ip: 'gpu.test', mode: 'tunnel' }}
                  ]
                }});
                if (cmd === 'list') {{
                  const isLap = p.host === 'cf:laptop.test';
                  return reply({{
                    version: '0.7.2', apiVersion: 2, pairId: isLap ? 'pair-lap' : 'pair-gpu',
                    control: true, approve: true, upload: true, collab: true, artifacts: true, compose: true, streaming: true,
                    features: {{ tasks: true, interactions: true, uploads: true, snapshotPaging: true, collab: true, artifacts: true, diagnostics: true }},
                    capabilities: ['Codex'],
                    harnesses: [{{ id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: {{ abort: 'verified' }} }}],
                    rows: isLap
                      ? [{{ id: 'lap-th-1', kind: 'Codex', title: '笔记本真原会话', time: {NOW}, direct: true, workspace: 'AgentHub' }}]
                      : [],
                    remaining: 0, before: null
                  }});
                }}
                if (cmd === 'history') {{
                  window.__historyCalls.push({{ host: p.host, id: p.id }});
                  return reply({{
                    kind: 'Codex', title: '笔记本真原会话', revision: 'rev-1',
                    control: true, approve: true, upload: true, direct: true, busy: false,
                    workspace: 'AgentHub', messages: [{{ role: 'user', text: '来自笔记本的原对话' }}]
                  }});
                }}
                if (cmd === 'create') {{
                  window.__createCalls.push(p);
                  return reply({{ ok: true }});
                }}
                if (cmd === 'options') return reply({{ models: [], projects: [{{ id: 'p1', name: 'AgentHub' }}] }});
                if (cmd === 'tasksSnapshot') {{
                  return reply({{
                    generation: 'gen-' + p.host, pairId: p.host === 'cf:laptop.test' ? 'pair-lap' : 'pair-gpu',
                    cursor: 1, tasks: [], pendingInteractions: [], verifyInteractions: [],
                    interactionMeta: {{ pendingHasMore: false, verifyHasMore: false, complete: true }},
                    externalBusy: [], permissions: {{ control: true, approve: true, upload: true, collab: true, artifacts: true }}
                  }});
                }}
                if (cmd === 'collabList') {{
                  window.__collabListCalls.push(p);
                  if (p.host === 'cf:laptop.test') {{
                    return reply({{ state: 'empty', source: 'synthetic', complete: true, total: 0, offset: 0, hasMore: false, artifactsAllowed: true, fetchedAt: {NOW}, items: [] }});
                  }}
                  const off = p.offset || 0;
                  const lim = p.limit || 50;
                  const slice = ALL_GPU_COLLABS.slice(off, off + lim);
                  return reply({{
                    state: 'ok', source: 'synthetic', complete: off + slice.length >= ALL_GPU_COLLABS.length,
                    total: ALL_GPU_COLLABS.length, offset: off, limit: lim,
                    hasMore: off + slice.length < ALL_GPU_COLLABS.length,
                    artifactsAllowed: true, fetchedAt: {NOW}, items: slice
                  }});
                }}
                if (cmd === 'collabDetail') {{
                  const hit = ALL_GPU_COLLABS.find(x => x.ref === p.ref || x.collabId === p.collabId);
                  if (!hit) return reply({{ error: 'missing' }});
                  const kids = ALL_GPU_COLLABS.filter(x => x.resolvedParentKey === hit.nodeKey).map(c => ({{
                    ...c, childCount: ALL_GPU_COLLABS.filter(g => g.resolvedParentKey === c.nodeKey).length
                  }}));
                  const parent = hit.resolvedParentKey ? ALL_GPU_COLLABS.find(x => x.nodeKey === hit.resolvedParentKey) : null;
                  const arts = hit.collabId === 'col-child'
                    ? [{{ artifactId: 'bbbbbbbbbbbbbbbbbbbbbbbb', displayName: 'child-report.md', kind: 'text', size: 80, version: 1, sha256: 'a'.repeat(64), mimeType: 'text/markdown', previewable: true, createdAt: {NOW} }}]
                    : (hit.collabId === 'col-grand'
                      ? [{{ artifactId: 'cccccccccccccccccccccccc', displayName: 'grand-final.md', kind: 'text', size: 90, version: 1, sha256: 'b'.repeat(64), mimeType: 'text/markdown', previewable: true, createdAt: {NOW} }}]
                      : []);
                  return reply({{
                    state: 'ok', artifactsAllowed: true, item: hit,
                    parent: parent ? {{ collabId: parent.collabId, nodeKey: parent.nodeKey, ref: parent.ref, title: parent.title, originDevice: parent.originDevice }} : null,
                    children: kids, artifacts: arts
                  }});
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
        page.click("#tasksBtn")
        page.wait_for_selector(".loadMoreCollabBtn", timeout=4000)

        # 1. Verify F10: Initial 50 items loaded with "加载更多" button -> clicking loads up to #65 and hides button!
        assert "分页协作项 #65" not in page.locator("#taskList").inner_text()
        page.locator(".loadMoreCollabBtn").click()
        page.wait_for_function("() => document.getElementById('taskList').innerText.includes('分页协作项 #65')", timeout=4000)
        assert page.locator(".loadMoreCollabBtn").count() == 0, "F10 failed: load more button should disappear once all 65 loaded"
        print("  [PASS] F10: collab pagination loads beyond 50 items cleanly to #65")

        # 2. Verify F11: Toggle explicit collab watch on active collab card -> calls setCollabWatch true/false!
        cross_card = page.locator(".taskCard", has_text="跨机任务：笔记本发起 GPU 执行")
        cross_card.locator("button", has_text="关注进度").click()
        page.wait_for_function("() => window.__collabWatchCalls.length === 1 && window.__collabWatchCalls[0].watched === true", timeout=3000)
        assert cross_card.locator("button", has_text="已关注").count() == 1
        cross_card.locator("button", has_text="已关注").click()
        page.wait_for_function("() => window.__collabWatchCalls.length === 2 && window.__collabWatchCalls[1].watched === false", timeout=3000)
        print("  [PASS] F11: explicit collab watch toggle syncs watched state to native TaskSyncService")

        # 3. Verify F07: Click child row inside card -> opens child detail with child artifact + clickable grandchild -> drills to grandchild -> navigates back up to parent!
        root_card = page.locator(".taskCard", has_text="三级主协作任务")
        root_card.locator(".collabChildBtn", has_text="二级复核步骤").click()
        page.wait_for_function("() => document.getElementById('sheetBody').innerText.includes('child-report.md')", timeout=3000)
        assert "三级终检步骤" in page.locator("#sheetBody").inner_text()
        page.locator("#sheetBody .diagRowBtn", has_text="三级终检步骤").click()
        page.wait_for_function("() => document.getElementById('sheetBody').innerText.includes('grand-final.md')", timeout=3000)
        page.locator("#sheetBody .parentNavBtn", has_text="二级复核步骤").click()
        page.wait_for_function("() => document.getElementById('sheetBody').innerText.includes('child-report.md')", timeout=3000)
        page.evaluate("() => window.back()")
        print("  [PASS] F07: clickable child/grandchild drill-down shows child-specific artifacts and parent navigation")

        # 4. Verify F05 (unverified executor-only): MUST NOT call GPU /history or create!
        unver_card = page.locator(".taskCard", has_text="仅执行端上报未核对线程")
        unver_card.locator("button", has_text="回原会话").click()
        page.wait_for_selector("#inbox:not([hidden])", timeout=3000)
        assert page.evaluate("() => window.__historyCalls.length === 0 && window.__createCalls.length === 0"), "F05 failed: unverified executor-only item fired /history or /create!"

        # 5. Verify F05 (verified cross-device origin): MUST route /history to ORIGIN Laptop (cf:laptop.test), NEVER GPU-box!
        page.click("#tasksBtn")
        page.locator(".taskCard", has_text="跨机任务：笔记本发起 GPU 执行").locator("button", has_text="回原会话").click()
        page.wait_for_selector("#chat:not([hidden])", timeout=3000)
        page.wait_for_function("() => window.__historyCalls.length >= 1", timeout=3000)
        hist_calls = page.evaluate("() => window.__historyCalls")
        assert all(c["host"] == "cf:laptop.test" and c["id"] == "lap-th-1" for c in hist_calls), f"F05 failed: history targeted wrong host! calls={hist_calls}"
        assert page.evaluate("() => window.__createCalls.length === 0")
        print("  [PASS] F05: return-to-thread routes to verified origin Laptop and never queries wrong executor GPU-box")

        assert not errors, f"Unexpected page errors: {errors}"
        ctx.close()
        browser.close()
        print("UI v0.7.2 full E2E regression suite PASSED (F05 / F07 / F10 / F11)")


if __name__ == "__main__":
    run_v072_checks()
